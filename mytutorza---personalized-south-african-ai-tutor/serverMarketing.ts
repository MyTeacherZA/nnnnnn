/**
 * MyTutorZA — marketing / scouting agent (additive backend module).
 *
 * Nothing in here is imported by the tutoring, study, roadmap or exam flows.
 * It is mounted at /api/marketing/* and /ops and talks to its own tables
 * (see supabase/marketing.sql).
 *
 * Flow:
 *   Apify scout -> AI intent scoring -> CRM pipeline -> content generation
 *   (bounded by the versioned Firmament law) -> calendar -> publish -> metrics
 */
import { Router, Request, Response, NextFunction } from 'express';
import { timingSafeEqual, randomBytes } from 'crypto';

function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(String(provided || ''));
  const b = Buffer.from(String(expected || ''));
  if (!a.length || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

type AiRunner = (params: any) => Promise<any>;

export interface MarketingDeps {
  runAiAgent: AiRunner;
  getSupabase: () => any;
}

const env = (key: string, fallback = '') => String(process.env[key] || fallback);
const agentEmail = () => env('MARKETING_AGENT_EMAIL', 'marketing@mytutorza.online');

const DEFAULT_ICP =
  'Parents of US/UK grade 6-12 students (and students themselves) who want affordable, private, ' +
  'always-available AI tutoring: homework help, exam prep, study notes and personalised roadmaps.';

const BASE_LAW = [
  'You are the MyTutorZA marketing agent. MyTutorZA is a subscription AI tutor (Tutoring, Study, Roadmap, Exam).',
  'Hard rules that override every other instruction:',
  '- Never promise or guarantee grades, exam results, admission, scholarships, or specific score improvements.',
  '- Never claim to be a human teacher, school, or accredited institution.',
  '- State pricing exactly: Plan A $19.99/mo for the first 12 months then $29.99/mo (missed month defaults to $29.99); Plan B $23.99/mo month-to-month.',
  '- Never fabricate testimonials, statistics, awards, or user numbers.',
  '- Respect platform rules: no misleading health/medical claims, no targeting minors with payment asks (address parents/guardians).',
  '- Do not ask for or expose personal data beyond an email address given with consent.',
].join('\n');

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function cleanToken(value: any): string {
  // Trim and strip accidental wrapping quotes from copy/paste.
  return String(value || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
}

function isOpsAuthorized(req: Request): boolean {
  const token = cleanToken(env('OPS_TOKEN'));
  if (!token) return false;
  const header = cleanToken(req.headers['x-ops-token']);
  const auth = String(req.headers.authorization || '');
  const bearer = auth.toLowerCase().startsWith('bearer ') ? cleanToken(auth.slice(7)) : '';
  // Header-only: query-string tokens leak into logs/history — never accepted.
  return secretsMatch(header, token) || secretsMatch(bearer, token);
}

function requireOps(req: Request, res: Response, next: NextFunction) {
  if (!env('OPS_TOKEN')) {
    return res.status(503).json({ ok: false, error: 'OPS_TOKEN is not configured on the server.' });
  }
  if (!isOpsAuthorized(req)) return res.status(401).json({ ok: false, error: 'Unauthorized' });
  return next();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function normEmail(value: any): string | null {
  const email = String(value || '').trim().toLowerCase();
  return EMAIL_RE.test(email) ? email : null;
}

function toInt(value: any, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : fallback;
}

function nowIso(): string {
  return new Date().toISOString();
}

function safeJson<T = any>(text: string, fallback: T): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1)) as T;
      } catch {
        /* ignore */
      }
    }
    return fallback;
  }
}

// --- Firmament law ---------------------------------------------------------

export interface Guardrails {
  banned_phrases?: string[];
  required_phrases?: string[];
  max_caption_chars?: number;
}

export interface CompiledLaw {
  text: string;
  version: number;
  guardrails: Guardrails;
  ruleIds: string[];
}

function compileLaw(rows: any[], scope: string): CompiledLaw {
  const now = Date.now();
  const active = (Array.isArray(rows) ? rows : []).filter((row) => {
    if (!row || row.active === false) return false;
    if (row.scope !== 'all' && row.scope !== scope) return false;
    const from = row.effective_from ? Date.parse(row.effective_from) : 0;
    const to = row.effective_to ? Date.parse(row.effective_to) : Number.MAX_SAFE_INTEGER;
    return from <= now && now < to;
  });

  const version = active.reduce((max, row) => Math.max(max, toInt(row.version, 1)), 0);
  const guardrails: Guardrails = {};
  for (const row of active) {
    const g = (row.guardrails || {}) as Guardrails;
    if (Array.isArray(g.banned_phrases)) {
      guardrails.banned_phrases = [...(guardrails.banned_phrases || []), ...g.banned_phrases.map(String)];
    }
    if (Array.isArray(g.required_phrases)) {
      guardrails.required_phrases = [...(guardrails.required_phrases || []), ...g.required_phrases.map(String)];
    }
    if (g.max_caption_chars) {
      const next = toInt(g.max_caption_chars, 0);
      if (next > 0) {
        guardrails.max_caption_chars = guardrails.max_caption_chars
          ? Math.min(guardrails.max_caption_chars, next)
          : next;
      }
    }
  }

  const text = [
    BASE_LAW,
    ...active.map((row) => `RULE SET: ${String(row.name || 'Untitled')} (v${toInt(row.version, 1)})\n${String(row.body || '')}`),
  ].join('\n\n');

  return { text, version, guardrails, ruleIds: active.map((row) => String(row.id)) };
}

async function loadLaw(sb: any, scope: string): Promise<CompiledLaw> {
  if (!sb) return { text: BASE_LAW, version: 0, guardrails: {}, ruleIds: [] };
  const { data, error } = await sb
    .from('firmament_instructions')
    .select('*')
    .eq('active', true)
    .order('effective_from', { ascending: false });
  if (error) throw new Error(`firmament_instructions: ${error.message}`);
  return compileLaw(data || [], scope);
}

function checkBounds(text: string, g: Guardrails): string[] {
  const violations: string[] = [];
  const haystack = String(text || '').toLowerCase();
  for (const phrase of g.banned_phrases || []) {
    const needle = String(phrase || '').trim().toLowerCase();
    if (needle && haystack.includes(needle)) violations.push(`Banned phrase: "${phrase}"`);
  }
  for (const phrase of g.required_phrases || []) {
    const needle = String(phrase || '').trim().toLowerCase();
    if (needle && !haystack.includes(needle)) violations.push(`Missing required phrase: "${phrase}"`);
  }
  if (g.max_caption_chars && String(text || '').length > g.max_caption_chars) {
    violations.push(`Caption is ${String(text || '').length} chars; limit is ${g.max_caption_chars}`);
  }
  return violations;
}

// --- Apify scouting --------------------------------------------------------

function mapApifyItem(item: any, actorId: string) {
  const url =
    item?.url ||
    item?.postUrl ||
    item?.webVideoUrl ||
    item?.tweetUrl ||
    item?.link ||
    item?.profileUrl ||
    item?.facebookUrl ||
    (item?.shortCode ? `https://www.instagram.com/p/${item.shortCode}/` : '') ||
    '';
  const author =
    item?.authorName ||
    item?.ownerUsername ||
    item?.pageName ||
    item?.authorMeta?.name ||
    item?.user?.username ||
    item?.user?.screen_name ||
    item?.user?.name ||
    item?.username ||
    item?.author ||
    '';
  const text =
    item?.text ||
    item?.full_text ||
    item?.caption ||
    item?.message ||
    item?.postText ||
    item?.title ||
    item?.description ||
    '';
  const handle =
    item?.ownerUsername ||
    item?.authorMeta?.name ||
    item?.user?.screen_name ||
    item?.username ||
    item?.handle ||
    (author ? String(author).toLowerCase().replace(/\s+/g, '') : '');
  const engagement = [
    item?.likesCount ?? item?.likes ?? item?.likeCount ?? item?.favorite_count,
    item?.commentsCount ?? item?.comments ?? item?.reply_count,
    item?.sharesCount ?? item?.shares ?? item?.retweet_count ?? item?.playCount ?? item?.videoPlayCount,
  ]
    .filter((v) => v !== undefined && v !== null)
    .join('/');
  const email = normEmail(item?.email || item?.contactEmail || item?.businessEmail);

  return {
    source: actorId.startsWith('apify:') ? actorId : `apify:${actorId}`,
    profile_url: String(url || '').slice(0, 2000) || null,
    handle: String(handle || '').slice(0, 200) || null,
    name: String(author || '').slice(0, 200) || null,
    email,
    text: String(text || '').slice(0, 800),
    engagement,
  };
}

// Per-platform Apify presets. Actor IDs are env-overridable (actors get
// renamed; defaults are the long-standing public scraper actors).
export const PLATFORM_PRESETS: Record<
  string,
  { actorEnv: string; defaultActor: string; buildInput: (q: string, max: number) => any }
> = {
  facebook: {
    actorEnv: 'APIFY_ACTOR_FACEBOOK',
    defaultActor: 'apify/facebook-posts-scraper',
    buildInput: (q, max) => ({ query: q, maxItems: max }),
  },
  tiktok: {
    actorEnv: 'APIFY_ACTOR_TIKTOK',
    defaultActor: 'clockworks/tiktok-scraper',
    buildInput: (q, max) => ({ searchQueries: [q], maxItems: max, resultsPerPage: Math.min(30, max) }),
  },
  instagram: {
    actorEnv: 'APIFY_ACTOR_INSTAGRAM',
    defaultActor: 'apify/instagram-scraper',
    buildInput: (q, max) => ({
      search: q.replace(/^#+/, '') || 'aitutor',
      searchType: 'hashtag',
      maxItems: max,
    }),
  },
  twitter: {
    actorEnv: 'APIFY_ACTOR_TWITTER',
    defaultActor: 'apidojo/twitter-scraper-lite',
    buildInput: (q, max) => ({ searchTerms: [q], maxItems: max, tweetLanguage: 'en' }),
  },
};

function normalizePlatform(raw: string): string {
  const p = String(raw || '').trim().toLowerCase();
  return p === 'x' ? 'twitter' : p;
}

async function runApify(actorIdRaw: string, input: any): Promise<any[]> {
  const token = env('APIFY_API_TOKEN');
  if (!token) throw new Error('APIFY_API_TOKEN not configured');
  const actorId = String(actorIdRaw || env('APIFY_ACTOR_ID', 'apify/facebook-posts-scraper')).replace(/\//g, '~');
  const url = `https://api.apify.com/v2/acts/${encodeURIComponent(actorId)}/run-sync-get-dataset-items?token=${encodeURIComponent(token)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input && typeof input === 'object' ? input : {}),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Apify ${res.status}: ${text.slice(0, 300)}`);
  const json = safeJson<any>(text, []);
  return Array.isArray(json) ? json : Array.isArray(json?.items) ? json.items : [];
}

// --- AI scoring / generation ----------------------------------------------

interface ScoredSignal {
  index: number;
  score: number;
  label: 'cold' | 'warm' | 'optimistic' | 'hot';
  reason: string;
  suggestedReply: string;
}

async function scoreSignals(deps: MarketingDeps, signals: any[], icp = DEFAULT_ICP): Promise<ScoredSignal[]> {
  if (!signals.length) return [];
  const prompt = [
    'Score each scouting signal for likelihood to become a paying MyTutorZA subscriber.',
    'Return STRICT JSON: {"results":[{"index":number,"score":0-100,"label":"cold|warm|optimistic|hot","reason":string,"suggestedReply":string}]}',
    `ICP: ${icp}`,
    'Signals:',
    ...signals.map(
      (s, i) =>
        `#${i} source=${s?.source || 'unknown'} author=${s?.author || s?.name || ''} engagement=${s?.engagement || ''} text=${String(s?.text || '').slice(0, 500)}`,
    ),
  ].join('\n');

  const result = await deps.runAiAgent({
    agent: 'marketing',
    email: agentEmail(),
    messages: [
      { role: 'system', content: 'You are a precise lead-scoring model. Return valid JSON only.' },
      { role: 'user', content: prompt },
    ],
    jsonMode: true,
    temperature: 0.2,
    maxTokens: 1600,
  });
  if (result?.quotaExceeded) throw new Error('AI_QUOTA_EXCEEDED');

  const parsed = safeJson<{ results?: ScoredSignal[] }>(result?.reply || '{}', { results: [] });
  const rows = Array.isArray(parsed.results) ? parsed.results : [];
  return rows
    .filter((row) => Number.isFinite(Number(row?.index)))
    .map((row) => {
      const score = Math.max(0, Math.min(100, toInt(row.score, 0)));
      const label = ['cold', 'warm', 'optimistic', 'hot'].includes(String(row.label))
        ? (String(row.label) as ScoredSignal['label'])
        : score >= 75
          ? 'hot'
          : score >= 50
            ? 'optimistic'
            : score >= 25
              ? 'warm'
              : 'cold';
      return {
        index: toInt(row.index, 0),
        score,
        label,
        reason: String(row.reason || '').slice(0, 500),
        suggestedReply: String(row.suggestedReply || '').slice(0, 500),
      };
    });
}

async function generateContent(
  deps: MarketingDeps,
  opts: { platform: string; kind?: string; topic: string; law: CompiledLaw; extra?: string },
): Promise<any> {
  const prompt = [
    `Create one ${opts.kind || 'post'} for ${opts.platform}.`,
    `Topic / angle: ${opts.topic}`,
    opts.extra ? `Extra direction: ${opts.extra}` : '',
    'Audience: parents of grade 6-12 learners and students in the US/UK.',
    'Return STRICT JSON: {"hook":string,"caption":string,"hashtags":string[],"cta":string,"media_note":string}',
    'The caption must obey every rule in the law above.',
  ]
    .filter(Boolean)
    .join('\n');

  const result = await deps.runAiAgent({
    agent: 'marketing',
    email: agentEmail(),
    messages: [
      { role: 'system', content: opts.law.text },
      { role: 'user', content: prompt },
    ],
    jsonMode: true,
    temperature: 0.7,
    maxTokens: 1200,
  });
  if (result?.quotaExceeded) throw new Error('AI_QUOTA_EXCEEDED');

  const parsed = safeJson<any>(result?.reply || '{}', {});
  const caption = String(parsed.caption || '').trim();
  if (!caption) throw new Error('Model returned no caption');

  const hashtags = Array.isArray(parsed.hashtags)
    ? parsed.hashtags.map((h: any) => String(h).replace(/^#/, '').trim()).filter(Boolean).slice(0, 15)
    : [];

  const fullText = [parsed.hook, caption, parsed.cta, hashtags.map((h: string) => `#${h}`).join(' ')]
    .filter(Boolean)
    .join('\n');
  const violations = checkBounds(fullText, opts.law.guardrails);

  return {
    hook: String(parsed.hook || '').slice(0, 300),
    caption: caption.slice(0, 4000),
    hashtags,
    cta: String(parsed.cta || '').slice(0, 300),
    media_note: String(parsed.media_note || '').slice(0, 500),
    violations,
    instruction_version: opts.law.version,
  };
}

// --- CRM writes ------------------------------------------------------------

async function upsertLead(sb: any, lead: any): Promise<any> {
  const patch: any = {};
  for (const key of ['email', 'name', 'role', 'country', 'source', 'handle', 'profile_url', 'intent_score', 'intent_label', 'stage', 'notes']) {
    if (lead[key] !== undefined && lead[key] !== null && lead[key] !== '') patch[key] = lead[key];
  }
  if (!patch.email && !patch.profile_url) throw new Error('lead needs an email or a profile_url');
  patch.updated_at = nowIso();

  let existing: any = null;
  if (patch.profile_url) {
    const { data } = await sb.from('marketing_leads').select('id').eq('profile_url', patch.profile_url).maybeSingle();
    existing = data || null;
  }
  if (!existing && patch.email) {
    const { data } = await sb.from('marketing_leads').select('id').eq('email', patch.email).maybeSingle();
    existing = data || null;
  }

  if (existing?.id) {
    const { data, error } = await sb.from('marketing_leads').update(patch).eq('id', existing.id).select().maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  }

  const { data, error } = await sb.from('marketing_leads').insert(patch).select().maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

// --- publishing adapters ---------------------------------------------------

async function publishContent(row: any): Promise<{ status: string; detail: string; external_id?: string; external_url?: string }> {
  const platform = String(row?.platform || '').toLowerCase();
  const caption = [row?.hook, row?.caption, row?.cta, (row?.hashtags || []).map((h: string) => `#${h}`).join(' ')]
    .filter(Boolean)
    .join('\n\n');

  let nativeNote = '';

  // Facebook Page feed (works as soon as a page token is configured).
  if (platform === 'facebook' && env('META_PAGE_ID') && env('META_PAGE_ACCESS_TOKEN')) {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(env('META_PAGE_ID'))}/feed`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: caption, access_token: env('META_PAGE_ACCESS_TOKEN') }),
      },
    );
    const json = safeJson<any>(await res.text(), {});
    if (!res.ok) return { status: 'failed', detail: json?.error?.message || `Facebook ${res.status}` };
    return { status: 'published', detail: 'facebook', external_id: String(json?.id || '') };
  }

  // Instagram (Business/Creator account linked to the FB Page): container flow.
  // Needs a publicly reachable image URL (INSTAGRAM_DEFAULT_MEDIA_URL).
  if (platform === 'instagram' && env('INSTAGRAM_USER_ID') && env('META_PAGE_ACCESS_TOKEN')) {
    const mediaUrl = env('INSTAGRAM_DEFAULT_MEDIA_URL');
    if (!mediaUrl) {
      nativeNote = 'Instagram needs a public image URL (INSTAGRAM_DEFAULT_MEDIA_URL) for API publishing. ';
    } else {
      const token = env('META_PAGE_ACCESS_TOKEN');
      const igUser = encodeURIComponent(env('INSTAGRAM_USER_ID'));
      const createRes = await fetch(`https://graph.facebook.com/v21.0/${igUser}/media`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image_url: mediaUrl, caption: caption.slice(0, 2200), access_token: token }),
      });
      const created = safeJson<any>(await createRes.text(), {});
      if (!createRes.ok || !created?.id) {
        return { status: 'failed', detail: created?.error?.message || `Instagram container ${createRes.status}` };
      }
      const pubRes = await fetch(`https://graph.facebook.com/v21.0/${igUser}/media_publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ creation_id: created.id, access_token: token }),
      });
      const published = safeJson<any>(await pubRes.text(), {});
      if (!pubRes.ok) return { status: 'failed', detail: published?.error?.message || `Instagram publish ${pubRes.status}` };
      return { status: 'published', detail: 'instagram', external_id: String(published?.id || created.id) };
    }
  }

  // TikTok Content Posting API (Direct Post): needs an approved TikTok app,
  // a user access token, and a publicly reachable VIDEO file URL.
  if (platform === 'tiktok' && env('TIKTOK_ACCESS_TOKEN')) {
    const videoUrl = env('TIKTOK_VIDEO_URL');
    if (!videoUrl) {
      nativeNote += 'TikTok API posting needs a public video file URL (TIKTOK_VIDEO_URL) + an approved TikTok app. ';
    } else {
      const res = await fetch('https://open.tiktokapis.com/v2/post/publish/video/init/', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env('TIKTOK_ACCESS_TOKEN')}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: JSON.stringify({
          post_info: {
            title: caption.slice(0, 2200),
            privacy_level: env('TIKTOK_PRIVACY', 'PUBLIC_TO_EVERYONE'),
            disable_duet: false,
            disable_comment: false,
            disable_stitch: false,
          },
          source_info: { source: 'PULL_FROM_URL', video_url: videoUrl },
        }),
      });
      const json = safeJson<any>(await res.text(), {});
      if (!res.ok || json?.error?.code !== 'ok') {
        return { status: 'failed', detail: json?.error?.message || `TikTok ${res.status}` };
      }
      return {
        status: 'published',
        detail: 'tiktok (processing)',
        external_id: String(json?.data?.publish_id || ''),
      };
    }
  }

  // X (Twitter): needs an OAuth2 user access token with tweet.write scope
  // (paid Basic tier or higher).
  if ((platform === 'x' || platform === 'twitter') && env('X_USER_ACCESS_TOKEN')) {
    const res = await fetch('https://api.twitter.com/2/tweets', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env('X_USER_ACCESS_TOKEN')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: caption.slice(0, 280) }),
    });
    const json = safeJson<any>(await res.text(), {});
    if (!res.ok) return { status: 'failed', detail: json?.detail || json?.title || `X ${res.status}` };
    const tweetId = String(json?.data?.id || '');
    return {
      status: 'published',
      detail: 'x',
      external_id: tweetId,
      external_url: tweetId ? `https://x.com/i/status/${tweetId}` : undefined,
    };
  }

  // Anything else can be handed to an automation runner (n8n / Make / Zapier).
  const webhook = env('N8N_WEBHOOK_URL') || env('MARKETING_PUBLISH_WEBHOOK');
  if (webhook) {
    const res = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform, caption, content: row }),
    });
    if (!res.ok) return { status: 'failed', detail: `webhook ${res.status}` };
    return { status: 'scheduled', detail: nativeNote + 'handed to automation webhook' };
  }

  // No credentials yet: mark ready-to-post and return the exact copy for manual posting.
  return { status: 'ready', detail: nativeNote + 'No publishing credentials configured — copy is ready for manual/n8n posting.' };
}

// ---------------------------------------------------------------------------
// router
// ---------------------------------------------------------------------------

export function createMarketingRouter(deps: MarketingDeps): Router {
  const router = Router();

  const sb = () => deps.getSupabase();

  // Very small in-memory rate limit for the public capture endpoint.
  const captureHits = new Map<string, number[]>();
  function captureAllowed(ip: string): boolean {
    const now = Date.now();
    const hits = (captureHits.get(ip) || []).filter((t) => now - t < 60_000);
    hits.push(now);
    captureHits.set(ip, hits);
    return hits.length <= 12;
  }

  // ---------------------------------------------------------------- ops check
  // Safe diagnostic: tells you whether OPS_TOKEN is configured (no secret leak).
  router.get('/ops-check', async (_req: Request, res: Response) => {
    const token = cleanToken(env('OPS_TOKEN'));
    return res.json({
      ok: true,
      opsConfigured: Boolean(token),
      tokenLength: token ? token.length : 0,
      tokenPrefix: token ? `${token.slice(0, 4)}...` : null,
      hint: token
        ? 'OPS_TOKEN is set on this server. Paste the exact same value in /ops (no quotes, no spaces).'
        : 'OPS_TOKEN is NOT set on this server. Add it in Render Environment and redeploy.',
    });
  });

  // ---------------------------------------------------------------- capture
  // Public: this is what landing pages / ads call.
  router.post('/leads/capture', async (req: Request, res: Response) => {
    try {
      const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
      if (!captureAllowed(ip)) return res.status(429).json({ ok: false, error: 'Too many requests' });

      // Honeypot: bots fill every field.
      if (String(req.body?.company || '').trim()) return res.json({ ok: true });

      const email = normEmail(req.body?.email);
      if (!email) return res.status(400).json({ ok: false, error: 'A valid email is required.' });

      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'CRM not configured yet.' });

      // Track-link attribution: landing pages may post ref=<track slug>.
      const refSlug = String(req.body?.ref || req.body?.track || '').trim().toLowerCase();
      const refValid = /^[a-z0-9][a-z0-9-]{2,50}$/.test(refSlug);
      const lead = await upsertLead(database, {
        email,
        name: String(req.body?.name || '').slice(0, 200) || null,
        role: ['student', 'parent', 'teacher', 'other'].includes(String(req.body?.role))
          ? String(req.body.role)
          : 'other',
        country: String(req.body?.country || '').slice(0, 8).toUpperCase() || null,
        source: String(req.body?.source || (refValid ? `landing:${refSlug}` : 'landing')).slice(0, 80),
        stage: 'new',
        consent: req.body?.consent !== false,
        notes: String(req.body?.note || '').slice(0, 1000) || null,
      });

      if (refValid) {
        try {
          const { data: link } = await database
            .from('marketing_track_links')
            .select('conversions')
            .eq('slug', refSlug)
            .maybeSingle();
          if (link) {
            await database
              .from('marketing_track_links')
              .update({ conversions: toInt(link.conversions, 0) + 1, updated_at: nowIso() })
              .eq('slug', refSlug);
          }
        } catch {
          // Attribution is best-effort; capture must never fail because of it.
        }
      }

      return res.json({ ok: true, id: lead?.id || null });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  // --------------------------------------------------------------- leads CRUD
  router.get('/leads', requireOps, async (req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });
      const limit = Math.min(500, Math.max(1, toInt(req.query.limit, 100)));
      let query = database.from('marketing_leads').select('*').order('created_at', { ascending: false }).limit(limit);
      if (req.query.stage) query = query.eq('stage', String(req.query.stage));
      if (req.query.label) query = query.eq('intent_label', String(req.query.label));
      if (req.query.q) {
        const q = String(req.query.q).replace(/[%,]/g, '');
        query = query.or(`email.ilike.%${q}%,name.ilike.%${q}%,handle.ilike.%${q}%`);
      }
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return res.json({ ok: true, leads: data || [] });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  router.patch('/leads/:id', requireOps, async (req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });
      const patch: any = { updated_at: nowIso() };
      const stages = ['new', 'contacted', 'qualified', 'checkout', 'won', 'lost'];
      if (req.body?.stage && stages.includes(String(req.body.stage))) patch.stage = String(req.body.stage);
      if (req.body?.notes !== undefined) patch.notes = String(req.body.notes).slice(0, 4000);
      if (req.body?.role) patch.role = String(req.body.role).slice(0, 20);
      if (req.body?.tags && Array.isArray(req.body.tags)) patch.tags = req.body.tags.map(String).slice(0, 20);
      if (req.body?.touch) patch.last_touch_at = nowIso();
      const { data, error } = await database
        .from('marketing_leads')
        .update(patch)
        .eq('id', String(req.params.id))
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      return res.json({ ok: true, lead: data });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  // --------------------------------------------------------------- scoring
  router.post('/leads/:id/score', requireOps, async (req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });
      const { data: lead, error } = await database
        .from('marketing_leads')
        .select('*')
        .eq('id', String(req.params.id))
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!lead) return res.status(404).json({ ok: false, error: 'Lead not found' });

      const scored = await scoreSignals(deps, [
        {
          source: lead.source,
          author: lead.handle || lead.name,
          engagement: '',
          text: [lead.notes, lead.role, lead.country].filter(Boolean).join(' | '),
        },
      ]);
      const top = scored[0];
      if (top) {
        await database
          .from('marketing_leads')
          .update({ intent_score: top.score, intent_label: top.label, updated_at: nowIso() })
          .eq('id', lead.id);
      }
      return res.json({ ok: true, score: top || null });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  // --------------------------------------------------------------- scouting
  // Full pipeline: Apify (one or many platforms) -> AI score -> CRM upsert.
  // Body: { platforms?: string[], query?: string, actorId?: string, input?: object,
  //         limitPerPlatform?: number, limit?: number, score?: boolean, icp?: string }
  // Legacy single-actor calls ({actorId, input, limit}) keep working unchanged.
  router.post('/scout', requireOps, async (req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });
      const query = String(req.body?.query || 'ai tutor exam stress help').slice(0, 200);
      const perPlatform = Math.min(50, Math.max(1, toInt(req.body?.limitPerPlatform || req.body?.limit, 25)));

      type Job = { platform: string; actorId: string; input: any };
      const jobs: Job[] = [];
      const platformsIn: string[] = Array.isArray(req.body?.platforms) ? req.body.platforms.map((p: any) => normalizePlatform(String(p))) : [];
      if (platformsIn.length) {
        for (const platform of [...new Set(platformsIn)]) {
          const preset = PLATFORM_PRESETS[platform];
          if (!preset) continue;
          jobs.push({
            platform,
            actorId: String(req.body?.actorId || env(preset.actorEnv, preset.defaultActor)),
            input: req.body?.input && typeof req.body.input === 'object' ? req.body.input : preset.buildInput(query, perPlatform),
          });
        }
      }
      if (!jobs.length) {
        jobs.push({
          platform: 'facebook',
          actorId: String(req.body?.actorId || env('APIFY_ACTOR_ID', 'apify/facebook-posts-scraper')),
          input: req.body?.input || {},
        });
      }

      const perPlatformResult: any[] = [];
      const signals: ReturnType<typeof mapApifyItem>[] = [];
      for (const job of jobs) {
        try {
          const items = await runApify(job.actorId, job.input);
          const mapped = items.slice(0, perPlatform).map((item) => mapApifyItem(item, `apify:${job.platform}:${job.actorId}`));
          signals.push(...mapped);
          perPlatformResult.push({ platform: job.platform, actorId: job.actorId, found: items.length, kept: mapped.length });
        } catch (err: any) {
          perPlatformResult.push({ platform: job.platform, actorId: job.actorId, error: err?.message || String(err) });
        }
      }
      if (!signals.length) {
        return res.json({ ok: true, found: 0, scored: 0, saved: 0, leads: [], platforms: perPlatformResult });
      }

      let scored: ScoredSignal[] = [];
      if (req.body?.score !== false) {
        try {
          // Score in chunks so the prompt stays within model limits.
          for (let start = 0; start < signals.length; start += 35) {
            const chunk = signals.slice(start, start + 35);
            const chunkScored = await scoreSignals(deps, chunk, String(req.body?.icp || DEFAULT_ICP).slice(0, 1000));
            scored.push(...chunkScored.map((row) => ({ ...row, index: row.index + start })));
          }
        } catch (err: any) {
          scored = [];
        }
      }
      const byIndex = new Map(scored.map((row) => [row.index, row]));

      const saved: any[] = [];
      for (let i = 0; i < signals.length; i += 1) {
        const signal = signals[i];
        if (!signal.profile_url && !signal.email) continue;
        const score = byIndex.get(i);
        const lead = await upsertLead(database, {
          email: signal.email || null,
          name: signal.name || null,
          handle: signal.handle || null,
          profile_url: signal.profile_url || null,
          source: signal.source,
          intent_score: score?.score ?? null,
          intent_label: score?.label ?? null,
          notes: [signal.text, score?.reason && `Why: ${score.reason}`, score?.suggestedReply && `Reply: ${score.suggestedReply}`]
            .filter(Boolean)
            .join('\n\n')
            .slice(0, 3000),
          stage: 'new',
        });
        saved.push({ id: lead?.id, handle: signal.handle, score: score?.score ?? null, label: score?.label ?? null });
      }

      return res.json({
        ok: true,
        found: signals.length,
        scored: scored.length,
        saved: saved.length,
        leads: saved,
        platforms: perPlatformResult,
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  // ------------------------------------------------------------ firmament law
  router.get('/instructions', requireOps, async (_req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });
      const { data, error } = await database
        .from('firmament_instructions')
        .select('*')
        .order('effective_from', { ascending: false });
      if (error) throw new Error(error.message);
      const law = compileLaw(data || [], 'marketing');
      return res.json({ ok: true, instructions: data || [], activeLaw: { version: law.version, text: law.text } });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  router.post('/instructions', requireOps, async (req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });
      const body = String(req.body?.body || '').trim();
      if (!body) return res.status(400).json({ ok: false, error: 'body is required' });

      const { data: latest } = await database
        .from('firmament_instructions')
        .select('version')
        .order('version', { ascending: false })
        .limit(1)
        .maybeSingle();
      const version = toInt(latest?.version, 0) + 1;

      const row = {
        name: String(req.body?.name || `Law v${version}`).slice(0, 200),
        scope: ['marketing', 'content', 'scout', 'all'].includes(String(req.body?.scope))
          ? String(req.body.scope)
          : 'marketing',
        body: body.slice(0, 8000),
        guardrails: req.body?.guardrails && typeof req.body.guardrails === 'object' ? req.body.guardrails : {},
        version,
        active: req.body?.active !== false,
        effective_from: req.body?.effective_from || nowIso(),
        effective_to: req.body?.effective_to || null,
        created_by: String(req.body?.created_by || 'ops').slice(0, 200),
      };

      const { data, error } = await database.from('firmament_instructions').insert(row).select().maybeSingle();
      if (error) throw new Error(error.message);
      return res.json({ ok: true, instruction: data });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  router.patch('/instructions/:id', requireOps, async (req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });
      const patch: any = {};
      if (req.body?.active !== undefined) patch.active = Boolean(req.body.active);
      if (req.body?.body !== undefined) patch.body = String(req.body.body).slice(0, 8000);
      if (req.body?.effective_to !== undefined) patch.effective_to = req.body.effective_to || null;
      if (req.body?.guardrails !== undefined) patch.guardrails = req.body.guardrails || {};
      if (!Object.keys(patch).length) return res.status(400).json({ ok: false, error: 'Nothing to update' });
      const { data, error } = await database
        .from('firmament_instructions')
        .update(patch)
        .eq('id', String(req.params.id))
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      return res.json({ ok: true, instruction: data });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  // --------------------------------------------------------------- content
  router.post('/content/generate', requireOps, async (req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });
      const platform = String(req.body?.platform || 'tiktok');
      const topic = String(req.body?.topic || '').trim();
      if (!topic) return res.status(400).json({ ok: false, error: 'topic is required' });

      const law = await loadLaw(database, 'marketing');
      const generated = await generateContent(deps, {
        platform,
        kind: String(req.body?.kind || 'post'),
        topic,
        law,
        extra: req.body?.extra ? String(req.body.extra).slice(0, 1000) : '',
      });

      const blocked = generated.violations.length > 0;
      const row = {
        platform,
        kind: String(req.body?.kind || 'post'),
        hook: generated.hook,
        caption: generated.caption,
        hashtags: generated.hashtags,
        cta: generated.cta,
        media_note: generated.media_note,
        scheduled_for: req.body?.scheduled_for || null,
        status: blocked ? 'blocked' : req.body?.scheduled_for ? 'scheduled' : 'draft',
        instruction_version: generated.instruction_version,
        violations: generated.violations,
      };
      const { data, error } = await database.from('marketing_content').insert(row).select().maybeSingle();
      if (error) throw new Error(error.message);
      return res.json({ ok: true, blocked, content: data });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  router.get('/content', requireOps, async (req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });
      let query = database.from('marketing_content').select('*').order('created_at', { ascending: false }).limit(200);
      if (req.query.status) query = query.eq('status', String(req.query.status));
      if (req.query.platform) query = query.eq('platform', String(req.query.platform));
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      return res.json({ ok: true, content: data || [] });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  router.patch('/content/:id', requireOps, async (req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });
      const patch: any = { updated_at: nowIso() };
      if (req.body?.caption !== undefined) patch.caption = String(req.body.caption).slice(0, 4000);
      if (req.body?.scheduled_for !== undefined) patch.scheduled_for = req.body.scheduled_for || null;
      if (req.body?.status && ['draft', 'approved', 'ready', 'scheduled', 'blocked', 'failed'].includes(String(req.body.status))) {
        patch.status = String(req.body.status);
      }
      const { data, error } = await database
        .from('marketing_content')
        .update(patch)
        .eq('id', String(req.params.id))
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      return res.json({ ok: true, content: data });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  router.post('/content/:id/publish', requireOps, async (req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });
      const { data: row, error } = await database
        .from('marketing_content')
        .select('*')
        .eq('id', String(req.params.id))
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return res.status(404).json({ ok: false, error: 'Content not found' });
      if (Array.isArray(row.violations) && row.violations.length) {
        return res.status(409).json({ ok: false, error: 'Blocked by Firmament law', violations: row.violations });
      }

      const result = await publishContent(row);
      await database
        .from('marketing_content')
        .update({
          status: result.status,
          external_id: result.external_id || null,
          external_url: result.external_url || null,
          published_at: result.status === 'published' ? nowIso() : null,
          updated_at: nowIso(),
        })
        .eq('id', row.id);
      return res.json({ ok: result.status !== 'failed', ...result });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  router.get('/calendar', requireOps, async (req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });
      const days = Math.min(90, Math.max(1, toInt(req.query.days, 21)));
      const from = new Date();
      from.setHours(0, 0, 0, 0);
      const to = new Date(from.getTime() + days * 86_400_000);
      const { data, error } = await database
        .from('marketing_content')
        .select('*')
        .gte('scheduled_for', from.toISOString())
        .lt('scheduled_for', to.toISOString())
        .order('scheduled_for', { ascending: true });
      if (error) throw new Error(error.message);
      return res.json({ ok: true, days, items: data || [] });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  // --------------------------------------------------------------- metrics
  router.get('/metrics', requireOps, async (_req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });

      const { data: leads, error: leadsError } = await database
        .from('marketing_leads')
        .select('stage,intent_label,intent_score,source,created_at');
      if (leadsError) throw new Error(`marketing_leads: ${leadsError.message} (run supabase/marketing.sql)`);
      const { data: content, error: contentError } = await database
        .from('marketing_content')
        .select('status,platform,scheduled_for');
      if (contentError) throw new Error(`marketing_content: ${contentError.message} (run supabase/marketing.sql)`);
      const { data: rollups, error: rollupsError } = await database
        .from('marketing_metrics_daily')
        .select('*')
        .order('day', { ascending: false })
        .limit(30);
      if (rollupsError) throw new Error(`marketing_metrics_daily: ${rollupsError.message} (run supabase/marketing.sql)`);

      const rows: any[] = leads || [];
      const byStage: Record<string, number> = {};
      const byLabel: Record<string, number> = {};
      const bySource: Record<string, number> = {};
      for (const row of rows) {
        byStage[row.stage || 'new'] = (byStage[row.stage || 'new'] || 0) + 1;
        if (row.intent_label) byLabel[row.intent_label] = (byLabel[row.intent_label] || 0) + 1;
        const src = String(row.source || 'unknown');
        bySource[src] = (bySource[src] || 0) + 1;
      }
      const last7 = rows.filter((row) => Date.now() - Date.parse(row.created_at || '') < 7 * 86_400_000).length;

      const cRows = content || [];
      const contentByStatus: Record<string, number> = {};
      for (const row of cRows) contentByStatus[row.status || 'draft'] = (contentByStatus[row.status || 'draft'] || 0) + 1;

      // Track links are best-effort here: metrics must not break before the
      // funnel SQL has been run.
      let trackLinks: any[] = [];
      try {
        const { data: links } = await database
          .from('marketing_track_links')
          .select('slug,platform,campaign,clicks,conversions')
          .order('clicks', { ascending: false })
          .limit(20);
        trackLinks = links || [];
      } catch {
        trackLinks = [];
      }
      const trackTotals = trackLinks.reduce(
        (acc, l: any) => ({ clicks: acc.clicks + toInt(l.clicks, 0), conversions: acc.conversions + toInt(l.conversions, 0) }),
        { clicks: 0, conversions: 0 },
      );

      return res.json({
        ok: true,
        leads: { total: rows.length, last7, byStage, byLabel, bySource },
        content: { total: cRows.length, byStatus: contentByStatus },
        trackLinks: { totals: trackTotals, top: trackLinks },
        rollups: rollups || [],
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  // --------------------------------------------------------------- track links
  // Shareable /r/<slug> URLs per platform+campaign. Clicks counted server-side;
  // conversions counted when a landing capture posts ref=<slug> (see /leads/capture).
  router.post('/track-links', requireOps, async (req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });
      const platform = normalizePlatform(String(req.body?.platform || 'facebook'));
      const campaign = String(req.body?.campaign || 'launch').trim().slice(0, 120) || 'launch';
      let slug = String(req.body?.slug || '').trim().toLowerCase();
      if (!/^[a-z0-9][a-z0-9-]{2,50}$/.test(slug)) {
        slug = `${platform}-${randomBytes(4).toString('hex')}`;
      }
      const destinationRaw = String(req.body?.destination || '/').trim().slice(0, 500) || '/';
      const destination = destinationRaw.startsWith('http://') || destinationRaw.startsWith('https://') || destinationRaw.startsWith('/')
        ? destinationRaw
        : `/${destinationRaw}`;
      const contentId = req.body?.contentId ? String(req.body.contentId) : null;
      const { data, error } = await database
        .from('marketing_track_links')
        .insert({ slug, platform, campaign, content_id: contentId, destination, clicks: 0, conversions: 0 })
        .select()
        .maybeSingle();
      if (error) throw new Error(`${error.message} (run supabase/marketing_funnel.sql)`);
      const host = `${req.protocol}://${req.get('host') || 'www.mytutorza.online'}`;
      return res.json({ ok: true, link: data, url: `${host}/r/${slug}` });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  router.get('/track-links', requireOps, async (_req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });
      const { data, error } = await database
        .from('marketing_track_links')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw new Error(`${error.message} (run supabase/marketing_funnel.sql)`);
      const host = `${_req.protocol}://${_req.get('host') || 'www.mytutorza.online'}`;
      const links = (data || []).map((row: any) => ({ ...row, url: `${host}/r/${row.slug}` }));
      return res.json({ ok: true, links });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  // --------------------------------------------------------------- comments inbox
  // Fetch comments on OUR published content (FB Page / IG media), AI-draft
  // replies under the Firmament law, send after owner approval in /ops.
  // TikTok/X comment fetching needs approved app tokens — reported honestly
  // as not configured instead of faked.
  async function graphFetchJson(pathname: string, token: string): Promise<any> {
    const res = await fetch(`https://graph.facebook.com/v21.0${pathname}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = safeJson<any>(await res.text(), {});
    if (!res.ok) throw new Error(json?.error?.message || `Graph ${res.status}`);
    return json;
  }

  async function upsertComment(database: any, row: any): Promise<void> {
    const { data: existing } = await database
      .from('marketing_comments')
      .select('id,status')
      .eq('platform', row.platform)
      .eq('external_id', row.external_id)
      .maybeSingle();
    if (existing) return; // keep owner-handled rows untouched
    await database.from('marketing_comments').insert(row);
  }

  router.post('/comments/fetch', requireOps, async (req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });
      const wanted = Array.isArray(req.body?.platforms) && req.body.platforms.length
        ? req.body.platforms.map((p: any) => normalizePlatform(String(p)))
        : ['facebook', 'instagram'];
      const results: any[] = [];

      for (const platform of [...new Set(wanted)]) {
        try {
          if (platform === 'facebook') {
            const pageId = env('META_PAGE_ID');
            const token = env('META_PAGE_ACCESS_TOKEN');
            if (!pageId || !token) {
              results.push({ platform, configured: false, note: 'Set META_PAGE_ID + META_PAGE_ACCESS_TOKEN on the server.' });
              continue;
            }
            const posts = await graphFetchJson(`/${encodeURIComponent(pageId)}/posts?fields=id&limit=15`, token);
            let saved = 0;
            for (const post of posts?.data || []) {
              const comments = await graphFetchJson(
                `/${encodeURIComponent(post.id)}/comments?fields=id,from,message,created_time&limit=25&order=reverse_chronological`,
                token,
              );
              for (const c of comments?.data || []) {
                await upsertComment(database, {
                  platform: 'facebook',
                  external_id: String(c.id),
                  post_external_id: String(post.id),
                  author_name: String(c.from?.name || '').slice(0, 200) || null,
                  author_handle: null,
                  text: String(c.message || '').slice(0, 2000),
                  posted_at: c.created_time || null,
                  status: 'new',
                });
                saved += 1;
              }
            }
            results.push({ platform, configured: true, fetched: saved });
          } else if (platform === 'instagram') {
            const igUser = env('INSTAGRAM_USER_ID');
            const token = env('META_PAGE_ACCESS_TOKEN');
            if (!igUser || !token) {
              results.push({ platform, configured: false, note: 'Set INSTAGRAM_USER_ID (linked IG business account) + META_PAGE_ACCESS_TOKEN.' });
              continue;
            }
            const media = await graphFetchJson(`/${encodeURIComponent(igUser)}/media?fields=id&limit=15`, token);
            let saved = 0;
            for (const item of media?.data || []) {
              const comments = await graphFetchJson(
                `/${encodeURIComponent(item.id)}/comments?fields=id,username,text,timestamp&limit=25&order=reverse_chronological`,
                token,
              );
              for (const c of comments?.data || []) {
                await upsertComment(database, {
                  platform: 'instagram',
                  external_id: String(c.id),
                  post_external_id: String(item.id),
                  author_name: String(c.username || '').slice(0, 200) || null,
                  author_handle: String(c.username || '').slice(0, 200) || null,
                  text: String(c.text || '').slice(0, 2000),
                  posted_at: c.timestamp || null,
                  status: 'new',
                });
                saved += 1;
              }
            }
            results.push({ platform, configured: true, fetched: saved });
          } else {
            results.push({
              platform,
              configured: false,
              note:
                platform === 'tiktok'
                  ? 'TikTok comment APIs need an approved TikTok app + user token (TIKTOK_ACCESS_TOKEN). Drafts/scouting work without it.'
                  : 'X comment APIs need a paid X API tier + user token (X_USER_ACCESS_TOKEN). Drafts/scouting work without it.',
            });
          }
        } catch (err: any) {
          results.push({ platform, error: err?.message || String(err) });
        }
      }
      return res.json({ ok: true, results });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  router.get('/comments', requireOps, async (req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });
      let query = database
        .from('marketing_comments')
        .select('*')
        .order('posted_at', { ascending: false, nullsFirst: false })
        .limit(150);
      if (req.query.status) query = query.eq('status', String(req.query.status));
      if (req.query.platform) query = query.eq('platform', normalizePlatform(String(req.query.platform)));
      const { data, error } = await query;
      if (error) throw new Error(`${error.message} (run supabase/marketing_funnel.sql)`);
      return res.json({ ok: true, comments: data || [] });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  router.post('/comments/:id/draft', requireOps, async (req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });
      const { data: row, error } = await database
        .from('marketing_comments')
        .select('*')
        .eq('id', String(req.params.id))
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return res.status(404).json({ ok: false, error: 'Comment not found' });

      const law = await loadLaw(database, 'marketing');
      const result = await deps.runAiAgent({
        agent: 'marketing',
        email: agentEmail(),
        messages: [
          { role: 'system', content: law.text },
          {
            role: 'user',
            content: [
              `Platform: ${row.platform}`,
              `Commenter: ${row.author_name || row.author_handle || 'a follower'}`,
              `Their comment: ${String(row.text || '').slice(0, 1000)}`,
              'Draft ONE short, warm, honest reply (max 60 words) that answers them and, only if natural, invites them to try MyTutorZA at mytutorza.online. No hype, no promises. Return JSON {"reply":string}.',
            ].join('\n'),
          },
        ],
        jsonMode: true,
        temperature: 0.6,
        maxTokens: 400,
      });
      if (result?.quotaExceeded) throw new Error('AI_QUOTA_EXCEEDED');
      const parsed = safeJson<{ reply?: string }>(result?.reply || '{}', {});
      const reply = String(parsed.reply || '').trim().slice(0, 1000);
      if (!reply) throw new Error('Model returned no reply draft');
      const violations = checkBounds(reply, law.guardrails);
      await database
        .from('marketing_comments')
        .update({ reply_text: reply, status: violations.length ? 'new' : 'drafted', updated_at: nowIso() })
        .eq('id', row.id);
      return res.json({ ok: true, reply, violations });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  router.post('/comments/:id/send', requireOps, async (req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });
      const { data: row, error } = await database
        .from('marketing_comments')
        .select('*')
        .eq('id', String(req.params.id))
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return res.status(404).json({ ok: false, error: 'Comment not found' });

      const replyText = String(req.body?.replyText || row.reply_text || '').trim().slice(0, 1000);
      if (!replyText) return res.status(400).json({ ok: false, error: 'No reply text — draft one first or pass replyText.' });

      const token = env('META_PAGE_ACCESS_TOKEN');
      let sent = false;
      let detail = '';
      if (row.platform === 'facebook') {
        if (!token) return res.status(503).json({ ok: false, error: 'META_PAGE_ACCESS_TOKEN not configured' });
        const gRes = await fetch(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(row.external_id)}/comments`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: replyText, access_token: token }),
          },
        );
        const json = safeJson<any>(await gRes.text(), {});
        if (!gRes.ok) {
          await database.from('marketing_comments').update({ status: 'failed', updated_at: nowIso() }).eq('id', row.id);
          return res.status(502).json({ ok: false, error: json?.error?.message || `Facebook ${gRes.status}` });
        }
        sent = true;
        detail = 'facebook';
      } else if (row.platform === 'instagram') {
        if (!token) return res.status(503).json({ ok: false, error: 'META_PAGE_ACCESS_TOKEN not configured' });
        const gRes = await fetch(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(row.external_id)}/replies`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: replyText, access_token: token }),
          },
        );
        const json = safeJson<any>(await gRes.text(), {});
        if (!gRes.ok) {
          await database.from('marketing_comments').update({ status: 'failed', updated_at: nowIso() }).eq('id', row.id);
          return res.status(502).json({ ok: false, error: json?.error?.message || `Instagram ${gRes.status}` });
        }
        sent = true;
        detail = 'instagram';
      } else {
        return res.status(501).json({
          ok: false,
          error: `${row.platform} replies need platform API approval/tokens — use the draft manually on the post.`,
          draft: replyText,
        });
      }

      if (sent) {
        await database
          .from('marketing_comments')
          .update({ reply_text: replyText, status: 'sent', updated_at: nowIso() })
          .eq('id', row.id);
      }
      return res.json({ ok: true, sent, detail });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  router.patch('/comments/:id', requireOps, async (req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });
      const patch: any = { updated_at: nowIso() };
      if (req.body?.status && ['new', 'drafted', 'sent', 'dismissed', 'failed'].includes(String(req.body.status))) {
        patch.status = String(req.body.status);
      }
      if (req.body?.replyText !== undefined) patch.reply_text = String(req.body.replyText).slice(0, 1000);
      const { data, error } = await database
        .from('marketing_comments')
        .update(patch)
        .eq('id', String(req.params.id))
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      return res.json({ ok: true, comment: data });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  // --------------------------------------------------------------- agent loop
  type ToolName =
    | 'scout_leads'
    | 'score_leads'
    | 'create_content'
    | 'schedule_content'
    | 'draft_email'
    | 'get_metrics'
    | 'finish';

  async function runTool(name: ToolName, args: any): Promise<any> {
    const database = sb();
    if (!database) throw new Error('Supabase not configured');

    if (name === 'scout_leads') {
      const items = await runApify(String(args?.actorId || ''), args?.input || {});
      const limit = Math.min(50, Math.max(1, toInt(args?.limit, 20)));
      const signals = items.slice(0, limit).map((item) =>
        mapApifyItem(item, `apify:${String(args?.actorId || env('APIFY_ACTOR_ID', 'apify/facebook-posts-scraper'))}`),
      );
      let scored: ScoredSignal[] = [];
      try {
        scored = await scoreSignals(deps, signals, DEFAULT_ICP);
      } catch {
        scored = [];
      }
      const byIndex = new Map(scored.map((row) => [row.index, row]));
      let saved = 0;
      const top: any[] = [];
      for (let i = 0; i < signals.length; i += 1) {
        const signal = signals[i];
        if (!signal.profile_url && !signal.email) continue;
        const score = byIndex.get(i);
        await upsertLead(database, {
          email: signal.email || null,
          name: signal.name || null,
          handle: signal.handle || null,
          profile_url: signal.profile_url || null,
          source: signal.source,
          intent_score: score?.score ?? null,
          intent_label: score?.label ?? null,
          notes: signal.text,
          stage: 'new',
        });
        saved += 1;
        if (score) top.push({ handle: signal.handle, score: score.score, label: score.label });
      }
      return { found: items.length, saved, topScored: top.sort((a, b) => b.score - a.score).slice(0, 10) };
    }

    if (name === 'score_leads') {
      const limit = Math.min(50, Math.max(1, toInt(args?.limit, 20)));
      const { data: pending } = await database
        .from('marketing_leads')
        .select('*')
        .is('intent_score', null)
        .limit(limit);
      const rows = pending || [];
      if (!rows.length) return { scored: 0, note: 'No unscored leads' };
      const scored = await scoreSignals(
        deps,
        rows.map((lead: any) => ({ source: lead.source, author: lead.handle || lead.name, text: lead.notes || '' })),
      );
      let updated = 0;
      for (const row of scored) {
        const lead = rows[row.index];
        if (!lead) continue;
        await database
          .from('marketing_leads')
          .update({ intent_score: row.score, intent_label: row.label, updated_at: nowIso() })
          .eq('id', lead.id);
        updated += 1;
      }
      return { scored: updated };
    }

    if (name === 'create_content') {
      const law = await loadLaw(database, 'marketing');
      const generated = await generateContent(deps, {
        platform: String(args?.platform || 'tiktok'),
        kind: String(args?.kind || 'post'),
        topic: String(args?.topic || 'Why a private AI tutor beats waiting for a human tutor'),
        law,
      });
      const blocked = generated.violations.length > 0;
      const { data } = await database
        .from('marketing_content')
        .insert({
          platform: String(args?.platform || 'tiktok'),
          kind: String(args?.kind || 'post'),
          hook: generated.hook,
          caption: generated.caption,
          hashtags: generated.hashtags,
          cta: generated.cta,
          media_note: generated.media_note,
          status: blocked ? 'blocked' : 'draft',
          instruction_version: generated.instruction_version,
          violations: generated.violations,
        })
        .select()
        .maybeSingle();
      return { contentId: data?.id, blocked, violations: generated.violations, caption: generated.caption };
    }

    if (name === 'schedule_content') {
      const id = String(args?.content_id || '');
      const when = args?.scheduled_for ? String(args.scheduled_for) : null;
      if (!id || !when) return { error: 'content_id and scheduled_for are required' };
      const { data } = await database
        .from('marketing_content')
        .update({ scheduled_for: when, status: 'scheduled', updated_at: nowIso() })
        .eq('id', id)
        .select()
        .maybeSingle();
      return { scheduled: Boolean(data), contentId: id, scheduled_for: when };
    }

    if (name === 'draft_email') {
      const law = await loadLaw(database, 'marketing');
      const result = await deps.runAiAgent({
        agent: 'marketing',
        email: agentEmail(),
        messages: [
          { role: 'system', content: law.text },
          {
            role: 'user',
            content: `Write a short, honest nurture email (max 140 words) to a ${String(args?.segment || 'warm')} lead. Topic: ${String(args?.topic || 'getting started with MyTutorZA')}. Return JSON {"subject":string,"body":string}.`,
          },
        ],
        jsonMode: true,
        temperature: 0.6,
        maxTokens: 700,
      });
      if (result?.quotaExceeded) throw new Error('AI_QUOTA_EXCEEDED');
      const parsed = safeJson<{ subject?: string; body?: string }>(result?.reply || '{}', {});
      return { subject: parsed.subject || '', body: parsed.body || '' };
    }

    if (name === 'get_metrics') {
      const { data: leads } = await database.from('marketing_leads').select('stage,intent_label');
      const rows = leads || [];
      const byStage: Record<string, number> = {};
      for (const row of rows) byStage[row.stage || 'new'] = (byStage[row.stage || 'new'] || 0) + 1;
      return { totalLeads: rows.length, byStage };
    }

    return { done: true };
  }

  // ----------------------------------------------------------- publish-due (cron)
  // Call this on a schedule (Render cron) with header x-cron-secret = CRON_SECRET.
  // It publishes any scheduled/approved content whose time has arrived and has no
  // Firmament violations. Safe to call repeatedly.
  router.post('/publish-due', async (req: Request, res: Response) => {
    try {
      const secret = cleanToken(env('CRON_SECRET'));
      const provided = cleanToken(req.headers['x-cron-secret']);
      if (!secret || !secretsMatch(provided, secret)) return res.status(401).json({ ok: false, error: 'Unauthorized' });

      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });

      const { data: due, error } = await database
        .from('marketing_content')
        .select('*')
        .in('status', ['scheduled', 'approved', 'ready'])
        .lte('scheduled_for', nowIso())
        .order('scheduled_for', { ascending: true })
        .limit(20);
      if (error) throw new Error(error.message);

      const results: any[] = [];
      for (const row of due || []) {
        if (Array.isArray(row.violations) && row.violations.length) {
          results.push({ id: row.id, status: 'blocked', detail: 'Firmament violations' });
          continue;
        }
        const result = await publishContent(row);
        await database
          .from('marketing_content')
          .update({
            status: result.status,
            external_id: result.external_id || null,
            external_url: result.external_url || null,
            published_at: result.status === 'published' ? nowIso() : null,
            updated_at: nowIso(),
          })
          .eq('id', row.id);
        results.push({ id: row.id, platform: row.platform, ...result });
      }

      return res.json({ ok: true, checked: (due || []).length, results });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  router.post('/agent/run', requireOps, async (req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });
      const goal = String(req.body?.goal || '').trim();
      if (!goal) return res.status(400).json({ ok: false, error: 'goal is required' });

      const law = await loadLaw(database, 'marketing');
      const maxSteps = Math.min(6, Math.max(1, toInt(req.body?.maxSteps, 4)));
      const toolsDoc = [
        'Available tools (reply with exactly one JSON object per step):',
        '{"thought":string,"tool":"scout_leads","args":{"actorId"?:"","input"?:{},"limit"?:number}}',
        '{"thought":string,"tool":"score_leads","args":{"limit"?:number}}',
        '{"thought":string,"tool":"create_content","args":{"platform":"tiktok|instagram|facebook","topic":string,"kind"?:"post|reel|story"}}',
        '{"thought":string,"tool":"schedule_content","args":{"content_id":string,"scheduled_for":"ISO datetime"}}',
        '{"thought":string,"tool":"draft_email","args":{"segment"?:string,"topic"?:string}}',
        '{"thought":string,"tool":"get_metrics","args":{}}',
        '{"thought":string,"tool":"finish","args":{"summary":string}}',
      ].join('\n');

      const transcript: any[] = [];
      const messages: { role: string; content: string }[] = [
        { role: 'system', content: law.text },
        { role: 'system', content: toolsDoc },
        { role: 'user', content: `Goal: ${goal}\nDecide the first action. Reply with one JSON object only.` },
      ];

      for (let step = 0; step < maxSteps; step += 1) {
        const result = await deps.runAiAgent({
          agent: 'marketing',
          email: agentEmail(),
          messages,
          jsonMode: true,
          temperature: 0.3,
          maxTokens: 900,
        });
        if (result?.quotaExceeded) {
          return res.status(402).json({ ok: false, error: 'AI_QUOTA_EXCEEDED', steps: transcript });
        }
        const decision = safeJson<any>(result?.reply || '{}', {});
        const tool = String(decision?.tool || '') as ToolName;
        if (!tool) {
          transcript.push({ step, error: 'Model returned no tool', raw: String(result?.reply || '').slice(0, 500) });
          break;
        }
        if (tool === 'finish') {
          transcript.push({ step, tool, summary: String(decision?.args?.summary || '').slice(0, 2000) });
          break;
        }

        let toolResult: any;
        try {
          toolResult = await runTool(tool, decision?.args || {});
        } catch (err: any) {
          toolResult = { error: err?.message || String(err) };
        }
        transcript.push({ step, thought: String(decision?.thought || '').slice(0, 800), tool, args: decision?.args || {}, result: toolResult });
        messages.push({ role: 'assistant', content: JSON.stringify(decision) });
        messages.push({ role: 'user', content: `TOOL_RESULT ${JSON.stringify(toolResult).slice(0, 4000)}\nNext action as one JSON object.` });
      }

      return res.json({ ok: true, lawVersion: law.version, steps: transcript });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || String(err) });
    }
  });

  return router;
}

/**
 * Public track-link redirect: GET /r/:slug
 * Counts the click, then 302s to the link destination with ?ref=<slug>
 * attribution so landing pages / sign-up capture can credit the campaign.
 */
export function createTrackRedirectHandler(getSupabase: () => any) {
  return async (req: Request, res: Response) => {
    const slug = String(req.params?.slug || '').trim().toLowerCase();
    let destination = '/';
    const database = getSupabase();
    if (database && /^[a-z0-9][a-z0-9-]{2,50}$/.test(slug)) {
      try {
        const { data } = await database
          .from('marketing_track_links')
          .select('*')
          .eq('slug', slug)
          .maybeSingle();
        if (data) {
          destination = String(data.destination || '/');
          void database
            .from('marketing_track_links')
            .update({ clicks: toInt(data.clicks, 0) + 1, last_click_at: nowIso(), updated_at: nowIso() })
            .eq('slug', slug)
            .then(() => undefined)
            .catch(() => undefined);
          const joiner = destination.includes('?') ? '&' : '?';
          const attributed = destination.startsWith('http://') || destination.startsWith('https://')
            ? `${destination}${joiner}ref=${encodeURIComponent(slug)}`
            : `${destination}${joiner}ref=${encodeURIComponent(slug)}`;
          return res.redirect(302, attributed);
        }
      } catch {
        // Fall through to home; tracking must never break the redirect.
      }
    }
    const joiner = destination.includes('?') ? '&' : '?';
    const withRef = /^[a-z0-9][a-z0-9-]{2,50}$/.test(slug) ? `${destination}${joiner}ref=${encodeURIComponent(slug)}` : destination;
    return res.redirect(302, withRef);
  };
}
