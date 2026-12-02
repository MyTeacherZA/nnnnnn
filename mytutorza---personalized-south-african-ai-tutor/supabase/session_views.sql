-- ============================================================================
-- MyTutorZA — Session URLs + Watch History (idempotent)
-- ============================================================================
-- One row per (learner, session). Opening a session upserts viewed_at, so the
-- history behaves like TikTok: most-recently-viewed sessions first.
-- Stores a snapshot of the session metadata so no joins are needed at read time.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.session_views (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  session_id UUID NOT NULL,
  session_type TEXT NOT NULL DEFAULT 'tutoring',
  title TEXT,
  topic TEXT,
  subject TEXT,
  grade TEXT,
  viewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, session_id, session_type)
);

CREATE INDEX IF NOT EXISTS session_views_user_recent_idx
  ON public.session_views (user_id, viewed_at DESC);

ALTER TABLE public.session_views ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own session views" ON public.session_views;
CREATE POLICY "Users can manage own session views"
  ON public.session_views
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Service role manages session views" ON public.session_views;
CREATE POLICY "Service role manages session views"
  ON public.session_views
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Public account URL: expose only non-sensitive fields.
-- Uses the existing referral_code as a shareable handle where available.
CREATE OR REPLACE FUNCTION public.public_profile_by_id(p_profile_id UUID)
RETURNS TABLE (id UUID, display_name TEXT, referral_code TEXT, country TEXT)
LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    sp.id,
    sp.full_name AS display_name,
    sp.referral_code,
    sp.country
  FROM public.student_profiles sp
  WHERE sp.id = p_profile_id
  LIMIT 1;
$$;
