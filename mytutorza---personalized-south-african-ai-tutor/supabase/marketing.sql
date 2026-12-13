-- ---------------------------------------------------------------------------
-- MyTutorZA marketing / CRM / Firmament-law schema
--
-- Additive only: nothing here is read by the tutoring, study, roadmap or exam
-- features. Run this once in the Supabase SQL editor.
-- ---------------------------------------------------------------------------

create extension if not exists pgcrypto;

-- Lead pipeline (scouted prospects + landing-page captures) ------------------
create table if not exists public.marketing_leads (
  id uuid primary key default gen_random_uuid(),
  email text,
  name text,
  role text default 'unknown',          -- student | parent | teacher | other | unknown
  country text,
  source text,                          -- landing | tiktok | facebook | apify:<actor> | referral
  handle text,                          -- social handle when scouted
  profile_url text,
  intent_score integer check (intent_score is null or (intent_score >= 0 and intent_score <= 100)),
  intent_label text,                    -- cold | warm | optimistic | hot
  stage text not null default 'new',    -- new | contacted | qualified | checkout | won | lost
  consent boolean not null default false,
  tags text[] not null default '{}',
  notes text,
  last_touch_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists marketing_leads_email_key
  on public.marketing_leads (email) where email is not null;
create unique index if not exists marketing_leads_profile_url_key
  on public.marketing_leads (profile_url) where profile_url is not null;
create index if not exists marketing_leads_stage_idx on public.marketing_leads (stage);
create index if not exists marketing_leads_intent_idx on public.marketing_leads (intent_score desc nulls last);
create index if not exists marketing_leads_created_idx on public.marketing_leads (created_at desc);

-- Content calendar ----------------------------------------------------------
create table if not exists public.marketing_content (
  id uuid primary key default gen_random_uuid(),
  platform text not null,               -- tiktok | instagram | facebook | x | youtube | email
  kind text not null default 'post',    -- post | reel | story | email | ad
  hook text,
  caption text,
  hashtags text[] not null default '{}',
  cta text,
  media_note text,
  scheduled_for timestamptz,
  status text not null default 'draft', -- draft | approved | ready | scheduled | published | blocked | failed
  external_id text,
  external_url text,
  instruction_version integer,          -- which Firmament law version produced this
  violations jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);

create index if not exists marketing_content_sched_idx on public.marketing_content (scheduled_for);
create index if not exists marketing_content_status_idx on public.marketing_content (status);

-- Daily funnel metrics (optional manual/imported rollups) -------------------
create table if not exists public.marketing_metrics_daily (
  day date primary key,
  visits integer not null default 0,
  signups integer not null default 0,
  trials integer not null default 0,
  paid integer not null default 0,
  mrr_cents integer not null default 0,
  spend_cents integer not null default 0,
  source jsonb not null default '{}'::jsonb
);

-- Firmament law: versioned, time-boxed instructions the AI must obey --------
create table if not exists public.firmament_instructions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  scope text not null default 'marketing',  -- marketing | content | scout | all
  body text not null,
  guardrails jsonb not null default '{}'::jsonb,
  version integer not null default 1,
  active boolean not null default true,
  effective_from timestamptz not null default now(),
  effective_to timestamptz,
  created_by text,
  created_at timestamptz not null default now()
);

create index if not exists firmament_instructions_active_idx
  on public.firmament_instructions (active, effective_from desc);

-- Lock these tables down: only the service role (server) may touch them.
alter table public.marketing_leads enable row level security;
alter table public.marketing_content enable row level security;
alter table public.marketing_metrics_daily enable row level security;
alter table public.firmament_instructions enable row level security;
