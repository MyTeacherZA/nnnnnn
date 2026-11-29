-- ============================================================================
-- MyTutorZA — per-section progress for document-grounded teaching (idempotent)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.document_progress (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES public.student_profiles(id) ON DELETE CASCADE,
  document_id UUID,
  section_title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'not_started', -- not_started | in_progress | completed
  score INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_studied_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, document_id, section_title)
);

CREATE INDEX IF NOT EXISTS document_progress_user_doc_idx
  ON public.document_progress (user_id, document_id);

ALTER TABLE public.document_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own document progress" ON public.document_progress;
CREATE POLICY "Users can manage own document progress"
  ON public.document_progress
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Service role manages document progress" ON public.document_progress;
CREATE POLICY "Service role manages document progress"
  ON public.document_progress
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
