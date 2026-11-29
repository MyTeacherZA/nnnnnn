-- ============================================================================
-- MyTutorZA — Vector RAG migration (idempotent)
-- ============================================================================
-- Enables semantic search over uploaded documents using pgvector + Voyage AI
-- embeddings (default: voyage-3, 1024 dims). Safe to re-run.
--
-- Apply in Supabase SQL Editor AFTER tutoring_persistence.sql.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS public.document_chunks (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  document_id UUID,
  document_name TEXT,
  subject TEXT,
  grade TEXT,
  chunk_index INTEGER NOT NULL DEFAULT 0,
  content TEXT NOT NULL,
  embedding vector(1024),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS document_chunks_user_subject_idx
  ON public.document_chunks (user_id, subject);

-- ivfflat index for cosine similarity (tune lists for data size)
CREATE INDEX IF NOT EXISTS document_chunks_embedding_idx
  ON public.document_chunks USING ivfflat (embedding vector_cosine_ops)
  WITH (lists = 100);

ALTER TABLE public.document_chunks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own document chunks" ON public.document_chunks;
CREATE POLICY "Users can read own document chunks"
  ON public.document_chunks FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Service role manages document chunks" ON public.document_chunks;
CREATE POLICY "Service role manages document chunks"
  ON public.document_chunks
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- RPC: cosine-similarity search scoped to a user (and optionally a subject)
CREATE OR REPLACE FUNCTION public.match_document_chunks(
  query_embedding vector(1024),
  match_count INTEGER,
  p_user_id UUID,
  p_subject TEXT DEFAULT NULL
)
RETURNS TABLE (
  id BIGINT,
  document_name TEXT,
  content TEXT,
  similarity DOUBLE PRECISION
)
LANGUAGE sql STABLE
AS $$
  SELECT
    dc.id,
    dc.document_name,
    dc.content,
    1 - (dc.embedding <=> query_embedding) AS similarity
  FROM public.document_chunks dc
  WHERE dc.user_id = p_user_id
    AND (p_subject IS NULL OR dc.subject = p_subject)
    AND dc.embedding IS NOT NULL
  ORDER BY dc.embedding <=> query_embedding
  LIMIT GREATEST(1, LEAST(match_count, 20));
$$;
