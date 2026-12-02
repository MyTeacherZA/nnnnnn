-- ============================================================================
-- MyTutorZA — Verified State Curriculum Reference Library (idempotent)
-- ============================================================================
-- Stores the full, verified 50-state installments as searchable reference.
-- NOT injected into every prompt — retrieved on demand when a question needs
-- state-specific depth. The compact state card lives in serverUsStateProfiles.ts.
-- Needs pgvector (run vector_rag.sql first).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS public.state_reference (
  id BIGSERIAL PRIMARY KEY,
  state TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT 'general',
  grade_band TEXT NOT NULL DEFAULT 'K-12',
  title TEXT,
  content TEXT NOT NULL,
  embedding vector(1024),
  source_url TEXT,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS state_reference_state_idx
  ON public.state_reference (state, subject, grade_band);

CREATE INDEX IF NOT EXISTS state_reference_embedding_idx
  ON public.state_reference USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);

ALTER TABLE public.state_reference ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can read state reference" ON public.state_reference;
CREATE POLICY "Authenticated users can read state reference"
  ON public.state_reference FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Service role manages state reference" ON public.state_reference;
CREATE POLICY "Service role manages state reference"
  ON public.state_reference
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.match_state_reference(
  query_embedding vector(1024),
  match_count INTEGER,
  p_state TEXT,
  p_subject TEXT DEFAULT NULL,
  p_grade_band TEXT DEFAULT NULL
)
RETURNS TABLE (
  id BIGINT,
  title TEXT,
  content TEXT,
  similarity DOUBLE PRECISION
)
LANGUAGE sql STABLE
AS $$
  SELECT
    sr.id,
    sr.title,
    sr.content,
    1 - (sr.embedding <=> query_embedding) AS similarity
  FROM public.state_reference sr
  WHERE sr.state = p_state
    AND sr.embedding IS NOT NULL
    AND (p_subject IS NULL OR sr.subject = p_subject)
    AND (p_grade_band IS NULL OR sr.grade_band = p_grade_band)
  ORDER BY sr.embedding <=> query_embedding
  LIMIT GREATEST(1, LEAST(match_count, 10));
$$;
