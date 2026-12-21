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
