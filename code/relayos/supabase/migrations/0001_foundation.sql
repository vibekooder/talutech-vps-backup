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
