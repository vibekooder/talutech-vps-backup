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
