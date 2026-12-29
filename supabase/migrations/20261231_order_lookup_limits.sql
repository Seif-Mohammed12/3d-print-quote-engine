-- Limits guessing on the "Track your order" page. Run once in the Supabase SQL Editor, before the
-- page goes live: without it the page asks customers to use WhatsApp instead. Safe to re-run.
--
-- One row per lookup: keyed hashes of the visitor's IP and of the email typed, and the time. No IP
-- address, email or order number. Rows are deleted once they are too old to count.
-- Only the service-role key (the server) can use the table or the function.

create table if not exists public.order_lookup_events (
  id bigint generated always as identity primary key,
  visitor_hash text not null check (visitor_hash ~ '^[0-9a-f]{64}$'),
  email_hash text not null check (email_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

create index if not exists order_lookup_events_visitor_idx on public.order_lookup_events (visitor_hash, created_at);
create index if not exists order_lookup_events_email_idx on public.order_lookup_events (email_hash, created_at);
create index if not exists order_lookup_events_created_idx on public.order_lookup_events (created_at);

-- No policies on purpose: with RLS on, the anon and authenticated roles see nothing.
alter table public.order_lookup_events enable row level security;
revoke all on table public.order_lookup_events from public, anon, authenticated;
grant select, insert, delete on table public.order_lookup_events to service_role;

-- Checks both limits and counts the lookup in one step. True when it is allowed. Refused lookups
-- are not counted.
create or replace function public.order_lookup_hit(
  p_visitor_hash text,
  p_email_hash text,
  p_visitor_limit integer,
  p_email_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_now timestamptz;
  v_window_start timestamptz;
begin
  -- One check at a time, so lookups sent together cannot slip past a limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('order_lookup_limit'));

  v_now := pg_catalog.clock_timestamp();
  v_window_start := v_now - pg_catalog.make_interval(secs => p_window_seconds);

  delete from public.order_lookup_events where created_at < v_window_start;

  if (select count(*) from public.order_lookup_events where visitor_hash = p_visitor_hash) >= p_visitor_limit
    or (select count(*) from public.order_lookup_events where email_hash = p_email_hash) >= p_email_limit then
    return false;
  end if;

  insert into public.order_lookup_events (visitor_hash, email_hash, created_at) values (p_visitor_hash, p_email_hash, v_now);
  return true;
end;
$$;

revoke all on function public.order_lookup_hit(text, text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.order_lookup_hit(text, text, integer, integer, integer) to service_role;
