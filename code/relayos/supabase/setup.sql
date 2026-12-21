-- RelayOS Phase 1: identity, workspaces, membership, invitations, activity log. Multi-tenant via RLS.
create type public.workspace_role as enum ('owner','admin','member','viewer');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,47}$'),
  plan text not null default 'free' check (plan in ('free','starter','pro','business')),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.workspace_role not null default 'member',
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_members_user_idx on public.workspace_members(user_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null check (email = lower(email)),
  role public.workspace_role not null default 'member' check (role <> 'owner'),
  token uuid not null unique default gen_random_uuid(),
  invited_by uuid not null references public.profiles(id),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index invitations_open_unique on public.invitations(workspace_id, email) where accepted_at is null;

create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index activity_logs_ws_created_idx on public.activity_logs(workspace_id, created_at desc);

-- Helpers (security definer so policies do not recurse into RLS)
create function public.is_workspace_member(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members where workspace_id = ws and user_id = auth.uid())
$$;
create function public.has_workspace_role(ws uuid, roles public.workspace_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members where workspace_id = ws and user_id = auth.uid() and role = any(roles))
$$;
create function public.shares_workspace_with(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members a join workspace_members b using (workspace_id)
                 where a.user_id = auth.uid() and b.user_id = other)
$$;

-- Profile row for every new auth user
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''), new.raw_user_meta_data->>'full_name');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Never allow a workspace to lose its last owner
create function public.protect_last_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner') then
    if not exists (select 1 from workspace_members
                   where workspace_id = old.workspace_id and role = 'owner' and user_id <> old.user_id) then
      raise exception 'a workspace must keep at least one owner' using errcode = 'P0001';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger protect_last_owner before update or delete on public.workspace_members
  for each row execute function public.protect_last_owner();

-- The only way to create a workspace: atomic, creator becomes owner, limit enforced server-side
create function public.create_workspace(p_name text, p_slug text) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); ws uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if (select count(*) from workspaces where created_by = uid) >= 5 then
    raise exception 'workspace limit reached' using errcode = 'P0001';
  end if;
  insert into workspaces (name, slug, created_by) values (trim(p_name), lower(p_slug), uid) returning id into ws;
  insert into workspace_members (workspace_id, user_id, role) values (ws, uid, 'owner');
  insert into activity_logs (workspace_id, actor_id, action, entity_type, entity_id)
    values (ws, uid, 'workspace.created', 'workspace', ws);
  return ws;
end $$;

-- Privileges: deny by default, grant only what the app needs
alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.invitations enable row level security;
alter table public.activity_logs enable row level security;

revoke all on public.profiles, public.workspaces, public.workspace_members, public.invitations, public.activity_logs from anon, authenticated;
grant select on public.profiles, public.workspaces, public.workspace_members, public.activity_logs, public.invitations to authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated;
grant update (name) on public.workspaces to authenticated;
grant update (role), delete on public.workspace_members to authenticated;
grant insert, delete on public.invitations to authenticated;
grant insert on public.activity_logs to authenticated;
revoke execute on function public.create_workspace(text, text) from public, anon;
grant execute on function public.create_workspace(text, text) to authenticated;
grant execute on function public.is_workspace_member(uuid), public.has_workspace_role(uuid, public.workspace_role[]),
  public.shares_workspace_with(uuid) to authenticated;

create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_workspace_with(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy workspaces_select on public.workspaces for select to authenticated
  using (public.is_workspace_member(id));
create policy workspaces_update on public.workspaces for update to authenticated
  using (public.has_workspace_role(id, array['owner','admin']::public.workspace_role[]))
  with check (public.has_workspace_role(id, array['owner','admin']::public.workspace_role[]));

create policy members_select on public.workspace_members for select to authenticated
  using (public.is_workspace_member(workspace_id));
create policy members_update on public.workspace_members for update to authenticated
  using (public.has_workspace_role(workspace_id, array['owner']::public.workspace_role[]))
  with check (public.has_workspace_role(workspace_id, array['owner']::public.workspace_role[]));
create policy members_delete on public.workspace_members for delete to authenticated
  using (public.has_workspace_role(workspace_id, array['owner']::public.workspace_role[])
         or (user_id = auth.uid() and role <> 'owner'));

create policy invitations_select on public.invitations for select to authenticated
  using (public.has_workspace_role(workspace_id, array['owner','admin']::public.workspace_role[]));
create policy invitations_insert on public.invitations for insert to authenticated
  with check (public.has_workspace_role(workspace_id, array['owner','admin']::public.workspace_role[]) and invited_by = auth.uid());
create policy invitations_delete on public.invitations for delete to authenticated
  using (public.has_workspace_role(workspace_id, array['owner','admin']::public.workspace_role[]));

create policy activity_select on public.activity_logs for select to authenticated
  using (public.is_workspace_member(workspace_id));
create policy activity_insert on public.activity_logs for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and actor_id = auth.uid());
-- RelayOS Phase 2: customers, leads, notes, conversations, messages, tasks, public intake, automatic activity log.
create type public.lead_status as enum ('new','contacted','qualified','proposal','won','lost');
create type public.lead_priority as enum ('low','medium','high');
create type public.conversation_status as enum ('open','pending','closed');
create type public.message_kind as enum ('inbound','outbound','internal');
create type public.task_status as enum ('open','done');

alter table public.workspaces add column intake_key text not null
  default replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','');
create unique index workspaces_intake_key_idx on public.workspaces(intake_key);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  email text check (email is null or (email = lower(email) and char_length(email) <= 254)),
  phone text check (char_length(phone) <= 40),
  company text check (char_length(company) <= 120),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (id, workspace_id)
);
create unique index customers_email_idx on public.customers(workspace_id, email) where email is not null;

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  customer_id uuid,
  title text not null check (char_length(title) between 1 and 200),
  status public.lead_status not null default 'new',
  priority public.lead_priority not null default 'medium',
  source text not null default 'manual' check (char_length(source) between 1 and 40),
  value_cents bigint check (value_cents >= 0),
  assigned_to uuid,
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id),
  foreign key (customer_id, workspace_id) references public.customers(id, workspace_id) on delete set null (customer_id),
  foreign key (workspace_id, assigned_to) references public.workspace_members(workspace_id, user_id) on delete set null (assigned_to)
);
create index leads_ws_status_idx on public.leads(workspace_id, status, created_at desc);

create table public.lead_notes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  lead_id uuid not null,
  author_id uuid default auth.uid() references public.profiles(id) on delete set null,
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now(),
  foreign key (lead_id, workspace_id) references public.leads(id, workspace_id) on delete cascade
);
create index lead_notes_lead_idx on public.lead_notes(lead_id, created_at);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  customer_id uuid,
  lead_id uuid,
  subject text not null check (char_length(subject) between 1 and 200),
  channel text not null default 'web_form' check (channel in ('web_form','internal')),
  status public.conversation_status not null default 'open',
  assigned_to uuid,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (id, workspace_id),
  foreign key (customer_id, workspace_id) references public.customers(id, workspace_id) on delete set null (customer_id),
  foreign key (lead_id, workspace_id) references public.leads(id, workspace_id) on delete set null (lead_id),
  foreign key (workspace_id, assigned_to) references public.workspace_members(workspace_id, user_id) on delete set null (assigned_to)
);
create index conversations_ws_idx on public.conversations(workspace_id, status, last_message_at desc);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  conversation_id uuid not null,
  kind public.message_kind not null,
  body text not null check (char_length(body) between 1 and 10000),
  author_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (conversation_id, workspace_id) references public.conversations(id, workspace_id) on delete cascade
);
create index messages_conv_idx on public.messages(conversation_id, created_at);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  description text check (char_length(description) <= 2000),
  status public.task_status not null default 'open',
  due_at timestamptz,
  assigned_to uuid,
  lead_id uuid,
  conversation_id uuid,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (lead_id, workspace_id) references public.leads(id, workspace_id) on delete cascade,
  foreign key (conversation_id, workspace_id) references public.conversations(id, workspace_id) on delete cascade,
  foreign key (workspace_id, assigned_to) references public.workspace_members(workspace_id, user_id) on delete set null (assigned_to)
);
create index tasks_ws_idx on public.tasks(workspace_id, status, due_at);

-- Triggers: timestamps, conversation bookkeeping, automatic activity log
create function public.set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create trigger leads_updated before update on public.leads for each row execute function public.set_updated_at();
create trigger tasks_updated before update on public.tasks for each row execute function public.set_updated_at();

create function public.log_activity(ws uuid, act text, etype text, eid uuid, meta jsonb) returns void
language sql security definer set search_path = public as $$
  insert into activity_logs (workspace_id, actor_id, action, entity_type, entity_id, metadata) values (ws, auth.uid(), act, etype, eid, meta)
$$;
revoke execute on function public.log_activity(uuid, text, text, uuid, jsonb) from public, anon, authenticated;

create function public.trg_leads_log() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then perform log_activity(new.workspace_id, 'lead.created', 'lead', new.id, jsonb_build_object('title', new.title));
  else
    if old.status <> new.status then perform log_activity(new.workspace_id, 'lead.status_changed', 'lead', new.id, jsonb_build_object('title', new.title, 'from', old.status, 'to', new.status)); end if;
    if old.assigned_to is distinct from new.assigned_to then perform log_activity(new.workspace_id, 'lead.assigned', 'lead', new.id, jsonb_build_object('title', new.title)); end if;
  end if;
  return new;
end $$;
create trigger leads_log after insert or update on public.leads for each row execute function public.trg_leads_log();

create function public.trg_tasks_log() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then perform log_activity(new.workspace_id, 'task.created', 'task', new.id, jsonb_build_object('title', new.title));
  elsif old.status <> new.status then
    perform log_activity(new.workspace_id, case when new.status = 'done' then 'task.completed' else 'task.reopened' end, 'task', new.id, jsonb_build_object('title', new.title));
  end if;
  return new;
end $$;
create trigger tasks_log after insert or update on public.tasks for each row execute function public.trg_tasks_log();
create function public.trg_tasks_completed() returns trigger language plpgsql as $$
begin
  if new.status = 'done' and old.status <> 'done' then new.completed_at = now(); elsif new.status = 'open' then new.completed_at = null; end if;
  return new;
end $$;
create trigger tasks_completed before update on public.tasks for each row execute function public.trg_tasks_completed();

create function public.trg_notes_log() returns trigger language plpgsql security definer set search_path = public as $$
begin perform log_activity(new.workspace_id, 'lead.note_added', 'lead', new.lead_id, '{}'::jsonb); return new; end $$;
create trigger notes_log after insert on public.lead_notes for each row execute function public.trg_notes_log();

create function public.trg_messages_after() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update conversations set last_message_at = new.created_at, status = case when new.kind = 'inbound' and status = 'closed' then 'open' else status end
    where id = new.conversation_id and workspace_id = new.workspace_id;
  if new.kind = 'outbound' then perform log_activity(new.workspace_id, 'message.sent', 'conversation', new.conversation_id, '{}'::jsonb); end if;
  return new;
end $$;
create trigger messages_after after insert on public.messages for each row execute function public.trg_messages_after();

create function public.trg_conversations_log() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.status <> new.status then perform log_activity(new.workspace_id, 'conversation.status_changed', 'conversation', new.id, jsonb_build_object('to', new.status)); end if;
  return new;
end $$;
create trigger conversations_log after update on public.conversations for each row execute function public.trg_conversations_log();

-- Public website intake (callable without login; validated, capped, key-scoped)
create function public.submit_inquiry(p_key text, p_name text, p_email text, p_phone text, p_message text) returns uuid
language plpgsql security definer set search_path = public as $$
declare ws uuid; cust uuid; led uuid; conv uuid; v_email text := lower(trim(p_email)); v_name text := trim(p_name); v_msg text := trim(p_message);
begin
  select id into ws from workspaces where intake_key = p_key;
  if ws is null then raise exception 'invalid intake key' using errcode = 'P0002'; end if;
  if char_length(v_name) not between 1 and 120 or char_length(v_msg) not between 1 and 5000
     or char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(coalesce(p_phone, '')) > 40 then
    raise exception 'invalid input' using errcode = '22023';
  end if;
  if (select count(*) from conversations where workspace_id = ws and channel = 'web_form' and created_at > now() - interval '10 minutes') >= 30 then
    raise exception 'too many inquiries' using errcode = 'P0001';
  end if;
  select id into cust from customers where workspace_id = ws and email = v_email;
  if cust is null then insert into customers (workspace_id, name, email, phone, created_by) values (ws, v_name, v_email, nullif(trim(p_phone), ''), null) returning id into cust; end if;
  insert into leads (workspace_id, customer_id, title, source, created_by) values (ws, cust, 'Website inquiry from ' || v_name, 'website', null) returning id into led;
  insert into conversations (workspace_id, customer_id, lead_id, subject) values (ws, cust, led, left(v_msg, 80)) returning id into conv;
  insert into messages (workspace_id, conversation_id, kind, body) values (ws, conv, 'inbound', v_msg);
  perform log_activity(ws, 'inquiry.received', 'conversation', conv, jsonb_build_object('name', v_name));
  return conv;
end $$;
revoke execute on function public.submit_inquiry(text, text, text, text, text) from public;
grant execute on function public.submit_inquiry(text, text, text, text, text) to anon, authenticated;

create function public.rotate_intake_key(ws uuid) returns text language plpgsql security definer set search_path = public as $$
declare k text := replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','');
begin
  if not has_workspace_role(ws, array['owner','admin']::workspace_role[]) then raise exception 'forbidden' using errcode = '42501'; end if;
  update workspaces set intake_key = k where id = ws; return k;
end $$;
revoke execute on function public.rotate_intake_key(uuid) from public, anon;
grant execute on function public.rotate_intake_key(uuid) to authenticated;

-- RLS
alter table public.customers enable row level security;
alter table public.leads enable row level security;
alter table public.lead_notes enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.tasks enable row level security;
revoke all on public.customers, public.leads, public.lead_notes, public.conversations, public.messages, public.tasks from anon, authenticated;
grant select on public.customers, public.leads, public.lead_notes, public.conversations, public.messages, public.tasks to authenticated;
grant insert, delete on public.customers, public.leads, public.conversations, public.tasks to authenticated;
grant insert, delete on public.lead_notes to authenticated;
grant insert on public.messages to authenticated;
grant update (name, email, phone, company) on public.customers to authenticated;
grant update (customer_id, title, status, priority, source, value_cents, assigned_to, tags) on public.leads to authenticated;
grant update (lead_id, status, assigned_to) on public.conversations to authenticated;
grant update (title, description, status, due_at, assigned_to, lead_id, conversation_id) on public.tasks to authenticated;

do $$
declare t text; w text := $q$public.has_workspace_role(workspace_id, array['owner','admin','member']::public.workspace_role[])$q$;
        a text := $q$public.has_workspace_role(workspace_id, array['owner','admin']::public.workspace_role[])$q$;
begin
  foreach t in array array['customers','leads','lead_notes','conversations','messages','tasks'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_workspace_member(workspace_id))', t || '_select', t);
  end loop;
  foreach t in array array['customers','leads','conversations','tasks'] loop
    execute format('create policy %I on public.%I for insert to authenticated with check (%s)', t || '_insert', t, w);
    execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', t || '_update', t, w, w);
  end loop;
  foreach t in array array['customers','leads','conversations'] loop
    execute format('create policy %I on public.%I for delete to authenticated using (%s)', t || '_delete', t, a);
  end loop;
end $$;
create policy tasks_delete on public.tasks for delete to authenticated using (public.has_workspace_role(workspace_id, array['owner','admin']::public.workspace_role[]) or created_by = auth.uid());
create policy lead_notes_insert on public.lead_notes for insert to authenticated
  with check (public.has_workspace_role(workspace_id, array['owner','admin','member']::public.workspace_role[]) and author_id = auth.uid());
create policy lead_notes_delete on public.lead_notes for delete to authenticated
  using (public.has_workspace_role(workspace_id, array['owner','admin']::public.workspace_role[]) or author_id = auth.uid());
create policy messages_insert on public.messages for insert to authenticated
  with check (public.has_workspace_role(workspace_id, array['owner','admin','member']::public.workspace_role[]) and author_id = auth.uid() and kind <> 'inbound');
-- creator columns cannot be forged
create policy customers_creator on public.customers as restrictive for insert to authenticated with check (created_by = auth.uid());
create policy leads_creator on public.leads as restrictive for insert to authenticated with check (created_by = auth.uid());
create policy tasks_creator on public.tasks as restrictive for insert to authenticated with check (created_by = auth.uid());

-- Allow whole-workspace deletion (cascade) while still protecting against removing the last owner
create or replace function public.protect_last_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner') then
    if tg_op = 'DELETE' and not exists (select 1 from workspaces where id = old.workspace_id) then return old; end if;
    if not exists (select 1 from workspace_members where workspace_id = old.workspace_id and role = 'owner' and user_id <> old.user_id) then
      raise exception 'a workspace must keep at least one owner' using errcode = 'P0001';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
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

-- RelayOS Phase 4: email in and out. One connected mailbox (IMAP + SMTP) per workspace.
-- The mailbox password is encrypted by the app server before it is stored; the database never sees it in plain text.

alter table public.conversations drop constraint if exists conversations_channel_check;
alter table public.conversations add constraint conversations_channel_check check (channel in ('web_form','internal','email'));

alter table public.messages add column email_message_id text check (char_length(email_message_id) <= 998);
alter table public.messages add column email_from text check (char_length(email_from) <= 254);
create unique index messages_email_id_idx on public.messages(workspace_id, email_message_id) where email_message_id is not null;

create table public.mail_accounts (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  email_address text not null check (email_address = lower(email_address) and char_length(email_address) between 3 and 254),
  display_name text check (char_length(display_name) <= 120),
  imap_host text not null check (char_length(imap_host) between 1 and 253),
  imap_port int not null check (imap_port in (993, 143)),
  smtp_host text not null check (char_length(smtp_host) between 1 and 253),
  smtp_port int not null check (smtp_port in (465, 587)),
  username text not null check (char_length(username) between 1 and 254),
  password_enc text not null check (char_length(password_enc) <= 2000),
  enabled boolean not null default true,
  uid_validity bigint,
  last_uid bigint,
  last_checked_at timestamptz,
  last_error text check (char_length(last_error) <= 500),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger mail_accounts_updated before update on public.mail_accounts for each row execute function public.set_updated_at();

-- Members can see that a mailbox is connected and its status, never the password. All writes go through the app server.
alter table public.mail_accounts enable row level security;
revoke all on public.mail_accounts from anon, authenticated;
grant select (workspace_id, email_address, display_name, imap_host, imap_port, smtp_host, smtp_port, username, enabled, last_checked_at, last_error, created_at)
  on public.mail_accounts to authenticated;
create policy mail_accounts_select on public.mail_accounts for select to authenticated using (public.is_workspace_member(workspace_id));

-- RelayOS Phase 4 fix: the server's background email sync uses the service_role key.
-- Newer Supabase projects do not grant service_role access to tables created in SQL, so grant exactly what email needs.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.mail_accounts to service_role;
grant select, insert on public.messages to service_role;
grant select, insert on public.customers to service_role;
grant select, insert on public.leads to service_role;
grant select, insert, update on public.conversations to service_role;
grant insert on public.activity_logs to service_role;
grant select on public.workspaces, public.profiles to service_role;

-- RelayOS Phase 5: booking. Opening hours per workspace, appointments, no double booking (enforced by the database).
create extension if not exists btree_gist with schema extensions;

create table public.booking_settings (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  timezone text not null default 'Europe/Tallinn' check (char_length(timezone) between 3 and 64),
  slot_minutes int not null default 60 check (slot_minutes between 15 and 480 and slot_minutes % 5 = 0),
  -- ISO weekday ("1" = Monday … "7" = Sunday) -> ["HH:MM","HH:MM"]; a missing day is closed
  hours jsonb not null default '{"1":["09:00","17:00"],"2":["09:00","17:00"],"3":["09:00","17:00"],"4":["09:00","17:00"],"5":["09:00","17:00"]}'::jsonb
    check (jsonb_typeof(hours) = 'object'),
  min_notice_minutes int not null default 120 check (min_notice_minutes between 0 and 20160),
  max_days_ahead int not null default 30 check (max_days_ahead between 1 and 180),
  public_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
create trigger booking_settings_updated before update on public.booking_settings for each row execute function public.set_updated_at();

create type public.appointment_status as enum ('booked','completed','cancelled','no_show');
create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  customer_id uuid,
  lead_id uuid,
  conversation_id uuid,
  title text not null check (char_length(title) between 1 and 200),
  notes text check (char_length(notes) <= 2000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.appointment_status not null default 'booked',
  source text not null default 'manual' check (source in ('manual','public')),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at and ends_at - starts_at <= interval '12 hours'),
  foreign key (customer_id, workspace_id) references public.customers(id, workspace_id) on delete set null (customer_id),
  foreign key (lead_id, workspace_id) references public.leads(id, workspace_id) on delete set null (lead_id),
  foreign key (conversation_id, workspace_id) references public.conversations(id, workspace_id) on delete set null (conversation_id),
  -- Two booked appointments in one workspace can never overlap, even if two people click at the same moment
  constraint appointments_no_overlap exclude using gist (workspace_id with =, tstzrange(starts_at, ends_at) with &&) where (status = 'booked')
);
create index appointments_ws_time_idx on public.appointments(workspace_id, starts_at);
create trigger appointments_updated before update on public.appointments for each row execute function public.set_updated_at();

create function public.trg_appointments_log() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then perform log_activity(new.workspace_id, 'appointment.booked', 'appointment', new.id, jsonb_build_object('title', new.title, 'starts_at', new.starts_at, 'source', new.source));
  elsif old.status <> new.status then perform log_activity(new.workspace_id, 'appointment.' || new.status, 'appointment', new.id, jsonb_build_object('title', new.title, 'starts_at', new.starts_at));
  end if;
  return new;
end $$;
create trigger appointments_log after insert or update on public.appointments for each row execute function public.trg_appointments_log();

-- RLS
alter table public.booking_settings enable row level security;
alter table public.appointments enable row level security;
revoke all on public.booking_settings, public.appointments from anon, authenticated;
grant select on public.booking_settings, public.appointments to authenticated;
grant insert, update (timezone, slot_minutes, hours, min_notice_minutes, max_days_ahead, public_enabled) on public.booking_settings to authenticated;
grant insert on public.appointments to authenticated;
grant update (title, notes, starts_at, ends_at, status, customer_id, lead_id, conversation_id) on public.appointments to authenticated;
grant delete on public.appointments to authenticated;

create policy booking_settings_select on public.booking_settings for select to authenticated using (public.is_workspace_member(workspace_id));
create policy booking_settings_insert on public.booking_settings for insert to authenticated with check (public.has_workspace_role(workspace_id, array['owner','admin']::public.workspace_role[]));
create policy booking_settings_update on public.booking_settings for update to authenticated
  using (public.has_workspace_role(workspace_id, array['owner','admin']::public.workspace_role[])) with check (public.has_workspace_role(workspace_id, array['owner','admin']::public.workspace_role[]));
create policy appointments_select on public.appointments for select to authenticated using (public.is_workspace_member(workspace_id));
create policy appointments_insert on public.appointments for insert to authenticated
  with check (public.has_workspace_role(workspace_id, array['owner','admin','member']::public.workspace_role[]) and created_by = auth.uid() and source = 'manual');
create policy appointments_update on public.appointments for update to authenticated
  using (public.has_workspace_role(workspace_id, array['owner','admin','member']::public.workspace_role[])) with check (public.has_workspace_role(workspace_id, array['owner','admin','member']::public.workspace_role[]));
create policy appointments_delete on public.appointments for delete to authenticated using (public.has_workspace_role(workspace_id, array['owner','admin']::public.workspace_role[]));

-- The public booking page runs on the app server with the service_role key
grant select on public.booking_settings to service_role;
grant select, insert, update on public.appointments to service_role;
grant select on public.workspaces to service_role;
grant select, insert on public.customers, public.leads, public.conversations, public.messages to service_role;

-- RelayOS Phase 6: AI agents and automation rules. Incoming customer messages are processed in the background;
-- agents prepare work (summary, lead score, reply draft) and rules act on it. Nothing is ever sent to a customer automatically.

create table public.agent_settings (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  triage_enabled boolean not null default false,
  qualify_enabled boolean not null default false,
  draft_enabled boolean not null default false,
  spam_auto_close boolean not null default true,
  urgent_task boolean not null default true,
  urgent_task_hours int not null default 2 check (urgent_task_hours between 1 and 168),
  assign_new_to uuid,
  hot_lead_task boolean not null default true,
  hot_lead_score int not null default 70 check (hot_lead_score between 1 and 100),
  updated_at timestamptz not null default now(),
  foreign key (workspace_id, assign_new_to) references public.workspace_members(workspace_id, user_id) on delete set null (assign_new_to)
);
create trigger agent_settings_updated before update on public.agent_settings for each row execute function public.set_updated_at();

alter table public.conversations
  add column agent_status text check (agent_status in ('pending','running','done','skipped','error')),
  add column agent_error text check (char_length(agent_error) <= 500),
  add column agent_run_at timestamptz,
  add column ai_urgency text check (ai_urgency in ('low','normal','high')),
  add column ai_draft text check (char_length(ai_draft) <= 6000),
  add column ai_draft_meta jsonb,
  add column ai_draft_at timestamptz;
create index conversations_agent_pending_idx on public.conversations(last_message_at) where agent_status = 'pending';
grant update (ai_draft, ai_draft_meta, ai_draft_at, ai_urgency) on public.conversations to authenticated;

-- Every new customer message queues the conversation for the agents (the worker skips workspaces with no agent on).
create function public.trg_messages_queue_agents() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'inbound' then
    update conversations set agent_status = 'pending', agent_error = null where id = new.conversation_id and workspace_id = new.workspace_id;
  end if;
  return new;
end $$;
create trigger messages_queue_agents after insert on public.messages for each row execute function public.trg_messages_queue_agents();

-- RLS: members read, owners/admins change
alter table public.agent_settings enable row level security;
revoke all on public.agent_settings from anon, authenticated;
grant select, insert on public.agent_settings to authenticated;
grant update (triage_enabled, qualify_enabled, draft_enabled, spam_auto_close, urgent_task, urgent_task_hours, assign_new_to, hot_lead_task, hot_lead_score) on public.agent_settings to authenticated;
create policy agent_settings_select on public.agent_settings for select to authenticated using (public.is_workspace_member(workspace_id));
create policy agent_settings_insert on public.agent_settings for insert to authenticated with check (public.has_workspace_role(workspace_id, array['owner','admin']::public.workspace_role[]));
create policy agent_settings_update on public.agent_settings for update to authenticated
  using (public.has_workspace_role(workspace_id, array['owner','admin']::public.workspace_role[])) with check (public.has_workspace_role(workspace_id, array['owner','admin']::public.workspace_role[]));

-- The background worker runs on the app server with the service_role key
grant select on public.agent_settings, public.workspace_members, public.knowledge_sources, public.knowledge_chunks, public.usage_records to service_role;
grant insert on public.usage_records, public.tasks to service_role;
grant select on public.tasks, public.lead_notes to service_role;
grant select, update on public.leads, public.conversations to service_role;
grant execute on function public.search_knowledge(uuid, text, int), public.ai_usage_this_month(uuid) to service_role;

-- Team members can put a conversation back in the agent queue (retry after an error, or refresh the draft)
create function public.requeue_agents(conv uuid) returns void language plpgsql security definer set search_path = public as $$
declare ws uuid;
begin
  select workspace_id into ws from conversations where id = conv;
  if ws is null or not has_workspace_role(ws, array['owner','admin','member']::workspace_role[]) then raise exception 'forbidden' using errcode = '42501'; end if;
  update conversations set agent_status = 'pending', agent_error = null where id = conv and coalesce(agent_status, '') <> 'running';
end $$;
revoke execute on function public.requeue_agents(uuid) from public, anon;
grant execute on function public.requeue_agents(uuid) to authenticated;

-- ===== 0008_invites.sql =====
-- RelayOS Phase 8: team invitations. Owners/admins invite by email; the invitee opens a secret link and accepts it
-- while signed in with that same email address.

-- What the invite page may show to whoever holds the secret link (no other data is exposed)
create function public.invitation_preview(p_token uuid)
returns table (workspace_name text, role public.workspace_role, email text, inviter text, expires_at timestamptz, state text)
language sql stable security definer set search_path = public as $$
  select w.name, i.role, i.email, coalesce(nullif(p.full_name, ''), p.email), i.expires_at,
         case when i.accepted_at is not null then 'accepted' when i.expires_at < now() then 'expired' else 'open' end
  from invitations i join workspaces w on w.id = i.workspace_id left join profiles p on p.id = i.invited_by
  where i.token = p_token
$$;
revoke execute on function public.invitation_preview(uuid) from public;
grant execute on function public.invitation_preview(uuid) to anon, authenticated;

-- Accepting: the signed-in user's email must match the invitation, so a forwarded link is useless to anyone else
create function public.accept_invitation(p_token uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare inv invitations; uid uuid := auth.uid(); my_email text;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into inv from invitations where token = p_token for update;
  if inv.id is null then raise exception 'invitation not found' using errcode = 'P0002'; end if;
  if inv.accepted_at is not null then raise exception 'invitation already used' using errcode = 'P0003'; end if;
  if inv.expires_at < now() then raise exception 'invitation expired' using errcode = 'P0004'; end if;
  select lower(email) into my_email from auth.users where id = uid;
  if my_email is distinct from inv.email then raise exception 'invitation is for another email' using errcode = 'P0005'; end if;
  insert into profiles (id, email) values (uid, my_email) on conflict (id) do nothing;
  insert into workspace_members (workspace_id, user_id, role) values (inv.workspace_id, uid, inv.role)
    on conflict (workspace_id, user_id) do nothing;
  update invitations set accepted_at = now() where id = inv.id;
  insert into activity_logs (workspace_id, actor_id, action, entity_type, entity_id, metadata)
    values (inv.workspace_id, uid, 'member.joined', 'workspace', inv.workspace_id, jsonb_build_object('email', inv.email, 'role', inv.role));
  return inv.workspace_id;
end $$;
revoke execute on function public.accept_invitation(uuid) from public, anon;
grant execute on function public.accept_invitation(uuid) to authenticated;

-- Log role changes and removals made from Settings -> Team
create function public.trg_members_log() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from workspaces where id = old.workspace_id) then
      perform log_activity(old.workspace_id, case when old.user_id = auth.uid() then 'member.left' else 'member.removed' end, 'workspace', old.workspace_id,
        jsonb_build_object('email', (select email from profiles where id = old.user_id)));
    end if;
    return old;
  elsif old.role <> new.role then
    perform log_activity(new.workspace_id, 'member.role_changed', 'workspace', new.workspace_id,
      jsonb_build_object('email', (select email from profiles where id = new.user_id), 'to', new.role));
  end if;
  return new;
end $$;
create trigger members_log after update or delete on public.workspace_members for each row execute function public.trg_members_log();

-- Open invitations for the signed-in user's own email (shown on onboarding and the dashboard, so the link is not even needed)
create function public.my_invitations()
returns table (token uuid, workspace_name text, role public.workspace_role, inviter text, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select i.token, w.name, i.role, coalesce(nullif(p.full_name, ''), p.email), i.expires_at
  from invitations i join workspaces w on w.id = i.workspace_id left join profiles p on p.id = i.invited_by
  where i.email = (select lower(email) from auth.users where id = auth.uid()) and i.accepted_at is null and i.expires_at > now()
    and not exists (select 1 from workspace_members m where m.workspace_id = i.workspace_id and m.user_id = auth.uid())
  order by i.created_at desc
$$;
revoke execute on function public.my_invitations() from public, anon;
grant execute on function public.my_invitations() to authenticated;

-- ===== 0009_account.sql =====
-- RelayOS Phase 9: deleting workspaces and accounts (GDPR), without orphaned or blocking rows.

-- A deleted user must not block deletion through rows they created
alter table public.workspaces alter column created_by drop not null;
alter table public.workspaces drop constraint if exists workspaces_created_by_fkey;
alter table public.workspaces add constraint workspaces_created_by_fkey foreign key (created_by) references public.profiles(id) on delete set null;
alter table public.invitations drop constraint if exists invitations_invited_by_fkey;
alter table public.invitations add constraint invitations_invited_by_fkey foreign key (invited_by) references public.profiles(id) on delete cascade;

-- The last-owner rule protects living workspaces; it must not block deleting the whole workspace
create or replace function public.protect_last_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner')
     and exists (select 1 from workspaces where id = old.workspace_id) then
    if not exists (select 1 from workspace_members
                   where workspace_id = old.workspace_id and role = 'owner' and user_id <> old.user_id) then
      raise exception 'a workspace must keep at least one owner' using errcode = 'P0001';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- Owners delete a workspace and everything in it. The typed name guards against accidents.
create function public.delete_workspace(ws uuid, confirm_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_workspace_role(ws, array['owner']::workspace_role[]) then raise exception 'only owners can delete a workspace' using errcode = '42501'; end if;
  if (select name from workspaces where id = ws) is distinct from trim(confirm_name) then raise exception 'name does not match' using errcode = 'P0006'; end if;
  delete from workspaces where id = ws;
end $$;
revoke execute on function public.delete_workspace(uuid, text) from public, anon;
grant execute on function public.delete_workspace(uuid, text) to authenticated;

-- Before an account is deleted: shared workspaces where this user is the only owner (must hand over first)
create function public.account_deletion_blockers() returns table (workspace_id uuid, name text)
language sql stable security definer set search_path = public as $$
  select w.id, w.name from workspaces w join workspace_members m on m.workspace_id = w.id and m.user_id = auth.uid() and m.role = 'owner'
  where exists (select 1 from workspace_members o where o.workspace_id = w.id and o.user_id <> auth.uid())
    and not exists (select 1 from workspace_members o where o.workspace_id = w.id and o.user_id <> auth.uid() and o.role = 'owner')
$$;
revoke execute on function public.account_deletion_blockers() from public, anon;
grant execute on function public.account_deletion_blockers() to authenticated;

-- Deletes the workspaces only this user belongs to. The auth user itself is removed by the server with the admin API.
create function public.prepare_account_deletion() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if exists (select 1 from account_deletion_blockers()) then raise exception 'hand over ownership first' using errcode = 'P0007'; end if;
  delete from workspaces w where exists (select 1 from workspace_members m where m.workspace_id = w.id and m.user_id = auth.uid())
    and not exists (select 1 from workspace_members o where o.workspace_id = w.id and o.user_id <> auth.uid());
end $$;
revoke execute on function public.prepare_account_deletion() from public, anon;
grant execute on function public.prepare_account_deletion() to authenticated;

-- ===== 0010_analytics.sql =====
-- RelayOS Phase 10: analytics in one round trip. Runs as the caller, so RLS scopes every row.
create function public.workspace_analytics(ws uuid, days int default 30, tz text default 'Europe/Tallinn') returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare since timestamptz; result jsonb;
begin
  if not is_workspace_member(ws) then raise exception 'not a member' using errcode = '42501'; end if;
  days := least(greatest(days, 7), 365);
  since := (date_trunc('day', now() at time zone tz) - make_interval(days => days - 1)) at time zone tz;
  with series as (select generate_series((since at time zone tz)::date, (now() at time zone tz)::date, interval '1 day')::date d),
  conv as (select (created_at at time zone tz)::date d, channel from conversations where workspace_id = ws and created_at >= since),
  firsts as (  -- first inbound and first reply after it, per conversation started in the period
    select c.id, (select min(m.created_at) from messages m where m.conversation_id = c.id and m.kind = 'inbound') fin,
      (select min(m.created_at) from messages m where m.conversation_id = c.id and m.kind = 'outbound'
         and m.created_at > (select min(i.created_at) from messages i where i.conversation_id = c.id and i.kind = 'inbound')) fout
    from conversations c where c.workspace_id = ws and c.created_at >= since),
  resp as (select extract(epoch from fout - fin) / 60.0 mins from firsts where fin is not null and fout is not null)
  select jsonb_build_object(
    'days', days,
    'inquiries', (select coalesce(jsonb_agg(jsonb_build_object('d', s.d, 'n', (select count(*) from conv where conv.d = s.d)) order by s.d), '[]') from series s),
    'by_channel', (select coalesce(jsonb_object_agg(channel, n), '{}') from (select channel, count(*) n from conv group by channel) x),
    'answered', (select count(*) from resp), 'unanswered', (select count(*) from firsts where fin is not null and fout is null),
    'median_response_min', (select percentile_cont(0.5) within group (order by mins) from resp),
    'leads_by_status', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from leads where workspace_id = ws and created_at >= since group by status) x),
    'new_leads', (select count(*) from leads where workspace_id = ws and created_at >= since),
    'won_value_cents', (select coalesce(sum(value_cents), 0) from leads where workspace_id = ws and status = 'won' and updated_at >= since),
    'appointments', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from appointments where workspace_id = ws and starts_at >= since and starts_at < now() + interval '30 days' group by status) x),
    'online_bookings', (select count(*) from appointments where workspace_id = ws and source = 'public' and created_at >= since),
    'ai', (select coalesce(jsonb_object_agg(feature, n), '{}') from (select feature, count(*) n from usage_records where workspace_id = ws and created_at >= since group by feature) x)
  ) into result;
  return result;
end $$;
revoke execute on function public.workspace_analytics(uuid, int, text) from public, anon;
grant execute on function public.workspace_analytics(uuid, int, text) to authenticated;

-- ===== 0011_billing.sql =====
-- RelayOS Phase 11: Stripe subscriptions. Only the server (service role, from verified Stripe webhooks) changes the plan.
alter table public.workspaces
  add column if not exists stripe_customer_id text unique,
  add column if not exists stripe_subscription_id text,
  add column if not exists subscription_status text,
  add column if not exists current_period_end timestamptz,
  add column if not exists cancel_at_period_end boolean not null default false;
grant select, update (plan, stripe_customer_id, stripe_subscription_id, subscription_status, current_period_end, cancel_at_period_end) on public.workspaces to service_role;

-- Profiles for accounts that signed up before this script ran
insert into public.profiles (id, email, full_name)
select u.id, coalesce(u.email, ''), u.raw_user_meta_data->>'full_name' from auth.users u
on conflict (id) do nothing;
