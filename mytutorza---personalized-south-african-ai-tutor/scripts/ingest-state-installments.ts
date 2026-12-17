/**
 * Ingest verified 50-state curriculum installments into `state_reference`.
 *
 * Usage:
 *   1. Save each installment as  us_installments/<state>.md
 *      (e.g. us_installments/alabama.md, us_installments/alaska.md, arizona.md)
 *   2. Run:  bun scripts/ingest-state-installments.ts
 *
 * Requires env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, VOYAGE_API_KEY
 * Run supabase/state_reference.sql in Supabase first.
 */
import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';
import { embedTexts } from '../serverEmbeddings';
import { chunkInstallment } from '../serverStateChunks';

const DIR = path.resolve(process.cwd(), 'us_installments');
const url = process.env.SUPABASE_URL || '';
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!fs.existsSync(DIR)) {
  console.error(`Folder not found: ${DIR}`);
  process.exit(1);
}
if (!url || !key) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}
if (!process.env.VOYAGE_API_KEY) {
  console.error('Missing VOYAGE_API_KEY — state_reference uses 1024-dim Voyage embeddings.');
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false } });
const files = fs
  .readdirSync(DIR)
  .filter((f) => /\.md$/i.test(f) && !/^readme\.md$/i.test(f))
  .sort();
console.log(`Found ${files.length} installment files: ${files.join(', ') || '(none)'}`);

if (files.length) {
  const { error: schemaError } = await supabase.from('state_reference').select('id').limit(1);
  if (schemaError) {
    console.error(
      `state_reference is not ready: ${schemaError.message}. Run supabase/state_reference.sql first.`,
    );
    process.exit(1);
  }
}

// Chunking/subject/band labelling lives in serverStateChunks.ts (shared
// with the server admin endpoint) — heading/prefix-driven, not keyword-scan.

for (const file of files) {
  const state = path.basename(file, path.extname(file)).replace(/[-_]/g, ' ').trim();
  const text = fs.readFileSync(path.join(DIR, file), 'utf8');
  const chunks = chunkInstallment(text);
  if (!chunks.length) { console.log(`SKIP ${file}: no chunks`); continue; }
  // Pace + retry for Voyage free-tier rate limits (3 RPM / 10K TPM without a
  // payment method): space calls ~21s apart and retry 429s with backoff.
  await new Promise((r) => setTimeout(r, 21000));
  let embeddings = await embedTexts(chunks.map((c) => c.content));
  for (let attempt = 1; !embeddings && attempt <= 3; attempt++) {
    console.log(`RETRY ${file} attempt ${attempt} (rate-limited) — waiting 65s...`);
    await new Promise((r) => setTimeout(r, 65000));
    embeddings = await embedTexts(chunks.map((c) => c.content));
  }
  if (!embeddings) { console.error(`FAIL ${file}: embeddings failed`); continue; }

  // Replace existing rows for this state (re-ingest safety).
  const { error: delError } = await supabase.from('state_reference').delete().eq('state', state);
  if (delError) console.warn(`Delete failed for ${state}:`, delError.message);

  const rows = chunks.map((chunk, i) => ({
    state,
    subject: chunk.subject,
    grade_band: chunk.gradeBand,
    title: `${state} ${chunk.gradeBand} ${chunk.subject} — chunk ${i + 1}`,
    content: chunk.content,
    embedding: embeddings[i],
    verified_at: new Date().toISOString(),
  }));

  for (let i = 0; i < rows.length; i += 50) {
    const { error } = await supabase.from('state_reference').insert(rows.slice(i, i + 50));
    if (error) console.error(`Insert failed for ${state}:`, error.message);
  }
  console.log(`OK ${state}: ${rows.length} chunks`);
}
console.log('Done');
