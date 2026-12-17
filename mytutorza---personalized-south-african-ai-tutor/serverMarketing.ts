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
import { timingSafeEqual } from 'crypto';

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
    item?.link ||
    item?.profileUrl ||
    item?.facebookUrl ||
    (item?.shortCode ? `https://www.instagram.com/p/${item.shortCode}/` : '') ||
    '';
  const author =
    item?.authorName ||
    item?.ownerUsername ||
    item?.pageName ||
    item?.user?.username ||
    item?.username ||
    item?.author ||
    '';
  const text =
    item?.text ||
    item?.caption ||
    item?.message ||
    item?.postText ||
    item?.title ||
    item?.description ||
    '';
  const handle =
    item?.ownerUsername ||
    item?.username ||
    item?.handle ||
    (author ? String(author).toLowerCase().replace(/\s+/g, '') : '');
  const engagement = [
    item?.likesCount ?? item?.likes,
    item?.commentsCount ?? item?.comments,
    item?.sharesCount ?? item?.shares,
  ]
    .filter((v) => v !== undefined && v !== null)
    .join('/');
  const email = normEmail(item?.email || item?.contactEmail || item?.businessEmail);

  return {
    source: `apify:${actorId}`,
    profile_url: String(url || '').slice(0, 2000) || null,
    handle: String(handle || '').slice(0, 200) || null,
    name: String(author || '').slice(0, 200) || null,
    email,
    text: String(text || '').slice(0, 800),
    engagement,
  };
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

  // Anything else can be handed to an automation runner (n8n / Make / Zapier).
  const webhook = env('N8N_WEBHOOK_URL') || env('MARKETING_PUBLISH_WEBHOOK');
  if (webhook) {
    const res = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform, caption, content: row }),
    });
    if (!res.ok) return { status: 'failed', detail: `webhook ${res.status}` };
    return { status: 'scheduled', detail: 'handed to automation webhook' };
  }

  // No credentials yet: mark ready-to-post and return the exact copy for manual posting.
  return { status: 'ready', detail: 'No publishing credentials configured — copy is ready for manual/n8n posting.' };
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

      const lead = await upsertLead(database, {
        email,
        name: String(req.body?.name || '').slice(0, 200) || null,
        role: ['student', 'parent', 'teacher', 'other'].includes(String(req.body?.role))
          ? String(req.body.role)
          : 'other',
        country: String(req.body?.country || '').slice(0, 8).toUpperCase() || null,
        source: String(req.body?.source || 'landing').slice(0, 80),
        stage: 'new',
        consent: req.body?.consent !== false,
        notes: String(req.body?.note || '').slice(0, 1000) || null,
      });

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
  // Full pipeline: Apify -> score -> CRM upsert.
  router.post('/scout', requireOps, async (req: Request, res: Response) => {
    try {
      const database = sb();
      if (!database) return res.status(503).json({ ok: false, error: 'Supabase not configured' });
      const items = await runApify(String(req.body?.actorId || ''), req.body?.input || {});
      const limit = Math.min(100, Math.max(1, toInt(req.body?.limit, 40)));
      const signals = items.slice(0, limit).map((item) => mapApifyItem(item, env('APIFY_ACTOR_ID', 'apify/facebook-posts-scraper')));
      if (!signals.length) return res.json({ ok: true, found: 0, scored: 0, leads: [] });

      let scored: ScoredSignal[] = [];
      if (req.body?.score !== false) {
        try {
          scored = await scoreSignals(deps, signals, String(req.body?.icp || DEFAULT_ICP).slice(0, 1000));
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

      return res.json({ ok: true, found: items.length, scored: scored.length, saved: saved.length, leads: saved });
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

      return res.json({
        ok: true,
        leads: { total: rows.length, last7, byStage, byLabel, bySource },
        content: { total: cRows.length, byStatus: contentByStatus },
        rollups: rollups || [],
      });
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
      const signals = items.slice(0, limit).map((item) => mapApifyItem(item, env('APIFY_ACTOR_ID', 'apify/facebook-posts-scraper')));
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
