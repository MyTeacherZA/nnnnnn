-- ---------------------------------------------------------------------------
-- Onboarding roles (parent vs student) — additive, safe to re-run.
-- Run once in the Supabase SQL editor before deploying the onboarding update.
-- ---------------------------------------------------------------------------

alter table public.student_profiles
  add column if not exists account_role text,
  add column if not exists child_name text,
  add column if not exists guardian_email text;

-- Optional guard: only the two roles we support.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'student_profiles_account_role_check'
  ) then
    alter table public.student_profiles
      add constraint student_profiles_account_role_check
      check (account_role is null or account_role in ('parent', 'student'));
  end if;
end $$;
