/**
 * Shared installment chunker for state_reference ingestion.
 *
 * Replaces first-keyword-wins inference (which labelled almost every large
 * mixed-subject chunk "math") with heading/prefix-driven chunking:
 *  - grade band from the current ## heading (Elementary K-5 / Middle 6-8 /
 *    High School 9-12; framework/assessment/consolidated sections -> K-12)
 *  - subject from the paragraph/bullet prefix ("ELA:", "Math:", "Science:",
 *    "Social studies:", ...) or the current ### heading, else inherited
 *    within the band section, else "general"
 *  - consecutive paragraphs with the same (subject, band) are packed up to
 *    maxChars so embeddings stay subject-pure and filters stay honest.
 *
 * Used identically by scripts/ingest-state-installments.ts (local CLI) and
 * POST /api/admin/ingest-state-reference (server.ts) so both writers store
 * the same vocabulary: subject ∈ {math, science, social studies, english,
 * general}, grade_band ∈ {K-5, 6-8, 9-12, K-12}.
 */

export interface StateChunk {
  content: string;
  subject: string;
  gradeBand: string;
}

const SUBJECT_PREFIX =
  /^\s*(?:[-*]\s*)?(ela|english|reading(?:\s|,|and|writing)|rwc|elar|math(?:ematics)?|science|social studies|social science|history(?:\s+and\s+social\s+science)?|history\/social|hgss|civics?|geography|economics)\b/i;

function subjectFromText(text: string): string | null {
  const t = text.toLowerCase();
  if (/\b(math|mathematics|algebra|geometry)\b/.test(t)) return 'math';
  if (/\b(science|ngss|steam|ste)\b/.test(t)) return 'science';
  if (/\b(social studies|social science|history|civics|geography|economics|hgss)\b/.test(t)) return 'social studies';
  if (/\b(ela|english|language arts|reading|writing|rwc|elar|literacy)\b/.test(t)) return 'english';
  return null;
}

function bandFromHeading(heading: string): string {
  const h = heading.toLowerCase();
  if (/elementary|grades?\s*k|k\s*-\s*5/.test(h)) return 'K-5';
  if (/middle/.test(h)) return '6-8';
  if (/high school/.test(h)) return '9-12';
  return 'K-12';
}

export function chunkInstallment(text: string, maxChars = 1400): StateChunk[] {
  const chunks: StateChunk[] = [];
  let band = 'K-12';
  let headingSubject: string | null = null;
  let lastSubject: string | null = null;

  const push = (content: string, subject: string, b: string) => {
    const clean = content.trim();
    if (clean.length > 40) chunks.push({ content: clean, subject, gradeBand: b });
  };

  // Split into heading sections, then pack paragraphs within each section
  // by (subject, band) so a chunk never mixes subjects.
  const sections = String(text || '').split(/\n(?=#{1,4}\s)/);
  for (const section of sections) {
    const lines = section.split('\n');
    const headingLine = lines.find((l) => /^#{1,4}\s/.test(l)) || '';
    const headingText = headingLine.replace(/^#{1,4}\s*/, '').trim();
    const isBandHeading = /^(elementary|middle|high school)/i.test(headingText);
    if (isBandHeading) {
      band = bandFromHeading(headingText);
      headingSubject = null;
      lastSubject = null;
    } else if (headingText) {
      // Framework/assessment/consolidated/band-subject headings: keep band
      // unless the heading itself names a band.
      const hb = bandFromHeading(headingText);
      band = hb;
      headingSubject = subjectFromText(headingText);
      if (!isBandHeading) lastSubject = headingSubject;
    }

    const body = lines
      .filter((l) => !/^#{1,4}\s/.test(l))
      .join('\n')
      .trim();
    if (!body) continue;

    // Paragraph units: blank-line blocks, with bullet lines that carry a
    // subject prefix split out as their own units.
    const blocks = body.split(/\n\s*\n/).flatMap((block) => {
      const ls = block.split('\n');
      const units: string[] = [];
      let cur = '';
      const flush = () => {
        if (cur.trim()) units.push(cur.trim());
        cur = '';
      };
      for (const line of ls) {
        // Subject-prefixed lines (bullets or plain "Math: ..." lines with no
        // blank line between subjects) start a new unit.
        if (SUBJECT_PREFIX.test(line) && cur.trim()) flush();
        cur += (cur ? '\n' : '') + line;
      }
      flush();
      return units;
    });

    let acc = '';
    let accSubject: string | null = null;
    const flushAcc = () => {
      if (acc.trim()) push(acc, accSubject || 'general', band);
      acc = '';
      accSubject = null;
    };
    for (const unit of blocks) {
      const prefixSubject = SUBJECT_PREFIX.test(unit)
        ? subjectFromText(unit.replace(/^\s*[-*]\s*/, '').slice(0, 48))
        : null;
      const subject = prefixSubject || headingSubject || lastSubject || 'general';
      if (accSubject && subject !== accSubject) flushAcc();
      if (acc && acc.length + unit.length + 2 > maxChars) flushAcc();
      acc = acc ? `${acc}\n\n${unit}` : unit;
      accSubject = subject;
      lastSubject = subject;
    }
    flushAcc();
  }

  return chunks;
}
