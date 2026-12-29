-- Rate limiting for the shop assistant (2026-12-29). Run once in the Supabase SQL Editor.
-- Safe to re-run.
--
-- One row per message sent: a salted hash of the visitor's IP and the time. No chat text, no IP
-- address, nothing else. Rows are deleted once they are too old to count towards a limit.
-- Only the service-role key (the server) can use the table or the function.

create table if not exists public.chat_rate_events (
  id bigint generated always as identity primary key,
  visitor_hash text not null check (visitor_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

create index if not exists chat_rate_events_visitor_idx on public.chat_rate_events (visitor_hash, created_at);
create index if not exists chat_rate_events_created_idx on public.chat_rate_events (created_at);

-- No policies on purpose: with RLS on, the anon and authenticated roles see nothing.
alter table public.chat_rate_events enable row level security;
revoke all on table public.chat_rate_events from public, anon, authenticated;
grant select, insert, delete on table public.chat_rate_events to service_role;

-- Checks both limits and counts the message in one step. Returns 'ok', 'visitor' (this visitor
-- has sent too many recently) or 'daily' (the whole site's total for the day, Cairo time).
-- Refused messages are not counted.
create or replace function public.chat_rate_limit_hit(
  p_visitor_hash text,
  p_visitor_limit integer,
  p_window_seconds integer,
  p_daily_limit integer
)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_now timestamptz;
  v_window_start timestamptz;
  v_day_start timestamptz;
begin
  -- One check at a time, so messages sent together cannot slip past a limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('chat_rate_limit'));

  v_now := pg_catalog.clock_timestamp();
  v_window_start := v_now - pg_catalog.make_interval(secs => p_window_seconds);
  v_day_start := pg_catalog.date_trunc('day', v_now at time zone 'Africa/Cairo') at time zone 'Africa/Cairo';

  delete from public.chat_rate_events where created_at < least(v_window_start, v_day_start);

  if (select count(*) from public.chat_rate_events
      where visitor_hash = p_visitor_hash and created_at >= v_window_start) >= p_visitor_limit then
    return 'visitor';
  end if;

  if (select count(*) from public.chat_rate_events where created_at >= v_day_start) >= p_daily_limit then
    return 'daily';
  end if;

  insert into public.chat_rate_events (visitor_hash, created_at) values (p_visitor_hash, v_now);
  return 'ok';
end;
$$;

revoke all on function public.chat_rate_limit_hit(text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.chat_rate_limit_hit(text, integer, integer, integer) to service_role;
