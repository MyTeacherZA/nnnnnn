-- ============================================================================
-- MyTutorZA — Marketing funnel: track links + comments inbox
-- Run once in the Supabase SQL Editor (idempotent).
-- ----------------------------------------------------------------------------
-- marketing_track_links: shareable /r/<slug> URLs per platform+campaign.
--   clicks counted by the public redirect; conversions counted when a
--   landing capture posts ref=<slug> to POST /api/marketing/leads/capture.
-- marketing_comments: comments fetched from OUR Facebook Page / Instagram
--   media, with AI-drafted replies approved and sent from /ops.
-- Service-role only (RLS on, no anon/authenticated policies).
-- ============================================================================

create table if not exists public.marketing_track_links (
  slug         text primary key,
  platform     text not null default 'facebook',
  campaign     text not null default 'launch',
  content_id   uuid,
  destination  text not null default '/',
  clicks       integer not null default 0,
  conversions  integer not null default 0,
  last_click_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists marketing_track_links_platform_idx
  on public.marketing_track_links (platform);
create index if not exists marketing_track_links_created_idx
  on public.marketing_track_links (created_at desc);

create table if not exists public.marketing_comments (
  id               uuid primary key default gen_random_uuid(),
  platform         text not null,            -- facebook | instagram | tiktok | twitter
  external_id      text not null,            -- platform comment id
  post_external_id text,                     -- platform post/media id
  author_name      text,
  author_handle    text,
  text             text not null default '',
  posted_at        timestamptz,
  status           text not null default 'new',  -- new | drafted | sent | dismissed | failed
  reply_text       text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint marketing_comments_platform_external_unique unique (platform, external_id)
);

create index if not exists marketing_comments_status_idx
  on public.marketing_comments (status);
create index if not exists marketing_comments_posted_idx
  on public.marketing_comments (posted_at desc);

alter table public.marketing_track_links enable row level security;
alter table public.marketing_comments    enable row level security;

revoke all on public.marketing_track_links, public.marketing_comments from anon, public;
-- No policies for anon/authenticated: the server uses the service role.
