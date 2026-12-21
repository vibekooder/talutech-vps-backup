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
