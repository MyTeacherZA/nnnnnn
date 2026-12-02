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

const supabase = createClient(url, key, { auth: { persistSession: false } });
const files = fs.readdirSync(DIR).filter((f) => /\.md$/i.test(f));
console.log(`Found ${files.length} installment files`);

function chunkMarkdown(text: string, maxChars = 1400): string[] {
  const sections = text.split(/\n(?=#{1,4}\s)/);
  const out: string[] = [];
  for (const section of sections) {
    const clean = section.trim();
    if (!clean) continue;
    if (clean.length <= maxChars) { out.push(clean); continue; }
    const paras = clean.split(/\n\s*\n/);
    let acc = '';
    for (const p of paras) {
      if (acc && acc.length + p.length > maxChars) { out.push(acc.trim()); acc = p; }
      else acc = acc ? `${acc}\n\n${p}` : p;
    }
    if (acc.trim()) out.push(acc.trim());
  }
  return out.filter((c) => c.length > 40);
}

function inferSubject(text: string): string {
  const l = text.toLowerCase();
  if (l.includes('mathematics') || l.includes('algebra') || l.includes('geometry')) return 'math';
  if (l.includes('science') || l.includes('ngss') || l.includes('three-dimensional')) return 'science';
  if (l.includes('social studies') || l.includes('civics') || l.includes('history')) return 'social studies';
  if (l.includes('english') || l.includes('language arts') || l.includes('literacy')) return 'english';
  return 'general';
}

function inferBand(text: string): string {
  const l = text.toLowerCase();
  if (l.includes('high school') || l.includes('grades 9') || l.includes('grades 9–12')) return '9-12';
  if (l.includes('middle school') || l.includes('grades 6') || l.includes('grades 6–8')) return '6-8';
  if (l.includes('elementary') || l.includes('grades k') || l.includes('grades k–5')) return 'K-5';
  return 'K-12';
}

for (const file of files) {
  const state = path.basename(file, path.extname(file)).replace(/[-_]/g, ' ').trim();
  const text = fs.readFileSync(path.join(DIR, file), 'utf8');
  const chunks = chunkMarkdown(text);
  if (!chunks.length) { console.log(`SKIP ${file}: no chunks`); continue; }
  const embeddings = await embedTexts(chunks);
  if (!embeddings) { console.error(`FAIL ${file}: embeddings failed`); continue; }

  // Replace existing rows for this state (re-ingest safety).
  const { error: delError } = await supabase.from('state_reference').delete().eq('state', state);
  if (delError) console.warn(`Delete failed for ${state}:`, delError.message);

  const rows = chunks.map((content, i) => ({
    state,
    subject: inferSubject(content),
    grade_band: inferBand(content),
    title: `${state} installment — chunk ${i + 1}`,
    content,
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
