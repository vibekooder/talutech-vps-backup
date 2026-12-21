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
