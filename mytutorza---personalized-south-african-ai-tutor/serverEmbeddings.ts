/**
 * Voyage AI embeddings — used for semantic RAG over uploaded documents.
 *
 * Env:
 *   VOYAGE_API_KEY  (required)
 *   VOYAGE_MODEL    (default: voyage-3, 1024 dims)
 */
const VOYAGE_API_KEY = process.env.VOYAGE_API_KEY || '';
const VOYAGE_MODEL = process.env.VOYAGE_MODEL || 'voyage-3';
const VOYAGE_URL = 'https://api.voyageai.com/v1/embeddings';
const BATCH_SIZE = 64;

export function voyageConfigured(): boolean {
  return Boolean(VOYAGE_API_KEY);
}

export function voyageModel(): string {
  return VOYAGE_MODEL;
}

export function voyageDims(): number {
  // voyage-3 / voyage-3-large / voyage-code-3 = 1024; voyage-3-lite = 512
  if (/lite/i.test(VOYAGE_MODEL)) return 512;
  return 1024;
}

export async function embedTexts(texts: string[]): Promise<number[][] | null> {
  if (!VOYAGE_API_KEY || !Array.isArray(texts) || texts.length === 0) return null;
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE).map((t) => String(t || '').slice(0, 8000));
    try {
      const res = await fetch(VOYAGE_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${VOYAGE_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ input: batch, model: VOYAGE_MODEL }),
      });
      if (!res.ok) {
        console.warn('Voyage embed error:', res.status, (await res.text()).slice(0, 200));
        return null;
      }
      const data: any = await res.json();
      const arr = Array.isArray(data?.data) ? data.data : [];
      for (const row of arr) {
        if (Array.isArray(row?.embedding)) out.push(row.embedding);
        else return null;
      }
    } catch (err: any) {
      console.warn('Voyage embed failed:', err?.message || err);
      return null;
    }
  }
  return out.length === texts.length ? out : null;
}

export async function embedOne(text: string): Promise<number[] | null> {
  const r = await embedTexts([text]);
  return r && r[0] ? r[0] : null;
}
