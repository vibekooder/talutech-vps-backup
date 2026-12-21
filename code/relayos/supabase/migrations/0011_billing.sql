-- RelayOS Phase 11: Stripe subscriptions. Only the server (service role, from verified Stripe webhooks) changes the plan.
alter table public.workspaces
  add column if not exists stripe_customer_id text unique,
  add column if not exists stripe_subscription_id text,
  add column if not exists subscription_status text,
  add column if not exists current_period_end timestamptz,
  add column if not exists cancel_at_period_end boolean not null default false;
grant select, update (plan, stripe_customer_id, stripe_subscription_id, subscription_status, current_period_end, cancel_at_period_end) on public.workspaces to service_role;
