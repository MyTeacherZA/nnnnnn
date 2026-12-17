-- ============================================================================
-- MyTutorZA — SECURITY HARDENING (run once in Supabase SQL Editor)
-- ----------------------------------------------------------------------------
-- WHY: supabase/schema.sql historically created permissive `anon` policies
-- (USING true) on learner/profile/subscription tables. The anon key ships in
-- the public JS bundle, so ANYONE could read/write/delete all learner rows
-- and subscription records directly via the REST API, bypassing the server.
-- Verified live 2026-12-17: anon reads returned student_profiles rows.
--
-- WHAT THIS DOES
--   1. Drops every permissive anon policy on application tables.
--   2. Revokes all table privileges from `anon` (and PUBLIC).
--   3. Re-creates tight authenticated own-row policies. Rows are owned via
--      student_profiles.user_id = auth.uid() (server now stamps this on
--      profile save) or, for tables whose user_id is the auth uid / profile
--      id, via either match — never another learner's row.
--   4. service_role bypasses RLS, so all server-side API paths keep working.
--
-- IDEMPOTENT: safe to re-run. Run AFTER schema.sql (and re-run schema.sql's
-- table creation is fine — its policy section must NOT be re-applied after
-- this; schema.sql in the repo has been updated to match this file).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. DROP permissive anon policies created by the old schema.sql
-- ----------------------------------------------------------------------------
drop policy if exists "student_profiles anon access"            on public.student_profiles;
drop policy if exists "firmament_profiles anon access"          on public.firmament_profiles;
drop policy if exists "firmament_answers anon access"           on public.firmament_onboarding_answers;
drop policy if exists "spark_notes anon access"                 on public.spark_notes;
drop policy if exists "study_sessions anon access"              on public.study_sessions;
drop policy if exists "tutoring_sessions anon access"           on public.tutoring_sessions;
drop policy if exists "term_tests anon access"                  on public.term_tests;
drop policy if exists "subscriptions anon access"               on public.subscriptions;

-- ----------------------------------------------------------------------------
-- 2. PRIVILEGES: anon/PUBLIC get nothing; authenticated gets policy-gated CRUD
--    on learner-owned tables, read-only on subscriptions/term tests.
-- ----------------------------------------------------------------------------
revoke all on
  public.student_profiles,
  public.firmament_profiles,
  public.firmament_onboarding_answers,
  public.spark_notes,
  public.study_sessions,
  public.tutoring_sessions,
  public.term_tests,
  public.subscriptions
from anon, public;

grant select, insert, update, delete on
  public.student_profiles,
  public.firmament_profiles,
  public.firmament_onboarding_answers,
  public.spark_notes,
  public.study_sessions,
  public.tutoring_sessions
to authenticated;

grant select on public.subscriptions, public.term_tests to authenticated;

-- ----------------------------------------------------------------------------
-- 3. RLS on + tight own-row policies
-- ----------------------------------------------------------------------------
alter table public.student_profiles             enable row level security;
alter table public.firmament_profiles            enable row level security;
alter table public.firmament_onboarding_answers  enable row level security;
alter table public.spark_notes                   enable row level security;
alter table public.study_sessions                enable row level security;
alter table public.tutoring_sessions             enable row level security;
alter table public.term_tests                    enable row level security;
alter table public.subscriptions                 enable row level security;

-- student_profiles: user_id is the Supabase Auth uid (stamped by the server
-- on profile save). Legacy rows with user_id NULL are service-role only.
drop policy if exists "student_profiles own rows" on public.student_profiles;
create policy "student_profiles own rows" on public.student_profiles
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Tables whose user_id references student_profiles.id: ownership is via join.
drop policy if exists "firmament_profiles own rows" on public.firmament_profiles;
create policy "firmament_profiles own rows" on public.firmament_profiles
  for all to authenticated
  using (exists (
    select 1 from public.student_profiles p
    where p.id = firmament_profiles.user_id and p.user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.student_profiles p
    where p.id = firmament_profiles.user_id and p.user_id = auth.uid()
  ));

drop policy if exists "firmament_answers own rows" on public.firmament_onboarding_answers;
create policy "firmament_answers own rows" on public.firmament_onboarding_answers
  for all to authenticated
  using (exists (
    select 1 from public.student_profiles p
    where p.id = firmament_onboarding_answers.user_id and p.user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.student_profiles p
    where p.id = firmament_onboarding_answers.user_id and p.user_id = auth.uid()
  ));

-- Tables whose user_id may be the auth uid OR the student_profiles.id
-- (historical writers differ): allow either, never another learner's row.
drop policy if exists "spark_notes own rows" on public.spark_notes;
create policy "spark_notes own rows" on public.spark_notes
  for all to authenticated
  using (
    auth.uid() = user_id
    or user_id in (select id from public.student_profiles where user_id = auth.uid())
  )
  with check (
    auth.uid() = user_id
    or user_id in (select id from public.student_profiles where user_id = auth.uid())
  );

drop policy if exists "study_sessions own rows" on public.study_sessions;
create policy "study_sessions own rows" on public.study_sessions
  for all to authenticated
  using (
    auth.uid() = user_id
    or user_id in (select id from public.student_profiles where user_id = auth.uid())
  )
  with check (
    auth.uid() = user_id
    or user_id in (select id from public.student_profiles where user_id = auth.uid())
  );

drop policy if exists "tutoring_sessions own rows" on public.tutoring_sessions;
create policy "tutoring_sessions own rows" on public.tutoring_sessions
  for all to authenticated
  using (
    auth.uid() = user_id
    or user_id in (select id from public.student_profiles where user_id = auth.uid())
  )
  with check (
    auth.uid() = user_id
    or user_id in (select id from public.student_profiles where user_id = auth.uid())
  );

drop policy if exists "subscriptions own rows" on public.subscriptions;
create policy "subscriptions own rows" on public.subscriptions
  for select to authenticated
  using (
    auth.uid() = user_id
    or user_id in (select id from public.student_profiles where user_id = auth.uid())
  );

drop policy if exists "term_tests authenticated read" on public.term_tests;
create policy "term_tests authenticated read" on public.term_tests
  for select to authenticated using (true);

-- ----------------------------------------------------------------------------
-- 4. Optional tables (present only if their feature SQL has been run):
--    enable RLS + revoke anon so nothing is reachable without a session.
-- ----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'subject_notes', 'tutoring_sources', 'document_chunks', 'document_progress',
    'session_views', 'question_memory', 'ai_usage', 'referral_codes',
    'referral_uses', 'referral_grants', 'marketing_leads', 'marketing_content',
    'marketing_metrics_daily', 'firmament_instructions', 'state_reference'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I enable row level security', t);
      execute format('revoke all on public.%I from anon, public', t);
    end if;
  end loop;
end $$;

-- subject_notes: generated study content, read by signed-in learners,
-- written only by the server (service role).
do $$
begin
  if to_regclass('public.subject_notes') is not null then
    execute 'drop policy if exists "subject_notes authenticated read" on public.subject_notes';
    execute 'create policy "subject_notes authenticated read" on public.subject_notes
               for select to authenticated using (true)';
    execute 'grant select on public.subject_notes to authenticated';
  end if;
end $$;

-- ============================================================================
-- VERIFY afterwards (expect 0 permissive anon policies / grants):
--   select polname, polroles::regrole[] from pg_policy
--   where polrelid = 'public.student_profiles'::regclass;
--   select has_table_privilege('anon', 'public.student_profiles', 'SELECT');
-- ============================================================================
