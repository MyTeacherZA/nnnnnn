-- ============================================================================
-- MyTutorZA — durable Web Push subscriptions (run once in Supabase SQL Editor)
-- ----------------------------------------------------------------------------
-- Replaces the old in-memory subscription store (lost on every redeploy).
-- Service-role only: anon/authenticated get nothing; the server reads/writes
-- with the service key. If this SQL has not been run yet, the server falls
-- back to its in-memory map automatically.
-- ============================================================================

create table if not exists public.push_subscriptions (
  endpoint     text primary key,
  user_email   text,
  subscription jsonb not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists push_subscriptions_user_email_idx
  on public.push_subscriptions (user_email);

alter table public.push_subscriptions enable row level security;

revoke all on public.push_subscriptions from anon, public;
-- No policies for anon/authenticated: service_role bypasses RLS.
