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
