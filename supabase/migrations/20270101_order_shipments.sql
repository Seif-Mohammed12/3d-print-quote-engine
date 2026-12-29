-- Bosta bookings made from the admin. Run once in the Supabase SQL Editor, before booking goes
-- live: without it the order page says what is missing and everything else works. Safe to re-run.
--
-- One row per order, which is what stops an order being booked twice. Customers can read their own
-- row in `orders`, so this is a table of its own: only the service-role key (the server) can use it.
-- The bosta_* and problem_* columns are for the tracking updates Bosta will send later.

create table if not exists public.order_shipments (
  order_id uuid primary key references public.orders(id) on delete cascade,
  -- booking: sent, no answer yet. unsure: the answer never came. failed: Bosta said no.
  -- cleared: the studio cancelled it in Bosta, so the order can be booked again.
  state text not null check (state in ('booking', 'unsure', 'booked', 'failed', 'cleared')),
  attempt integer not null default 1 check (attempt >= 1),
  -- Our own reference on the booking: the order number, with -2, -3 and so on for later bookings.
  reference text not null unique,
  tracking_number text unique,
  bosta_id text,
  parcel_size text not null check (parcel_size in ('SMALL', 'MEDIUM', 'LARGE')),
  district_id text not null,
  district_name text not null,
  last_error text,
  booked_by uuid references auth.users(id) on delete set null,
  booked_at timestamptz,
  bosta_state integer,
  bosta_state_at timestamptz,
  problem_code integer,
  problem_reason text,
  attempts_made integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint order_shipments_tracking_check check (state <> 'booked' or tracking_number is not null)
);

-- No policies on purpose: with RLS on, the anon and authenticated roles see nothing.
alter table public.order_shipments enable row level security;
revoke all on table public.order_shipments from public, anon, authenticated;
grant select, insert, update, delete on table public.order_shipments to service_role;
