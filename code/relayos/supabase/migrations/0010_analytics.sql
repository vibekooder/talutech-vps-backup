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
