-- ============================================================================
-- MyTutorZA — Semantic Question Memory (idempotent)
-- ============================================================================
-- Persistent, region-scoped Q&A memory that makes the tutor smarter over time.
--   * Personal rows  (user_id set)  -> the learner's own prior explanations
--   * Regional rows  (user_id NULL) -> shared knowledge for a US state / UK nation
-- No TTL: this is long-term memory, unlike the Upstash reply cache.
-- Apply AFTER vector_rag.sql (needs the pgvector extension).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS public.question_memory (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  email TEXT,
  country TEXT NOT NULL DEFAULT 'US',
  state TEXT,
  nation TEXT,
  subject TEXT,
  grade TEXT,
  topic TEXT,
  question TEXT NOT NULL,
  question_hash TEXT NOT NULL,
  answer TEXT NOT NULL,
  embedding vector(1024),
  agent TEXT NOT NULL DEFAULT 'tutoring',
  firmament_signature TEXT,
  use_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Personal dedupe: one row per learner per question.
CREATE UNIQUE INDEX IF NOT EXISTS question_memory_personal_unique
  ON public.question_memory (user_id, question_hash)
  WHERE user_id IS NOT NULL;

-- Regional dedupe: one row per region/subject/grade/question.
CREATE UNIQUE INDEX IF NOT EXISTS question_memory_regional_unique
  ON public.question_memory (country, COALESCE(state, ''), COALESCE(nation, ''), subject, grade, question_hash)
  WHERE user_id IS NULL;

CREATE INDEX IF NOT EXISTS question_memory_region_idx
  ON public.question_memory (country, state, nation, subject, grade);

CREATE INDEX IF NOT EXISTS question_memory_embedding_idx
  ON public.question_memory USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);

ALTER TABLE public.question_memory ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own and regional question memory" ON public.question_memory;
CREATE POLICY "Users can read own and regional question memory"
  ON public.question_memory FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR user_id IS NULL);

DROP POLICY IF EXISTS "Service role manages question memory" ON public.question_memory;
CREATE POLICY "Service role manages question memory"
  ON public.question_memory
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Hybrid recall: semantic similarity, with the learner's own rows boosted.
CREATE OR REPLACE FUNCTION public.match_question_memory(
  query_embedding vector(1024),
  match_count INTEGER,
  p_user_id UUID,
  p_country TEXT,
  p_state TEXT,
  p_nation TEXT,
  p_subject TEXT,
  p_grade TEXT
)
RETURNS TABLE (
  id BIGINT,
  question TEXT,
  answer TEXT,
  similarity DOUBLE PRECISION,
  is_personal BOOLEAN,
  use_count INTEGER
)
LANGUAGE sql STABLE
AS $$
  SELECT
    qm.id,
    qm.question,
    qm.answer,
    1 - (qm.embedding <=> query_embedding) AS similarity,
    (qm.user_id = p_user_id) AS is_personal,
    qm.use_count
  FROM public.question_memory qm
  WHERE qm.embedding IS NOT NULL
    AND (
      qm.user_id = p_user_id
      OR (
        qm.user_id IS NULL
        AND qm.country = p_country
        AND COALESCE(qm.state, '') = COALESCE(p_state, '')
        AND COALESCE(qm.nation, '') = COALESCE(p_nation, '')
        AND (p_subject IS NULL OR qm.subject = p_subject)
        AND (p_grade IS NULL OR qm.grade = p_grade)
      )
    )
  ORDER BY
    (CASE WHEN qm.user_id = p_user_id THEN 0.10 ELSE 0 END)
    + (qm.embedding <=> query_embedding) ASC
  LIMIT GREATEST(1, LEAST(match_count, 10));
$$;
