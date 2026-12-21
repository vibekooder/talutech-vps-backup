-- RelayOS Phase 3: knowledge base (full-text retrieval), AI fields, usage tracking.
alter table public.workspaces add column ai_instructions text not null default '' check (char_length(ai_instructions) <= 4000);
grant update (ai_instructions) on public.workspaces to authenticated;

create table public.knowledge_sources (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  kind text not null default 'other' check (kind in ('business','services','pricing','faq','policy','other')),
  content text not null check (char_length(content) between 1 and 50000),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id)
);
create index knowledge_sources_ws_idx on public.knowledge_sources(workspace_id, created_at desc);

create table public.knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  source_id uuid not null,
  chunk_index int not null,
  content text not null,
  fts tsvector generated always as (to_tsvector('simple', content)) stored,
  foreign key (source_id, workspace_id) references public.knowledge_sources(id, workspace_id) on delete cascade
);
create index knowledge_chunks_fts_idx on public.knowledge_chunks using gin(fts);
create index knowledge_chunks_ws_idx on public.knowledge_chunks(workspace_id, source_id);

-- Chunking happens in the database so it always matches the stored source
create function public.rebuild_knowledge_chunks() returns trigger
language plpgsql security definer set search_path = public as $$
declare para text; buf text := ''; idx int := 0; maxlen int := 1200;
begin
  delete from knowledge_chunks where source_id = new.id;
  foreach para in array regexp_split_to_array(new.title || E'\n\n' || new.content, E'\\n\\s*\\n') loop
    para := trim(para);
    continue when para = '';
    while char_length(para) > maxlen loop
      if buf <> '' then insert into knowledge_chunks(workspace_id, source_id, chunk_index, content) values (new.workspace_id, new.id, idx, buf); idx := idx + 1; buf := ''; end if;
      insert into knowledge_chunks(workspace_id, source_id, chunk_index, content) values (new.workspace_id, new.id, idx, left(para, maxlen)); idx := idx + 1;
      para := substr(para, maxlen + 1);
    end loop;
    if char_length(buf) + char_length(para) + 2 > maxlen and buf <> '' then
      insert into knowledge_chunks(workspace_id, source_id, chunk_index, content) values (new.workspace_id, new.id, idx, buf); idx := idx + 1; buf := '';
    end if;
    buf := case when buf = '' then para else buf || E'\n\n' || para end;
  end loop;
  if buf <> '' then insert into knowledge_chunks(workspace_id, source_id, chunk_index, content) values (new.workspace_id, new.id, idx, buf); end if;
  return new;
end $$;
create trigger knowledge_chunks_rebuild after insert or update of title, content on public.knowledge_sources
  for each row execute function public.rebuild_knowledge_chunks();
create trigger knowledge_sources_updated before update on public.knowledge_sources for each row execute function public.set_updated_at();

-- Retrieval: OR-match of the query's words, ranked. Runs as the caller, so RLS applies.
create function public.search_knowledge(ws uuid, q text, k int default 8)
returns table (chunk_id uuid, source_id uuid, title text, kind text, content text, rank real)
language sql stable security invoker set search_path = public as $$
  with terms as (
    select to_tsquery('simple', string_agg(quote_literal(lexeme) || ':*', ' | ')) as tsq
    from unnest(to_tsvector('simple', left(coalesce(q, ''), 2000))) where char_length(lexeme) >= 3
  )
  select c.id, c.source_id, s.title, s.kind, c.content, ts_rank(c.fts, t.tsq) as rank
  from knowledge_chunks c join knowledge_sources s on s.id = c.source_id, terms t
  where c.workspace_id = ws and t.tsq is not null and c.fts @@ t.tsq
  order by rank desc limit least(greatest(k, 1), 20)
$$;
revoke execute on function public.search_knowledge(uuid, text, int) from public, anon;
grant execute on function public.search_knowledge(uuid, text, int) to authenticated;

-- AI results stored on records
alter table public.conversations
  add column ai_summary text check (char_length(ai_summary) <= 4000),
  add column ai_category text check (char_length(ai_category) <= 40),
  add column ai_next_action text check (char_length(ai_next_action) <= 1000),
  add column ai_updated_at timestamptz;
alter table public.leads
  add column ai_score int check (ai_score between 0 and 100),
  add column ai_fit text check (ai_fit in ('hot','warm','cold')),
  add column ai_reasoning text check (char_length(ai_reasoning) <= 4000),
  add column ai_next_action text check (char_length(ai_next_action) <= 1000),
  add column ai_suggested_status public.lead_status,
  add column ai_updated_at timestamptz;
grant update (ai_summary, ai_category, ai_next_action, ai_updated_at) on public.conversations to authenticated;
grant update (ai_score, ai_fit, ai_reasoning, ai_next_action, ai_suggested_status, ai_updated_at) on public.leads to authenticated;

-- Usage tracking (append-only)
create table public.usage_records (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid default auth.uid() references public.profiles(id) on delete set null,
  feature text not null check (feature in ('draft_reply','summarize','qualify_lead')),
  model text not null check (char_length(model) <= 80),
  input_tokens int not null default 0 check (input_tokens >= 0),
  output_tokens int not null default 0 check (output_tokens >= 0),
  entity_id uuid,
  created_at timestamptz not null default now()
);
create index usage_records_ws_month_idx on public.usage_records(workspace_id, created_at desc);

create function public.ai_usage_this_month(ws uuid) returns int
language sql stable security invoker set search_path = public as $$
  select count(*)::int from usage_records where workspace_id = ws and created_at >= date_trunc('month', now())
$$;
revoke execute on function public.ai_usage_this_month(uuid) from public, anon;
grant execute on function public.ai_usage_this_month(uuid) to authenticated;

create function public.trg_usage_log() returns trigger language plpgsql security definer set search_path = public as $$
begin perform log_activity(new.workspace_id, 'ai.' || new.feature, null, new.entity_id, jsonb_build_object('model', new.model)); return new; end $$;
create trigger usage_log after insert on public.usage_records for each row execute function public.trg_usage_log();

-- RLS
alter table public.knowledge_sources enable row level security;
alter table public.knowledge_chunks enable row level security;
alter table public.usage_records enable row level security;
revoke all on public.knowledge_sources, public.knowledge_chunks, public.usage_records from anon, authenticated;
grant select, insert, delete on public.knowledge_sources to authenticated;
grant update (title, kind, content) on public.knowledge_sources to authenticated;
grant select on public.knowledge_chunks to authenticated;
grant select, insert on public.usage_records to authenticated;

create policy ks_select on public.knowledge_sources for select to authenticated using (public.is_workspace_member(workspace_id));
create policy ks_insert on public.knowledge_sources for insert to authenticated
  with check (public.has_workspace_role(workspace_id, array['owner','admin']::public.workspace_role[]) and created_by = auth.uid());
create policy ks_update on public.knowledge_sources for update to authenticated
  using (public.has_workspace_role(workspace_id, array['owner','admin']::public.workspace_role[]))
  with check (public.has_workspace_role(workspace_id, array['owner','admin']::public.workspace_role[]));
create policy ks_delete on public.knowledge_sources for delete to authenticated using (public.has_workspace_role(workspace_id, array['owner','admin']::public.workspace_role[]));
create policy kc_select on public.knowledge_chunks for select to authenticated using (public.is_workspace_member(workspace_id));
create policy usage_select on public.usage_records for select to authenticated using (public.is_workspace_member(workspace_id));
create policy usage_insert on public.usage_records for insert to authenticated
  with check (public.has_workspace_role(workspace_id, array['owner','admin','member']::public.workspace_role[]) and user_id = auth.uid());
