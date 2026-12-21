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
