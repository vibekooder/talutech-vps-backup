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
