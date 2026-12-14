-- ---------------------------------------------------------------------------
-- Promo guard: a learner may use the Plan A $19.99 promo only once.
-- Run once in the Supabase SQL editor.
-- ---------------------------------------------------------------------------

alter table public.student_profiles
  add column if not exists promo_used_at timestamptz,
  add column if not exists promo_plan text;

create index if not exists student_profiles_promo_used_idx
  on public.student_profiles (promo_used_at)
  where promo_used_at is not null;
