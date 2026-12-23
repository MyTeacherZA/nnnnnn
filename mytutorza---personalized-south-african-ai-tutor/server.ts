import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import {
  buildFirmamentSystemPrompt,
  buildLearningHistoryBlock,
  buildStudySystemPrompt,
  buildTutoringSessionScope,
  describeCurriculum,
  getCurriculumDirective,
  resolveAuthoritativeFirmamentProfile,
  sanitizeAnswerMap,
} from './serverFirmamentRules';
import { isMailConfigured, sendMail } from './serverMailer';
// NOTE: prompts use getCurriculumDirective() for country-correct content.
import {
  buildCapsVaultIndex,
  searchCapsVault,
  detectTOC,
  splitByTOC,
  extractPdfTextFromBuffer,
} from './serverPdfIngestion';
import { selectSourceChunksWithScore, isPossiblyOffTopic, detectStruggleSignal } from './serverTutoringContext';
import { searchWeb, detectNeedsWeb, webSearchConfigured } from './serverWebSearch';
import { usResearchDomainsFor, buildUsStandardsNotes, stateReferenceFilters } from './serverUsStandardsNotes';
import { embedTexts, embedOne, voyageConfigured, voyageModel } from './serverEmbeddings';
import { createHash, createHmac, timingSafeEqual } from 'crypto';
import * as webpush from 'web-push';
import { createMarketingRouter, createTrackRedirectHandler } from './serverMarketing';
import {
  pickFiles as pickCapsFiles,
  matchSubject as capsMatchSubject,
  matchGrade as capsMatchGrade,
} from './serverCapsCatalog';

dotenv.config();
// Web Push (VAPID) — used by the PWA push notifications (MyTutorZA).
const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || '';
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || '';
if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails('mailto:admin@mytutorza.online', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
}
const pushSubscriptions = new Map<
  string,
  { subscription: any; userEmail: string | null; createdAt: number }
>();
// In ESM, __dirname must be established before any code that depends on it.
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Build marker: used by /api/version + /api/health so clients can show a
// "new version ready — reload" banner. Precedence: env commit sha → mtime of
// the built index.html → 'dev'.
function loadBuildId(): string {
  const envId = process.env.RENDER_GIT_COMMIT || process.env.SOURCE_VERSION || process.env.GIT_SHA || '';
  if (envId) return envId;
  try {
    const indexFile = path.join(__dirname, 'dist', 'index.html');
    if (fs.existsSync(indexFile)) {
      return String(Math.floor(fs.statSync(indexFile).mtimeMs));
    }
  } catch {
    // ignore
  }
  return 'dev';
}
const BUILD_ID = loadBuildId();

// Groq (OpenAI-compatible) — secondary engine after Grok / DeepSeek.
const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
const GROQ_BASE_URL = (process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/+$/, '');
const GROQ_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';

// DeepSeek (OpenAI-compatible) — used by the Tutoring + Exam agents for deep reasoning / long outputs.
const DEEPSEEK_BASE_URL = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1').replace(/\/+$/, '');
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY || '';
const DEEPSEEK_MODEL = process.env.DEEPSEEK_MODEL || 'deepseek-chat';

// Grok / xAI — primary engine for testing (falls back to DeepSeek when not set)
const GROK_BASE_URL = (process.env.GROK_BASE_URL || 'https://api.x.ai/v1').replace(/\/+$/, '');
const GROK_API_KEY = process.env.GROK_API_KEY || '';
const GROK_MODEL = process.env.GROK_MODEL || 'grok-3';

// Upstash Redis REST
const UPSTASH_URL = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const app = express();
const port = parseInt(process.env.PORT || '8080', 10);

// Render/Cloudflare proxy chain: trust the first hop so req.ip is the real
// client address (required for meaningful rate limiting).
app.set('trust proxy', 1);
app.disable('x-powered-by');

// ---------------------------------------------------------------------------
// SECURITY HEADERS (all responses)
// ---------------------------------------------------------------------------
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' https://cdn.paddle.com https://checkout.paddle.com https://www.paypal.com https://www.paypalobjects.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net",
      "font-src 'self' data: https://fonts.gstatic.com https://cdn.jsdelivr.net",
      "img-src 'self' data: blob: https:",
      "media-src 'self' data: blob:",
      "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://cdn.paddle.com https://checkout.paddle.com https://www.paypal.com https://www.paypalobjects.com https://*.paypal.com",
      "frame-src 'self' https://checkout.paddle.com https://www.paypal.com https://www.sandbox.paypal.com https://*.paypal.com",
      "worker-src 'self' blob:",
      "manifest-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self' https://checkout.paddle.com https://www.paypal.com https://www.sandbox.paypal.com",
      "frame-ancestors 'none'",
      'upgrade-insecure-requests',
    ].join('; '),
  );
  next();
});

app.use(
  express.json({
    limit: '10mb',
    verify: (req: any, _res, buf) => {
      req.rawBody = buf?.toString('utf8') || '';
    },
  }),
);

// ---------------------------------------------------------------------------
// RATE LIMITING (in-memory fixed window; single-instance deploy)
// ---------------------------------------------------------------------------
type RateSpec = { windowMs: number; max: number; keyFn?: (req: Request) => string };
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of rateBuckets) if (v.resetAt <= now) rateBuckets.delete(k);
}, 60_000).unref?.();

function rateLimiter(spec: RateSpec) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = spec.keyFn ? spec.keyFn(req) : req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + spec.windowMs });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > spec.max) {
      res.setHeader('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)));
      return res.status(429).json({ error: 'Too many requests. Please slow down and try again shortly.', code: 'RATE_LIMITED' });
    }
    return next();
  };
}

// Global API ceiling, then tighter ceilings for expensive/auth-sensitive paths.
app.use('/api', rateLimiter({ windowMs: 60_000, max: 300 }));
const expensiveLimiter = rateLimiter({ windowMs: 60_000, max: 40 });
for (const p of [
  '/api/tutoring/chat',
  '/api/tutoring/opening',
  '/api/tutoring/analyze-spark-notes',
  '/api/tutoring/source/ingest',
  '/api/documents/ingest',
  '/api/documents/teach-section',
  '/api/study/generate',
  '/api/roadmap/generate',
  '/api/exam/generate',
  '/api/exam/submit',
  '/api/termtests/generate',
  '/api/notes/generate',
]) {
  app.use(p, expensiveLimiter);
}
app.use(
  '/api/auth/request-password-reset',
  rateLimiter({
    windowMs: 10 * 60_000,
    max: 5,
    keyFn: (req) =>
      `${req.ip || 'unknown'}:${String(req.body?.email || '').trim().toLowerCase()}`,
  }),
);
app.use('/api/feedback', rateLimiter({ windowMs: 60_000, max: 5 }));
app.use('/api/profile/sync', rateLimiter({ windowMs: 60_000, max: 30 }));
app.use('/api/billing/paypal/confirm', rateLimiter({ windowMs: 60_000, max: 20 }));
app.use('/api/billing/paddle/confirm', rateLimiter({ windowMs: 60_000, max: 20 }));

// ---------------------------------------------------------------------------
// SHARED SECRET / OPS HELPERS
// ---------------------------------------------------------------------------
function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(String(provided || ''));
  const b = Buffer.from(String(expected || ''));
  if (!a.length || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function isOpsRequest(req: Request): boolean {
  const expected = String(process.env.OPS_TOKEN || '').trim();
  if (!expected) return false;
  const header = String(req.headers['x-ops-token'] || '').trim();
  const auth = String(req.headers.authorization || '');
  const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  return secretsMatch(header, expected) || secretsMatch(bearer, expected);
}

/** Owner-only guard for admin/debug/costly utility endpoints. Returns true when rejected. */
function rejectUnlessOps(req: Request, res: Response): boolean {
  if (!String(process.env.OPS_TOKEN || '').trim()) {
    res.status(503).json({ error: 'OPS_TOKEN is not configured on the server.' });
    return true;
  }
  if (!isOpsRequest(req)) {
    res.status(401).json({ error: 'Unauthorized' });
    return true;
  }
  return false;
}

// In-memory cache mirror (L1). Upstash is the shared L2 when configured.
const cacheVault = new Map<string, { data: any; expiry: number }>();
const CACHE_MEMORY_LIMIT = 400;

function encodeCacheKey(key: string) {
  return Buffer.from(key)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function pruneLocalCache() {
  if (cacheVault.size <= CACHE_MEMORY_LIMIT) return;
  const now = Date.now();
  for (const [key, item] of cacheVault) {
    if (now > item.expiry) cacheVault.delete(key);
  }
  while (cacheVault.size > CACHE_MEMORY_LIMIT) {
    const oldest = cacheVault.keys().next().value as string | undefined;
    if (!oldest) break;
    cacheVault.delete(oldest);
  }
}

async function getCache(key: string): Promise<any> {
  // L1: process memory.
  const local = cacheVault.get(key);
  if (local) {
    if (Date.now() <= local.expiry) return local.data;
    cacheVault.delete(key);
  }

  // L2: Upstash (shared across instances).
  if (!UPSTASH_URL || !UPSTASH_TOKEN) return null;
  try {
    const r = await fetch(`${UPSTASH_URL}/get/${encodeCacheKey(key)}`, {
      headers: { Authorization: `Bearer ${UPSTASH_TOKEN}` },
    });
    if (!r.ok) return null;
    const json = await r.json();
    if (json?.result === null || json?.result === undefined) return null;

    let parsed: any = json.result;
    if (typeof parsed === 'string') {
      try {
        parsed = JSON.parse(parsed);
      } catch {
        // Plain string values are valid cache entries.
      }
    }
    cacheVault.set(key, { data: parsed, expiry: Date.now() + 5 * 60 * 1000 });
    pruneLocalCache();
    return parsed;
  } catch (e) {
    console.warn('Upstash get error:', (e as any)?.message || e);
    return null;
  }
}

async function setCache(key: string, data: any, ttlSeconds: number = 3600): Promise<void> {
  cacheVault.set(key, { data, expiry: Date.now() + ttlSeconds * 1000 });
  pruneLocalCache();

  if (!UPSTASH_URL || !UPSTASH_TOKEN) return;
  try {
    // POST body avoids the URL-length limits that silently broke larger
    // payloads (study packs, exam references) with the old GET-style write.
    const r = await fetch(`${UPSTASH_URL}/set/${encodeCacheKey(key)}?EX=${ttlSeconds}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${UPSTASH_TOKEN}`,
        'Content-Type': 'text/plain',
      },
      body: JSON.stringify(data),
    });
    if (!r.ok) {
      const detail = await r.text().catch(() => '');
      console.warn('Upstash set rejected:', r.status, detail.slice(0, 200));
    }
  } catch (e) {
    console.warn('Upstash set error:', (e as any)?.message || e);
  }
}

async function callChatCompletion(params: {
  system?: string;
  user?: string;
  messages?: { role: string; content: string }[];
  jsonMode?: boolean;
  temperature?: number;
  timeoutMs?: number;
  maxTokens?: number;
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  usageSink?: (u: { promptTokens?: number; completionTokens?: number; totalTokens?: number }) => void;
}): Promise<string | null> {
  const providerApiKey = params.apiKey || GROQ_API_KEY;
  const providerBaseUrl = (params.baseUrl || GROQ_BASE_URL).replace(/\/+$/, '');
  const providerModel = params.model || GROQ_MODEL;
  const providerTemperature = params.temperature ?? 0.4;
  const providerTimeoutMs = params.timeoutMs ?? 9000;
  const providerMaxTokens = params.maxTokens ?? 4000;
  const providerJsonMode = params.jsonMode ?? false;
  if (!providerApiKey) return null;
  const payload: any = {
    model: providerModel,
    messages: [
      ...(params.system ? [{ role: 'system', content: params.system }] : []),
      ...(params.messages || []),
      ...(params.user ? [{ role: 'user', content: params.user }] : []),
    ],
    temperature: providerTemperature,
    max_tokens: providerMaxTokens,
  };
  if (providerJsonMode) {
    payload.response_format = { type: 'json_object' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), providerTimeoutMs);

  try {
    const res = await fetch(`${providerBaseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${providerApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      const errText = await res.text();
      console.warn('AI chat error:', res.status, errText);
      return null;
    }
    const data = await res.json();
    try {
      const u = (data?.usage || {}) as any;
      params.usageSink?.({
        promptTokens: Number(u.prompt_tokens ?? u.promptTokens ?? 0) || 0,
        completionTokens: Number(u.completion_tokens ?? u.completionTokens ?? 0) || 0,
        totalTokens: Number(u.total_tokens ?? u.totalTokens ?? 0) || 0,
      });
    } catch {}
    return data?.choices?.[0]?.message?.content ?? null;
  } catch (err: any) {
    clearTimeout(timer);
    console.warn('AI chat failed:', err?.message || err);
    return null;
  }
}

// ---------------------------------------------------------------------
// AI USAGE METERING — provider abstraction → provider adapter (Grok /
// DeepSeek / Groq) → ai_usage persistence → per-user monthly quota →
// cost caps. All agent brains should flow through runAiAgent().
// ---------------------------------------------------------------------
type AiAgentName =
  | 'tutoring'
  | 'study'
  | 'exam'
  | 'roadmap'
  | 'spark_notes'
  | 'notes'
  | 'term_tests';

const AI_AGENT_PROVIDER: Record<string, 'grok' | 'deepseek' | 'groq'> = {
  tutoring: 'grok',
  study: 'grok',
  exam: 'grok',
  roadmap: 'grok',
  spark_notes: 'grok',
  notes: 'grok',
  term_tests: 'grok',
};

const AI_AGENT_MAX_TOKENS: Record<string, number> = {
  tutoring: 8000,
  study: 8000,
  exam: 4000,
  roadmap: 3000,
  spark_notes: 2000,
  notes: 3000,
  term_tests: 3000,
};

// ---------------------------------------------------------------------
// TRIAL + ADMIN ENTITLEMENT
// New learners get a 5-hour trial with a deliberately small message budget:
// 12 user messages and 11 AI replies in Tutoring, the same in Study, and no
// Exam generation. The named admin profile is never metered or gated.
// ---------------------------------------------------------------------
const TRIAL_DURATION_MS = 5 * 60 * 60 * 1000;
const TRIAL_TTL_SECONDS = 6 * 60 * 60;
const TRIAL_MESSAGE_LIMITS: Record<string, { user: number; ai: number }> = {
  tutoring: { user: 12, ai: 11 },
  study: { user: 12, ai: 11 },
};
const ADMIN_FULL_NAMES = ['lulu lavender'];
const ADMIN_EMAILS = Array.from(
  new Set([
    'mananalunga62@gmail.com',
    ...String(process.env.ADMIN_EMAILS || '')
      .split(',')
      .map((v) => v.trim().toLowerCase())
      .filter(Boolean),
  ])
);

interface TrialUsage {
  tutoringUser: number;
  tutoringAi: number;
  studyUser: number;
  studyAi: number;
}
const EMPTY_TRIAL_USAGE: TrialUsage = { tutoringUser: 0, tutoringAi: 0, studyUser: 0, studyAi: 0 };

function isAdminProfile(profile: any): boolean {
  if (!profile) return false;
  if (profile.is_admin === true || profile.isAdmin === true) return true;
  const email = String(profile.email || '').trim().toLowerCase();
  const name = String(profile.full_name || profile.fullName || '').trim().toLowerCase();
  return ADMIN_EMAILS.includes(email) || ADMIN_FULL_NAMES.includes(name);
}

function trialCacheKey(email: string): string {
  return `trialusage:${String(email || '').trim().toLowerCase()}`;
}

async function getTrialUsage(email: string): Promise<TrialUsage> {
  const cached = await getCache(trialCacheKey(email));
  return {
    tutoringUser: Number(cached?.tutoringUser || 0),
    tutoringAi: Number(cached?.tutoringAi || 0),
    studyUser: Number(cached?.studyUser || 0),
    studyAi: Number(cached?.studyAi || 0),
  };
}

async function bumpTrialUsage(email: string, agent: string, phase: 'user' | 'ai'): Promise<TrialUsage> {
  if (!email) return EMPTY_TRIAL_USAGE;
  const usage = await getTrialUsage(email);
  const prefix = agent === 'study' ? 'study' : 'tutoring';
  const key = `${prefix}${phase === 'ai' ? 'Ai' : 'User'}` as keyof TrialUsage;
  usage[key] = Number(usage[key] || 0) + 1;
  await setCache(trialCacheKey(email), usage, TRIAL_TTL_SECONDS);
  return usage;
}

function aiMonthlyAllowanceFor(status: string, isAdmin = false): number {
  const clean = String(status || '').toLowerCase();
  if (isAdmin) return 100_000_000;
  const freeTokens = parseInt(process.env.AI_QUOTA_FREE_TOKENS || '25000', 10);
  const paidTokens = parseInt(process.env.AI_QUOTA_PAID_TOKENS || '200000', 10);
  const entitled = clean === 'active' || clean === 'past_due' || clean === 'trial';
  return entitled ? paidTokens : freeTokens;
}

function estimateTokens(text: string): number {
  const clean = String(text || '');
  const words = clean.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words * 1.33 + 12));
}

function estimateModelCost(params: { model?: string; promptTokens?: number; completionTokens?: number }): number {
  const model = String(params.model || '');
  const promptTokens = Number(params.promptTokens || 0);
  const completionTokens = Number(params.completionTokens || 0);
  const M = 1_000_000;
  let inputRate = 0;
  let outputRate = 0;
  if (model.startsWith('grok')) {
    inputRate = 3;
    outputRate = 15;
  } else if (model.startsWith('deepseek')) {
    inputRate = 0.27;
    outputRate = 1.1;
  } else if (model.startsWith('openai/gpt-oss')) {
    inputRate = 0.15;
    outputRate = 0.60;
  } else if (model.includes('70b') || model.startsWith('qwen') || model.startsWith('mistral')) {
    inputRate = 0.11;
    outputRate = 0.39;
  }
  const cost = (promptTokens * inputRate) / M + (completionTokens * outputRate) / M;
  return Math.round(cost * 10000) / 10000;
}

async function recordAiUsage(params: {
  email: string;
  agent: string;
  provider?: string;
  model?: string;
  promptTokens?: number;
  completionTokens?: number;
  status?: 'success' | 'error' | 'cache' | 'quota_exceeded' | 'fallback';
}): Promise<void> {
  try {
    const client = getServiceSupabaseClient();
    const email = String(params.email || '').trim().toLowerCase();
    if (!client || !email) return;
    const profile = await findProfileByEmail(client, email);
    if (!profile?.id) return;
    const isCostly = params.status === 'success' || params.status === 'cache';
    const costUsd = isCostly
      ? estimateModelCost({ model: params.model, promptTokens: params.promptTokens, completionTokens: params.completionTokens })
      : 0;
    await client.from('ai_usage').insert({
      user_id: profile.id,
      agent: String(params.agent || 'tutoring'),
      provider: String(params.provider || 'unconfigured'),
      model: String(params.model || 'unknown'),
      prompt_tokens: Number(params.promptTokens || 0),
      completion_tokens: Number(params.completionTokens || 0),
      cost_usd: Math.round(costUsd * 10000) / 10000,
      status: params.status || 'success',
    });
  } catch (e) {
    console.warn('AI usage record failed:', (e as any)?.message || e);
  }
}

async function getAiUsageSummary(email: string, agent?: string) {
  const empty = { calls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, costUsd: 0, byAgent: {} as Record<string, any> };
  const client = getServiceSupabaseClient();
  const emailNorm = String(email || '').trim().toLowerCase();
  if (!client || !emailNorm) return empty;
  try {
    const profile = await findProfileByEmail(client, emailNorm);
    if (!profile?.id) return empty;
    let query = client
      .from('ai_usage')
      .select('agent, provider, model, prompt_tokens, completion_tokens, cost_usd, status')
      .eq('user_id', profile.id)
      .gte('created_at', new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString());
    if (agent) query = query.eq('agent', String(agent));
    const { data, error } = await query.order('created_at', { ascending: false }).limit(1000);
    if (error || !data) return empty;
    const summary: any = { ...empty, byAgent: {} };
    for (const row of (data as any[]) || []) {
      const promptTokens = Number(row?.prompt_tokens || 0);
      const completionTokens = Number(row?.completion_tokens || 0);
      const costUsd = Number(row?.cost_usd || 0);
      summary.calls += 1;
      summary.promptTokens += promptTokens;
      summary.completionTokens += completionTokens;
      summary.totalTokens += promptTokens + completionTokens;
      summary.costUsd += costUsd;
      const key = String(row?.agent || 'unknown');
      summary.byAgent[key] = summary.byAgent[key] || { calls: 0, promptTokens: 0, completionTokens: 0, totalTokens: 0, costUsd: 0 };
      summary.byAgent[key].calls += 1;
      summary.byAgent[key].promptTokens += promptTokens;
      summary.byAgent[key].completionTokens += completionTokens;
      summary.byAgent[key].totalTokens += promptTokens + completionTokens;
      summary.byAgent[key].costUsd += costUsd;
    }
    return summary;
  } catch (e) {
    console.warn('AI usage summary failed:', (e as any)?.message || e);
    return empty;
  }
}

async function getAiQuota(email: string) {
  const client = getServiceSupabaseClient();
  const emailNorm = String(email || '').trim().toLowerCase();
  const profile: any = client && emailNorm ? await findProfileByEmail(client, emailNorm) : null;
  const admin = isAdminProfile(profile);
  const status = String(profile?.subscription_status || 'none').toLowerCase();
  const allowanceTokens = aiMonthlyAllowanceFor(status, admin);
  let used = 0;
  if (client && profile?.id) {
    try {
      const { data, error } = await client
        .from('ai_usage')
        .select('prompt_tokens, completion_tokens')
        .eq('user_id', profile.id)
        .gte('created_at', new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString())
        .limit(1000);
      if (!error && Array.isArray(data)) {
        for (const row of data as any[]) {
          used += Number(row?.prompt_tokens || 0) + Number(row?.completion_tokens || 0);
        }
      }
    } catch (e) {
      console.warn('AI usage quota read failed:', (e as any)?.message || e);
    }
  }
  const resetAt = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1).toISOString();
  return {
    status,
    enforced: true,
    allowanceTokens,
    usedTokens: used,
    remainingTokens: Math.max(0, allowanceTokens - used),
    resetAt,
    allowed: admin || used < allowanceTokens,
  };
}

async function runAiAgent(params: {
  agent: string;
  email: string;
  system?: string;
  user?: string;
  messages?: { role: string; content: string }[];
  jsonMode?: boolean;
  temperature?: number;
  timeoutMs?: number;
  maxTokens?: number;
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  cacheKey?: string;
  cacheTtlSeconds?: number;
}): Promise<{
  reply: string | null;
  cached: boolean;
  quotaExceeded: boolean;
  provider: string;
  model: string;
  usage: any;
  costUsd: number;
  quota: any;
}> {
  const agentKey = String(params.agent || 'tutoring');
  const preferred = AI_AGENT_PROVIDER[agentKey] || 'grok';
  const resolveLane = (name: 'grok' | 'deepseek' | 'groq') => {
    if (name === 'grok') {
      if (GROK_API_KEY) return { provider: 'grok', baseUrl: GROK_BASE_URL, apiKey: GROK_API_KEY, model: GROK_MODEL };
    }
    if (name === 'deepseek') {
      if (DEEPSEEK_API_KEY) return { provider: 'deepseek', baseUrl: DEEPSEEK_BASE_URL, apiKey: DEEPSEEK_API_KEY, model: DEEPSEEK_MODEL };
    }
    if (name === 'groq') {
      if (GROQ_API_KEY) return { provider: 'groq', baseUrl: GROQ_BASE_URL, apiKey: GROQ_API_KEY, model: GROQ_MODEL };
    }
    return null;
  };
  const resolved =
    resolveLane(preferred) ||
    resolveLane('grok') ||
    resolveLane('groq') ||
    resolveLane('deepseek');
  const providerLabel = resolved?.provider || 'unconfigured';
  const modelLabel = resolved?.model || String(params.model || '');
  const maxTokens = params.maxTokens ?? AI_AGENT_MAX_TOKENS[agentKey] ?? 4000;

  const quota = await getAiQuota(params.email);
  const estimatedPromptTokens =
    estimateTokens(`${params.system || ''}${params.user || ''}`) +
    (params.messages || []).reduce((acc: number, m: any) => acc + estimateTokens(m?.content || ''), 0);
  const estimatedCallTokens = estimatedPromptTokens + estimateTokens(String(maxTokens));
  const quotaExceeded = !quota.allowed || quota.usedTokens + estimatedCallTokens > quota.allowanceTokens;

  let reply: string | null = null;
  let cached = false;
  let costUsd = 0;
  let usage: any = null;

  if (quotaExceeded) {
    void recordAiUsage({ email: params.email, agent: agentKey, provider: providerLabel, model: modelLabel, status: 'quota_exceeded' });
    return { reply: null, cached: false, quotaExceeded: true, provider: providerLabel, model: modelLabel, usage: null, costUsd: 0, quota };
  }

  const usageRef: any = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
  const usageSink = (u: any) => {
    usageRef.promptTokens = Number(u?.promptTokens || 0);
    usageRef.completionTokens = Number(u?.completionTokens || 0);
    usageRef.totalTokens = Number(u?.totalTokens || 0) || usageRef.promptTokens + usageRef.completionTokens;
  };

  if (params.cacheKey) {
    const cachedReply = await getCache(params.cacheKey);
    if (typeof cachedReply === 'string' && cachedReply.trim()) {
      reply = cachedReply;
      cached = true;
      costUsd = 0;
      void recordAiUsage({ email: params.email, agent: agentKey, provider: providerLabel, model: modelLabel, promptTokens: 0, completionTokens: 0, status: 'cache' });
    }
  }

  if (!reply) {
    const result = await callChatCompletion({
      system: params.system,
      user: params.user,
      messages: params.messages,
      jsonMode: params.jsonMode,
      temperature: params.temperature,
      timeoutMs: params.timeoutMs,
      maxTokens,
      baseUrl: resolved?.baseUrl,
      apiKey: resolved?.apiKey,
      model: resolved?.model,
      usageSink,
    });
    reply = result;
    if (reply) {
      usage = { ...usageRef };
      costUsd = estimateModelCost({ model: modelLabel, promptTokens: usageRef.promptTokens, completionTokens: usageRef.completionTokens });
      if (params.cacheKey) await setCache(params.cacheKey, reply, params.cacheTtlSeconds || 900);
      void recordAiUsage({
        email: params.email,
        agent: agentKey,
        provider: providerLabel,
        model: modelLabel,
        promptTokens: usageRef.promptTokens,
        completionTokens: usageRef.completionTokens,
        status: 'success',
      });
    } else {
      void recordAiUsage({ email: params.email, agent: agentKey, provider: providerLabel, model: modelLabel, status: 'error' });
    }
  }

  return { reply, cached, quotaExceeded: false, provider: providerLabel, model: modelLabel, usage, costUsd, quota };
}

// ---------------------------------------------------------------------
// TUTORING OPENING MESSAGE — AI-generated personalized greeting
// ---------------------------------------------------------------------
app.post('/api/tutoring/opening', async (req: Request, res: Response) => {
  if (await rejectWithoutAgentAccess(req, res, 'tutoring', { skipTrialBump: true })) return;
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const subject = String(req.body?.subject || 'Mathematics').trim();
    const grade = String(req.body?.grade || 'Grade 12').trim();
    const topic = String(req.body?.topic || '').trim();
    const country = String(req.body?.country || 'US').trim();
    const state = String(req.body?.state || '').trim();
    const nation = String(req.body?.nation || '').trim();
    const firmamentProfile = await loadAuthoritativeFirmamentProfile(email, req.body?.firmamentProfile);
    const learnerRegion = await resolveLearnerRegion(email, { state, country, nation, grade });

    const system = buildFirmamentSystemPrompt({
      firmamentProfile,
      subject,
      grade: learnerRegion.grade || grade,
      language: 'English',
      userQuery: topic || subject,
      taskType: 'tutoring',
      country: learnerRegion.country || country,
      state: learnerRegion.state || state,
      nation: learnerRegion.nation || nation,
    });

    const userPrompt = topic
      ? `Generate a warm, friendly opening message for a new tutoring session locked to "${topic}" in ${subject} (${grade}). The message should: greet the learner by name, mention the topic, ask what they want to explore first. Keep it under 60 words. Do NOT use LaTeX.`
      : `Generate a warm, friendly opening message for a new tutoring session in ${subject} (${grade}). The message should: greet the learner by name, mention the subject, ask what topic they want to start with. Keep it under 60 words. Do NOT use LaTeX.`;

    const aiResult = await runAiAgent({
      agent: 'tutoring',
      email,
      system,
      user: userPrompt,
      temperature: 0.7,
      timeoutMs: 30000,
      maxTokens: 200,
    });

    if (aiResult.quotaExceeded) {
      return res.status(402).json({ error: 'Quota exceeded', code: 'AI_QUOTA_EXCEEDED' });
    }

    const reply = aiResult.reply || `${String(req.body?.name || req.body?.fullName || 'Student')}, I'm ready to help you with ${subject}. What topic shall we start with?`;
    return res.json({ opening: reply });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to generate opening.' });
  }
});

// ---------------------------------------------------------------------
// HEALTH & SECURE STATUS
// ---------------------------------------------------------------------
const supabaseServerUrl = process.env.SUPABASE_URL || '';
const supabaseServerAnonKey =
  process.env.SUPABASE_ANON_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_KEY ||
  '';
const supabaseServerJwt = process.env.SUPABASE_JWT_SECRET || process.env.SUPABASE_JWT || '';

function getSupabaseServerClient(req?: Request) {
  if (!supabaseServerUrl || !supabaseServerAnonKey) return null;
  const clientOptions: any = {};
  const authHeader = req?.headers?.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    clientOptions.global = { headers: { Authorization: authHeader } };
  }
  try {
    return createClient(supabaseServerUrl, supabaseServerAnonKey, clientOptions);
  } catch (err) {
    console.warn('Failed to initialize server Supabase client:', err);
    return null;
  }
}

function getServiceSupabaseClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || supabaseServerAnonKey || '';
  if (!supabaseServerUrl || !key) return null;
  try {
    return createClient(supabaseServerUrl, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  } catch (err) {
    console.warn('Failed to initialize service Supabase client:', err);
    return null;
  }
}

// ---------------------------------------------------------------------------
// AUTH — verify the caller's Supabase session JWT and derive identity from it.
// The client attaches `Authorization: Bearer <access_token>` to /api calls
// (see src/services/auth.ts installAuthFetch). Claimed emails in bodies/queries
// are NEVER trusted for identity when a verified session is available.
// AUTH_ENFORCEMENT=off disables the hard requirement (emergency escape hatch;
// dev/local mode without Supabase Auth keeps working because billing is off).
// ---------------------------------------------------------------------------
const AUTH_ENFORCED = String(process.env.AUTH_ENFORCEMENT || 'on').trim().toLowerCase() !== 'off';

interface AuthedUser {
  id: string;
  email: string;
}

const authUserCache = new Map<string, { user: AuthedUser | null; expiresAt: number }>();

async function getAuthedUser(req: Request): Promise<AuthedUser | null> {
  const header = String(req.headers.authorization || '');
  if (!header.toLowerCase().startsWith('bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token || token.length > 4096) return null;
  const cacheKey = createHash('sha256').update(token).digest('hex');
  const cached = authUserCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.user;
  let user: AuthedUser | null = null;
  try {
    const apiKey =
      process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || supabaseServerAnonKey;
    if (supabaseServerUrl && apiKey) {
      const r = await fetch(`${supabaseServerUrl.replace(/\/+$/, '')}/auth/v1/user`, {
        headers: { apikey: apiKey, Authorization: `Bearer ${token}` },
      });
      if (r.ok) {
        const j: any = await r.json().catch(() => null);
        if (j?.id && j?.email) {
          user = { id: String(j.id), email: String(j.email).trim().toLowerCase() };
        }
      }
    }
  } catch {
    user = null;
  }
  authUserCache.set(cacheKey, { user, expiresAt: Date.now() + 120_000 });
  if (authUserCache.size > 500) {
    const now = Date.now();
    for (const [k, v] of authUserCache) if (v.expiresAt <= now) authUserCache.delete(k);
  }
  return user;
}

/**
 * Returns the verified caller email, canonicalising req.body.email so every
 * downstream handler (region resolution, usage metering, profile lookup)
 * sees the authenticated identity — never a caller-claimed one.
 * Sends 401 and returns null when auth is enforced and no valid session exists.
 */
async function requireAuthedEmail(req: Request, res: Response): Promise<string | null> {
  const authed = await getAuthedUser(req);
  if (authed) {
    if (req.body && typeof req.body === 'object') req.body.email = authed.email;
    return authed.email;
  }
  if (AUTH_ENFORCED && subscriptionsConfigured() && getServiceSupabaseClient()) {
    res.status(401).json({ error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
    return null;
  }
  // Billing/auth not enforced (local dev): fall back to the claimed email.
  const claimed = String(
    req.body?.email || req.body?.userEmail || (req.query?.email as string) || '',
  )
    .trim()
    .toLowerCase();
  return claimed || null;
}

app.get('/api/ai/diagnostic', async (req: Request, res: Response) => {
  if (rejectUnlessOps(req, res)) return;
  const resolveLane = (name: 'grok' | 'deepseek' | 'groq') => {
    if (name === 'grok' && GROK_API_KEY) return { provider: 'grok', baseUrl: GROK_BASE_URL, apiKey: GROK_API_KEY, model: GROK_MODEL };
    if (name === 'deepseek' && DEEPSEEK_API_KEY) return { provider: 'deepseek', baseUrl: DEEPSEEK_BASE_URL, apiKey: DEEPSEEK_API_KEY, model: DEEPSEEK_MODEL };
    if (name === 'groq' && GROQ_API_KEY) return { provider: 'groq', baseUrl: GROQ_BASE_URL, apiKey: GROQ_API_KEY, model: GROQ_MODEL };
    return null;
  };
  const resolved = resolveLane('grok') || resolveLane('groq') || resolveLane('deepseek');
  if (!resolved) {
    return res.json({ ok: false, provider: 'unconfigured', model: '', error: 'No AI provider key is set on the server.' });
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    const r = await fetch(`${resolved.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${resolved.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: resolved.model, messages: [{ role: 'user', content: 'Reply with exactly: OK' }], max_tokens: 8, temperature: 0 }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    const text = await r.text();
    if (!r.ok) {
      return res.json({ ok: false, provider: resolved.provider, model: resolved.model, status: r.status, error: text.slice(0, 400) });
    }
    let content = '';
    try { content = JSON.parse(text)?.choices?.[0]?.message?.content || ''; } catch {}
    return res.json({ ok: Boolean(content && content.trim()), provider: resolved.provider, model: resolved.model, status: r.status, reply: String(content).trim().slice(0, 120) });
  } catch (err: any) {
    return res.json({ ok: false, provider: resolved.provider, model: resolved.model, error: err?.message || String(err) });
  }
});

app.get('/api/memory/status', async (req: Request, res: Response) => {
  const authed = await getAuthedUser(req);
  const email = authed?.email || ''; // never trust ?email= for another learner's counts
  const client = getServiceSupabaseClient();
  if (!client || !email) return res.json({ enabled: voyageConfigured(), personal: 0, regional: 0 });
  try {
    const profile = await findProfileByEmail(client, email);
    if (!profile?.id) return res.json({ enabled: voyageConfigured(), personal: 0, regional: 0 });
    const [{ count: personal }, { count: regional }] = await Promise.all([
      client.from('question_memory').select('id', { count: 'exact', head: true }).eq('user_id', profile.id),
      client.from('question_memory').select('id', { count: 'exact', head: true }).is('user_id', null),
    ]);
    return res.json({ enabled: voyageConfigured(), personal: personal || 0, regional: regional || 0 });
  } catch {
    return res.json({ enabled: voyageConfigured(), personal: 0, regional: 0 });
  }
});

app.get('/api/health', (req: Request, res: Response) => {
  // Minimal public liveness probe — no provider/model/config recon for strangers.
  // Full diagnostics remain available to the owner via the ops token below.
  if (isOpsRequest(req)) {
    return res.json({
      status: 'online',
      app: 'MyTutorZA Backend Engine',
      groqConfigured: !!GROQ_API_KEY,
      deepseekConfigured: !!DEEPSEEK_API_KEY,
      grokConfigured: !!GROK_API_KEY,
      supabaseConfigured: !!(supabaseServerUrl && supabaseServerAnonKey),
      upstashConfigured: !!(UPSTASH_URL && UPSTASH_TOKEN),
      webSearchConfigured: webSearchConfigured(),
      voyageConfigured: voyageConfigured(),
      buildId: BUILD_ID,
    });
  }
  res.json({ status: 'online', buildId: BUILD_ID });
});

app.get('/api/supabase/status', (req: Request, res: Response) => {
  res.json({
    configured: !!(supabaseServerUrl && supabaseServerAnonKey),
    rlsReady: true,
  });
});

// Timeout helper to prevent HeadersTimeoutError from long-running AI generation
async function callWithTimeout<T>(promise: Promise<T>, timeoutMs: number = 10000): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeoutPromise = new Promise<T>((_, reject) => {
    timer = setTimeout(() => reject(new Error('AI generation timed out')), timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    clearTimeout(timer);
  });
}

function getAuthenticDBEPaper(
  subject: string,
  grade: string,
  paperType: string,
  dur: number,
  topic?: string,
) {
  const isMathLit = subject.toLowerCase().includes('literacy');
  const isPhysics =
    subject.toLowerCase().includes('physical') || subject.toLowerCase().includes('science');
  const isEnglish =
    subject.toLowerCase().includes('english') || subject.toLowerCase().includes('language');
  const isAccounting = subject.toLowerCase().includes('accounting');

  if (isMathLit) {
    return {
      title: `${grade} Mathematical Literacy ${paperType}`,
      subject,
      grade,
      examType: paperType,
      durationMinutes: dur,
      totalMarks: dur === 30 ? 25 : dur === 60 ? 50 : 100,
      instructions: [
        'Answer ALL the questions.',
        'Use the ANNEXURES provided where applicable.',
        'An approved non-programmable calculator may be used.',
        'Round off all final answers to TWO decimal places.',
      ],
      sections: [
        {
          title: 'SECTION A: Basic Calculations & Terminology (Finance & Tax)',
          description:
            'Short objective questions on SARS taxation, VAT and percentage calculations.',
          totalMarks: 15,
          questions: [
            {
              id: 'lit-1-1',
              number: '1.1',
              section: 'Section A',
              prompt:
                'A solar power inverter system is priced at R14 950,00 excluding VAT. Calculate the total price including 15% South African VAT.',
              type: 'calculation' as const,
              marks: 3,
              rubric:
                '1 mark: VAT formula (Amount × 1,15), 1 mark: Substitution 14950 × 1,15, 1 mark: Final answer R17 192,50.',
              examinerTrap:
                'Students often calculate 15% but forget to add it back to the original price.',
              solution: 'VAT Inclusive = R14 950 × 1,15 = R17 192,50',
            },
            {
              id: 'lit-1-2',
              number: '1.2',
              section: 'Section A',
              prompt:
                'Define the term "Primary Rebate" as used by the South African Revenue Service (SARS).',
              type: 'short' as const,
              marks: 2,
              rubric:
                '2 marks: Full definition stating standard tax deduction allowed for all taxpayers.',
              examinerTrap:
                'Confusing a tax rebate (deduction from tax payable) with a tax deduction (deduction from gross income).',
              solution:
                'A statutory tax relief discount deducted directly from the calculated tax payable for all individual taxpayers under 65 years old.',
            },
          ],
        },
        {
          title: 'SECTION B: Maps, Plans, Scale & Measurements',
          description: 'Context-based calculations on distance, scale ratios, and capacity.',
          totalMarks: 25,
          questions: [
            {
              id: 'lit-2-1',
              number: '2.1',
              section: 'Section B',
              prompt:
                'On a topographical hiking map with a scale of 1 : 50 000, the distance between Sentinel Peak and Tugela Falls measures 7,6 cm with a ruler. Calculate the actual ground distance in kilometers (km).',
              type: 'calculation' as const,
              marks: 4,
              rubric:
                '1 mark: Multiplication 7,6 × 50 000 = 380 000 cm, 1 mark: Division by 100 to meters (3 800 m), 1 mark: Division by 1 000 to km, 1 mark: Final answer 3,8 km.',
              examinerTrap:
                'Dividing by 10 000 instead of 100 000 to convert centimeters directly to kilometers.',
              solution:
                'Real distance = 7,6 cm × 50 000 = 380 000 cm.\n380 000 cm ÷ 100 000 = 3,8 km.',
            },
          ],
        },
        {
          title: 'SECTION C: Data Handling & Financial Decisions',
          description: 'Complex financial scenario comparing hire purchase versus personal loan.',
          totalMarks: 10,
          questions: [
            {
              id: 'lit-3-1',
              number: '3.1',
              section: 'Section C',
              prompt:
                'A learner purchases a refrigerator with a cash price of R8 500 on Hire Purchase. Terms: 10% cash deposit, 36 equal monthly installments of R345,00. Calculate the total interest paid and evaluate if this is cost-effective.',
              type: 'calculation' as const,
              marks: 6,
              rubric:
                '1 mark: Deposit = R850, 1 mark: Total installments = 36 × 345 = R12 420, 1 mark: Total cost = R13 270, 2 marks: Total interest = R13 270 - R8 500 = R4 770, 1 mark: Valid evaluation.',
              examinerTrap:
                'Forgetting to include the 10% deposit in the total money paid.',
              solution:
                'Deposit = 10% of R8 500 = R850.\nInstallments = 36 × R345 = R12 420.\nTotal HP Cost = R850 + R12 420 = R13 270.\nTotal Interest Paid = R13 270 - R8 500 = R4 770 (over 56% interest).',
            },
          ],
        },
      ],
    };
  }

  // Default: Pure Mathematics authentic NSC paper
  return {
    title: `${grade} ${subject} ${paperType}`,
    subject,
    grade,
    examType: paperType,
    durationMinutes: dur,
    totalMarks: dur === 30 ? 25 : dur === 60 ? 50 : 100,
    instructions: [
      'Answer ALL the questions.',
      'Clearly show ALL calculations, diagrams, and graphs used in determining your answers.',
      'Answers only will NOT necessarily be awarded full marks.',
      'An approved scientific calculator may be used unless stated otherwise.',
      'Round off all final answers to TWO decimal places where appropriate.',
    ],
    sections: [
      {
        title: 'SECTION A: Objective Concepts & Number Patterns',
        description: 'Nature of roots, quadratic equations, and geometric sequences.',
        totalMarks: 15,
        questions: [
          {
            id: 'q1-1',
            number: '1.1',
            section: 'Section A',
            prompt: 'Which of the following describes the roots of 2xÂ² - 4x + 5 = 0?',
            type: 'mcq' as const,
            options: [
              'A: Real, rational, and equal',
              'B: Real, irrational, and unequal',
              'C: Non-real (imaginary)',
              'D: Real, rational, and unequal',
            ],
            marks: 3,
            rubric:
              '1 mark: Discriminant formula Î” = bÂ² - 4ac, 1 mark: Calculation Î” = -24, 1 mark: Correct deduction (C).',
            examinerTrap:
              'Students often forget the brackets around (-4)Â², writing -16 instead of +16, leading to an incorrect positive discriminant.',
            solution:
              'Î” = (-4)Â² - 4(2)(5) = 16 - 40 = -24. Since Î” < 0, roots are non-real. Correct answer is C.',
          },
          {
            id: 'q1-2',
            number: '1.2',
            section: 'Section A',
            prompt:
              'Given the geometric sequence: 7; 14; 28; ... Write down the value of the common ratio r and determine the 8th term (Tâ‚ˆ).',
            type: 'short' as const,
            marks: 3,
            rubric:
              '1 mark: Common ratio r = 2, 1 mark: Formula T_n = aÂ·r^(n-1), 1 mark: Tâ‚ˆ = 7(2)‘ = 896.',
            examinerTrap:
              'Confusing common difference d with ratio r or writing 7(2)’ instead of (n-1).',
            solution: 'r = Tâ‚‚ / Tâ‚ = 14 / 7 = 2.\nTâ‚ˆ = 7 × 2‘ = 7 × 128 = 896.',
          },
        ],
      },
      {
        title: 'SECTION B: Functions, Calculus & Financial Mathematics',
        description: 'Differentiation from first principles and annuity calculations.',
        totalMarks: 25,
        questions: [
          {
            id: 'q2-1',
            number: '2.1',
            section: 'Section B',
            prompt: 'Differentiate f(x) = 2xÂ² - 3x from first principles.',
            type: 'calculation' as const,
            marks: 5,
            rubric:
              "1 mark: Definition f'(x) = lim_{h->0} [f(x+h) - f(x)]/h, 1 mark: Expansion 2(x+h)Â² - 3(x+h), 1 mark: Simplification 4xh + 2hÂ² - 3h, 1 mark: Factorising h out, 1 mark: Limit evaluation 4x - 3.",
            examinerTrap:
              'Dropping the limit notation lim_{h->0} before the final line loses a critical notation mark in NSC papers.',
            solution:
              "f(x+h) = 2(x+h)Â² - 3(x+h) = 2xÂ² + 4xh + 2hÂ² - 3x - 3h\nf(x+h) - f(x) = 4xh + 2hÂ² - 3h\nf'(x) = lim_{h->0} [h(4x + 2h - 3)] / h = lim_{h->0} (4x + 2h - 3) = 4x - 3.",
          },
          {
            id: 'q2-2',
            number: '2.2',
            section: 'Section B',
            prompt:
              'Ayanda takes out a home loan of R1 250 000 at an interest rate of 11,25% p.a. compounded monthly over 20 years. Calculate her equal monthly repayment installment x.',
            type: 'calculation' as const,
            marks: 4,
            rubric:
              '1 mark: Present value annuity formula, 1 mark: i = 0,1125/12 and n = 240, 1 mark: Substitution, 1 mark: Final monthly installment R13 124,19.',
            examinerTrap:
              'Using the future value annuity formula instead of present value for a home mortgage loan.',
            solution:
              'P_v = x[1 - (1 + i)^(-n)] / i\n1 250 000 = x[1 - (1 + 0,1125/12)^(-240)] / (0,1125/12)\nx = R13 124,19 per month.',
          },
        ],
      },
      {
        title: 'SECTION C: Cubic Function Analysis & Optimization',
        description: 'Turning points, points of inflection and tangents.',
        totalMarks: 10,
        questions: [
          {
            id: 'q3-1',
            number: '3.1',
            section: 'Section C',
            prompt:
              'Given the cubic function f(x) = xÂ³ - 3xÂ² - 9x + 5. Determine the coordinates of the turning points and classify them as local maximum or minimum.',
            type: 'calculation' as const,
            marks: 6,
            rubric:
              "1 mark: f'(x) = 3xÂ² - 6x - 9, 1 mark: Setting 3(x - 3)(x + 1) = 0, 1 mark: x = 3 and x = -1, 1 mark: y = -22 and y = 10, 2 marks: Classification (-1; 10) local max, (3; -22) local min.",
            examinerTrap:
              'Substituting x values into the derivative instead of the original function f(x) to find turning point y-coordinates.',
            solution:
              "f'(x) = 3xÂ² - 6x - 9 = 0 âŸ¹ xÂ² - 2x - 3 = 0 âŸ¹ (x - 3)(x + 1) = 0\nx = 3 or x = -1.\nf(-1) = (-1)Â³ - 3(-1)Â² - 9(-1) + 5 = 10 âŸ¹ (-1; 10) is a local maximum.\nf(3) = 27 - 27 - 27 + 5 = -22 âŸ¹ (3; -22) is a local minimum.",
          },
        ],
      },
    ],
  };
}

/**
/**
 * Short, stable hash for cache keys (LLM replies, source slices).
 */
function hashForCache(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 40);
}

app.post('/api/tutoring/chat', async (req: Request, res: Response) => {
  try {
    if (await rejectWithoutAgentAccess(req, res, 'tutoring')) return;
    const {
      message,
      subject,
      grade,
      previousMark,
      language,
      textbook,
      history,
      homeworkMode,
      askMode,
      lockedTopic,
      pdf,
      sourceId,
      sessionId,
      state,
      country,
      nation,
      includeWeb,
      email: bodyEmail,
    } = req.body || {};

    const email = String(bodyEmail || '').trim().toLowerCase();
    const firmamentProfile = await loadAuthoritativeFirmamentProfile(email, req.body?.firmamentProfile);
    const bodyTitle = String(req.body?.title || '').trim();
    const cleanMessage = String(message || '').trim().slice(0, 6000);

    if (!cleanMessage) {
      return res.status(400).json({ error: 'Message is required' });
    }

    const cleanTopic = String(lockedTopic || bodyTitle || '').trim().slice(0, 300);
    const requestedSessionId =
      typeof sessionId === 'string' && /^[0-9a-fA-F-]{16,64}$/.test(sessionId) ? sessionId : undefined;
    const requestedSourceId =
      typeof sourceId === 'string' && /^[0-9a-fA-F-]{16,64}$/.test(sourceId) ? sourceId : undefined;

    const targetLang = language || 'English';
    const mark = previousMark !== undefined ? Number(previousMark) : 50;
    const cleanSubject = String(subject || 'Mathematics');
    const cleanGrade = String(grade || 'Grade 12');
    // STATE+SUBJECT HARD LOCK: signup state (DB) fills any missing body fields.
    const learnerRegion = await resolveLearnerRegion(email, { state, country, nation, grade: cleanGrade });
    const effState = learnerRegion.state || String(state || '');
    const effCountry = learnerRegion.country || country;
    const effNation = learnerRegion.nation || nation;

    // -----------------------------------------------------------------
    // 1. CONTEXT + SOURCE + HISTORY IN PARALLEL (single round-trip).
    //    History is rebuilt from the database only when the client has
    //    none (page reload / resumed session).
    // -----------------------------------------------------------------
    const resolveSource = async () => {
      if (requestedSourceId) {
        const stored = await getTutoringSource(email, requestedSourceId);
        if (stored) return stored;
      }
      if (pdf && String(pdf.text || '').trim()) {
        return {
          name: String(pdf.name || 'uploaded source').trim(),
          text: String(pdf.text).slice(0, 400000),
          tableOfContents: Array.isArray(pdf.tableOfContents) ? pdf.tableOfContents : [],
        };
      }
      return null;
    };

    const [learningHistory, resolvedSource, memoryContext, stateReferenceContext] = await Promise.all([
      getLearningHistory(email, cleanSubject),
      resolveSource(),
      recallQuestionMemory({
        email,
        question: cleanMessage,
        topic: cleanTopic,
        subject: cleanSubject,
        grade: cleanGrade,
        country: effCountry,
        state: effState,
        nation: effNation,
      }),
      recallStateReference({
        state: effState,
        subject: cleanSubject,
        grade: cleanGrade,
        query: `${cleanTopic} ${cleanMessage}`,
      }),
    ]);

    let sessionSource: { id?: string; name: string; text: string; tableOfContents?: any[] } | null =
      resolvedSource;

    let historyMessages: { role: string; content: string }[] = Array.isArray(history)
      ? history
          .slice(-8)
          .map((h: any) => ({
            role: h?.sender === 'user' ? 'user' : 'assistant',
            content: String(h?.text || '').trim().slice(0, 900),
          }))
          .filter((m: any) => m.content)
      : [];

    if (historyMessages.length === 0 && requestedSessionId) {
      historyMessages = await loadTutoringHistory(email, requestedSessionId, 8);
    }

    const tocTitles = Array.isArray(sessionSource?.tableOfContents)
      ? (sessionSource!.tableOfContents as any[])
          .map((entry) => (typeof entry === 'string' ? entry : String(entry?.title || '')))
          .filter(Boolean)
      : [];

    // -----------------------------------------------------------------
    // 2. KNOWLEDGE ROUTER (deterministic, zero extra LLM calls)
    //    A. uploaded PDF RAG — measure topic coverage (lexical)
    //    B. bounded web fallback — only when:
    //         (a) the learner explicitly asked for web examples, OR
    //         (b) the message is time-sensitive, OR
    //         (c) the uploaded source covers NOTHING of this request
    //    C. otherwise: the locked topic + curriculum + training data only
    // -----------------------------------------------------------------
    const sourceQuery = `${cleanTopic} ${cleanMessage}`;
    let sourceText = '';
    let sourceCoverage = 0;
    let sourceChunks: { text: string; bestScore: number; coverageCount: number } = { text: '', bestScore: 0, coverageCount: 0 };
    if (sessionSource) {
      // Prefer semantic retrieval (Voyage + pgvector) when available; fall
      // back to lexical chunking otherwise.
      const vecChunks = voyageConfigured()
        ? await retrieveDocumentChunks(email, cleanSubject, sourceQuery, 8)
        : [];
      const filteredVec = sessionSource.name
        ? vecChunks.filter((c) => c.document_name === sessionSource.name)
        : vecChunks;
      const chosenVec = filteredVec.length ? filteredVec : vecChunks;
      if (chosenVec.length) {
        sourceText = chosenVec.map((c) => c.content).join('\n\n[...]\n\n');
        sourceCoverage = Math.max(1, Math.round((chosenVec[0]?.similarity || 0) * 10));
      } else {
        sourceChunks = selectSourceChunksWithScore(String(sessionSource.text || ''), sourceQuery);
        sourceText = sourceChunks.text;
        sourceCoverage = sourceChunks.bestScore;
      }
    }

    let webSnippets: { title: string; url: string; snippet: string }[] | null = null;
    const wantsWeb =
      Boolean(includeWeb) ||
      detectNeedsWeb(cleanMessage) ||
      Boolean(sessionSource && sourceCoverage === 0);

    if (wantsWeb) {
      const webCacheKey = `web:${hashForCache(`${cleanTopic}||${cleanMessage}||${String(country || '')}||${String(state || '')}`)}`;
      const cachedWeb = await getCache(webCacheKey);
      if (Array.isArray(cachedWeb) && cachedWeb.length > 0) {
        webSnippets = cachedWeb;
      } else {
        try {
          webSnippets = await searchWeb(
            `${cleanTopic} ${cleanMessage}`.slice(0, 300),
            3,
            String(effCountry || '').toUpperCase() === 'US' ? usResearchDomainsFor(effState) : undefined
          );
          if (webSnippets?.length) {
            await setCache(webCacheKey, webSnippets, 60 * 60 * 12); // 12h TTL: reuse is free
          }
        } catch {
          webSnippets = null;
        }
      }
    }

    // -----------------------------------------------------------------
    // 3. SYSTEM PROMPT: stable base → progress → role → modes → knowledge →
    //    session contract LAST (highest recency / priority).
    // -----------------------------------------------------------------
    let systemInstruction = buildFirmamentSystemPrompt({
      firmamentProfile,
      subject: cleanSubject,
      grade: cleanGrade,
      previousMark: mark,
      language: targetLang,
      state: effState,
      country: effCountry,
      nation: effNation,
      textbook,
      // Curriculum retrieval is filtered by the LOCKED TOPIC, never by an
      // arbitrary user message, so it cannot pull in off-topic chapters.
      userQuery: cleanTopic || cleanSubject,
      taskType:
        Boolean(req.body?.teachMode) || /\\bteach( me| this| the)?\\b/i.test(cleanMessage)
          ? 'teach'
          : 'tutoring',
    });

    systemInstruction += `\n\n${buildLearningHistoryBlock(learningHistory)}`;
    if (memoryContext) systemInstruction += memoryContext;
    if (stateReferenceContext) systemInstruction += stateReferenceContext;
    systemInstruction += `

TUTORING AGENT ROLE LOCK (NON-NEGOTIABLE):
- Write all math in plain text using standard symbols: use / for division, ^ for powers, sqrt() for square roots, and normal parentheses. Example: write (x^2 + 2x + 1) / (x + 1) instead of using fraction notation. Do not use dollar signs or backslash commands for math.
- This is the TUTORING AGENT, not the Study Agent and not the Exam Agent.
- Purpose: build deep, holistic and comprehensive understanding of knowledge, the subject, the curriculum, and what the curriculum expects of the learner.
- SOCRATIC CLARITY MANDATE — clarity comes first; guide briefly, dive deep into their minds and cognitive abilities to cement and put in the understanding, the conclusion, the logic, then state the final answer plainly with full reasoning. Never leave the learner without a clear resolution.
- Do not convert this into a study note pack, flashcard drill, quiz drill or exam paper. The Study Agent owns gap-closing and recall; the Exam Agent owns assessment simulation.
`;

    systemInstruction += `

OPENING MESSAGE FORMAT (NON-NEGOTIABLE — FIRST TUTORING TURN):
- If no tutor messages exist yet in this conversation (the learner is starting fresh), your FIRST reply is a warm, friendly opening message.
- It must read like a warm, caring human tutor speaking directly to the learner — never like an internal system log, engineering note, or clinical diagnostic.
- NEVER use internal framework terminology in the opening message or early tutoring dialogue: no "Firmament", "Guardrail", "calibrated", "Baseline", "Scaffold", "diagnostic", "cognitive profile", "Life Path", "Mercury", "Archetype", "Engine", "profile score", "scaffold tier", or similar internal labels. Use plain, warm, age-appropriate language instead.
- Tailor the opening to THIS learner through their firmament profile: reflect their preferred learning modality (auditory → conversational/verbal storytelling; visual → imagery; kinesthetic → hands-on; logical-rule → structured reasoning) and their archetype energy, and match remedial vs advancement tone (gentle, confidence-building, simpler for remedial; confident and challenging for advancement).
- Keep vocabulary age-appropriate for a ${cleanGrade} learner studying ${cleanSubject}; warm, encouraging, clear — zero jargon.
- Greet the learner by first name where known, show warmth, then invite them to share the topic or ask their first question.
- Do not turn the opening into a Socratic question yet; just welcome, personalise, and hand the floor back warmly.
- On every later turn, keep the same warm, age-appropriate tone; internal firmament mechanics may inform your questioning, but the learner must never hear them.`;

    let extraModeInstruction = '';
    if (homeworkMode)
      extraModeInstruction +=
        "\nHOMEWORK MODE ACTIVE: Evaluate the student's submitted work, pinpoint errors, guide correction, then give the correct final answer with clear steps. Stay inside the session's locked topic.";
    if (askMode)
      extraModeInstruction +=
        "\nASK MODE ACTIVE: Opening should be synonymous with: What is it that you don't understand? Feel free to open up. Stay inside the session's locked topic.";
    if (extraModeInstruction) systemInstruction += extraModeInstruction;

    if (sessionSource) {
      const tocList = tocTitles.slice(0, 24).join(' | ');

      systemInstruction += `

UPLOADED SOURCE / RAG CONTEXT (FIRST CONTEXT — "THE HOLY GRAIL"):
- An uploaded source was provided for this session: "${String(sessionSource.name || 'uploaded source').trim()}".
- Source table of contents: ${tocList || '(not detected)'}.
- Retrieved source content (most relevant to the locked topic): ${
        sourceText || '(no extractable text content was provided).'
      }
- Source coverage for this request: ${sourceCoverage} matching chunk(s).
- THE UPLOADED SOURCE IS THE FIRST CONTEXT AND THE HOLY GRAIL FOR THIS TUTORING SESSION. Tutor the student on the locked topic using this uploaded source as the primary grounding.
- Use internet knowledge only to provide further clarity and emphasis on what the uploaded source says about the topic.
- If the uploaded source has no content relevant to the locked topic, say so briefly and fall back to internet-based knowledge strictly specific to the locked topic.`;
    }

    // LEARNER DOCUMENT CONTEXT (Firmament-grounded documents): injected from the
    // learner's saved documents (Supabase tutoring_sources) so the AI is bound to
    // THEIR curriculum material, not just the generic curriculum directive.
    try {
      const learnerDocs = await getLearnerDocuments(
        email,
        cleanSubject,
        cleanGrade,
        country,
        state,
        nation,
      );
      if (learnerDocs.length > 0) {
        const docBlocks = (await Promise.all(
          learnerDocs.map(async (d) => {
            const chunks = selectSourceChunksWithScore(d.text, `${cleanTopic} ${cleanMessage}`, 6000);
            const content = chunks.text || (d.text || '').slice(0, 6000);
            return `DOCUMENT: "${d.name}" (${d.docType || 'general'})\nRELEVANT CONTENT: ${content}\nCOVERAGE: ${chunks.bestScore}\n`;
          }),
        ));
        systemInstruction += `

LEARNER DOCUMENT CONTEXT (AUTHORITATIVE FOR THIS LEARNER):
The following documents are saved for this learner and are authoritative curriculum material for ${cleanSubject} ${cleanGrade}.
Tutor using these documents first. Do not contradict them unless the learner asks about newer material.

${docBlocks.join('\n---\n')}

INSTRUCTION: Ground the response for "${cleanTopic}" in the above documents. Use general knowledge or internet search only to fill gaps not covered by the documents.`;

        systemInstruction += `

SOURCE OVERRIDE FOR LEARNER DOCUMENTS: if an uploaded source exists, it takes priority for that session; otherwise use the learner documents above.`;
      }
    } catch (docErr: any) {
      console.warn('Learner document context injection skipped:', docErr?.message || docErr);
    }

    if (webSnippets && webSnippets.length > 0) {
      const snippetBlock = webSnippets
        .map(
          (s, i) =>
            `${i + 1}. ${String(s.title || 'Untitled').slice(0, 150)} — ${String(s.snippet || '').slice(0, 400)} (source: ${String(s.url || '').slice(0, 120)})`,
        )
        .join('\n');

      systemInstruction += `

WEB SNIPPETS (bounded search, fetched live — the ONLY permitted internet references):
${snippetBlock}
- Use these snippets ONLY to clarify or ground the locked topic "${cleanTopic}".
- If snippets conflict with the uploaded source, the uploaded source wins.
- If they add anything beyond the topic, ignore it.
- Never present snippet text verbatim at length; paraphrase, then attribute to the source briefly.`;
    }

    const offTopicHint = isPossiblyOffTopic(cleanMessage, cleanTopic, tocTitles, cleanSubject);

    systemInstruction += `\n\n${buildTutoringSessionScope({
      lockedTopic: cleanTopic,
      subject: cleanSubject,
      grade: cleanGrade,
      hasSource: Boolean(sessionSource),
      sourceName: sessionSource?.name,
      sourceToc: tocTitles,
      offTopicHint,
    })}`;

    // -----------------------------------------------------------------
    // 4. LLM CALL with response cache (repeat prompts cost $0) and
    //    tight output/cost caps for Socratic tutoring.
    // -----------------------------------------------------------------
    const cacheKey = `tutoring:reply:${hashForCache(
      [
        // Per-user + per-session cache isolation (shared-machine safe).
        hashForCache(email),
        requestedSessionId || 'anon',
        includeWeb ? 'web' : '',
        DEEPSEEK_MODEL,
        cleanSubject,
        cleanGrade,
        targetLang,
        country || '',
        state || '',
        firmamentProfile?.cognitiveScore || '',
        firmamentProfile?.mercury?.element || '',
        homeworkMode ? 'hw' : '',
        askMode ? 'ask' : '',
        cleanTopic,
        cleanMessage,
        historyMessages
          .slice(-4)
          .map((m) => `${m.role}:${m.content}`)
          .join('|'),
        sessionSource
          ? `${sessionSource.name}:${hashForCache(String(sessionSource.text || '').slice(0, 5000))}`
          : 'no-source',
      ].join('||'),
    )}`;

    let reply: string | null = null;
    let replySource = 'deepseek';

    // AI USAGE METERING GATE — provider abstraction → provider adapter →
    // ai_usage persistence → per-user monthly quota → cost cap.
    const aiResult = await runAiAgent({
      agent: 'tutoring',
      email,
      system: systemInstruction,
      messages: historyMessages,
      user: cleanMessage,
      temperature: 0.35,
      timeoutMs: GROK_API_KEY ? 90000 : 45000,
      maxTokens: 8000,
      cacheKey,
      cacheTtlSeconds: 900,
    });

    reply = aiResult.reply;
    replySource = aiResult.cached ? 'cache' : aiResult.provider;

    if (aiResult.quotaExceeded) {
      return res.status(402).json({
        error: 'Your AI usage limit for this month has been reached. Subscribe to continue learning with the AI tutor.',
        code: 'AI_QUOTA_EXCEEDED',
        quota: aiResult.quota,
      });
    }

    if (!reply) {
      const fallbackCurriculum = describeCurriculum(country, state, nation);
      const greeting = fallbackCurriculum.isUS
        ? 'Hi there!'
        : fallbackCurriculum.isUK
        ? 'Hello!'
        : 'Sawubona!';
      reply = `${greeting} Let's stay with "${cleanTopic || cleanSubject}". ${
        sessionSource ? `I have "${sessionSource.name}" loaded as our source. ` : ''
      }What is the first definition, rule or step you would write down for it?`;
      replySource = 'topic-locked-fallback';
    }

    // Long-term semantic memory: store this Q&A so the tutor gets more
    // precise and personalised over time (personal + region-scoped).
    if (replySource !== 'topic-locked-fallback') {
      void saveQuestionMemory({
        email,
        question: cleanMessage,
        answer: reply,
        topic: cleanTopic,
        subject: cleanSubject,
        grade: cleanGrade,
        country,
        state,
        nation,
        firmamentProfile,
        agent: 'tutoring',
      });
    }

    // Trial metering: count the AI reply that was actually delivered.
    void bumpTrialUsage(email, 'tutoring', 'ai');

    // Persist the exchange against ONE session row (never one row per message).
    const savedTutoringSessionId = await saveTutoringSession({
      email,
      sessionId: requestedSessionId,
      subject: cleanSubject,
      grade: cleanGrade,
      language: targetLang,
      title: bodyTitle,
      topic: cleanTopic,
      mode: req.body?.teachMode ? 'teach' : 'tutoring',
      source: sessionSource,
      messages: [
        { role: 'user', content: cleanMessage },
        { role: 'assistant', content: reply },
      ],
    });

    // Fire-and-forget: extract learning signals into the shared
    // study_sessions profile (struggle regex gate + 3-turn cadence + hard cap).
    // Never blocks the reply; silently no-ops if the DDL isn't applied yet.
    void maybeExtractLearningSignals({
      email,
      subject: cleanSubject,
      grade: cleanGrade,
      topic: cleanTopic,
      userMessage: cleanMessage,
      assistantReply: reply,
      messageCount: historyMessages.length + 2,
    }).catch(() => {});

    return res.json({
      reply,
      source: replySource,
      cached: replySource === 'cache',
      sessionId: savedTutoringSessionId || requestedSessionId || null,
      sourceId: requestedSourceId || null,
      sourceResolved: Boolean(sessionSource),
      // Tells the client to fall back to inline text on the next turn when the
      // server could not load a previously ingested source (e.g. DDL missing).
      sourceMissing: Boolean(requestedSourceId) && !sessionSource,
      offTopicFlagged: offTopicHint,
      webUsed: Boolean(webSnippets && webSnippets.length > 0),
      webCount: webSnippets?.length || 0,
      webConfigured: webSearchConfigured(),
    });
  } catch (err: any) {
    console.error('Tutoring API error:', err);
    const safeTopic = String(req.body?.lockedTopic || req.body?.title || '').trim();
    return res.json({
      reply: safeTopic
        ? `Let us keep this session on "${safeTopic}". What is the first step or idea you would write down?`
        : 'Let us work through this together step by step. What is the fundamental formula or theorem we should apply first?',
      source: 'safe-fallback',
      sessionId: null,
    });
  }
});

// ---------------------------------------------------------------------
// 1A-2. TUTORING SOURCE INGEST (PDF / TEXT -> PARSE -> RAG -> SUPABASE & UPSTASH)
// Parses an uploaded textbook/source, extracts readable text + a table of
// contents, and caches the source metadata in Upstash for fast reuse.
// ---------------------------------------------------------------------
app.post('/api/tutoring/source/ingest', async (req: Request, res: Response) => {
  try {
    if (await rejectWithoutAgentAccess(req, res)) return;

    const { name, base64, text: clientText, topic, subject, grade } = req.body || {};
    const pageCount = Number(req.body?.pageCount || 0);
    const email = String(req.body?.email || '').trim().toLowerCase();
    const fileName = String(name || '').trim() || 'uploaded-source';
    const cleanTopic = String(topic || '').trim().slice(0, 300);

    let text = '';
    if (clientText && String(clientText).trim().length > 0) {
      text = String(clientText).trim();
    } else {
      const encoded = String(base64 || '').replace(/^data:[^;]+;base64,/, '');
      if (!encoded) return res.status(400).json({ error: 'Source file or text is required.' });
      const buffer = Buffer.from(encoded, 'base64');
      if (!buffer.length) return res.status(400).json({ error: 'Could not read the uploaded source.' });
      if (buffer.length > 15 * 1024 * 1024) {
        return res.status(413).json({ error: 'Source is too large. Please upload a file under 15MB.' });
      }
      if (/\.pdf$/i.test(fileName)) {
        text = await extractPdfTextFromBuffer(buffer);
      } else {
        text = buffer.toString('utf8');
      }
    }

    text = text
      .replace(/\u0000/g, ' ')
      .replace(/\r/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (!text) {
      return res.status(422).json({ error: 'No readable text could be extracted. This may be a scanned/image PDF. Please upload a text-based PDF or paste the text.' });
    }

    // Cap stored text (â‰ˆ400k chars â‰ˆ 100k tokens) so one textbook cannot
    // blow up request/database sizes. RAG selects the relevant slices.
    if (text.length > 400000) text = text.slice(0, 400000);

    const tableOfContents = detectTOC(text).slice(0, 40);
    const contentHash = createHash('sha256').update(text).digest('hex');
    const sourceKey = `tutoring:source:${contentHash.slice(0, 32)}`;

    // Freemium limits: free users get 3 docs max, 50 pages max per doc.
    const freemiumClient = getServiceSupabaseClient();
    if (freemiumClient && email) {
      const freemiumProfile = await findProfileByEmail(freemiumClient, email);
      const freemiumAccess = freemiumProfile ? computeBillingAccess(freemiumProfile, true) : { active: false, status: 'none' };
      const isPaidUser = freemiumAccess.active && freemiumAccess.status !== 'trial';
      if (!isPaidUser) {
        const { count: docCount } = await freemiumClient
          .from('tutoring_sources')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', freemiumProfile?.id);
        if ((docCount || 0) >= 3) {
          return res.status(402).json({ error: 'Free tier allows 3 documents. Subscribe for unlimited uploads.', code: 'FREEMIUM_DOC_LIMIT' });
        }
        if (pageCount > 50 && pageCount > 0) {
          return res.status(413).json({ error: 'Free tier allows 50 pages per document. Subscribe for larger uploads.', code: 'FREEMIUM_PAGE_LIMIT' });
        }
      }
    }

    // L2 (Supabase) stores the full text so later requests only need the id.
    // If the table has not been created yet, the inline fallback still works.
    const storedSource = await saveTutoringSource({
      email,
      name: fileName,
      subject: String(subject || '').trim(),
      grade: String(grade || '').trim(),
      topic: cleanTopic,
      text,
      contentHash,
      tableOfContents,
    });

    if (!storedSource?.deduped) {
      void storeDocumentChunks(email, storedSource?.id || null, fileName, String(subject || '').trim(), String(grade || '').trim(), text);
    }

    await setCache(
      sourceKey,
      {
        id: storedSource?.id || null,
        name: fileName,
        tableOfContents,
        chars: text.length,
        topic: cleanTopic,
        ingestedAt: new Date().toISOString(),
      },
      60 * 60 * 24 * 7,
    );

    return res.json({
      name: fileName,
      sourceId: storedSource?.id || null,
      text,
      tableOfContents,
      chars: text.length,
      sourceKey,
      persisted: Boolean(storedSource?.id),
    });
  } catch (err: any) {
    console.error('Tutoring source ingest error:', err);
    return res.status(500).json({ error: err?.message || 'Source ingest failed.' });
  }
});

// ---------------------------------------------------------------------
// SESSION URLS — owner-only single-session load for deep links
// ---------------------------------------------------------------------
app.get('/api/tutoring/sessions/:id', async (req: Request, res: Response) => {
  const authed = await getAuthedUser(req);
  if (!authed && AUTH_ENFORCED && subscriptionsConfigured() && getServiceSupabaseClient()) return res.status(401).json({ error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
  const email = authed?.email || String((req.query.email as string) || '').trim().toLowerCase();
  const id = String(req.params.id || '').trim();
  const client = getServiceSupabaseClient();
  if (!client || !email || !id) return res.status(400).json({ error: 'email and id are required' });
  try {
    const profile = await findProfileByEmail(client, email);
    if (!profile?.id) return res.status(404).json({ error: 'Profile not found' });
    const { data, error } = await client
      .from('tutoring_sessions')
      .select('id,subject,grade,language,title,topic,mode,messages,created_at,updated_at')
      .eq('id', id)
      .eq('user_id', profile.id)
      .maybeSingle();
    if (error) return res.status(500).json({ error: error.message });
    if (!data) return res.status(404).json({ error: 'Session not found' });
    return res.json({ session: data });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load session' });
  }
});

app.get('/api/study/sessions/:id', async (req: Request, res: Response) => {
  const authed = await getAuthedUser(req);
  if (!authed && AUTH_ENFORCED && subscriptionsConfigured() && getServiceSupabaseClient()) return res.status(401).json({ error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
  const email = authed?.email || String((req.query.email as string) || '').trim().toLowerCase();
  const id = String(req.params.id || '').trim();
  const client = getServiceSupabaseClient();
  if (!client || !email || !id) return res.status(400).json({ error: 'email and id are required' });
  try {
    const profile = await findProfileByEmail(client, email);
    if (!profile?.id) return res.status(404).json({ error: 'Profile not found' });
    const { data, error } = await client
      .from('study_sessions')
      .select('id,subject,grade,term,topic,title,status,study_pack,quiz,quiz_progress,updated_at,created_at')
      .eq('id', id)
      .eq('user_id', profile.id)
      .maybeSingle();
    if (error) return res.status(500).json({ error: error.message });
    if (!data) return res.status(404).json({ error: 'Session not found' });
    return res.json({ session: data });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load session' });
  }
});

// ---------------------------------------------------------------------
// WATCH HISTORY — one row per session, newest view first
// ---------------------------------------------------------------------
app.post('/api/session-views', async (req: Request, res: Response) => {
  const authed = await getAuthedUser(req);
  if (!authed && AUTH_ENFORCED && subscriptionsConfigured() && getServiceSupabaseClient()) return res.status(401).json({ error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
  const email = authed?.email || String(req.body?.email || '').trim().toLowerCase();
  if (authed && req.body) req.body.email = authed.email;
  const sessionId = String(req.body?.sessionId || '').trim();
  const sessionType = String(req.body?.sessionType || 'tutoring').trim();
  const client = getServiceSupabaseClient();
  if (!client || !email || !sessionId) return res.status(400).json({ error: 'email and sessionId are required' });
  try {
    const profile = await findProfileByEmail(client, email);
    if (!profile?.id) return res.status(404).json({ error: 'Profile not found' });
    const { error } = await client.from('session_views').upsert(
      {
        user_id: profile.id,
        session_id: sessionId,
        session_type: sessionType,
        title: String(req.body?.title || '').slice(0, 300),
        topic: String(req.body?.topic || '').slice(0, 300),
        subject: String(req.body?.subject || '').slice(0, 300),
        grade: String(req.body?.grade || '').slice(0, 100),
        viewed_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,session_id,session_type' },
    );
    if (error) return res.status(500).json({ error: error.message });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to save view' });
  }
});

app.get('/api/session-views', async (req: Request, res: Response) => {
  const authed = await getAuthedUser(req);
  if (!authed && AUTH_ENFORCED && subscriptionsConfigured() && getServiceSupabaseClient()) return res.status(401).json({ error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
  const email = authed?.email || String((req.query.email as string) || '').trim().toLowerCase();
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const client = getServiceSupabaseClient();
  if (!client || !email) return res.json({ views: [] });
  try {
    const profile = await findProfileByEmail(client, email);
    if (!profile?.id) return res.json({ views: [] });
    const { data, error } = await client
      .from('session_views')
      .select('session_id,session_type,title,topic,subject,grade,viewed_at')
      .eq('user_id', profile.id)
      .order('viewed_at', { ascending: false })
      .limit(limit);
    if (error) return res.status(500).json({ error: error.message });
    return res.json({ views: Array.isArray(data) ? data : [] });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load history' });
  }
});

// Public account URL — non-sensitive fields only.
app.get('/api/public-profile/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id || '').trim();
  const client = getServiceSupabaseClient();
  if (!client || !id) return res.status(400).json({ error: 'id is required' });
  try {
    const { data, error } = await client.rpc('public_profile_by_id', { p_profile_id: id });
    if (error) return res.status(500).json({ error: error.message });
    const row = Array.isArray(data) ? data[0] : null;
    if (!row) return res.status(404).json({ error: 'Profile not found' });
    return res.json({ profile: row });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load profile' });
  }
});

// ---------------------------------------------------------------------
// TUTORING SESSIONS — list (most recent first) for the session picker
// ---------------------------------------------------------------------
app.get('/api/tutoring/sessions', async (req: Request, res: Response) => {
  const authed = await getAuthedUser(req);
  if (!authed && AUTH_ENFORCED && subscriptionsConfigured() && getServiceSupabaseClient()) return res.status(401).json({ error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
  const email = authed?.email || String((req.query.email as string) || '').trim().toLowerCase();
  const modeFilter = String((req.query.mode as string) || '').trim().toLowerCase();
  const subjectFilter = String((req.query.subject as string) || '').trim();
  const client = getServiceSupabaseClient();
  if (!client || !email) return res.json({ sessions: [] });
  try {
    const profile = await findProfileByEmail(client, email);
    if (!profile?.id) return res.json({ sessions: [] });

    const selectCols = (withMode: boolean) =>
      withMode
        ? 'id,subject,grade,language,title,topic,mode,pdf_name,created_at,updated_at,messages'
        : 'id,subject,grade,language,title,topic,pdf_name,created_at,updated_at,messages';

    let withMode = true;
    let data: any = null;
    let error: any = null;
    for (const attempt of [true, false]) {
      let q = client
        .from('tutoring_sessions')
        .select(selectCols(attempt))
        .eq('user_id', profile.id)
        .order('updated_at', { ascending: false })
        .limit(50);
      if (modeFilter && attempt) q = q.eq('mode', modeFilter);
      if (subjectFilter) q = q.eq('subject', subjectFilter);
      const result = await q;
      data = result.data;
      error = result.error;
      if (!error) {
        withMode = attempt;
        break;
      }
      if (attempt) continue;
    }
    if (error) return res.status(500).json({ error: error.message });

    const sessions = (Array.isArray(data) ? data : []).map((r: any) => ({
      id: r.id,
      subject: r.subject,
      grade: r.grade,
      language: r.language,
      title: r.title,
      topic: r.topic,
      mode: withMode ? (r.mode || 'tutoring') : 'tutoring',
      pdfName: r.pdf_name,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      messageCount: Array.isArray(r.messages) ? r.messages.length : 0,
      messages: Array.isArray(r.messages) ? r.messages : [],
    }));
    return res.json({ sessions });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load sessions' });
  }
});

// ---------------------------------------------------------------------
// DOCUMENT LIBRARY — list / delete a learner's ingested documents
// ---------------------------------------------------------------------
app.get('/api/documents', async (req: Request, res: Response) => {
  const authed = await getAuthedUser(req);
  if (!authed && AUTH_ENFORCED && subscriptionsConfigured() && getServiceSupabaseClient()) return res.status(401).json({ error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
  const email = authed?.email || String((req.query.email as string) || '').trim().toLowerCase();
  const subject = String((req.query.subject as string) || '').trim();
  const grade = String((req.query.grade as string) || '').trim();
  const client = getServiceSupabaseClient();
  if (!client || !email) return res.json({ documents: [] });
  try {
    const profile = await findProfileByEmail(client, email);
    if (!profile?.id) return res.json({ documents: [] });
    let q = client
      .from('tutoring_sources')
      .select('id,name,subject,grade,topic,chars,table_of_contents,created_at,updated_at')
      .eq('user_id', profile.id)
      .order('updated_at', { ascending: false })
      .limit(100);
    if (subject) q = q.ilike('subject', `%${subject}%`);
    if (grade) q = q.ilike('grade', `%${grade}%`);
    const { data, error } = await q;
    if (error) return res.status(500).json({ error: error.message });
    const documents = (Array.isArray(data) ? data : []).map((r: any) => ({
      id: r.id,
      name: r.name,
      subject: r.subject,
      grade: r.grade,
      topic: r.topic,
      chars: r.chars,
      tableOfContents: Array.isArray(r.table_of_contents) ? r.table_of_contents : [],
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
    return res.json({ documents });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load documents' });
  }
});

app.delete('/api/documents/:id', async (req: Request, res: Response) => {
  const authed = await getAuthedUser(req);
  if (!authed && AUTH_ENFORCED && subscriptionsConfigured() && getServiceSupabaseClient()) return res.status(401).json({ error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
  const email = authed?.email || String((req.query.email as string) || req.body?.email || '').trim().toLowerCase();
  const id = String(req.params.id || '').trim();
  const client = getServiceSupabaseClient();
  if (!client || !email || !id) return res.status(400).json({ error: 'email and id are required' });
  try {
    const profile = await findProfileByEmail(client, email);
    if (!profile?.id) return res.status(404).json({ error: 'Profile not found' });
    // Delete chunks first (best-effort)
    await client.from('document_chunks').delete().eq('document_id', id).eq('user_id', profile.id);
    const { error } = await client
      .from('tutoring_sources')
      .delete()
      .eq('id', id)
      .eq('user_id', profile.id);
    if (error) return res.status(500).json({ error: error.message });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to delete document' });
  }
});

// ---------------------------------------------------------------------
// DOCUMENT TEACHING — section-by-section lesson + quiz (Phase B)
// ---------------------------------------------------------------------
app.post('/api/documents/teach-section', async (req: Request, res: Response) => {
  if (await rejectWithoutAgentAccess(req, res)) return;
  const email = String(req.body?.email || '').trim().toLowerCase();
  const documentId = String(req.body?.documentId || '').trim();
  const sectionTitle = String(req.body?.sectionTitle || '').trim();
  const subject = String(req.body?.subject || 'General').trim();
  const grade = String(req.body?.grade || 'Grade 12').trim();
  const country = String(req.body?.country || 'US').trim();
  const state = String(req.body?.state || '').trim();
  const nation = String(req.body?.nation || '').trim();
  const firmamentProfile = await loadAuthoritativeFirmamentProfile(email, req.body?.firmamentProfile);
  const learnerRegion = await resolveLearnerRegion(email, { state, country, nation, grade });

  if (!email || !documentId || !sectionTitle) {
    return res.status(400).json({ error: 'email, documentId and sectionTitle are required.' });
  }

  try {
    const source = await getTutoringSource(email, documentId);
    if (!source) return res.status(404).json({ error: 'Document not found.' });

    // Retrieve the most relevant chunks for this section (semantic if available).
    const vec = voyageConfigured()
      ? await retrieveDocumentChunks(email, subject, sectionTitle, 6)
      : [];
    const filtered = vec.filter((c) => c.document_name === source.name);
    const chosen = filtered.length ? filtered : vec;
    const context = chosen.length
      ? chosen.map((c) => c.content).join('\\n\\n')
      : String(source.text || '').slice(0, 6000);

    const system = buildFirmamentSystemPrompt({
      firmamentProfile,
      subject,
      grade: learnerRegion.grade || grade,
      language: 'English',
      userQuery: sectionTitle,
      taskType: 'teach',
      country: learnerRegion.country || country,
      state: learnerRegion.state || state,
      nation: learnerRegion.nation || nation,
      textbook: { title: source.name },
    });

    const userPrompt = `Teach the section "${sectionTitle}" from the uploaded document "${source.name}".

Use the retrieved source content below as your primary material. Teach it directly in the learner's cognitive style, then end with a 3-question quiz (with answers) to check understanding.

RETRIEVED SOURCE CONTENT:
${context}

Return valid JSON only:
{
  "lesson": "markdown lesson text (write math in plain text: / for division, ^ for powers, sqrt() for roots)",
  "quiz": [
    { "question": "...", "answer": "..." }
  ]
}`;

    const aiResult = await runAiAgent({
      agent: 'study',
      email,
      system,
      user: userPrompt,
      jsonMode: true,
      temperature: 0.35,
      timeoutMs: 90000,
      maxTokens: 4000,
    });

    if (aiResult.quotaExceeded) {
      return res.status(402).json({ error: 'AI quota exceeded', code: 'AI_QUOTA_EXCEEDED', quota: aiResult.quota });
    }

    let parsed: any = null;
    try {
      const raw = String(aiResult.reply || '').trim();
      const cleaned = raw.startsWith('```') ? raw.replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, '') : raw;
      parsed = JSON.parse(cleaned);
    } catch {
      parsed = { lesson: aiResult.reply || 'Lesson could not be generated.', quiz: [] };
    }

    return res.json({
      success: true,
      sectionTitle,
      documentName: source.name,
      lesson: parsed?.lesson || aiResult.reply || '',
      quiz: Array.isArray(parsed?.quiz) ? parsed.quiz : [],
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Teach section failed.' });
  }
});

app.post('/api/documents/progress', async (req: Request, res: Response) => {
  const authed = await getAuthedUser(req);
  if (!authed && AUTH_ENFORCED && subscriptionsConfigured() && getServiceSupabaseClient()) return res.status(401).json({ error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
  const email = authed?.email || String(req.body?.email || '').trim().toLowerCase();
  if (authed && req.body) req.body.email = authed.email;
  const documentId = String(req.body?.documentId || '').trim();
  const sectionTitle = String(req.body?.sectionTitle || '').trim();
  const status = String(req.body?.status || 'completed').trim();
  const score = req.body?.score !== undefined ? Number(req.body.score) : null;
  const client = getServiceSupabaseClient();
  if (!client || !email || !documentId || !sectionTitle) {
    return res.status(400).json({ error: 'email, documentId and sectionTitle are required.' });
  }
  try {
    const profile = await findProfileByEmail(client, email);
    if (!profile?.id) return res.status(404).json({ error: 'Profile not found.' });
    const { error } = await client.from('document_progress').upsert(
      {
        user_id: profile.id,
        document_id: documentId,
        section_title: sectionTitle,
        status,
        score: Number.isFinite(score as number) ? score : null,
        attempts: 1,
        last_studied_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,document_id,section_title' },
    );
    if (error) return res.status(500).json({ error: error.message });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Progress save failed.' });
  }
});

app.get('/api/documents/progress', async (req: Request, res: Response) => {
  const authed = await getAuthedUser(req);
  if (!authed && AUTH_ENFORCED && subscriptionsConfigured() && getServiceSupabaseClient()) return res.status(401).json({ error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
  const email = authed?.email || String((req.query.email as string) || '').trim().toLowerCase();
  const documentId = String((req.query.documentId as string) || '').trim();
  const client = getServiceSupabaseClient();
  if (!client || !email) return res.json({ progress: [] });
  try {
    const profile = await findProfileByEmail(client, email);
    if (!profile?.id) return res.json({ progress: [] });
    let q = client
      .from('document_progress')
      .select('section_title,status,score,attempts,last_studied_at')
      .eq('user_id', profile.id);
    if (documentId) q = q.eq('document_id', documentId);
    const { data, error } = await q;
    if (error) return res.status(500).json({ error: error.message });
    return res.json({
      progress: (Array.isArray(data) ? data : []).map((r: any) => ({
        documentId: r.document_id,
        sectionTitle: r.section_title,
        status: r.status,
        score: r.score,
        attempts: r.attempts,
        lastStudiedAt: r.last_studied_at,
      })),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Progress load failed.' });
  }
});

// ---------------------------------------------------------------------
// DOCUMENTS / GENERAL DOC INGEST — same storage + RAG pipeline as tutoring sources
// ---------------------------------------------------------------------
// Chunk status polling endpoint
app.get('/api/documents/chunk-status', async (req: Request, res: Response) => {
  const documentId = String((req.query.documentId as string) || '').trim();
  const client = getServiceSupabaseClient();
  if (!client || !documentId) return res.json({ ready: false, chunks: 0 });
  const authedChunks = await getAuthedUser(req);
  if (!authedChunks && AUTH_ENFORCED && subscriptionsConfigured()) return res.json({ ready: false, chunks: 0 });
  try {
    let chunkQuery = client
      .from('document_chunks')
      .select('id', { count: 'exact', head: true })
      .eq('document_id', documentId);
    if (authedChunks) {
      const ownerProfile = await findProfileByEmail(client, authedChunks.email);
      if (!ownerProfile?.id) return res.json({ ready: false, chunks: 0 });
      chunkQuery = chunkQuery.eq('user_id', ownerProfile.id);
    }
    const { count, error } = await chunkQuery;
    if (error) return res.json({ ready: false, chunks: 0 });
    return res.json({ ready: (count || 0) > 0, chunks: count || 0 });
  } catch {
    return res.json({ ready: false, chunks: 0 });
  }
});

app.post('/api/documents/ingest', async (req: Request, res: Response) => {
  try {
    if (await rejectWithoutAgentAccess(req, res)) return;
    const { name, base64, text: clientText, subject, grade, country, state, nation, topic, docType } = req.body || {};
    const email = String(req.body?.email || '').trim().toLowerCase();
    const fileName = String(name || '').trim() || 'document';
    let text = '';
    if (clientText && String(clientText).trim().length > 0) {
      text = String(clientText).trim();
    } else {
      const encoded = String(base64 || '').replace(/^data:[^;]+;base64,/, '');
      if (!encoded) return res.status(400).json({ error: 'Document file or text is required.' });
      const buffer = Buffer.from(encoded, 'base64');
      if (!buffer.length) return res.status(400).json({ error: 'Could not read the uploaded document.' });
      if (buffer.length > 15 * 1024 * 1024) return res.status(413).json({ error: 'Document is too large. Please upload a file under 15MB.' });
      if (/\.pdf$/i.test(fileName)) text = await extractPdfTextFromBuffer(buffer);
      else text = buffer.toString('utf8');
      text = text.replace(/\u0000/g, ' ').replace(/\r/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    }
    if (!text || text.length < 50) return res.status(422).json({ error: 'No readable text could be extracted. This may be a scanned/image PDF. Please upload a text-based PDF or paste the text.' });
    if (text.length > 400000) text = text.slice(0, 400000);
    const tableOfContents = detectTOC(text).slice(0, 40);
    const contentHash = createHash('sha256').update(text).digest('hex');
    const sourceKey = `document:${contentHash.slice(0, 32)}`;
    const stored = await saveTutoringSource({ email, name: fileName, subject: String(subject || '').trim(), grade: String(grade || '').trim(), topic: String(topic || '').trim(), text, contentHash, tableOfContents });
    if (!stored?.deduped) {
      void storeDocumentChunks(email, stored?.id || null, fileName, String(subject || '').trim(), String(grade || '').trim(), text);
    }
    await setCache(sourceKey, { id: stored?.id || null, name: fileName, docType: String(docType || 'general').trim(), subject: String(subject || '').trim(), grade: String(grade || '').trim(), country: String(country || 'US').trim(), state: String(state || '').trim(), nation: String(nation || '').trim(), tableOfContents, chars: text.length, ingestedAt: new Date().toISOString() }, 60 * 60 * 24 * 7);
    return res.json({ name: fileName, documentId: stored?.id || null, sourceKey, text, tableOfContents, chars: text.length, persisted: Boolean(stored?.id) });
  } catch (err: any) {
    console.error('Document ingest error:', err);
    return res.status(500).json({ error: err?.message || 'Document ingest failed.' });
  }
});

// ---------------------------------------------------------------------
// AI USAGE METERING — per-user usage summary + monthly quota for clients
// ---------------------------------------------------------------------
app.get('/api/ai/usage', async (req: Request, res: Response) => {
  try {
    const authed = await getAuthedUser(req);
    if (!authed && AUTH_ENFORCED && subscriptionsConfigured()) {
      return res.status(401).json({ success: false, error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
    }
    const email = authed?.email || String((req.query.email as string) || '').trim().toLowerCase();
    const agent = String((req.query.agent as string) || '').trim().toLowerCase();
    const summary = await getAiUsageSummary(email, agent || undefined);
    const quota = await getAiQuota(email);
    const payload: any = { success: true, usage: summary, quota };
    if (agent) payload.agent = agent;
    return res.json(payload);
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

// ---------------------------------------------------------------------
// 1B. CONVERSATION ANALYSIS & PERSONALIZED SPARK NOTES GENERATOR
/**
 * Extract learning signals from ONE tutoring exchange and merge them into the
 * learner's shared learning profile (one `tutoring-derived` study_sessions row
 * per user + subject + topic).
 *
 * Cost control, in order:
 *  1. Struggle-signal regex on the learner's message (zero LLM cost).
 *  2. Only every 3rd exchanged turn.
 *  3. Hard cap: at most 5 extractions per derived row, then it stops.
 *  4. Mini-model output: strict JSON, max 4 items per array, 400 tokens.
 * Typical steady-state cost: â‰ˆ$0.00015 per tutoring message.
 *
 * Never throws and never blocks the user — all failure paths return silently.
 */
async function maybeExtractLearningSignals(input: {
  email: string;
  subject: string;
  grade: string;
  topic: string;
  userMessage: string;
  assistantReply: string;
  messageCount: number;
}): Promise<void> {
  if (!input.email || !detectStruggleSignal(input.userMessage)) return;
  if (input.messageCount % 3 !== 0) return;

  const client = getServiceSupabaseClient();
  if (!client) return;

  try {
    const profile = await findProfileByEmail(client, input.email);
    if (!profile?.id) return;

    const { data: rows } = await client
      .from('study_sessions')
      .select('id, quiz_progress, study_pack')
      .eq('user_id', profile.id)
      .eq('subject', input.subject)
      .eq('topic', input.topic)
      .eq('status', 'tutoring-derived')
      .limit(1);

    const existing = Array.isArray(rows) && rows.length ? rows[0] : null;
    const previousProgress = existing?.quiz_progress || {};
    const previousPack = existing?.study_pack || {};
    if ((Number(previousProgress.extractionCount) || 0) >= 5) return;

    const prompt = `You analyse ONE tutoring exchange and extract learning signals for the learner.
Return ONLY compact JSON with this exact shape:
{"weakSkills": string[], "misconceptions": [{"misconception": string, "correction": string}], "masteredSkills": string[], "confident": boolean}
Rules:
- Use short, precise skill names (e.g. "factorising quadratics", "ionic bonding", "explaining PESTLE").
- At most 4 items per array; [] when a category is not clearly evidenced.
- confident=true ONLY if the learner clearly reasoned or answered correctly.
- Never include unrelated skills; never guess when the exchange is not diagnostic.`;

    const user = `LOCKED TOPIC: ${String(input.topic).slice(0, 120)}
STUDENT MESSAGE: ${String(input.userMessage).slice(0, 1500)}
TUTOR REPLY: ${String(input.assistantReply).slice(0, 1500)}`;

    const rawResult = await runAiAgent({
      agent: 'spark_notes',
      email: input.email,
      system: prompt,
      user,
      jsonMode: true,
      temperature: 0.1,
      timeoutMs: 8000,
      maxTokens: 400,
    });
    const raw = rawResult.reply;
    if (!raw) return;

    let cleaned = raw.trim();
    if (cleaned.startsWith('```')) {
      cleaned = cleaned.replace(/^```(json)?\s*/i, '').replace(/\s*```$/, '');
    }
    const parsed: any = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== 'object') return;

    const weakSkills = Array.isArray(parsed.weakSkills)
      ? parsed.weakSkills.map(String).filter(Boolean).slice(0, 4)
      : [];
    const rawMisconceptions = Array.isArray(parsed.misconceptions) ? parsed.misconceptions : [];
    const misconceptions = rawMisconceptions
      .map((m: any) => ({
        misconception: String(m?.misconception || '').trim().slice(0, 200),
        correction: String(m?.correction || '').trim().slice(0, 300),
      }))
      .filter((m: any) => m.misconception)
      .slice(0, 4);
    const masteredSkills = Array.isArray(parsed.masteredSkills)
      ? parsed.masteredSkills.map(String).filter(Boolean).slice(0, 4)
      : [];

    if (weakSkills.length === 0 && misconceptions.length === 0 && masteredSkills.length === 0) {
      return;
    }

    const previousGapDiagnosis = previousPack?.gapDiagnosis || {};
    const previousGaps = Array.isArray(previousGapDiagnosis.knowledgeGapsToClose)
      ? previousGapDiagnosis.knowledgeGapsToClose
      : [];
    const previousMisconceptions = Array.isArray(previousGapDiagnosis.commonMisconceptions)
      ? previousGapDiagnosis.commonMisconceptions
      : [];
    const mergedMisconceptions = [...previousMisconceptions, ...misconceptions]
      .filter(
        (m: any, i: number, arr: any[]) =>
          arr.findIndex(
            (x: any) =>
              String(x?.misconception || '').toLowerCase() ===
              String(m?.misconception || '').toLowerCase(),
          ) === i,
      )
      .slice(0, 8);

    const mergedPack = {
      ...previousPack,
      gapDiagnosis: {
        knowledgeGapsToClose: [...new Set([...previousGaps, ...weakSkills])].slice(0, 12),
        commonMisconceptions: mergedMisconceptions,
      },
    };

    const mergedProgress = {
      attempted:
        (Number(previousProgress.attempted) || 0) +
        weakSkills.length +
        misconceptions.length +
        masteredSkills.length,
      correct: (Number(previousProgress.correct) || 0) + masteredSkills.length,
      wrongSkills: [
        ...new Set([
          ...(Array.isArray(previousProgress.wrongSkills) ? previousProgress.wrongSkills : []),
          ...weakSkills,
        ]),
      ].slice(0, 12),
      extractionCount: (Number(previousProgress.extractionCount) || 0) + 1,
      updatedAt: new Date().toISOString(),
    };

    if (existing?.id) {
      await client
        .from('study_sessions')
        .update({
          study_pack: mergedPack,
          quiz_progress: mergedProgress,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existing.id);
      console.log(
        `[learning-signals] updated derived row: subject=${input.subject} topic="${input.topic}" ` +
          `+weak=${weakSkills.length} +miss=${misconceptions.length} +mastered=${masteredSkills.length}`,
      );
    } else {
      await client.from('study_sessions').insert([
        {
          user_id: profile.id,
          subject: input.subject,
          grade: input.grade,
          topic: input.topic,
          title: `Tutoring — ${String(input.topic).slice(0, 80)}`,
          status: 'tutoring-derived',
          study_pack: mergedPack,
          quiz_progress: mergedProgress,
        },
      ]);
      console.log(
        `[learning-signals] created derived row: subject=${input.subject} topic="${input.topic}" ` +
          `+weak=${weakSkills.length} +miss=${misconceptions.length} +mastered=${masteredSkills.length}`,
      );
    }
  } catch {
    // Extraction is opportunistic and must never affect the tutoring reply.
  }
}

// Transforms Bot-User tutoring transcripts into structured Spark Notes
// ---------------------------------------------------------------------
function generatePersonalizedSparkNotesFallback(params: {
  conversation: any[];
  subject: string;
  grade: string;
  firmamentProfile: any;
  language?: string;
  focus?: string;
  country?: string;
  state?: string;
  nation?: string;
}) {
  const { conversation, subject, grade, firmamentProfile } = params;
  const countryCode = String(params.country || 'US').toUpperCase();
  const frameworkWord = countryCode === 'UK' ? 'exam-board mark-scheme' : countryCode === 'US' ? 'state standards / AP rubric' : 'CAPS';
  const combinedText = conversation.map((c: any) => c.text || '').join(' ').toLowerCase();

  let detectedTopic = 'Core Concept Socratic Mastery';
  if (
    combinedText.includes('first principle') ||
    combinedText.includes('derivative') ||
    combinedText.includes('calculus')
  ) {
    detectedTopic = 'Calculus & First Principles Derivatives';
  } else if (
    combinedText.includes('trig') ||
    combinedText.includes('sine') ||
    combinedText.includes('cosine') ||
    combinedText.includes('tan')
  ) {
    detectedTopic = 'Trigonometric Identities & Reduction Formulae';
  } else if (
    combinedText.includes('quadratic') ||
    combinedText.includes('factor') ||
    combinedText.includes('parabola') ||
    combinedText.includes('turning point')
  ) {
    detectedTopic = 'Functions, Turning Points & Quadratic Graphs';
  } else if (
    combinedText.includes('newton') ||
    combinedText.includes('force') ||
    combinedText.includes('momentum') ||
    combinedText.includes('velocity')
  ) {
    detectedTopic = "Newton's Laws & Momentum Conservation";
  } else if (
    combinedText.includes('acid') ||
    combinedText.includes('base') ||
    combinedText.includes('organic') ||
    combinedText.includes('ester')
  ) {
    detectedTopic = 'Organic Chemistry & Reaction Mechanisms';
  } else if (
    combinedText.includes('vat') ||
    combinedText.includes('tax') ||
    combinedText.includes('interest') ||
    combinedText.includes('annuity')
  ) {
    detectedTopic = 'Financial Mathematics, Annuities & SARS Taxation';
  } else if (
    combinedText.includes('balance sheet') ||
    combinedText.includes('ledger') ||
    combinedText.includes('depreciation') ||
    combinedText.includes('gaap')
  ) {
    detectedTopic = 'Financial Statements & Year-End Adjustments';
  } else if (
    combinedText.includes('genetics') ||
    combinedText.includes('dna') ||
    combinedText.includes('meiosis')
  ) {
    detectedTopic = 'Genetics, DNA Replication & Meiosis';
  }

  const archetype = firmamentProfile?.lifePath?.archetype || 'The Architect';
  const modality = firmamentProfile?.cognitiveVector?.primaryModality || 'Logical-Rule';

  return {
    id: `spark-${Date.now()}`,
    subject,
    grade,
    topic: detectedTopic,
    title: `${detectedTopic} - Personalized Socratic Spark Notes`,
    summary: `Synthesized directly from live dialogue between student and MyTutorZA AI Tutor. Analyzed ${conversation.length} exchange(s) covering foundational rules, Socratic problem-solving under ${frameworkWord} guidelines, and targeted error elimination calibrated to ${archetype}.`,
    keyBreakdowns: [
      {
        heading: 'Socratic Concept Foundation',
        details: `Identified and reinforced the core premise of ${detectedTopic}. Verified prerequisite algebraic manipulation and structural axioms before attempting substitutions.`,
      },
      {
        heading: 'Step-by-Step Reasoning Scaffold',
        details: `Followed ${modality} scaffold: State formal DBE definition âž” Factorize and isolate target variables âž” Carry signs cleanly âž” Formulate final answer with SI units or mathematical justification.`,
      },
      {
        heading: 'Dialectical Problem Resolution',
        details:
          'Corrected intermediate arithmetic and variable misalignments discovered during the tutoring exchange.',
      },
    ],
    weakSpotsIdentified: [
      {
        misconception:
          'Rushing to substitute numerical values before simplifying the algebraic or symbolic expression.',
        correction: 'Always expand and cancel algebraic terms completely before substituting values.',
      },
      {
        misconception:
          'Sign reversal when applying distributive laws over brackets containing negatives.',
        correction: 'Place negative multipliers in explicit brackets -(...) and distribute step-by-step.',
      },
      {
        misconception: `Omitting accepted ${frameworkWord} reasons in geometric or formal proofs.`,
        correction:
          countryCode === 'ZA'
            ? 'Every mathematical claim in CAPS Paper 2 requires an approved shorthand reason (e.g., "âˆ s on a straight line").'
            : countryCode === 'UK'
              ? 'Every mathematical claim at GCSE/A-level requires a clearly stated reason or justification consistent with the mark scheme.'
              : 'Every mathematical claim on state exams requires a clearly stated justification written in complete sentences.',
      },
    ],
    sparkBullets: [
      `Mastered core theorem for ${detectedTopic} in ${grade} ${subject}.`,
      'Never omit intermediate factorization steps; mark schemes award method marks (M1) even before final accuracy.',
      'Watch bracket placement when working with negative signs.',
      'Always verify whether the question asks for exact surd form or rounding to 2 decimal places.',
      'Check consistency with real-world constraints (dimensions, rates, and probabilities cannot be negative).',
      `Optimized for ${archetype} cognitive profile: structural mastery and axiomatic verification.`,
    ],
    coreFormulasOrRules: [
      "f'(x) = lim_{h→0} [f(x+h) - f(x)] / h",
      'Quadratic Formula: x = [-b Â± âˆš(bÂ² - 4ac)] / (2a)',
      countryCode === 'ZA'
        ? 'DBE Method Mark Rule: Method mark retained on consistent accuracy (CA) provided no conceptual error occurred.'
        : 'Method Mark Rule: Method marks are retained for consistent accuracy even after an earlier error, provided the approach is correct.',
    ],
    examinerTraps: [
      'Examiner Trap #1: Distributing powers over addition: (a + b)Â² â‰  aÂ² + bÂ².',
      'Examiner Trap #2: Forgetting to take both positive and negative square roots when solving xÂ² = k.',
      'Examiner Trap #3: Confusing average rate of change with instantaneous rate of change at a point.',
    ],
    flashcards: [
      {
        front: `What is the crucial first step when working with ${detectedTopic}?`,
        back: countryCode === 'ZA'
          ? 'Write down the authentic formula or definition from the CAPS formula sheet before substituting.'
          : 'Write down the official formula, definition or rule from your specification before substituting values.',
      },
      {
        front: countryCode === 'ZA' ? 'What does Consistent Accuracy (CA) mean in DBE marking memos?' : 'What does Method Mark Consistency mean in mark schemes?',
        back: 'You still get method marks for subsequent correct working even if an earlier arithmetic calculation had an error.',
      },
      {
        front: 'How do you avoid sign errors when subtracting expressions with multiple terms?',
        back: 'Wrap the entire subtracted expression in parentheses: - (term1 + term2) = -term1 - term2.',
      },
      {
        front: `What is the diagnostic advice for ${archetype}?`,
        back: 'Construct step-by-step structural summaries and verify boundary cases before final submission.',
      },
    ],
    cognitiveAdvice: `Calibrated for ${archetype} (${modality}): Maintain your rigorous structural verification. When under exam time pressure, draft the outline of each multi-mark problem first to prevent algebraic tunnel vision.`,
    conversationMessageCount: conversation.length,
    createdAt: new Date().toISOString(),
  };
}

app.post('/api/tutoring/analyze-spark-notes', async (req: Request, res: Response) => {
  try {
    if (await rejectWithoutAgentAccess(req, res)) return;
    const {
      conversation,
      subject,
      grade,
      firmamentProfile: bodyFirmamentProfile,
      language,
      focus,
      jwtToken,
      supabaseUrl,
      supabaseAnonKey,
      country,
      state,
      nation,
    } = req.body;

    if (!Array.isArray(conversation) || conversation.length === 0) {
      return res.status(400).json({ error: 'Conversation history is required for analysis' });
    }

    const sub = subject || 'Mathematics';
    const grd = grade || 'Grade 12';
    const lang = language || 'English';
    const sparkEmail = String(req.body?.email || '').trim().toLowerCase();
    const firmamentProfile = await loadAuthoritativeFirmamentProfile(sparkEmail, bodyFirmamentProfile);
    const learnerRegion = await resolveLearnerRegion(sparkEmail, { state, country, nation, grade: grd });
    const archetype = firmamentProfile?.lifePath?.archetype || 'The Architect';
    const modality = firmamentProfile?.cognitiveVector?.primaryModality || 'Logical-Rule';

    const transcript = conversation
      .map((m: any) => `${m.sender === 'user' ? 'STUDENT' : 'AI TUTOR'}: ${m.text}`)
      .join('\n\n');

    let generatedNotes: any = null;

    if (GROK_API_KEY || GROQ_API_KEY || DEEPSEEK_API_KEY) {
      const basePrompt = buildFirmamentSystemPrompt({
        firmamentProfile,
        subject: sub,
        grade: learnerRegion.grade || grd,
        language: lang,
        userQuery: transcript,
        taskType: 'spark-notes',
        country: learnerRegion.country || country,
        state: learnerRegion.state || state,
        nation: learnerRegion.nation || nation,
      });

      const systemInstruction = `
${basePrompt}

ADDITIONAL MISSION: CONVERSATION SPARK NOTES SYNTHESIS
Perform deep cognitive analysis of the tutoring dialogue transcript and turn it into personalized, high-yield SPARK NOTES that capture:
1. Exact topics and concepts discussed in the session
2. Specific misconceptions, errors, or hesitation the student showed, along with the precise corrective insight
3. 5-8 punchy, high-yield Spark Notes bullet points
4. Core formulas, theorems, or rules used or required (aligned to this learner's curriculum framework)
5. Examiner traps relevant to the conversation (as expected by this learner's exam board)
6. 4-6 interactive self-test flashcards directly derived from what was discussed
7. Actionable cognitive advice calibrated specifically to ${archetype} (${firmamentProfile?.cognitiveScore || modality})

You MUST return valid JSON strictly matching this schema:
{
  "topic": string,
  "title": string,
  "summary": string,
  "keyBreakdowns": [
    { "heading": string, "details": string }
  ],
  "weakSpotsIdentified": [
    { "misconception": string, "correction": string }
  ],
  "sparkBullets": string[],
  "coreFormulasOrRules": string[],
  "examinerTraps": string[],
  "flashcards": [
    { "front": string, "back": string }
  ],
  "cognitiveAdvice": string
}
Do not include markdown code fences if responseMimeType is json.
`;

      try {
        const textRaw = await callChatCompletion({
          system: systemInstruction,
          user: `Analyze the following tutoring conversation and generate Personalized Spark Notes:\n\n${transcript}`,
          jsonMode: true,
          temperature: 0.4,
          timeoutMs: GROK_API_KEY ? 45000 : DEEPSEEK_API_KEY ? 45000 : 9500,
          maxTokens: 2500,
          ...(GROK_API_KEY
            ? { baseUrl: GROK_BASE_URL, apiKey: GROK_API_KEY, model: GROK_MODEL }
            : DEEPSEEK_API_KEY
              ? { baseUrl: DEEPSEEK_BASE_URL, apiKey: DEEPSEEK_API_KEY, model: DEEPSEEK_MODEL }
              : {}),
        });
        let text = (textRaw || '').trim();
        if (text.startsWith('```json')) {
          text = text.replace(/^```json\s*/, '').replace(/\s*```$/, '');
        } else if (text.startsWith('```')) {
          text = text.replace(/^```\s*/, '').replace(/\s*```$/, '');
        }

        const parsed = JSON.parse(text);
        if (parsed && Array.isArray(parsed.sparkBullets)) {
          generatedNotes = {
            id: `spark-${Date.now()}`,
            subject: sub,
            grade: grd,
            topic: parsed.topic || 'Socratic Dialogue Synthesis',
            title: parsed.title || `${sub} Socratic Spark Notes`,
            summary:
              parsed.summary || 'Personalized revision notes synthesized from live tutoring.',
            keyBreakdowns: Array.isArray(parsed.keyBreakdowns) ? parsed.keyBreakdowns : [],
            weakSpotsIdentified: Array.isArray(parsed.weakSpotsIdentified)
              ? parsed.weakSpotsIdentified
              : [],
            sparkBullets: parsed.sparkBullets,
            coreFormulasOrRules: Array.isArray(parsed.coreFormulasOrRules)
              ? parsed.coreFormulasOrRules
              : [],
            examinerTraps: Array.isArray(parsed.examinerTraps) ? parsed.examinerTraps : [],
            flashcards: Array.isArray(parsed.flashcards) ? parsed.flashcards : [],
            cognitiveAdvice: parsed.cognitiveAdvice || `Calibrated for ${archetype}.`,
            conversationMessageCount: conversation.length,
            createdAt: new Date().toISOString(),
            source: GROQ_MODEL,
          };
        }
      } catch (aiErr: any) {
        console.warn(
          'AI spark notes analysis error/timeout, using cognitive fallback:',
          (aiErr as any)?.message || aiErr,
        );
      }
    }

    if (!generatedNotes) {
      generatedNotes = {
        ...generatePersonalizedSparkNotesFallback({
          conversation,
          subject: sub,
          grade: grd,
          firmamentProfile,
          language: lang,
          focus,
          country,
          state,
          nation,
        }),
        source: 'firmament-engine-local',
      };
    }

    const targetUrl = supabaseUrl || supabaseServerUrl;
    const targetKey = supabaseAnonKey || supabaseServerAnonKey;
    let supabaseSaved = false;

    if (targetUrl && targetKey) {
      try {
        const clientOptions: any = {};
        if (jwtToken) {
          clientOptions.global = { headers: { Authorization: `Bearer ${jwtToken}` } };
        }
        const supabase = createClient(targetUrl, targetKey, clientOptions);
        const { error: sbError } = await supabase.from('spark_notes').insert([
          {
            subject: generatedNotes.subject,
            grade: generatedNotes.grade,
            topic: generatedNotes.topic,
            title: generatedNotes.title,
            summary: generatedNotes.summary,
            key_breakdowns: generatedNotes.keyBreakdowns,
            weak_spots: generatedNotes.weakSpotsIdentified,
            spark_bullets: generatedNotes.sparkBullets,
            formulas_rules: generatedNotes.coreFormulasOrRules,
            examiner_traps: generatedNotes.examinerTraps,
            flashcards: generatedNotes.flashcards,
            cognitive_advice: generatedNotes.cognitiveAdvice,
            raw_convo_count: generatedNotes.conversationMessageCount,
          },
        ]);
        if (!sbError) {
          supabaseSaved = true;
          generatedNotes.syncedToSupabase = true;
        } else {
          console.warn('Supabase server-side insert notification:', sbError.message);
        }
      } catch (sbErr) {
        console.warn('Supabase sync skipped:', sbErr);
      }
    }

    return res.json({ sparkNotes: generatedNotes, supabaseSaved });
  } catch (err: any) {
    console.error('Spark notes analysis error:', err);
    return res.status(500).json({ error: 'Failed to analyze conversation for spark notes' });
  }
});

app.get('/api/spark-notes', async (req: Request, res: Response) => {
  try {
    const authed = await getAuthedUser(req);
    if (!authed && AUTH_ENFORCED && subscriptionsConfigured() && getServiceSupabaseClient()) {
      return res.status(401).json({ error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
    }
    const supabase = getServiceSupabaseClient() || getSupabaseServerClient(req);
    if (!supabase) {
      return res.json({ sparkNotes: [], source: 'offline' });
    }
    // Owner-scoped: only the signed-in learner's own notes, never everyone's.
    let ownerId: string | null = null;
    if (authed) {
      const ownerProfile = await findProfileByEmail(supabase, authed.email);
      ownerId = ownerProfile?.id || null;
      if (!ownerId) return res.json({ sparkNotes: [], source: 'supabase' });
    }
    const subject = req.query.subject as string | undefined;
    let query = supabase.from('spark_notes').select('*').order('created_at', { ascending: false });
    if (ownerId) query = query.eq('user_id', ownerId);
    if (subject) {
      query = query.ilike('subject', `%${subject}%`);
    }
    const { data, error } = await query;
    if (error) {
      console.warn('Supabase fetch error:', error.message);
      return res.json({ sparkNotes: [], error: error.message });
    }
    const mapped = (data || []).map((row: any) => ({
      id: row.id,
      userId: row.user_id,
      subject: row.subject,
      grade: row.grade,
      topic: row.topic,
      title: row.title,
      summary: row.summary,
      keyBreakdowns: row.key_breakdowns || [],
      weakSpotsIdentified: row.weak_spots || [],
      sparkBullets: row.spark_bullets || [],
      coreFormulasOrRules: row.formulas_rules || [],
      examinerTraps: row.examiner_traps || [],
      flashcards: row.flashcards || [],
      cognitiveAdvice: row.cognitive_advice || '',
      conversationMessageCount: row.raw_convo_count || 0,
      createdAt: row.created_at || new Date().toISOString(),
      syncedToSupabase: true,
    }));
    return res.json({ sparkNotes: mapped, source: 'supabase' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

app.post('/api/spark-notes/sync', async (req: Request, res: Response) => {
  try {
    const note = req.body;
    if (!note || !note.title) {
      return res.status(400).json({ error: 'Valid spark note required' });
    }
    const authed = await getAuthedUser(req);
    if (!authed && AUTH_ENFORCED && subscriptionsConfigured() && getServiceSupabaseClient()) {
      return res.status(401).json({ error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
    }
    const supabase = getServiceSupabaseClient() || getSupabaseServerClient(req);
    if (!supabase) {
      return res.json({
        success: true,
        synced: false,
        message: 'Server Supabase credentials not set, stored in local vault',
      });
    }
    let ownerId: string | null = null;
    if (authed) {
      const ownerProfile = await findProfileByEmail(supabase, authed.email);
      ownerId = ownerProfile?.id || null;
      if (!ownerId) {
        return res.json({ success: false, synced: false, error: 'Learner profile not found' });
      }
    }
    const { data, error } = await supabase
      .from('spark_notes')
      .insert([
        {
          user_id: ownerId,
          subject: note.subject,
          grade: note.grade,
          topic: note.topic,
          title: note.title,
          summary: note.summary,
          key_breakdowns: note.keyBreakdowns || [],
          weak_spots: note.weakSpotsIdentified || [],
          spark_bullets: note.sparkBullets || [],
          formulas_rules: note.coreFormulasOrRules || [],
          examiner_traps: note.examinerTraps || [],
          flashcards: note.flashcards || [],
          cognitive_advice: note.cognitiveAdvice || '',
          raw_convo_count: note.conversationMessageCount || 0,
        },
      ])
      .select('id')
      .single();

    if (error) {
      console.warn('Supabase sync error:', error.message);
      return res.json({ success: false, synced: false, error: error.message });
    }
    return res.json({ success: true, synced: true, id: data?.id || note.id });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

app.delete('/api/spark-notes/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const authed = await getAuthedUser(req);
    if (!authed && AUTH_ENFORCED && subscriptionsConfigured() && getServiceSupabaseClient()) {
      return res.status(401).json({ error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
    }
    const supabase = getServiceSupabaseClient() || getSupabaseServerClient(req);
    if (!supabase) {
      return res.json({ success: true });
    }
    let deleteQuery = supabase.from('spark_notes').delete().eq('id', id);
    if (authed) {
      const ownerProfile = await findProfileByEmail(supabase, authed.email);
      if (!ownerProfile?.id) return res.json({ success: true });
      deleteQuery = deleteQuery.eq('user_id', ownerProfile.id);
    }
    const { error } = await deleteQuery;
    if (error) {
      return res.status(400).json({ error: error.message });
    }
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * Shared learning history for the Tutoring, Study, Exam and Roadmap agents.
 * Quiz results and study-session gaps follow the learner instead of dying in
 * one tab.
 */
async function getLearningHistory(email: string, subject?: string) {
  if (!email) return null;
  const client = getServiceSupabaseClient();
  if (!client) return null;

  try {
    const profile = await findProfileByEmail(client, email);
    if (!profile?.id) return null;

    let query = client
      .from('study_sessions')
      .select('*')
      .eq('user_id', profile.id)
      .order('updated_at', { ascending: false })
      .limit(8);
    if (subject) query = query.eq('subject', subject);

    const { data, error } = await query;
    if (error || !Array.isArray(data) || data.length === 0) return null;

    let attempted = 0;
    let correct = 0;
    const weakSkills = new Set<string>();
    const misconceptions = new Set<string>();

    const recentSessions = data.map((row: any) => {
      const progress = row.quiz_progress || {};
      const sessionAttempts = Number(progress.attempted) || 0;
      const sessionCorrect = Number(progress.correct) || 0;
      attempted += sessionAttempts;
      correct += sessionCorrect;

      (Array.isArray(progress.wrongSkills) ? progress.wrongSkills : []).forEach((skill: string) =>
        weakSkills.add(skill)
      );
      const gaps = row.study_pack?.gapDiagnosis?.knowledgeGapsToClose || [];
      (Array.isArray(gaps) ? gaps : []).forEach((gap: string) => weakSkills.add(gap));
      const misses = row.study_pack?.gapDiagnosis?.commonMisconceptions || [];
      (Array.isArray(misses) ? misses : []).forEach((miss: any) => {
        if (miss?.misconception) misconceptions.add(miss.misconception);
      });

      return {
        title: row.title || row.topic,
        topic: row.topic,
        status: row.status,
        updatedAt: row.updated_at,
        quizProgress: progress,
        gaps,
      };
    });

    return {
      recentSessions,
      overall: { attempted, correct },
      weakSkills: Array.from(weakSkills).slice(0, 10),
      misconceptions: Array.from(misconceptions).slice(0, 8),
    };
  } catch {
    return null;
  }
}

interface StudySessionInput {
  email: string;
  sessionId?: string;
  subject: string;
  grade: string;
  term?: string;
  topic: string;
  /** User-chosen study session title. */
  title?: string;
  firmamentProfile?: any;
  roadmap?: any;
  curriculum?: any;
  studyPack?: any;
  quizProgress?: any;
  status?: string;
}

async function saveStudySession(input: StudySessionInput): Promise<string | null> {
  const client = getServiceSupabaseClient();
  if (!client || !input.email) return null;

  try {
    const profile = await findProfileByEmail(client, input.email);
    if (!profile?.id) return null;

    const row: Record<string, any> = {
      user_id: profile.id,
      subject: input.subject,
      grade: input.grade,
      term: input.term || null,
      topic: input.topic,
      title: input.title || null,
      status: input.status || 'active',
      firmament_snapshot: input.firmamentProfile || {},
      roadmap_snapshot: input.roadmap || {},
      curriculum_snapshot: input.curriculum || {},
      study_pack: input.studyPack || {},
      quiz: input.studyPack?.quiz || [],
      updated_at: new Date().toISOString(),
    };
    if (input.quizProgress) row.quiz_progress = input.quizProgress;

    if (input.sessionId) {
      const { data: existing } = await client
        .from('study_sessions')
        .select('id, user_id')
        .eq('id', input.sessionId)
        .maybeSingle();
      if (existing?.user_id && existing.user_id !== profile.id) return null;

      const { data } = await client
        .from('study_sessions')
        .update(row)
        .eq('id', input.sessionId)
        .select('id')
        .maybeSingle();
      return data?.id || input.sessionId;
    }

    const { data } = await client.from('study_sessions').insert([row]).select('id').single();
    return data?.id || null;
  } catch {
    return null;
  }
}

interface TutoringSourceRow {
  id?: string;
  name: string;
  text: string;
  tableOfContents?: any[];
}

/**
 * Persists an ingested textbook/source in Supabase (L2) so later tutoring
 * requests only need the source id instead of re-uploading the full text.
 * Deduplicates by (user, content hash).
 */
async function saveTutoringSource(input: {
  email: string;
  name: string;
  subject?: string;
  grade?: string;
  topic?: string;
  text: string;
  contentHash?: string;
  tableOfContents?: any[];
}): Promise<{ id: string | null; deduped: boolean }> {
  const client = getServiceSupabaseClient();
  if (!client || !input.email || !input.text) return { id: null, deduped: false };

  try {
    const profile = await findProfileByEmail(client, input.email);
    if (!profile?.id) return { id: null, deduped: false };

    const contentHash =
      input.contentHash || createHash('sha256').update(input.text).digest('hex');

    const { data: existing } = await client
      .from('tutoring_sources')
      .select('id')
      .eq('user_id', profile.id)
      .eq('content_hash', contentHash)
      .maybeSingle();

    if (existing?.id) return { id: existing.id, deduped: true };

    const { data, error } = await client
      .from('tutoring_sources')
      .insert([
        {
          user_id: profile.id,
          name: input.name,
          subject: input.subject || '',
          grade: input.grade || '',
          topic: input.topic || '',
          content: input.text,
          content_hash: contentHash,
          chars: input.text.length,
          table_of_contents: Array.isArray(input.tableOfContents) ? input.tableOfContents : [],
          updated_at: new Date().toISOString(),
        },
      ])
      .select('id')
      .single();

    if (error) {
      console.warn('Tutoring source could not be stored (run the tutoring_sources DDL):', error.message);
      return { id: null, deduped: false };
    }
    return { id: data?.id || null, deduped: false };
  } catch (err: any) {
    console.warn('Tutoring source save failed:', err?.message || err);
    return { id: null, deduped: false };
  }
}

function chunkTextForRag(text: string, maxChars: number = 1000): string[] {
  const clean = String(text || '').trim();
  if (!clean) return [];
  const pages = clean.split(/\\f/);
  const chunks: string[] = [];
  for (let pi = 0; pi < pages.length; pi++) {
    const pageText = pages[pi].trim();
    if (!pageText) continue;
    const pageLabel = pages.length > 1 ? `[Page ${pi + 1}] ` : '';
    // Split into paragraphs; accumulate up to maxChars.
    const paragraphs = pageText.split(/\\n\\s*\\n/).map((p) => p.trim()).filter(Boolean);
    let acc = '';
    for (const para of paragraphs) {
      if (acc && acc.length + para.length + 2 > maxChars) {
        chunks.push(`${pageLabel}${acc.trim()}`);
        acc = para;
      } else {
        acc = acc ? `${acc}\n\n${para}` : para;
      }
    }
    if (acc.trim()) chunks.push(`${pageLabel}${acc.trim()}`);
  }
  // Fallback: if no paragraph breaks, slide a window.
  if (chunks.length === 0) {
    for (let i = 0; i < clean.length; i += maxChars - 150) {
      chunks.push(clean.slice(i, i + maxChars));
      if (i + maxChars >= clean.length) break;
    }
  }
  return chunks.filter((c) => c.trim().length > 40);
}

async function storeDocumentChunks(
  email: string,
  documentId: string | null,
  documentName: string,
  subject: string,
  grade: string,
  text: string,
): Promise<void> {
  if (!voyageConfigured()) return;
  const client = getServiceSupabaseClient();
  if (!client || !email) return;
  try {
    const profile = await findProfileByEmail(client, email);
    if (!profile?.id) return;
    const chunks = chunkTextForRag(text, 1000);
    if (chunks.length === 0) return;
    const embeddings = await embedTexts(chunks);
    if (!embeddings) return;
    // Remove old chunks for this document (re-ingest safety).
    if (documentId) {
      await client.from('document_chunks').delete().eq('document_id', documentId);
    }
    const rows = chunks.map((content, idx) => ({
      user_id: profile.id,
      document_id: documentId,
      document_name: documentName,
      subject: subject || '',
      grade: grade || '',
      chunk_index: idx,
      content,
      embedding: embeddings[idx],
    }));
    // Insert in batches to avoid payload limits.
    for (let i = 0; i < rows.length; i += 50) {
      const { error } = await client.from('document_chunks').insert(rows.slice(i, i + 50));
      if (error) console.warn('document_chunks insert error:', error.message);
    }
  } catch (err: any) {
    console.warn('storeDocumentChunks failed:', err?.message || err);
  }
}

async function retrieveDocumentChunks(
  email: string,
  subject: string,
  query: string,
  k: number = 8,
): Promise<Array<{ document_name: string; content: string; similarity: number }>> {
  if (!voyageConfigured()) return [];
  const client = getServiceSupabaseClient();
  if (!client || !email) return [];
  try {
    const profile = await findProfileByEmail(client, email);
    if (!profile?.id) return [];
    const qEmb = await embedOne(query);
    if (!qEmb) return [];
    const { data, error } = await client.rpc('match_document_chunks', {
      query_embedding: qEmb,
      match_count: k,
      p_user_id: profile.id,
      p_subject: subject || null,
    });
    if (error || !Array.isArray(data)) return [];
    return (data as any[]).map((r) => ({
      document_name: String(r.document_name || 'document'),
      content: String(r.content || ''),
      similarity: Number(r.similarity || 0),
    }));
  } catch (err: any) {
    console.warn('retrieveDocumentChunks failed:', err?.message || err);
    return [];
  }
}

// ---------------------------------------------------------------------
// SEMANTIC QUESTION MEMORY — long-term, region-scoped Q&A memory
// Personal rows (user_id set) + shared regional rows (user_id NULL).
// No TTL: this is the "gets smarter over time" layer.
// ---------------------------------------------------------------------
function firmamentSignature(profile: any): string {
  if (!profile) return '';
  const dims = profile.dimensions || profile.cognitiveVector?.dimensions || {};
  const parts = [
    profile.mercury?.element || '',
    profile.cognitiveVector?.primaryModality || '',
    profile.cognitiveVector?.secondaryModality || '',
    profile.lifePath?.archetype || '',
    Object.keys(dims)
      .sort()
      .map((k) => `${k}:${dims[k]?.poleLabel || dims[k]?.score || ''}`)
      .join(','),
  ];
  return createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 24);
}

function memoryEmbeddingText(question: string, topic: string, subject: string): string {
  return `${topic || ''} ${subject || ''} ${question || ''}`
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 2000);
}

async function recallQuestionMemory(params: {
  email: string;
  question: string;
  topic: string;
  subject: string;
  grade: string;
  country: string;
  state: string;
  nation: string;
}): Promise<string> {
  if (!voyageConfigured()) return '';
  const client = getServiceSupabaseClient();
  if (!client || !params.email || !params.question) return '';
  try {
    const profile = await findProfileByEmail(client, params.email);
    if (!profile?.id) return '';
    const embedding = await embedOne(memoryEmbeddingText(params.question, params.topic, params.subject));
    if (!embedding) return '';
    const { data, error } = await client.rpc('match_question_memory', {
      query_embedding: embedding,
      match_count: 5,
      p_user_id: profile.id,
      p_country: params.country || 'US',
      p_state: params.state || '',
      p_nation: params.nation || '',
      p_subject: params.subject || null,
      p_grade: params.grade || null,
    });
    if (error || !Array.isArray(data) || data.length === 0) return '';
    const MIN_SIMILARITY = 0.72;
    const picked = (data as any[]).filter((r) => Number(r.similarity || 0) >= MIN_SIMILARITY);
    if (!picked.length) return '';

    const blocks = picked.map((r) => {
      const tag = r.is_personal
        ? 'from your own earlier learning'
        : 'from learners studying the same curriculum in your region';
      return `- ${tag}: "${String(r.question || '').slice(0, 280)}"\n  Explanation: ${String(r.answer || '').slice(0, 700)}`;
    });

    // Reinforce the memories actually used (background, best-effort).
    void (async () => {
      for (const r of picked) {
        await client
          .from('question_memory')
          .update({ use_count: (Number(r.use_count) || 0) + 1, updated_at: new Date().toISOString() })
          .eq('id', r.id);
      }
    })();

    return `\n\nRELEVANT PRIOR EXPLANATIONS (semantic memory — use these to stay precise and consistent; reuse the reasoning where it fits, but still answer THIS question directly):\n${blocks.join('\n')}\n`;
  } catch (err: any) {
    console.warn('recallQuestionMemory failed:', err?.message || err);
    return '';
  }
}

// On-demand depth from the verified 50-state installment library.
// The compact state card is always on; this is retrieved only when relevant.
async function recallStateReference(params: {
  state: string;
  subject: string;
  grade: string;
  query: string;
}): Promise<string> {
  if (!voyageConfigured() || !params.state) return '';
  const client = getServiceSupabaseClient();
  if (!client) return '';
  try {
    const q = `${params.subject || ''} ${params.grade || ''} ${params.query || ''}`
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 1000);
    const embedding = await embedOne(q);
    if (!embedding) return '';
    // Normalise to the ingester's stored vocabulary (lowercase state,
    // math/science/social studies/english/general, K-5/6-8/9-12 bands) —
    // the RPC uses exact-equality filters, so raw UI values never match.
    const filters = stateReferenceFilters(params.state, params.subject, params.grade);
    const { data, error } = await client.rpc('match_state_reference', {
      query_embedding: embedding,
      match_count: 3,
      p_state: filters.state,
      p_subject: filters.subject,
      p_grade_band: filters.gradeBand,
    });
    if (error || !Array.isArray(data)) return '';
    // Floor calibrated against the live table: correct-state top hits score
    // ~0.37-0.60 cosine (Voyage), so the old 0.7 floor discarded everything.
    // The state filter is the hard lock; similarity only ranks within it.
    const picked = (data as any[]).filter((r) => Number(r.similarity || 0) >= 0.35);
    if (!picked.length) return '';
    const blocks = picked.map((r) => `- ${String(r.title || 'State reference')}: ${String(r.content || '').slice(0, 900)}`);
    return `\n\nVERIFIED STATE CURRICULUM REFERENCE (retrieved on demand — authoritative for this state; use it to stay accurate):\n${blocks.join('\n')}\n`;
  } catch (err: any) {
    console.warn('recallStateReference failed:', err?.message || err);
    return '';
  }
}

async function saveQuestionMemory(params: {
  email: string;
  question: string;
  answer: string;
  topic: string;
  subject: string;
  grade: string;
  country: string;
  state: string;
  nation: string;
  firmamentProfile?: any;
  agent?: string;
}): Promise<void> {
  if (!voyageConfigured()) return;
  const client = getServiceSupabaseClient();
  if (!client || !params.email || !params.question || !params.answer) return;
  try {
    const profile = await findProfileByEmail(client, params.email);
    if (!profile?.id) return;
    const embedding = await embedOne(memoryEmbeddingText(params.question, params.topic, params.subject));
    if (!embedding) return;
    const questionHash = createHash('sha256')
      .update(String(params.question).trim().toLowerCase())
      .digest('hex')
      .slice(0, 32);
    const now = new Date().toISOString();
    const base = {
      email: params.email,
      country: params.country || 'US',
      state: params.state || '',
      nation: params.nation || '',
      subject: params.subject || '',
      grade: params.grade || '',
      topic: params.topic || '',
      question: String(params.question).slice(0, 2000),
      question_hash: questionHash,
      answer: String(params.answer).slice(0, 4000),
      embedding,
      agent: params.agent || 'tutoring',
      firmament_signature: firmamentSignature(params.firmamentProfile),
      updated_at: now,
    };

    // 1. Personal row — one per learner per question.
    const { error: personalError } = await client
      .from('question_memory')
      .upsert({ ...base, user_id: profile.id }, { onConflict: 'user_id,question_hash' });
    if (personalError) console.warn('question_memory personal upsert failed:', personalError.message);

    // 2. Shared regional row — one per region/subject/grade/question.
    //    Manual select-then-write because the unique index is partial (user_id IS NULL).
    const { data: existing } = await client
      .from('question_memory')
      .select('id, use_count')
      .is('user_id', null)
      .eq('country', base.country)
      .eq('state', base.state)
      .eq('nation', base.nation)
      .eq('subject', base.subject)
      .eq('grade', base.grade)
      .eq('question_hash', questionHash)
      .maybeSingle();
    if (existing?.id) {
      await client
        .from('question_memory')
        .update({ ...base, use_count: Number(existing.use_count) || 0 })
        .eq('id', existing.id);
    } else {
      const { error: regionalError } = await client
        .from('question_memory')
        .insert({ ...base, user_id: null });
      if (regionalError) console.warn('question_memory regional insert failed:', regionalError.message);
    }
  } catch (err: any) {
    console.warn('saveQuestionMemory failed:', err?.message || err);
  }
}

/** Loads a learner's ingested documents by subject/grade (for Firmament injection). */
async function getLearnerDocuments(email: string, subject: string, grade: string, country: string, state: string, nation: string): Promise<Array<{ id: string; name: string; text: string; docType?: string }>> {
  const client = getServiceSupabaseClient();
  if (!client || !email) return [];
  try {
    const profile = await findProfileByEmail(client, email);
    if (!profile?.id) return [];
    const { data, error } = await client
      .from('tutoring_sources')
      .select('id, name, content, subject, grade, topic')
      .eq('user_id', profile.id)
      .ilike('subject', `%${subject}%`)
      .ilike('grade', `%${grade}%`)
      .limit(10);
    if (error || !data) return [];
    return (data as any[]).map((row: any) => ({
      id: String(row.id || ''),
      name: String(row.name || 'document'),
      text: String(row.content || ''),
      docType: String(row.subject || 'general'),
    }));
  } catch {
    return [];
  }
}

/** Loads an ingested source and enforces per-user ownership. */
async function getTutoringSource(email: string, sourceId: string): Promise<TutoringSourceRow | null> {
  const client = getServiceSupabaseClient();
  if (!client || !email || !sourceId) return null;

  try {
    const profile = await findProfileByEmail(client, email);
    if (!profile?.id) return null;

    const { data, error } = await client
      .from('tutoring_sources')
      .select('id,user_id,name,content,table_of_contents')
      .eq('id', sourceId)
      .maybeSingle();

    if (error || !data) return null;
    if (data.user_id && data.user_id !== profile.id) return null;

    return {
      id: data.id,
      name: data.name || 'uploaded source',
      text: String(data.content || ''),
      tableOfContents: Array.isArray(data.table_of_contents) ? data.table_of_contents : [],
    };
  } catch (err: any) {
    console.warn('Tutoring source lookup failed:', err?.message || err);
    return null;
  }
}

/** Rebuilds recent tutoring context from the database (reload / resume). */
async function loadTutoringHistory(
  email: string,
  sessionId: string,
  limit: number = 8,
): Promise<{ role: string; content: string }[]> {
  const client = getServiceSupabaseClient();
  if (!client || !email || !sessionId) return [];

  try {
    const profile = await findProfileByEmail(client, email);
    if (!profile?.id) return [];

    const { data, error } = await client
      .from('tutoring_sessions')
      .select('user_id,messages')
      .eq('id', sessionId)
      .maybeSingle();

    if (error || !data) return [];
    if (data.user_id && data.user_id !== profile.id) return [];

    const messages = Array.isArray(data.messages) ? data.messages : [];
    return messages
      .slice(-Math.max(1, limit))
      .map((m: any) => ({
        role: m?.role === 'user' ? 'user' : 'assistant',
        content: String(m?.content || '').slice(0, 900),
      }))
      .filter((m: any) => m.content);
  } catch {
    return [];
  }
}

/**
 * Persists a tutoring conversation against ONE row per session.
 *
 * Previously every message inserted a brand new session row, so the database
 * filled with duplicate fragments and no real conversation could be resumed.
 */
async function saveTutoringSession(input: {
  email: string;
  sessionId?: string;
  subject: string;
  grade: string;
  language?: string;
  title?: string;
  topic?: string;
  mode?: string;
  source?: TutoringSourceRow | null;
  messages: { role: string; content: string }[];
}): Promise<string | null> {
  const client = getServiceSupabaseClient();
  if (!client || !input.email) return null;

  try {
    const profile = await findProfileByEmail(client, input.email);
    if (!profile?.id) return null;

    const row: Record<string, any> = {
      user_id: profile.id,
      subject: input.subject,
      grade: input.grade,
      language: input.language || 'English',
      title: input.title || '',
      topic: input.topic || '',
      mode: input.mode || 'tutoring',
      pdf_name: input.source?.name || null,
      pdf_source_id: input.source?.id || null,
      // Store a short excerpt only; the full text lives in tutoring_sources.
      pdf_text: input.source?.text ? input.source.text.slice(0, 4000) : null,
      updated_at: new Date().toISOString(),
    };

    // Schema-tolerant write: retry with fewer optional columns when a
    // deployment has not run the latest DDL yet. Core fields are preserved.
    const insertRow = async (messages: any[]): Promise<string | null> => {
      const attempts: Record<string, any>[] = [
        { ...row, messages },
        (() => {
          const copy: Record<string, any> = { ...row, messages };
          delete copy.pdf_source_id;
          return copy;
        })(),
        {
          user_id: profile.id,
          subject: input.subject,
          grade: input.grade,
          language: input.language || 'English',
          title: input.title || '',
          messages,
          updated_at: new Date().toISOString(),
        },
      ];
      for (const attempt of attempts) {
        const { data, error } = await client
          .from('tutoring_sessions')
          .insert([attempt])
          .select('id')
          .maybeSingle();
        if (!error) return data?.id || null;
      }
      return null;
    };

    if (input.sessionId) {
      const { data: existing } = await client
        .from('tutoring_sessions')
        .select('id,user_id,messages')
        .eq('id', input.sessionId)
        .maybeSingle();

      if (existing?.user_id && existing.user_id !== profile.id) return null;

      if (existing) {
        const prior = Array.isArray(existing.messages) ? existing.messages : [];
        const merged = [...prior, ...input.messages].slice(-60);
        const updateAttempts: Record<string, any>[] = [
          { ...row, messages: merged },
          (() => {
            const copy: Record<string, any> = { ...row, messages: merged };
            delete copy.pdf_source_id;
            return copy;
          })(),
        ];
        for (const attempt of updateAttempts) {
          const { error } = await client
            .from('tutoring_sessions')
            .update(attempt)
            .eq('id', input.sessionId);
          if (!error) return input.sessionId;
        }
        return input.sessionId;
      }

      // First message of a client-generated session: create it with that id.
      const { data, error } = await client
        .from('tutoring_sessions')
        .insert([{ id: input.sessionId, ...row, messages: input.messages.slice(-60) }])
        .select('id')
        .maybeSingle();
      if (!error) return data?.id || input.sessionId;
      return insertRow(input.messages.slice(-60));
    }

    return insertRow(input.messages.slice(-60));
  } catch (err: any) {
    console.warn('Tutoring session save failed:', err?.message || err);
    return null;
  }
}

app.post('/api/study/generate', async (req: Request, res: Response) => {
  try {
    if (await rejectWithoutAgentAccess(req, res, 'study')) return;

    const {
      subject,
      grade,
      topic,
      term,
      language,
      state,
      country,
      nation,
      roadmap,
      sessionId,
      learningHistory: suppliedHistory,
      title,
      includeWeb,
    } = req.body || {};

    const email = String(req.body?.email || '').trim().toLowerCase();
    const firmamentProfile = await loadAuthoritativeFirmamentProfile(email, req.body?.firmamentProfile);
    const cleanTopic = String(topic || '').trim();
    const cleanTitle = String(title || '').trim() || cleanTopic;
    if (!cleanTopic) {
      return res.status(400).json({ error: 'Please choose a topic to study first.' });
    }

    const learnerRegion = await resolveLearnerRegion(email, { state, country, nation, grade });
    const effState = learnerRegion.state || String(state || '');
    const effCountry = learnerRegion.country || country;
    const effNation = learnerRegion.nation || nation;
    const effGrade = learnerRegion.grade || grade;
    const curriculum = describeCurriculum(effCountry, effState, effNation);
    const learningHistory = suppliedHistory || (await getLearningHistory(email, subject));

    // Bounded web router for the study pack: explicit toggle, or a
    // time-sensitive topic. Only when the model would benefit from fresh data.
    const wantsWeb = Boolean(includeWeb) || detectNeedsWeb(cleanTopic);
    let webSnippets: { title: string; url: string; snippet: string }[] | null = null;
    if (wantsWeb) {
      const webCacheKey = `web:${hashForCache(`${cleanTopic}||study||${String(country || '')}||${String(state || '')}`)}`;
      const cachedWeb = await getCache(webCacheKey);
      if (Array.isArray(cachedWeb) && cachedWeb.length > 0) {
        webSnippets = cachedWeb;
      } else {
        try {
          webSnippets = await searchWeb(
            `${cleanTopic} ${cleanTitle}`.slice(0, 300),
            3,
            String(effCountry || '').toUpperCase() === 'US' ? usResearchDomainsFor(effState) : undefined
          );
          if (webSnippets?.length) {
            await setCache(webCacheKey, webSnippets, 60 * 60 * 12); // 12h TTL
          }
        } catch {
          webSnippets = null;
        }
      }
    }

    // The pack is personalised, so the cache key must include the cognitive
    // vector and the learner's current quiz accuracy.
    const profileSignature = [
      firmamentProfile?.mercury?.element || '',
      firmamentProfile?.cognitiveScore || '',
      ...Object.values(firmamentProfile?.dimensions || {}).map((d: any) => d?.score ?? ''),
      learningHistory?.overall?.attempted || 0,
      learningHistory?.overall?.correct || 0,
    ].join('|');

    const cacheKey =
      `study:${effCountry || 'ZA'}:${effState || ''}:${effGrade}:${subject}:${cleanTopic}:${term}:${
        language || 'English'
      }:${includeWeb ? 'web' : ''}:${profileSignature}:${hashForCache(email || '')}`
        .toLowerCase()
        .replace(/\s+/g, '_');

    const cached = await getCache(cacheKey);
    if (cached) {
      const savedSessionId = await saveStudySession({
        email,
        sessionId,
        subject,
        grade,
        term,
        topic: cached.topic || cleanTopic,
        title: cached.title || cleanTitle,
        firmamentProfile,
        roadmap,
        curriculum: {
          framework: curriculum.frameworkLabel,
          curriculumName: curriculum.curriculumName,
          country,
          state,
          nation,
        },
        studyPack: cached,
      });
      return res.json({
        ...cached,
        title: cached.title || cleanTitle,
        sessionId: savedSessionId || sessionId || null,
        source: 'cache',
      });
    }

    const systemInstruction = buildStudySystemPrompt({
      firmamentProfile,
      subject,
      grade: effGrade,
      topic: cleanTopic,
      title: cleanTitle,
      term,
      language,
      state: effState,
      country: effCountry,
      nation: effNation,
      roadmap,
      learningHistory,
      webSnippets,
    });

    // Tier-2 on-demand depth: retrieved state+subject installment chunks
    // appended under the Tier-1 hard lock (never injected wholesale).
    const studyStateRef =
      String(effCountry || '').toUpperCase() === 'US'
        ? await recallStateReference({
            state: effState,
            subject: String(subject || ''),
            grade: String(effGrade || ''),
            query: `${cleanTopic} ${cleanTitle}`,
          })
        : '';
    const finalStudySystem = studyStateRef ? `${systemInstruction}\n${studyStateRef}` : systemInstruction;

    const studyPackResult = await runAiAgent({
      agent: 'study',
      email,
      system: finalStudySystem,
      user: `Create today's STUDY SESSION pack for ${grade} ${subject} on the topic "${cleanTopic}". Diagnose gaps first, teach directly in the learner's cognitive delivery style, then build recall and a short quiz. JSON only.`,
      jsonMode: true,
      temperature: 0.35,
      timeoutMs: 90000,
      maxTokens: 8000,
    });
    const textRaw = studyPackResult.reply;
    if (textRaw) {
      try {
        let text = (textRaw || '').trim();
        if (text.startsWith('```json')) {
          text = text.replace(/^```json\s*/, '').replace(/\s*```$/, '');
        } else if (text.startsWith('```')) {
          text = text.replace(/^```\s*/, '').replace(/\s*```$/, '');
        }

        const parsed = JSON.parse(text);
        if (parsed && Array.isArray(parsed.sparkNotes) && parsed.sparkNotes.length > 0) {
          if (webSnippets && webSnippets.length) {
            parsed.webUsed = true;
            parsed.webCount = webSnippets.length;
          }
          await setCache(cacheKey, parsed, 3600);
          const savedSessionId = await saveStudySession({
            email,
            sessionId,
            subject,
            grade,
            term,
            topic: parsed.topic || cleanTopic,
            title: parsed.title || cleanTitle,
            firmamentProfile,
            roadmap,
            curriculum: {
              framework: curriculum.frameworkLabel,
              curriculumName: curriculum.curriculumName,
              country,
              state,
              nation,
            },
            studyPack: parsed,
          });
          void bumpTrialUsage(email, 'study', 'ai');
          return res.json({ ...parsed, title: parsed.title || cleanTitle, sessionId: savedSessionId || sessionId || null, source: studyPackResult.model });
        }
      } catch (aiErr: any) {
        console.warn(
          'Study pack LLM timeout/error, serving fallback study notes:',
          (aiErr as any)?.message || aiErr
        );
      }
    }

    if (studyPackResult.quotaExceeded) {
      return res.status(402).json({
        error: 'Your AI usage limit for this month has been reached. Subscribe to continue generating study packs.',
        code: 'AI_QUOTA_EXCEEDED',
        quota: studyPackResult.quota,
      });
    }

    const fallbackData = {
      topic: cleanTopic,
      atpWeek: 'Weeks 4-6 Curriculum Schedule',
      summary: `High-yield study pack for ${grade} ${subject}, focused on closing gaps and strengthening recall.`,
      sessionObjectives: [
        `Identify the learner's current knowledge gaps in ${cleanTopic}.`,
        `Build durable recall of the core ${subject} content.`,
        'Complete a short retrieval quiz and correct misconceptions.',
      ],
      sparkNotes: [
        'State the core definition or rule before applying it.',
        'Verify units, signs and preconditions before calculating.',
        'Explain the concept aloud in your own words to expose gaps.',
        'Re-attempt missed quiz items after 24 hours, then after 3 days.',
      ],
      coreFormulasOrRules: [
        'Write the governing rule or formula first.',
        'Show the substitution step explicitly.',
        'Check the reasonableness of the final answer.',
      ],
      flashcards: [
        {
          front: `What is the core idea of ${cleanTopic}?`,
          back: 'State the definition, then give one worked example in your own words.',
        },
        {
          front: 'What is the most common mistake in this topic?',
          back: 'Skipping the prerequisite check or the verification step.',
        },
        {
          front: 'How should you study wrong answers from a quiz?',
          back: 'Review the explanation, rewrite your reasoning, then re-attempt after 24 hours.',
        },
        {
          front: 'What makes a retrieval attempt successful rather than lucky?',
          back: 'You can explain why the answer is correct, not only pick it.',
        },
      ],
      examinerTips: [
        'Show method steps even when the final answer is uncertain.',
        'Re-read the command word before answering.',
      ],
      dbeCurriculumFocus: `Core ${subject} criteria for ${grade}.`,
      gapDiagnosis: {
        likelyPrerequisites: [`Prior knowledge required for ${cleanTopic}`],
        commonMisconceptions: [
          {
            misconception: 'Memorising the final answer without the reasoning.',
            correction: 'Reconstruct the reasoning from the definition or rule each time.',
          },
        ],
        knowledgeGapsToClose: [`Core definitions and prerequisites for ${cleanTopic}`],
      },
      retrievalPlan: {
        activeRecallPrompts: [
          `Without notes, explain ${cleanTopic} in three sentences.`,
          'Write the key rule from memory, then check it.',
        ],
        spacedRepetition: ['Review after 24 hours.', 'Review after 3 days.', 'Review after 7 days.'],
      },
      confidenceBuilders: [
        'You have already started the repair by naming the topic.',
        'Each corrected retrieval attempt is evidence that the memory is strengthening.',
      ],
      quiz: [
        {
          id: 'q1',
          question: `Which statement best describes the core idea of ${cleanTopic}?`,
          options: [
            'The definition or rule that governs the topic',
            'An unrelated formula',
            'A memorised final answer only',
            'A skipped prerequisite',
          ],
          correctIndex: 0,
          explanation: 'The core idea is the governing definition or rule, not a memorised answer.',
          skill: `${cleanTopic} core concept`,
        },
        {
          id: 'q2',
          question: `Before attempting ${cleanTopic}, what should you verify first?`,
          options: [
            'That you understand the prerequisite rules and definitions',
            'That you remember the final answer',
            'That the examiner will be lenient',
            'That the question is short',
          ],
          correctIndex: 0,
          explanation: 'Basic mastery of the prerequisites determines whether the rest follows.',
          skill: `${cleanTopic} prerequisites`,
        },
        {
          id: 'q3',
          question: `What is the strongest signal that you have actually mastered ${cleanTopic}?`,
          options: [
            'You can explain the reasoning aloud and re-derive the rule',
            'You memorised the example problem',
            'You got lucky on one multiple-choice item',
            'You like the topic',
          ],
          correctIndex: 0,
          explanation: 'Mastery is visible when you can teach the reasoning, not just repeat steps.',
          skill: `${cleanTopic} reasoning`,
        },
      ],
      nextSession: 'Re-test the missed items, then advance to the next roadmap checkpoint.',
    };

    const savedSessionId = await saveStudySession({
      email,
      sessionId,
      subject,
      grade,
      term,
      topic: cleanTopic,
      title: cleanTitle,
      firmamentProfile,
      roadmap,
      curriculum: {
        framework: curriculum.frameworkLabel,
        curriculumName: curriculum.curriculumName,
        country,
        state,
        nation,
      },
      studyPack: fallbackData,
    });
    // Intentionally NOT cached: the fallback pack is deliberately minimal.
    void bumpTrialUsage(email, 'study', 'ai');
    return res.json({
      ...fallbackData,
      title: cleanTitle,
      sessionId: savedSessionId || sessionId || null,
      source: 'firmament-study-fallback',
    });
  } catch (err: any) {
    console.error('Study API error:', err);
    return res.status(500).json({
      error: err?.message || 'Study session could not be generated.',
      topic: req.body?.topic || 'Study session',
    });
  }
});

/**
 * GET /api/study/sessions?email=...&subject=...
 * Returns recent study sessions (including quiz progress) for the learner.
 */
app.get('/api/study/sessions', async (req: Request, res: Response) => {
  const authed = await getAuthedUser(req);
  if (!authed && AUTH_ENFORCED && subscriptionsConfigured() && getServiceSupabaseClient()) return res.status(401).json({ error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
  const email = authed?.email || String((req.query.email as string) || '').trim().toLowerCase();
  const subject = String((req.query.subject as string) || '').trim();
  if (!email) return res.status(400).json({ error: 'email required' });

  const client = getServiceSupabaseClient();
  if (!client) return res.json({ success: true, sessions: [], reason: 'supabase_not_configured' });

  try {
    const profile = await findProfileByEmail(client, email);
    if (!profile?.id) return res.json({ success: true, sessions: [] });

    let query = client
      .from('study_sessions')
      .select('*')
      .eq('user_id', profile.id)
      .order('updated_at', { ascending: false })
      .limit(20);
    if (subject) query = query.eq('subject', subject);

    const { data, error } = await query;
    if (error) return res.status(500).json({ error: error.message });
    return res.json({ success: true, sessions: data || [] });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || String(err) });
  }
});

/**
 * POST /api/study/sessions
 * Creates or updates a study session. Used when the UI starts a session before
 * the AI pack is generated.
 */
app.post('/api/study/sessions', async (req: Request, res: Response) => {
  const authed = await getAuthedUser(req);
  if (!authed && AUTH_ENFORCED && subscriptionsConfigured() && getServiceSupabaseClient()) return res.status(401).json({ error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
  const body = req.body || {};
  const email = authed?.email || String(body.email || '').trim().toLowerCase();
  if (authed) body.email = authed.email;
  const topic = String(body.topic || '').trim();
  if (!email || !topic || !body.subject || !body.grade) {
    return res.status(400).json({ error: 'email, subject, grade and topic are required' });
  }

  const sessionId = await saveStudySession({
    email,
    sessionId: body.sessionId,
    subject: body.subject,
    grade: body.grade,
    term: body.term,
    topic,
    title: body.title || topic,
    firmamentProfile: body.firmamentProfile,
    roadmap: body.roadmap,
    curriculum: body.curriculum,
    studyPack: body.studyPack,
    status: body.status,
  });

  return res.json({ success: Boolean(sessionId), sessionId });
});

/**
 * POST /api/study/sessions/:id/progress
 * Persists quiz attempts and scores so all three agents can use them.
 */
app.post('/api/study/sessions/:id/progress', async (req: Request, res: Response) => {
  const sessionId = String(req.params.id || '').trim();
  const authed = await getAuthedUser(req);
  if (!authed && AUTH_ENFORCED && subscriptionsConfigured() && getServiceSupabaseClient()) return res.status(401).json({ error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
  const body = req.body || {};
  const email = authed?.email || String(body.email || '').trim().toLowerCase();
  const quizProgress = body.quizProgress || {};
  if (!sessionId || !email) return res.status(400).json({ error: 'session id and email are required' });

  const client = getServiceSupabaseClient();
  if (!client) return res.json({ success: false, reason: 'supabase_not_configured' });

  try {
    const profile = await findProfileByEmail(client, email);
    if (!profile?.id) return res.status(404).json({ error: 'profile not found' });

    const { data: session } = await client
      .from('study_sessions')
      .select('id, user_id')
      .eq('id', sessionId)
      .maybeSingle();
    if (!session || session.user_id !== profile.id) {
      return res.status(404).json({ error: 'study session not found' });
    }

    const attempted = Number(quizProgress.attempted) || 0;
    const correct = Number(quizProgress.correct) || 0;
    const completed = attempted > 0 && quizProgress.completed !== false;
    const { error } = await client
      .from('study_sessions')
      .update({
        quiz_progress: quizProgress,
        status: completed ? 'completed' : 'active',
        updated_at: new Date().toISOString(),
      })
      .eq('id', sessionId);

    if (error) return res.status(500).json({ error: error.message });
    return res.json({ success: true, score: attempted ? Math.round((correct / attempted) * 100) : 0 });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || String(err) });
  }
});

// ---------------------------------------------------------------------
// 2B. STUDY ROADMAP API (Firmament 1 / 2 / 4-Week Personalized Study Engine)
// ---------------------------------------------------------------------
function getFirmamentRoadmapFallback(
  subject: string,
  grade: string,
  firmamentProfile: any,
  previousMark: number,
  targetExam?: string,
  focusTopic?: string,
  country?: string,
  state?: string,
  nation?: string,
  planLength?: number,
) {
  const countryCode = String(country || 'US').toUpperCase();
  const planWord =
    countryCode === 'US' ? 'US state standards / AP' : countryCode === 'UK' ? 'the UK curriculum' : 'DBE CAPS';
  const paperWord =
    countryCode === 'US' ? 'state/AP past papers' : countryCode === 'UK' ? 'exam-board past papers' : 'past DBE trial papers';
  const examinerWord = countryCode === 'US' ? 'state/AP' : countryCode === 'UK' ? 'UK exam-board' : 'DBE';
  const requestedWeeks = Number(planLength);
  const weeksWanted = requestedWeeks === 1 ? 1 : requestedWeeks === 2 ? 2 : 4;
  const mark = Number(previousMark) || 50;
  const isRemedial = mark < 60;
  const archetype = firmamentProfile?.lifePath?.archetype || 'The Architect';
  const lifePathNumber = firmamentProfile?.lifePath?.number || 7;
  const mercuryElement = firmamentProfile?.mercury?.element || 'Air';
  const primaryModality = firmamentProfile?.cognitiveVector?.primaryModality || 'Logical-Rule';
  const modalityTip =
    primaryModality === 'Visual'
      ? 'Use color-coded mind maps, summary diagrams, and highlighters.'
      : primaryModality === 'Kinesthetic'
      ? 'Write out each step physically on paper, flashcard sorting drills, and practice problems.'
      : primaryModality === 'Auditory'
      ? 'Verbalize rules out loud, explain concepts to a peer, and record audio summaries.'
      : 'Derive proofs from first principles, build deductive step charts, and classify problem types.';

  const pacingNote =
    mercuryElement === 'Fire'
      ? 'Fire Engine: High-intensity 25-minute Pomodoro sprints with brisk problem sets.'
      : mercuryElement === 'Earth'
      ? 'Earth Engine: Methodical 45-minute deep-focus blocks with structured step-by-step drills.'
      : mercuryElement === 'Air'
      ? 'Air Engine: Socratic dialogue, conceptual mind-mapping, and active inquiry.'
      : 'Water Engine: Holistic connection sessions, thematic linkage, and intuitive pattern recognition.';

  const subLower = subject.toLowerCase();
  const isMathPure = subLower.includes('mathematics') && !subLower.includes('literacy');
  const isMathLit = subLower.includes('literacy');
  const isPhysics = subLower.includes('physical') || subLower.includes('science');
  const isLifeScience =
    subLower.includes('life science') || subLower.includes('biology');
  const isEnglish = subLower.includes('english') || subLower.includes('language');
  const isCommerce =
    subLower.includes('account') ||
    subLower.includes('business') ||
    subLower.includes('economic');

  let week1Theme = 'Week 1: Foundational Diagnostic & Axiom Mastery';
  let week2Theme = 'Week 2: Routine Procedures & Method-Mark Optimization';
  let week3Theme = 'Week 3: Complex Scenarios & Examiner Trap Inoculation';
  let week4Theme = 'Week 4: NSC Examination Simulation & Timing Calibration';

  let week1Topics: string[] = ['Core Terminology', 'Prerequisite Algebra', 'Definition Formulas'];
  let week2Topics: string[] = ['Standard Procedures', 'Step-by-Step Algorithms', 'Graph/Diagram Analysis'];
  let week3Topics: string[] = ['Higher-Order Applications', 'Synthesis Problems', 'Blooms Level 3 & 4'];
  let week4Topics: string[] = ['Past NSC Paper 1 & 2 Drills', 'Memorandum Rubric Review', 'Time Management'];

  let week1Traps: string[] = ['Premature rounding', 'Sign errors in transposition'];
  let week2Traps: string[] = ['Omitting required intermediate calculation steps', 'Unit conversions ignored'];
  let week3Traps: string[] = ['Misreading negative constraints', 'Falling for distractor values in multi-step questions'];
  let week4Traps: string[] = ['Spending more than 1 minute per mark on early questions', 'Leaving blank responses'];

  if (isMathPure) {
    week1Theme = isRemedial
      ? 'Week 1: Algebraic Diagnostic & Equations Recovery'
      : 'Week 1: Advanced Algebraic Foundations & Function Inverses';
    week1Topics = [
      'Quadratic Equations & Inequalities',
      'Nature of Roots (Î” = bÂ² - 4ac)',
      'Exponents & Surds laws',
      'Hyperbola & Parabola axes',
    ];
    week1Traps = [
      'Dividing both sides by variable x without considering x = 0',
      'Forgetting to test solutions in fractional equations',
    ];

    week2Theme = 'Week 2: Differential Calculus & Sequence/Series Mastery';
    week2Topics = [
      'Arithmetic & Geometric Series (Î£ notation)',
      'First Principles Differentiation',
      'Rules of Differentiation',
      'Cubic Polynomial Factorization',
    ];
    week2Traps = [
      'Differentiating terms before expanding brackets',
      'Confusing sum to infinity (|r| < 1) with divergent series',
    ];

    week3Theme = 'Week 3: Analytical Geometry & Euclidean Circle Theorems';
    week3Topics = [
      'Equation of Tangent to a Circle',
      'Euclidean Cyclic Quadrilateral Theorems',
      'Tan-Chord Theorem Proof',
      'Proportionality & Similarity',
    ];
    week3Traps = [
      'Writing geometric statements without accepted DBE reasons (e.g. omitting "tan-chord thm")',
      'Confusing radius perpendicular to tangent with midpoint theorem',
    ];

    week4Theme = 'Week 4: NSC Paper 1 & Paper 2 Full Simulation';
    week4Topics = [
      'Trigonometry Compound & Double Angles',
      'Calculus Optimization Word Problems',
      'Financial Mathematics (Amortization & Sinking Funds)',
      'Past NSC Timed Papers',
    ];
    week4Traps = [
      'Premature decimal rounding before final answer in finance equations',
      'Writing general solutions in radians instead of degrees',
    ];
  } else if (isMathLit) {
    week1Theme = 'Week 1: Financial Mathematics, SARS Tax & VAT Mastery';
    week1Topics = [
      '15% VAT Inclusive/Exclusive Conversions',
      'SARS Personal Income Tax Brackets',
      'UIF & Medical Scheme Credits',
      'Household Budgets & Tariffs',
    ];
    week1Traps = [
      'Multiplying by 0.15 instead of dividing by 1.15 for VAT-inclusive base prices',
      'Tax threshold confusion',
    ];

    week2Theme = 'Week 2: Measurement, Perimeter, Area & Volume Conversions';
    week2Topics = [
      'Metric Unit Conversions (cmÂ³ to Litres)',
      'Packaging & Volume Calculations',
      'Surface Area of Cylinders & Prisms',
      'Assembly Diagrams',
    ];
    week2Traps = [
      'Converting cmÂ² to mÂ² by dividing by 100 instead of 10 000',
      'Using diameter instead of radius',
    ];

    week3Theme = 'Week 3: Maps, Plans, Scale & Elevation Profiles';
    week3Topics = [
      'Number Scales vs Bar Scales',
      'Compass Bearings & Grid References',
      'Floor Plans & Elevation Drawings',
      'Travel Schedules & Speed/Distance',
    ];
    week3Traps = [
      'Measuring map distance incorrectly without checking print scale accuracy',
      'Time conversion (e.g. treating 2.5 hours as 2h 50min instead of 2h 30min)',
    ];

    week4Theme = 'Week 4: Data Handling, Probability & NSC Past Paper Simulation';
    week4Topics = [
      'Box-and-Whisker Plots & Quartiles',
      'Mean, Median, Mode & Spread',
      'Tree Diagrams & Contingency Tables',
      'DBE Paper 1 & 2 Timed Exam Review',
    ];
    week4Traps = [
      'Confusing mean and median in skewed distributions',
      'Misidentifying outlier limits',
    ];
  } else if (isPhysics) {
    week1Theme = "Week 1: Newton's Laws, Momentum & Vector Foundations";
    week1Topics = [
      'Free-body Diagrams & Normal Force',
      "Newton's Second Law (Fnet = ma)",
      'Conservation of Linear Momentum',
      'Elastic vs Inelastic Collisions',
    ];
    week1Traps = [
      'Drawing forces that act ON other bodies rather than ON the target object in free-body diagrams',
      'Omitting coordinate direction (+ and -) in momentum vectors',
    ];

    week2Theme = 'Week 2: Work, Energy, Power & Organic Chemistry Nomenclature';
    week2Topics = [
      'Work-Energy Theorem (Wnet = Î”K)',
      'Conservative vs Non-conservative forces',
      'IUPAC Naming of Homologous Series',
      'Intermolecular Forces & Boiling Points',
    ];
    week2Traps = [
      'Omitting hyphens/commas in IUPAC names (e.g. 2-methylbutane)',
      'Confusing hydrogen bonds with covalent bonds',
    ];

    week3Theme = 'Week 3: Chemical Equilibrium, Rates of Reaction & Doppler Effect';
    week3Topics = [
      "Le Chatelier's Principle & Equilibrium Constant (Kc)",
      'Reaction Rate Factors & Maxwell-Boltzmann curves',
      'Doppler Effect Equation & Redshift',
      'Electrochemical Galvanic Cells',
    ];
    week3Traps = [
      'Including pure liquids or solids in the Kc expression',
      'Confusing frequency observed with emitted frequency when source is moving towards observer',
    ];

    week4Theme = 'Week 4: Electric Circuits, Acids & Bases, Full Mock Paper Trial';
    week4Topics = [
      'Internal Resistance & EMF Calculations (Îµ = I(R + r))',
      'Acid-Base Titrations & Ka/Kb',
      'Photoelectric Effect & Work Function',
      'Timed physics and chemistry mock exam trials',
    ];
    week4Traps = [
      'Forgetting that internal resistance drops terminal voltage under load',
      'Miscalculating moles in neutralization reactions',
    ];
  } else if (isLifeScience) {
    week1Theme = 'Week 1: DNA, RNA & Molecular Genetics Mastery';
    week1Topics = [
      'DNA Replication & Discovery',
      'Transcription & Translation (Protein Synthesis)',
      'RNA Codons & Anticodons',
      'Genetic Aberrations & Mutations',
    ];
    week1Traps = [
      'Confusing Thymine in DNA with Uracil in mRNA',
      'Transcribing from tRNA instead of mRNA for amino acid charts',
    ];

    week2Theme = 'Week 2: Mendelian Genetics, Meiosis & Pedigree Charts';
    week2Topics = [
      'Phases of Meiosis & Non-disjunction',
      'Monohybrid & Dihybrid Cross Formats',
      'Sex-linked Disorders (Haemophilia)',
      'Pedigree Diagram Interpretation',
    ];
    week2Traps = [
      'Omitting parental phenotypes and genotypes format in genetic crosses',
      'Confusing homologous chromosome separation with sister chromatid separation',
    ];

    week3Theme = 'Week 3: Human Endocrine System, Reproduction & Homeostasis';
    week3Topics = [
      'Negative Feedback Mechanisms (TSH, Insulin/Glucagon)',
      'Menstrual Cycle Hormone Fluctuation',
      'Thermoregulation & Osmoregulation',
      'Human Ear and Eye Structure',
    ];
    week3Traps = [
      'Confusing Glycogen (storage molecule) with Glucagon (hormone)',
      'Accommodation mechanism for near vs distant objects',
    ];

    week4Theme = 'Week 4: Evolution by Natural Selection & NSC Past Paper Trials';
    week4Topics = [
      'Lamarckism vs Darwinism Comparisons',
      'Speciation via Geographic Isolation',
      'Hominid Fossil Evidence in South Africa',
      'DBE Paper 1 & 2 Structured Question Trials',
    ];
    week4Traps = [
      'Using Lamarckian phrasing ("organisms adapted in order to survive") in Darwinian questions',
      'Failing to cite Australopithecus sediba / africanus fossils correctly',
    ];
  } else if (isEnglish) {
    week1Theme = 'Week 1: Paper 1 Comprehension & Summary Writing Precision';
    week1Topics = [
      'Textual Analysis & Inferences',
      'Critical Language Awareness & Tone',
      'Point-form Summary Writing (Rule of 70 words)',
      'Denotation vs Connotation',
    ];
    week1Traps = [
      'Quoting verbatim in summary instead of using own words',
      'Failing to state text reference line numbers when requested',
    ];

    week2Theme = 'Week 2: Visual Literacy, Cartoons, Advertisements & Language Mechanics';
    week2Topics = [
      'Cartoon Body Language & Satirical Techniques',
      'AIDA Advertising Principles',
      'Active to Passive Voice',
      'Direct to Indirect Speech & Concord',
    ];
    week2Traps = [
      'Describing visual details without linking them to the underlying message or satirical target',
      'Forgetting tense shifts in indirect speech',
    ];

    week3Theme = 'Week 3: Paper 2 Literature Mastery (Prescribed Drama & Poetry)';
    week3Topics = [
      'Theme & Character Arc Synthesis',
      'Contextual Questions Passage Mapping',
      'Poetic Devices (Metaphor, Enjambment, Tone)',
      'Literature Essay Structure (PEEL format)',
    ];
    week3Traps = [
      'Writing narrative plot summaries instead of analytical arguments in literary essays',
      'Confusing speaker with poet',
    ];

    week4Theme = 'Week 4: Paper 3 Writing Time Trial & Paper 1/2 Final Drills';
    week4Topics = [
      'Discursive & Narrative Essay Planning',
      'Transactional Texts (Formal Letter, CV, Obituary)',
      'Editing Drills & Punctuation Traps',
      'Timed Mock Examination Paper',
    ];
    week4Traps = [
      'Writing beyond the prescribed word limits in Paper 3',
      'Tone too informal for formal letters',
    ];
  }

  const makeTasks = (weekNum: number, prefix: string, topics: string[]) => [
    {
      id: `w${weekNum}-t1`,
      dayLabel: 'Days 1“2',
      title: `${topics[0] || 'Core Foundation'} Intensive`,
      description: `Target the fundamental axioms and definitions for ${
        topics[0] || 'the core module'
      }. Review DBE summary notes and establish clear understanding.`,
      durationMinutes: mercuryElement === 'Fire' ? 30 : 45,
      cognitiveTip: `${modalityTip} Focus specifically on how this connects to South African curriculum standards.`,
      completed: false,
    },
    {
      id: `w${weekNum}-t2`,
      dayLabel: 'Days 3“4',
      title: `${topics[1] || 'Procedural'} Applied Practice`,
      description: `Complete 6 structured DBE practice questions on ${
        topics[1] || 'this topic'
      }. Focus on scoring method marks and identifying the question layout.`,
      durationMinutes: mercuryElement === 'Fire' ? 35 : 50,
      cognitiveTip: `Apply ${archetype} reasoning: write intermediate steps explicitly before writing the final answer.`,
      completed: false,
    },
    {
      id: `w${weekNum}-t3`,
      dayLabel: 'Days 5“6',
      title: `${topics[2] || 'Synthesis'} & Exam Trap Immunity`,
      description: `Deep dive into common mistakes students make. Solve 3 challenging past paper problems under timed conditions.`,
      durationMinutes: mercuryElement === 'Fire' ? 40 : 55,
      cognitiveTip: `Pay close attention to ${examinerWord} traps: check signs, units, and geometric/scientific reasons.`,
      completed: false,
    },
    {
      id: `w${weekNum}-t4`,
      dayLabel: 'Day 7',
      title: 'Weekly Mastery Checkpoint & AI Socratic Review',
      description: `Self-assess with a 20-mark mini test, then prompt MyTutorZA's Socratic Tutoring Agent to clarify any remaining uncertainties.`,
      durationMinutes: 30,
      cognitiveTip: `Reflect on your learning curve. Log any formula or concept you had to look up.`,
      completed: false,
    },
  ];

  return {
    id: `roadmap-${grade}-${subject}-${Date.now()}`.toLowerCase().replace(/\s+/g, '-'),
    subject,
    grade,
    createdAt: new Date().toISOString(),
    overallGoal: `${weeksWanted}-Week ${planWord} Mastery for ${grade} ${subject} targeting ${
      isRemedial ? '70%+ Achievement Level' : '85%+ Distinction Level'
    }`,
    targetExam: targetExam || (countryCode === 'ZA' ? 'Term 2 / NSC Examination' : 'Final Examination'),
    firmamentSummary: {
      archetype,
      lifePathNumber,
      mercuryElement,
      primaryModality,
      pacingStrategy: pacingNote,
      diagnosticTreatment: isRemedial ? 'REMEDIAL_SCAFFOLD' : 'ADVANCEMENT_SCAFFOLD',
    },
    keyAdvice: [
      `Align your study schedule with your ${mercuryElement} element pacing: study in focused blocks rather than passive reading.`,
      `Leverage your ${primaryModality} cognitive modality: ${modalityTip}`,
      `Previous term baseline was ${mark}% (${
        isRemedial
          ? 'Remedial Scaffold: emphasize axiomatic foundations'
          : 'Advancement: prioritize complex synthesis & time trial'
      }).`,
      `Never leave blank questions in formal examinations; partial method marks can elevate your result.`,
    ],
    // The learner picks how long their plan is: 1, 2 or 4 weeks.
    weeks: [
      {
        weekNumber: 1,
        theme: week1Theme,
        atpFocus: `${planWord} — Diagnostic Phase: ${week1Topics.slice(0, 2).join(' & ')}`,
        mercuryRhythmNotes: pacingNote,
        estimatedHours: mercuryElement === 'Earth' ? 6 : 5,
        topics: week1Topics,
        milestoneCheckpoint: `Demonstrate 100% accuracy on prerequisite diagnostic drill and state core definitions without reference notes.`,
        examinerTraps: week1Traps,
        tasks: makeTasks(1, 'w1', week1Topics),
      },
      {
        weekNumber: 2,
        theme: week2Theme,
        atpFocus: `${planWord} — Procedural Phase: ${week2Topics.slice(0, 2).join(' & ')}`,
        mercuryRhythmNotes: `${mercuryElement} rhythm: Transition into routine calculation patterns and structured proofs.`,
        estimatedHours: 6,
        topics: week2Topics,
        milestoneCheckpoint: `Complete 12 ${paperWord} routine questions with correct intermediate step-by-step layout.`,
        examinerTraps: week2Traps,
        tasks: makeTasks(2, 'w2', week2Topics),
      },
      {
        weekNumber: 3,
        theme: week3Theme,
        atpFocus: `${planWord} — Synthesis & Traps: ${week3Topics.slice(0, 2).join(' & ')}`,
        mercuryRhythmNotes: `${mercuryElement} rhythm: High-order synthesis drills; analyze complex multi-step problems.`,
        estimatedHours: 7,
        topics: week3Topics,
        milestoneCheckpoint: `Successfully avoid all listed examiner traps in a 40-mark timed past paper section.`,
        examinerTraps: week3Traps,
        tasks: makeTasks(3, 'w3', week3Topics),
      },
      {
        weekNumber: 4,
        theme: week4Theme,
        atpFocus: `${planWord} — Final Exam Readiness: ${week4Topics.slice(0, 2).join(' & ')}`,
        mercuryRhythmNotes: `${mercuryElement} rhythm: Full exam condition rehearsals with official memorandum mark schemes.`,
        estimatedHours: 8,
        topics: week4Topics,
        milestoneCheckpoint: `Complete a full timed mock exam under standard test conditions, scoring above your target level.`,
        examinerTraps: week4Traps,
        tasks: makeTasks(4, 'w4', week4Topics),
      },
    ].slice(0, weeksWanted),
  };
}

app.post('/api/roadmap/generate', async (req: Request, res: Response) => {
  try {
    if (await rejectWithoutAgentAccess(req, res)) return;
    const { subject, grade, previousMark, targetExam, focusTopic, language, state, country, nation, planLength } =
      req.body;
    const email = String(req.body?.email || '').trim().toLowerCase();
    const firmamentProfile = await loadAuthoritativeFirmamentProfile(email, req.body?.firmamentProfile);
    const targetSubject = subject || 'Mathematics';
    const targetGrade = grade || 'Grade 12';
    const requestedWeeks = Number(planLength);
    const weeksWanted = requestedWeeks === 1 ? 1 : requestedWeeks === 2 ? 2 : 4;
    const mark = previousMark !== undefined ? Number(previousMark) : 50;
    const isRemedial = mark < 60;
    const targetLang = language || 'English';
    const learnerRegion = await resolveLearnerRegion(email, { state, country, nation, grade: targetGrade });
    const effState = learnerRegion.state || String(state || '');
    const effCountry = learnerRegion.country || country;
    const effNation = learnerRegion.nation || nation;
    const curriculum = describeCurriculum(effCountry, effState, effNation);
    const learningHistory = await getLearningHistory(email, targetSubject);
    const progressSignature = `${learningHistory?.overall?.attempted || 0}-${
      learningHistory?.overall?.correct || 0
    }`;

    const cacheKey =
      `roadmap:${weeksWanted}w:${effCountry || 'ZA'}:${effState || ''}:${targetGrade}:${targetSubject}:${mark}:${targetExam || 'general'}:${
        focusTopic || 'all'
      }:${targetLang}:${progressSignature}:${hashForCache(email || '')}:${firmamentSignature(firmamentProfile)}`
        .toLowerCase()
        .replace(/\s+/g, '_');
    const cached = await getCache(cacheKey);
    if (cached) {
      return res.json({ ...cached, source: 'cache' });
    }

    const systemInstruction = `
You are MyTutorZA's Master Academic Director and Chief Strategist for ${curriculum.curriculumName} (Grades 4-13).
Your task is to build a bespoke, highly motivating, structured ${weeksWanted}-WEEK STUDY ROADMAP tailored specifically to the student's psychological profile under THE FIRMAMENT ENGINE.
CRITICAL CONSTRAINT: output EXACTLY ${weeksWanted} week${weeksWanted === 1 ? '' : 's'}, no more and no less.
The plan covers the semester chapter or topic named below — not the whole syllabus.

STUDENT'S FIRMAMENT PSYCHOMETRIC PROFILE:
- Student: ${firmamentProfile?.studentName || 'Student'}
- Life Path Archetype: ${firmamentProfile?.lifePath?.archetype || 'The Architect'} (Life Path ${firmamentProfile?.lifePath?.number || 7})
- Strengths: ${firmamentProfile?.lifePath?.strengths?.join(', ') || 'Analytical thinking, perseverance'}
- Mercury Element & Rhythm: ${firmamentProfile?.mercury?.element || 'Air'} (${firmamentProfile?.mercury?.pacingStyle || 'Conceptual dialogue'}, rhythm: ${firmamentProfile?.mercury?.learningRhythm || 'Steady deep dive'})
- Cognitive Vector: ${firmamentProfile?.cognitiveVector?.primaryModality || 'Logical-Rule'}
- Reasoning Scaffold: ${firmamentProfile?.cognitiveVector?.reasoningScaffold || 'Deductive Proofs & First Principles'}
- South African Analogy Focus: ${firmamentProfile?.cognitiveVector?.southAfricanAnalogySet || 'South African engineering, sports, and transit systems'}

DIAGNOSTIC STATUS:
- Previous Term Average: ${mark}%.
- Case Treatment: ${isRemedial ? 'REMEDIAL_SCAFFOLD' : 'ADVANCEMENT_SCAFFOLD'}.
${isRemedial
  ? '- CRITICAL: Student has prerequisite foundational gaps. Week 1 must rebuild core definitions, prerequisite algebra/rules, and confidence before progressing.'
  : '- ADVANCED: Student is proficient. Emphasize multi-step synthesis, higher-order DBE questions (Blooms Level 3-4), and trap avoidance.'
}

CURRICULUM SPECIFICATIONS:
- Subject: ${targetSubject}
- Grade: ${targetGrade}
- Target Milestones: ${targetExam || (curriculum.isUS ? 'Upcoming state assessment' : 'Upcoming DBE Assessment')}
- Focus Area: ${focusTopic || 'Full curriculum for this course and grade'}
- Language of instruction: ${targetLang}

CURRICULUM GROUNDING (${curriculum.frameworkLabel}):
${getCurriculumDirective({ subject: targetSubject, grade: targetGrade, topic: focusTopic, state: effState, country: effCountry, nation: effNation })}
${String(effCountry || '').toUpperCase() === 'US' ? buildUsStandardsNotes({ subject: targetSubject, grade: targetGrade, state: effState, topic: focusTopic, feature: 'roadmap' }) : ''}

RETURN STRICT JSON matching this schema:
{
  "id": string,
  "subject": string,
  "grade": string,
  "overallGoal": string,
  "targetExam": string,
  "firmamentSummary": {
    "archetype": string,
    "lifePathNumber": number,
    "mercuryElement": string,
    "primaryModality": string,
    "pacingStrategy": string,
    "diagnosticTreatment": "REMEDIAL_SCAFFOLD" | "ADVANCEMENT_SCAFFOLD"
  },
  "keyAdvice": string[], // 3-4 golden study rules tailored to their archetype and modality
  "weeks": [
    {
      "weekNumber": number, // 1, 2, 3, 4
      "theme": string,
      "atpFocus": string,
      "mercuryRhythmNotes": string,
      "estimatedHours": number,
      "topics": string[],
      "milestoneCheckpoint": string,
      "examinerTraps": string[],
      "tasks": [
        {
          "id": string,
          "dayLabel": string, // "Days 1“2", "Days 3“4", "Days 5“6", "Day 7"
          "title": string,
          "description": string,
          "durationMinutes": number,
          "cognitiveTip": string
        }
      ]
    }
  ]
}
`;

    const roadmapStateRef =
      String(effCountry || '').toUpperCase() === 'US'
        ? await recallStateReference({
            state: effState,
            subject: targetSubject,
            grade: targetGrade,
            query: `${focusTopic || targetSubject} ${targetExam || ''}`,
          })
        : '';
    const roadmapSystemInstruction = `${systemInstruction}\n\n${buildLearningHistoryBlock(learningHistory)}${roadmapStateRef ? `\n${roadmapStateRef}` : ''}`;

    const roadmapResult = await runAiAgent({
      agent: 'roadmap',
      email,
      system: roadmapSystemInstruction,
      user: `Generate a personalized ${weeksWanted}-week ${curriculum.frameworkLabel} study roadmap for ${targetGrade} ${targetSubject} for a student with previous mark ${mark}% and archetype ${
        firmamentProfile?.lifePath?.archetype || 'The Architect'
      }. Focus: ${focusTopic || 'the semester chapter or topic chosen by the learner'}.`,
      jsonMode: true,
      temperature: 0.4,
      timeoutMs: 90000,
      maxTokens: 6000,
    });
    const textRaw = roadmapResult.reply;
    if (textRaw) {
      try {
        let text = (textRaw || '').trim();
        if (text.startsWith('```json')) {
          text = text.replace(/^```json\s*/, '').replace(/\s*```$/, '');
        } else if (text.startsWith('```')) {
          text = text.replace(/^```\s*/, '').replace(/\s*```$/, '');
        }

        const parsed = JSON.parse(text);
        if (parsed && Array.isArray(parsed.weeks) && parsed.weeks.length === weeksWanted) {
          await setCache(cacheKey, parsed, 7200);
          return res.json({ ...parsed, source: roadmapResult.model });
        }
      } catch (aiErr: any) {
        console.warn(
          'Roadmap generation LLM timeout/error, serving firmament fallback:',
          (aiErr as any)?.message || aiErr,
        );
      }
    }

    if (roadmapResult.quotaExceeded) {
      return res.status(402).json({
        error: 'Your AI usage limit for this month has been reached. Subscribe to continue building your study roadmap.',
        code: 'AI_QUOTA_EXCEEDED',
        quota: roadmapResult.quota,
      });
    }

    const fallback = getFirmamentRoadmapFallback(
      targetSubject,
      targetGrade,
      firmamentProfile,
      mark,
      targetExam,
      focusTopic,
      country,
      state,
      nation,
      weeksWanted,
    );
    // Intentionally NOT cached: the fallback roadmap is scaffolding, not content.
    return res.json({ ...fallback, source: 'firmament-engine-local' });
  } catch (err: any) {
    console.error('Roadmap endpoint error:', err);
    const safeFallbackProfile = await loadAuthoritativeFirmamentProfile(
      String(req.body?.email || '').trim().toLowerCase(),
      req.body?.firmamentProfile,
    );
    const safeFallback = getFirmamentRoadmapFallback(
      req.body?.subject || 'Mathematics',
      req.body?.grade || 'Grade 12',
      safeFallbackProfile,
      req.body?.previousMark || 50,
      req.body?.targetExam,
      req.body?.focusTopic,
      req.body?.country,
      req.body?.state,
      req.body?.nation,
      Number(req.body?.planLength) || 4,
    );
    return res.json({ ...safeFallback, source: 'emergency-safe-fallback' });
  }
});

// ---------------------------------------------------------------------
// 3. EXAM AI AGENT API (US state/AP & UK exam-board simulator, ZA NSC fallback)
// ---------------------------------------------------------------------
// ---------------------------------------------------------------------
// EXAM PAPER RESOLUTION — the exam type ladder follows the learner's own
// country / state / nation framework (US state standards + AP benchmarks,
// UK GCSE / A-Level mocks, ZA NSC trials) instead of one hardcoded ladder.
// ---------------------------------------------------------------------
const EXAM_PAPER_CATALOG: Record<string, { paperType: string; term: string }> = {
  // South Africa — CAPS / NSC
  'Term 2 Mid-Year Exam': { paperType: 'Term 2 Mid-Year Exam', term: 'Term 2' },
  'Term 3 Trial / Preparatory': { paperType: 'Term 3 Trial / Preparatory', term: 'Term 3' },
  'November Final Exam (NSC)': { paperType: 'November Final Exam', term: 'Term 4' },
  'Term 1 Control Test': { paperType: 'Term 1 Control Test', term: 'Term 1' },
  'June Mid-Year Exam': { paperType: 'Term 2 Mid-Year Exam', term: 'Term 2' },
  // United Kingdom — GCSE / A-Level / SQA
  'Mid-Year Mock Examination': { paperType: 'Mid-Year Mock Exam', term: 'Term 2' },
  'Mock Examination': { paperType: 'Mock Exam', term: 'Term 3' },
  'Year 11 GCSE / Year 13 A-Level': { paperType: 'Final GCSE / A-Level Exam', term: 'Term 4' },
  'Termly Assessment': { paperType: 'Termly Assessment', term: 'Term 1' },
  // United States — state standards / AP
  'State End-of-Course Exam (or AP)': { paperType: 'State End-of-Course Exam', term: 'Semester 4' },
  'Mid-Year Benchmark Exam': { paperType: 'Mid-Year Benchmark Exam', term: 'Semester 2' },
  'Benchmark Exam': { paperType: 'Benchmark Exam', term: 'Semester 2' },
  'Semester Unit Test': { paperType: 'Semester Unit Test', term: 'Semester 1' },
};

function resolveExamPaper(country: string, examType?: string): { paperType: string; term: string } {
  const et = String(examType || '').trim();
  const hit = EXAM_PAPER_CATALOG[et];
  if (hit) return hit;
  const code = String(country || 'US').toUpperCase();
  if (code === 'US') return { paperType: 'State End-of-Course Exam', term: 'Semester 4' };
  if (code === 'UK') return { paperType: 'Mock Exam', term: 'Term 3' };
  return { paperType: 'November Final Exam', term: 'Term 4' };
}

app.post('/api/exam/generate', async (req: Request, res: Response) => {
  try {
    if (await rejectWithoutAgentAccess(req, res, 'exam')) return;
    const { subject, grade, examType, durationMinutes, topic, term, state, country, nation, includeWeb, previousMark } = req.body;
    const email = String(req.body?.email || '').trim().toLowerCase();
    const firmamentProfile = await loadAuthoritativeFirmamentProfile(email, req.body?.firmamentProfile);
    const dur = Number(durationMinutes) || 60;
    const learnerRegion = await resolveLearnerRegion(email, { state, country, nation, grade });
    const effState = learnerRegion.state || String(state || '');
    const effCountry = learnerRegion.country || country;
    const effNation = learnerRegion.nation || nation;
    const countryCode = String(effCountry || 'US').toUpperCase();
    const resolvedExam = resolveExamPaper(countryCode, examType);
    const paperType = resolvedExam.paperType;
    const resolvedTerm = resolvedExam.term;
    const curriculum = describeCurriculum(effCountry, effState, effNation);
    const learningHistory = await getLearningHistory(email, subject);
    const progressSignature = `${learningHistory?.overall?.attempted || 0}-${
      learningHistory?.overall?.correct || 0
    }`;

    // Bounded web router for exam generation: explicit toggle or freshness signal.
    const wantsWeb = Boolean(includeWeb) || detectNeedsWeb(topic || '');
    let webSnippets: { title: string; url: string; snippet: string }[] | null = null;
    if (wantsWeb) {
      const webCacheKey = `web:${hashForCache(`${topic || 'general'}||exam||${String(countryCode)}||${String(state || '')}`)}`;
      const cachedWeb = await getCache(webCacheKey);
      if (Array.isArray(cachedWeb) && cachedWeb.length > 0) {
        webSnippets = cachedWeb;
      } else {
        try {
          webSnippets = await searchWeb(
            `${topic || subject} ${subject}`.slice(0, 300),
            3,
            countryCode === 'US' ? usResearchDomainsFor(effState) : undefined
          );
          if (webSnippets?.length) {
            await setCache(webCacheKey, webSnippets, 60 * 60 * 12); // 12h TTL
          }
        } catch {
          webSnippets = null;
        }
      }
    }

    const webSnippetsBlock =
      webSnippets && webSnippets.length
        ? `
CURRENT WEB SNAPSHOTS (live — the ONLY internet references; use to keep examples current):
${webSnippets
  .map(
    (s, i) =>
      `${i + 1}. ${String(s.title || '').slice(0, 150)} — ${String(s.snippet || '').slice(0, 400)} (source: ${String(s.url || '').slice(0, 120)})`,
  )
  .join('\n')}
- Use these ONLY to keep examples and mark schemes current; they must never override the official syllabus above.
- If they conflict with the curriculum framework, the curriculum wins.`
        : '';

    const cacheKey =
      `exam:${effCountry || 'ZA'}:${effState || ''}:${grade}:${subject}:${paperType}:${dur}:${topic || 'general'}:${includeWeb ? 'web' : ''}:${progressSignature}:${hashForCache(email || '')}:${firmamentSignature(firmamentProfile)}`
        .toLowerCase()
        .replace(/\s+/g, '_');
    const cached = await getCache(cacheKey);
    if (cached) {
      return res.json({ ...cached, source: 'cache' });
    }

    const systemInstruction = `
You are the Chief Examiner & Chief Invigilator for ${curriculum.isUS ? `${curriculum.regionLabel} state assessments` : curriculum.isUK ? `${curriculum.ukFramework.qualifications} examinations (${curriculum.ukNation})` : 'South African National Senior Certificate (NSC) Examinations'}.
You must construct an authentic, rigorous ${curriculum.isUS ? `${curriculum.regionLabel} standards-aligned` : curriculum.isUK ? `${curriculum.ukNation} curriculum-aligned` : 'South African DBE'} exam paper with high real-life accuracy to past papers for:

FORMATTING RULE: Write all math in plain text using standard symbols: use / for division, ^ for powers, sqrt() for square roots. Do not use dollar signs or backslash commands for math.
Subject: ${subject}
Grade: ${grade}
Examination: ${paperType} —
${
  countryCode === 'US'
    ? 'US state standards / Advanced Placement end-of-course or benchmark examination'
    : countryCode === 'UK'
      ? 'UK GCSE / A-Level / SQA examination'
      : 'South African National Senior Certificate (NSC) final examination'
}
Allocated Time: ${dur} minutes
Topic Focus: ${topic ? topic : curriculum.isUS ? 'Full state standards for this course' : curriculum.isUK ? 'Full specification content for this qualification' : 'Full CAPS Syllabus for this exam stage'}

CURRICULUM & EXAM SPECIFICATION (${curriculum.frameworkLabel}):
${getCurriculumDirective({ subject, grade, topic, state: effState, country: effCountry, nation: effNation })}
${countryCode === 'US' ? buildUsStandardsNotes({ subject, grade, state: effState, topic, feature: 'exam' }) : ''}
${webSnippetsBlock}

TARGET LENGTH MANDATE (NON-NEGOTIABLE):
- The complete exam output must total approximately 3,000 words across all sections, questions, mark allocations, examiner traps, and the official memorandum.
- Do NOT generate a short paper of 3 questions. This must be a full, comprehensive examination paper.
- Every section must be substantial. If the paper comes out under 2,500 words, expand Section B with more multi-part calculation questions and Section C with more synthesis/essay items.

STRICT EXAM STRUCTURE MANDATE:
1. SECTION A: Objective Questions (MCQs, matching items, or short 1-word concepts) - approx 20-25% of marks.
2. SECTION B: Routine & Complex Procedures (Structured multi-part questions, calculations, diagram analysis, step-by-step problem solving) - approx 55-60% of marks.
3. SECTION C: Problem Solving / Synthesis / Essay / Application - approx 20% of marks.

CRITICAL REQUIREMENTS:
- Provide authentic question numbers (e.g. 1.1, 1.2, 1.3, 2.1.1, 2.1.2).
- Every question must have an EXACT MARK ALLOCATION with explicit sub-mark allocations (e.g., "[1.1.1 (2 marks: Formula 1, Substitution 1)]").
- Provide an exhaustive, accurate OFFICIAL MEMORANDUM showing step-by-step solutions, mark breakdowns, and explicit "EXAMINER TRAPS" (common misconceptions students fall for).
- Follow ${curriculum.isUS ? `${curriculum.regionLabel} state assessment question conventions (US spelling, dollars, customary units, US civic/historical references).` : curriculum.isUK ? `${curriculum.ukNation} exam-board conventions (British English, pounds sterling, SI/metric units, command words and mark-scheme phrasing).` : 'South African CAPS question conventions (e.g., BODMAS, DBE geometric reasons, SARS tax brackets, SI units).'}

Return valid JSON conforming strictly to:
{
  "title": string,
  "subject": string,
  "grade": string,
  "examType": string,
  "durationMinutes": number,
  "totalMarks": number,
  "instructions": string[],
  "sections": [
    {
      "title": string, // e.g. "SECTION A: Objective Concepts"
      "description": string,
      "totalMarks": number,
      "questions": [
        {
          "id": string,
          "number": string, // e.g. "1.1"
          "section": string,
          "prompt": string,
          "type": "mcq" | "calculation" | "short" | "essay",
          "options": string[], // for MCQ
          "marks": number,
          "rubric": string, // e.g. "1 mark: formula, 1 mark: substitution, 1 mark: answer"
          "examinerTrap": string, // common mistake alert
          "solution": string
        }
      ]
    }
  ]
}
`;

    const examStateRef =
      countryCode === 'US'
        ? await recallStateReference({
            state: effState,
            subject: String(subject || ''),
            grade: String(grade || ''),
            query: `${topic || ''} ${paperType || ''} ${subject || ''}`,
          })
        : '';
    const firmamentBrief = firmamentProfile
      ? `\nLEARNER FIRMAMENT PROFILE (delivery/personalisation only — never override the state+subject hard lock above): archetype=${firmamentProfile?.lifePath?.archetype || 'The Architect'}, element=${firmamentProfile?.mercury?.element || 'Air'}, modality=${firmamentProfile?.cognitiveVector?.primaryModality || 'Logical-Rule'}${previousMark !== undefined ? `, previousMark=${Number(previousMark)}% (${Number(previousMark) < 60 ? 'REMEDIAL_SCAFFOLD — weight questions toward prerequisite gaps identified in learning history' : 'ADVANCEMENT_SCAFFOLD — emphasise synthesis and examiner traps'})` : ''}.`
      : '';
    const examSystemInstruction = `${systemInstruction}\n\n${buildLearningHistoryBlock(learningHistory)}${examStateRef ? `\n${examStateRef}` : ''}${firmamentBrief}
\nEXAM AGENT ROLE LOCK (NON-NEGOTIABLE):
- This is the EXAM AGENT, not the Tutoring Agent and not the Study Agent.
- Purpose: simulate authentic assessment under exam conditions.
- Do not teach, coach, scaffold or reveal answers inside the paper. Put all solutions in the memorandum only.
- Weight question selection toward the learner's recorded weak skills and quiz failures, while remaining inside the official curriculum scope.`;

    const examResult = await runAiAgent({
      agent: 'exam',
      email,
      system: examSystemInstruction,
      user: `Generate a realistic ${dur}-minute ${curriculum.frameworkLabel} examination for ${grade} ${subject} (${paperType}) on ${
        topic || 'core syllabus'
      }.`,
      jsonMode: true,
      temperature: 0.3,
      timeoutMs: 90000,
      maxTokens: 6500,
    });
    const textRaw = examResult.reply;
    if (textRaw) {
      try {
        let text = (textRaw || '').trim();
        if (text.startsWith('```json')) {
          text = text.replace(/^```json\s*/, '').replace(/\s*```$/, '');
        } else if (text.startsWith('```')) {
          text = text.replace(/^```\s*/, '').replace(/\s*```$/, '');
        }

        const parsed = JSON.parse(text);
        if (parsed && Array.isArray(parsed.sections) && parsed.sections.length > 0) {
          parsed.examType = paperType;
          parsed.term = resolvedTerm;
          if (webSnippets && webSnippets.length) {
            parsed.webUsed = true;
            parsed.webCount = webSnippets.length;
          }
          await setCache(cacheKey, parsed, 7200);
          return res.json({ ...parsed, source: examResult.model });
        }
      } catch (aiErr: any) {
        console.warn(
          'Exam generation LLM timeout/error, serving authentic CAPS DBE paper bank:',
          (aiErr as any)?.message || aiErr,
        );
      }
    }

    if (examResult.quotaExceeded) {
      return res.status(402).json({
        error: 'Your AI usage limit for this month has been reached. Subscribe to continue generating exams.',
        code: 'AI_QUOTA_EXCEEDED',
        quota: examResult.quota,
      });
    }

    const fallbackPaper = getAuthenticDBEPaper(subject, grade, paperType, dur, topic);
    return res.json({ ...fallbackPaper, source: 'curriculum-dbe-bank' });
  } catch (err: any) {
    console.error('Exam endpoint safety handler:', err);
    const safePaper = getAuthenticDBEPaper(
      req.body?.subject || 'Mathematics (Pure)',
      req.body?.grade || 'Grade 12',
      req.body?.examType || 'November Final Exam',
      req.body?.durationMinutes || 60,
    );
    return res.json({ ...safePaper, source: 'emergency-safe-fallback' });
  }
});

// ---------------------------------------------------------------------
// 3B. EXAM SUBMISSION + AI EXAM GRADING — freeform (paragraph / essay /
//      calculation / short-answer) answers are read for their reasoning
//      logic, checked against the official memorandum answer, then graded.
//      The score achieved per submission is returned to the learner.
// ---------------------------------------------------------------------
const EXAM_GRADING_SYSTEM = `
You are the Chief Examiner & Chief Invigilator grading a learner's submitted examination paper.

GRADING RULES (NON-NEGOTIABLE):
1. Multiple-choice questions: verify the learner's selected answer against the official answer key. Award the full question marks when correct, 0 when incorrect. No partial credit.
2. Calculation / short-answer / paragraph questions: carefully read the learner's answer, assess the REASONING and LOGIC step by step (valid steps, correct order, final answer consistent with the reasoning). Compare the learner's reasoning against the official memorandum answer and the mark rubric. Award marks per rubric:
   - Full marks: correct final answer with valid, sufficient reasoning.
   - Partial marks: mostly correct reasoning with a minor slip, or a correct answer with incomplete justification.
   - Zero: incorrect reasoning or wrong answer.
3. Essay / extended-paragraph questions: READ THE STUDENT'S LOGIC IN FULL. Assess whether the argument is coherent, whether it addresses every part of the mark scheme, and whether conclusions follow logically from the premises. CHECK the learner's reasoning against the official expected answer, then grade:
   - Full marks: logically sound, complete, accurate reasoning.
   - Partial marks: sound reasoning with gaps or weak structure.
   - Zero: flawed, incoherent, off-topic or incorrect reasoning.

For EACH question return:
- number, prompt, type, marks
- earnedMarks: integer between 0 and marks (apply rubric-based partial credit)
- correct: boolean (true when earnedMarks >= marks)
- answer: the official expected answer from the memorandum
- feedback: short examiner feedback on the answer that was written
- logicAssessment: for essay/paragraph questions, an honest assessment of the student's reasoning quality (e.g. "sound", "mostly sound but incomplete", "flawed", "off-topic"); for objective/calculation questions a brief reasoning quality note or "n/a"
- examinerComment: one-line examiner comment

Then return:
- totalEarned: sum of earnedMarks across all questions
- maxScore: sum of question marks (from the paper totalMarks provided)
- percentage: totalEarned / maxScore * 100 (0 when maxScore is 0)

Return ONLY valid JSON (no markdown fences, no commentary) in this exact shape:
{
  "totalEarned": number,
  "maxScore": number,
  "percentage": number,
  "results": [
    {
      "number": "string",
      "prompt": "string",
      "type": "string",
      "marks": number,
      "earnedMarks": number,
      "correct": boolean,
      "answer": "string",
      "feedback": "string",
      "logicAssessment": "string",
      "examinerComment": "string"
    }
  ]
}
`;

app.post('/api/exam/submit', async (req: Request, res: Response) => {
  try {
    if (await rejectWithoutAgentAccess(req, res, 'exam')) return;

    const email = String(req.body?.email || '').trim().toLowerCase();
    const subject = String(req.body?.subject || 'General');
    const grade = String(req.body?.grade || 'Grade 12');
    const examType = String(req.body?.examType || 'Final Exam');
    const durationMinutes = Number(req.body?.durationMinutes || 60);
    const answers = (req.body?.answers || {}) as Record<string, string>;
    const paper = req.body?.paper;

    const sections: any[] = Array.isArray(paper?.sections) ? paper.sections : [];
    const questions: any[] = [];
    for (const s of sections) {
      for (const q of Array.isArray(s?.questions) ? s.questions : []) {
        questions.push({ ...q, _section: String(s?.title || '') });
      }
    }

    if (questions.length === 0) {
      return res.status(400).json({ error: 'An exam paper is required to grade answers.', code: 'EXAM_PAPER_REQUIRED' });
    }

    const maxScore = Number(paper?.totalMarks || questions.reduce((acc, q) => acc + Number(q?.marks || 0), 0) || 0);
    const gradingRegion = await resolveLearnerRegion(email, {
      state: String(req.body?.state || ''),
      country: String(req.body?.country || ''),
      nation: String(req.body?.nation || ''),
      grade,
    });
    const gradingLock =
      String(gradingRegion.country || '').toUpperCase() === 'US' && gradingRegion.state
        ? `\n\nSTATE+SUBJECT GRADING LOCK: Grade strictly within ${gradingRegion.state} ${subject} expectations for ${grade} (${examType}). Apply the paper's own rubric/solutions; do not import another state's standards, marking conventions, or content that this state's framework does not include.`
        : '';

    const gradingQuestions: any[] = [];
    for (const q of questions) {
      const subs = Array.isArray((q as any)?.subQuestions) ? (q as any).subQuestions : [];
      if (subs.length > 0) {
        for (const sub of subs) {
          gradingQuestions.push({
            number: String((sub as any)?.number || ''),
            prompt: String((sub as any)?.prompt || q?.prompt || ''),
            type: String((sub as any)?.type || q?.type || 'short'),
            marks: Number((sub as any)?.marks ?? (q as any)?.marks ?? 0),
            rubric: String((sub as any)?.rubric || (q as any)?.rubric || ''),
            solution: String((sub as any)?.solution || (q as any)?.solution || ''),
            examinerTrap: String((sub as any)?.examinerTrap || (q as any)?.examinerTrap || ''),
            options: Array.isArray((sub as any)?.options) ? (sub as any).options : Array.isArray(q?.options) ? q.options : [],
            studentAnswer: String(answers?.[(sub as any)?.number || ''] || answers?.[q?.number] || '').trim(),
          });
        }
      } else {
        gradingQuestions.push({
          number: String(q?.number || ''),
          prompt: String(q?.prompt || ''),
          type: String(q?.type || 'short'),
          marks: Number(q?.marks || 0),
          rubric: String(q?.rubric || ''),
          solution: String(q?.solution || ''),
          examinerTrap: String(q?.examinerTrap || ''),
          options: Array.isArray(q?.options) ? q.options : [],
          studentAnswer: String(answers?.[q?.number] || answers?.[q?.id] || '').trim(),
        });
      }
    }

    const examResult = await runAiAgent({
      agent: 'exam',
      email,
      system: `${EXAM_GRADING_SYSTEM}${gradingLock}`,
      user: JSON.stringify({
        subject,
        grade,
        examType,
        durationMinutes,
        totalMarks: maxScore,
        questions: gradingQuestions,
      }),
      jsonMode: true,
      temperature: 0.2,
      timeoutMs: 120000,
      maxTokens: 8000,
    });

    if (examResult.quotaExceeded) {
      return res.status(402).json({
        error: 'Your AI usage limit for this month has been reached. Subscribe to continue grading exams.',
        code: 'AI_QUOTA_EXCEEDED',
        quota: examResult.quota,
      });
    }

    if (!examResult.reply) {
      return res.status(502).json({ error: 'Exam grading service unavailable. Please retry.', code: 'EXAM_GRADING_FAILED' });
    }

    let graded: any = null;
    try {
      let text = (examResult.reply || '').trim();
      if (text.startsWith('```json')) {
        text = text.replace(/^```json\s*/, '').replace(/\s*```$/, '');
      } else if (text.startsWith('```')) {
        text = text.replace(/^```\s*/, '').replace(/\s*```$/, '');
      }
      graded = JSON.parse(text);
    } catch (aiErr: any) {
      console.warn('Exam grading LLM parse failed:', aiErr?.message || aiErr);
      return res.status(502).json({ error: 'Exam grading response could not be parsed.', code: 'EXAM_GRADING_PARSE_FAILED' });
    }

    const resultsRaw: any[] = Array.isArray(graded?.results) ? graded.results : [];
    const results: any[] = resultsRaw.map((r) => ({
      number: String(r?.number || ''),
      prompt: String(r?.prompt || ''),
      type: String(r?.type || 'short'),
      marks: Number(r?.marks || 0),
      earnedMarks: Number(r?.earnedMarks || 0),
      correct: Boolean(r?.correct ?? Number(r?.earnedMarks || 0) >= Number(r?.marks || 0)),
      answer: String(r?.answer || ''),
      feedback: String(r?.feedback || ''),
      logicAssessment: String(r?.logicAssessment || ''),
      examinerComment: String(r?.examinerComment || ''),
      studentAnswer: String(answers?.[r?.number] || answers?.[r?.id] || '').trim(),
    }));

    const totalEarned = Math.round(
      results.reduce((acc, r) => acc + Number(r?.earnedMarks || 0), 0) * 10,
     ) / 10;
    const finalMaxScore = Number(graded?.maxScore || maxScore || results.reduce((acc, r) => acc + Number(r?.marks || 0), 0) || 0);
    const percentage = finalMaxScore > 0 ? Math.round((totalEarned / finalMaxScore) * 1000) / 10 : 0;

    return res.json({
      success: true,
      submitted: true,
      source: examResult.model,
      examType,
      subject,
      grade,
      durationMinutes,
      totalMarks: finalMaxScore,
      score: totalEarned,
      maxScore: finalMaxScore,
      percentage,
      graded: true,
      results,
    });
  } catch (err: any) {
    console.error('Exam submission grading handler:', err);
    return res.status(500).json({ error: 'Exam grading failed. Please retry.', code: 'EXAM_GRADING_ERROR' });
  }
});

// ---------------------------------------------------------------------
// 4. USER FEEDBACK / CONTACT US
// ---------------------------------------------------------------------
app.post('/api/feedback', async (req: Request, res: Response) => {
  const stripHeaderChars = (v: any, max: number) =>
    String(v || '').replace(/[\r\n]+/g, ' ').trim().slice(0, max);
  const name = stripHeaderChars(req.body?.name, 100);
  const email = stripHeaderChars(req.body?.email, 254).toLowerCase();
  const subject = stripHeaderChars(req.body?.subject, 200) || 'General feedback';
  const grade = stripHeaderChars(req.body?.grade, 30);
  const message = String(req.body?.message || '').slice(0, 5000);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || !message.trim()) {
    return res.status(400).json({ success: false, error: 'A valid email and message are required.' });
  }
  const escapeHtml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const recipient = process.env.SMTP_USER || 'lexiparcio@gmail.com';
  try {
    if (isMailConfigured()) {
      await sendMail({
        to: recipient,
        subject: `[MyTutorZA Contact] ${subject || 'General feedback'} — ${name}`,
        text: `From: ${name} <${email}>\nGrade: ${grade || 'n/a'}\nSubject: ${subject}\n\n${message}`,
        html: `<p><strong>From:</strong> ${escapeHtml(name)} &lt;${escapeHtml(email)}&gt;</p><p><strong>Grade:</strong> ${escapeHtml(grade || 'n/a')}</p><p><strong>Subject:</strong> ${escapeHtml(subject)}</p><hr/><p>${escapeHtml(message).replace(/\n/g, '<br/>')}</p>`,
      });
    }
  } catch (err: any) {
    console.error('Feedback email failed:', err?.message || err);
  }

  return res.json({
    success: true,
    message:
      'Thank you! Your suggestion has been logged and sent to the MyTutorZA curriculum team.',
  });
});

// ---------------------------------------------------------------------
// LLM TUTOR (firmament-guarded, cost-efficient)
// ---------------------------------------------------------------------
// NOTE: The canonical tutoring chat handler is registered earlier (section 1A)
// so it can apply the per-session topic lock, source RAG grounding, response
// caching and transcript persistence. Do not register a second handler for
// `/api/tutoring/chat` here: Express uses the first match, so a duplicate is
// dead code that silently bypasses the lock.


// ---------------------------------------------------------------------
app.post('/api/caps/ingest', async (req: Request, res: Response) => {
  if (rejectUnlessOps(req, res)) return;
  const client = getServiceSupabaseClient() || getSupabaseServerClient(req);
  try {
    const result = await buildCapsVaultIndex();
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || String(err) });
  }
});

app.get('/api/caps/search', (req: Request, res: Response) => {
  const q = (req.query.q as string) || '';
  const limit = Number(req.query.limit || 6);
  const results = searchCapsVault(q, limit);
  return res.json({ results });
});

// ---------------------------------------------------------------------
// BILLING (PayFast gating: beta mode until merchant configured)
// ---------------------------------------------------------------------
app.get('/api/billing/trial', (req: Request, res: Response) => {
  const trialStarted = Date.now();
  return res.json({
    trialStartedAt: new Date(trialStarted).toISOString(),
    trialExpiresAt: new Date(trialStarted + TRIAL_DURATION_MS).toISOString(),
    hoursRemaining: 5,
    status: 'trial',
  });
});

// The legacy PayFast /api/billing/status route was removed here: Express uses
// the first matching route, and it shadowed the authoritative Supabase-backed
// status route below (so paid learners were still shown a trial badge).

app.post('/api/billing/checkout', (req: Request, res: Response) => {
  const { merchantId = process.env.PAYFAST_MERCHANT_ID, plan = 'weekly' } = req.body || {};

  if (!merchantId) {
    return res.json({
      success: true,
      betaMode: true,
      message: 'Beta testing mode: subscription not required yet.',
    });
  }

  const amount = plan === 'monthly' ? '80.00' : '25.00';
  const itemName =
    plan === 'monthly' ? 'MyTutorZA Monthly Subscription' : 'MyTutorZA Weekly Subscription';
  const sandbox = process.env.PAYFAST_SANDBOX !== 'false';
  const baseUrl = sandbox
    ? 'https://sandbox.payfast.co.za/eng/process'
    : 'https://www.payfast.co.za/eng/process';

  return res.json({
    success: true,
    redirectUrl: `${baseUrl}?merchant_id=${encodeURIComponent(
      merchantId,
    )}&amount=${amount}&item_name=${encodeURIComponent(itemName)}`,
  });
});

// ---------------------------------------------------------------------
// REFERRALS (30 paid first-month signups = 1 free month for the referrer)
// ---------------------------------------------------------------------
app.post('/api/referrals/me', async (req: Request, res: Response) => {
  const authed = await getAuthedUser(req);
  if (!authed && AUTH_ENFORCED && subscriptionsConfigured()) {
    return res.status(401).json({ error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
  }
  const email = authed?.email || String(req.body?.email || '').trim().toLowerCase();
  if (!email) return res.status(400).json({ error: 'email required' });
  const client = getServiceSupabaseClient();
  if (!client) return res.json({ code: null, uses: 0, threshold: 30, granted: false, configured: false });
  const profile = await findProfileByEmail(client, email);
  if (!profile?.id) return res.status(404).json({ error: 'profile not found' });
  const stats = await getReferralStats(client, profile.id);
  return res.json({ ...stats, configured: true });
});

// ---------------------------------------------------------------------
// PAYPAL SUBSCRIPTIONS
// ---------------------------------------------------------------------
const PAYPAL_MODE = (process.env.PAYPAL_MODE || 'sandbox').toLowerCase();
const PAYPAL_BASE = PAYPAL_MODE === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';

// ---------------------------------------------------------------------
// PADDLE BILLING (Primary MoR) + PayPal (secondary)
// ---------------------------------------------------------------------
const PADDLE_ENV = (process.env.PADDLE_ENV || 'sandbox').toLowerCase();
const PADDLE_API_BASE = PADDLE_ENV === 'live' ? 'https://api.paddle.com' : 'https://sandbox-api.paddle.com';
const PADDLE_CLIENT_TOKEN = process.env.PADDLE_CLIENT_TOKEN || process.env.VITE_PADDLE_CLIENT_TOKEN || '';
const PADDLE_API_KEY = process.env.PADDLE_API_KEY || '';
const PADDLE_WEBHOOK_SECRET = process.env.PADDLE_WEBHOOK_SECRET || '';

const PADDLE_PRICES: Record<string, { priceId: string; label: string; price: string; currency: string; cycle: string; note?: string }> = {
  // Plan A — Holiday Fever (promo): $19.99/mo for the first 40 days, then $29.99/mo. Missed month => defaults to $29.99.
  plan_a_usd: { priceId: process.env.PADDLE_PRICE_PLAN_A_USD || process.env.PADDLE_PRICE_MONTHLY_USD || '', label: 'Plan A — Holiday Fever', price: '19.99', currency: 'USD', cycle: 'monthly', note: 'First 40 days at $19.99/mo, then $29.99/mo. If any month is skipped or missed, the rate defaults to $29.99/mo. Promo may be used once per account.' },
  plan_a_gbp: { priceId: process.env.PADDLE_PRICE_PLAN_A_GBP || process.env.PADDLE_PRICE_MONTHLY_GBP || '', label: 'Plan A � Holiday Fever', price: '19.99', currency: 'GBP', cycle: 'monthly', note: 'First 40 days at �19.99/mo, then �29.99/mo. If any month is skipped or missed, the rate defaults to �29.99/mo. Promo may be used once per account.' },
  // Plan A revert/standard rate after missed payment
  plan_a_standard_usd: { priceId: process.env.PADDLE_PRICE_STANDARD_USD || '', label: 'Plan A — Standard rate', price: '29.99', currency: 'USD', cycle: 'monthly', note: 'Default rate after the 40-day promo window or if a promotional payment is skipped/missed.' },
  plan_a_standard_gbp: { priceId: process.env.PADDLE_PRICE_STANDARD_GBP || '', label: 'Plan A — Standard rate', price: '29.99', currency: 'GBP', cycle: 'monthly', note: 'Default rate after the 40-day promo window or if a promotional payment is skipped/missed.' },
  // Plan B — Holiday Special: $23.99/mo month-to-month
  plan_b_usd: { priceId: process.env.PADDLE_PRICE_PLAN_B_USD || '', label: 'Plan B — Holiday Special', price: '23.99', currency: 'USD', cycle: 'monthly', note: 'Month-to-month. Cancel or renew manually anytime.' },
  plan_b_gbp: { priceId: process.env.PADDLE_PRICE_PLAN_B_GBP || '', label: 'Plan B — Holiday Special', price: '23.99', currency: 'GBP', cycle: 'monthly', note: 'Month-to-month. Cancel or renew manually anytime.' },
};
const PADDLE_PUBLIC_PRICES: Record<string, { priceId: string; label: string; price: string; currency: string; cycle: string; note?: string }> = Object.fromEntries(
  Object.entries(PADDLE_PRICES).filter(([key, v]) => !!v.priceId && (key.startsWith('plan_a_usd') || key.startsWith('plan_a_gbp') || key.startsWith('plan_b_'))),
);

function paddleConfigured(): boolean {
  return Boolean(PADDLE_CLIENT_TOKEN && Object.values(PADDLE_PRICES).some((p) => !!p.priceId));
}

/** Plan A promo runs for 40 days, then reverts to the standard rate. */
const PADDLE_PROMO_DAYS = 40;

/** Promo price id -> standard price id, per currency. */
const PADDLE_PROMO_TO_STANDARD: Record<string, string> = {
  ...(PADDLE_PRICES.plan_a_usd.priceId && PADDLE_PRICES.plan_a_standard_usd.priceId
    ? { [PADDLE_PRICES.plan_a_usd.priceId]: PADDLE_PRICES.plan_a_standard_usd.priceId }
    : {}),
  ...(PADDLE_PRICES.plan_a_gbp.priceId && PADDLE_PRICES.plan_a_standard_gbp.priceId
    ? { [PADDLE_PRICES.plan_a_gbp.priceId]: PADDLE_PRICES.plan_a_standard_gbp.priceId }
    : {}),
};

function paddlePromoPriceIds(): string[] {
  return Object.keys(PADDLE_PROMO_TO_STANDARD);
}

function isPaddlePromoPrice(priceId: string | null | undefined): boolean {
  const id = String(priceId || '').trim();
  return Boolean(id) && paddlePromoPriceIds().includes(id);
}

async function profileHasUsedPromo(client: any, profile: any): Promise<boolean> {
  if (!client || !profile?.id) return false;
  try {
    const { data, error } = await client
      .from('student_profiles')
      .select('promo_used_at')
      .eq('id', profile.id)
      .maybeSingle();
    if (error) return false; // column may not exist yet; don't block billing
    return Boolean(data?.promo_used_at);
  } catch {
    return false;
  }
}

async function markPromoUsed(client: any, profileId: string | null | undefined, priceId: string | null | undefined): Promise<void> {
  if (!client || !profileId || !isPaddlePromoPrice(priceId)) return;
  try {
    await client
      .from('student_profiles')
      .update({ promo_used_at: new Date().toISOString(), promo_plan: String(priceId) })
      .eq('id', profileId)
      .is('promo_used_at', null);
  } catch (e: any) {
    console.warn('promo_used_at update skipped:', e?.message || e);
  }
}

/**
 * Moves a Plan A subscription from the holiday promo price to the standard rate.
 * The change takes effect at the next billing period, so the customer always keeps
 * the period they already paid for.
 */
async function paddleMoveSubscriptionToStandard(
  subscriptionId: string,
  reason: string,
  customData?: Record<string, any>,
): Promise<boolean> {
  if (!PADDLE_API_KEY || !subscriptionId) return false;
  const resp = await paddleApi(`/subscriptions/${encodeURIComponent(subscriptionId)}`);
  const sub = resp?.data;
  const promoPriceId = sub?.items?.[0]?.price?.id;
  const standardPriceId = promoPriceId ? PADDLE_PROMO_TO_STANDARD[promoPriceId] : null;
  if (!standardPriceId) return false; // already on standard (or Plan B) — nothing to do
  if (!['active', 'trialing'].includes(String(sub?.status || '').toLowerCase())) return false;
  await paddleApi(`/subscriptions/${encodeURIComponent(subscriptionId)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      items: [{ price_id: standardPriceId, quantity: 1 }],
      proration_billing_mode: 'prorated_next_billing_period',
      on_payment_failure: 'apply_change',
      custom_data: { ...(customData || sub?.custom_data || {}), promo_rate_ended: true, promo_rate_end_reason: reason },
    }),
  });
  return true;
}

function verifyPaddleSignature(rawBody: string, signatureHeader: string): boolean {
  if (!PADDLE_WEBHOOK_SECRET || !signatureHeader || !rawBody) return false;
  try {
    const parts = Object.fromEntries(
      signatureHeader.split(';').map((part) => {
        const [k, ...rest] = part.split('=');
        return [k.trim(), rest.join('=')];
      }),
    );
    const ts = parts.ts;
    const h1 = parts.h1;
    if (!ts || !h1) return false;
    // Replay window: reject signatures older than 5 minutes (Paddle sends ts in seconds).
    const tsNum = Number(ts);
    if (!Number.isFinite(tsNum) || Math.abs(Date.now() / 1000 - tsNum) > 300) return false;
    const payload = `${ts}:${rawBody}`;
    const digest = createHmac('sha256', PADDLE_WEBHOOK_SECRET).update(payload).digest('hex');
    const a = Buffer.from(digest, 'hex');
    const b = Buffer.from(h1, 'hex');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

async function paddleApi(path: string, init?: RequestInit): Promise<any> {
  const res = await fetch(`${PADDLE_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${PADDLE_API_KEY}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
  if (!res.ok) {
    const msg = json?.error?.detail || json?.error?.message || json?.message || `Paddle API ${res.status}`;
    throw new Error(msg);
  }
  return json;
}

async function paypalAccessToken(): Promise<string> {
  const id = (process.env.PAYPAL_CLIENT_ID || '').trim();
  const secret = (process.env.PAYPAL_CLIENT_SECRET || '').trim();
  if (!id || !secret) throw new Error('PayPal credentials missing (PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET)');
  const basic = Buffer.from(`${id}:${secret}`).toString('base64');
  const r = await fetch(`${PAYPAL_BASE}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  const j: any = await r.json();
  if (!j.access_token) {
    const desc = j.error_description || j.error || 'PayPal auth failed';
    throw new Error(`${desc} (mode=${PAYPAL_MODE}, base=${PAYPAL_BASE}). Check PAYPAL_MODE matches the app credentials (sandbox vs live) and that CLIENT_ID/SECRET are from the same PayPal app.`);
  }
  return j.access_token;
}

const PAYPAL_PLANS: Record<string, { planId: string; label: string; price: string; currency: string; cycle: string; note?: string }> = {
  weekly_usd: { planId: process.env.PAYPAL_PLAN_WEEKLY_USD || '', label: '7 days', price: '2.99', currency: 'USD', cycle: 'weekly' },
  monthly_usd: { planId: process.env.PAYPAL_PLAN_MONTHLY_USD || '', label: '1 month', price: '19.99', currency: 'USD', cycle: 'monthly' },
  weekly_gbp: { planId: process.env.PAYPAL_PLAN_WEEKLY_GBP || '', label: '7 days', price: '2.50', currency: 'GBP', cycle: 'weekly' },
  monthly_gbp: { planId: process.env.PAYPAL_PLAN_MONTHLY_GBP || '', label: '1 month', price: '19.99', currency: 'GBP', cycle: 'monthly' },
  // Plan A — Holiday Fever promo (maps to existing monthly plan IDs as fallback)
  plan_a_usd: { planId: process.env.PAYPAL_PLAN_A_USD || process.env.PAYPAL_PLAN_MONTHLY_USD || '', label: 'Plan A — Holiday Fever', price: '19.99', currency: 'USD', cycle: 'monthly', note: 'First 40 days at $19.99/mo, then $29.99/mo. If any month is skipped or missed, the rate defaults to $29.99/mo. Promo may be used once per account.' },
  plan_a_gbp: { planId: process.env.PAYPAL_PLAN_A_GBP || process.env.PAYPAL_PLAN_MONTHLY_GBP || '', label: 'Plan A — Holiday Fever', price: '19.99', currency: 'GBP', cycle: 'monthly', note: 'First 12 months at £19.99/mo, then £29.99/mo. If any month is skipped or missed, the rate defaults to £29.99/mo.' },
  plan_a_standard_usd: { planId: process.env.PAYPAL_PLAN_STANDARD_USD || '', label: 'Plan A — Standard rate', price: '29.99', currency: 'USD', cycle: 'monthly', note: 'Default rate after the 40-day promo window or if a promotional payment is skipped/missed.' },
  plan_a_standard_gbp: { planId: process.env.PAYPAL_PLAN_STANDARD_GBP || '', label: 'Plan A — Standard rate', price: '29.99', currency: 'GBP', cycle: 'monthly', note: 'Default rate after the 40-day promo window or if a promotional payment is skipped/missed.' },
  // Plan B — Holiday Special
  plan_b_usd: { planId: process.env.PAYPAL_PLAN_B_USD || '', label: 'Plan B — Holiday Special', price: '23.99', currency: 'USD', cycle: 'monthly', note: 'Month-to-month. Cancel or renew manually anytime.' },
  plan_b_gbp: { planId: process.env.PAYPAL_PLAN_B_GBP || '', label: 'Plan B — Holiday Special', price: '23.99', currency: 'GBP', cycle: 'monthly', note: 'Month-to-month. Cancel or renew manually anytime.' },
};

const PAYPAL_PUBLIC_PLANS: Record<string, { planId: string; label: string; price: string; currency: string; cycle: string; note?: string }> = Object.fromEntries(
  Object.entries(PAYPAL_PLANS).filter(([key, v]) => v.cycle === 'monthly' && (key.startsWith('plan_a_') || key.startsWith('plan_b_'))),
);

/** Billing is enforced once PayPal OR Paddle is configured. Paddle is primary MoR. */
function subscriptionsConfigured(): boolean {
  const paypalOk = Boolean(
    process.env.PAYPAL_CLIENT_ID &&
      process.env.PAYPAL_CLIENT_SECRET &&
      Object.values(PAYPAL_PLANS).some((plan) => !!plan.planId)
  );
  return paddleConfigured() || paypalOk;
}

interface BillingAccess {
  status: string;
  active: boolean;
  enforced: boolean;
  isAdmin?: boolean;
  trialUsage?: TrialUsage;
  trialEndsAt?: string;
  plan?: string;
  provider?: string;
  currentPeriodEnd?: string;
  daysLeft?: number;
}

function randomReferralCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

async function getOrCreateReferralCode(client: any, profileId: string): Promise<string | null> {
  if (!client || !profileId) return null;
  const { data: existing } = await client
    .from('referral_codes')
    .select('code')
    .eq('user_id', profileId)
    .maybeSingle();
  if (existing?.code) return String(existing.code);

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = randomReferralCode();
    const { error } = await client.from('referral_codes').insert([{ user_id: profileId, code }]);
    if (!error) return code;
  }
  return null;
}

async function getReferralStats(client: any, profileId: string): Promise<{
  code: string | null;
  uses: number;
  threshold: number;
  granted: boolean;
}> {
  const empty = { code: null, uses: 0, threshold: 30, granted: false };
  if (!client || !profileId) return empty;
  const code = await getOrCreateReferralCode(client, profileId);
  const { count } = await client
    .from('referral_uses')
    .select('id', { count: 'exact', head: true })
    .eq('referrer_user_id', profileId);
  const { data: grants } = await client
    .from('referral_grants')
    .select('id')
    .eq('user_id', profileId)
    .eq('reason', 'referral-30')
    .limit(1);
  return {
    code,
    uses: typeof count === 'number' ? count : 0,
    threshold: 30,
    granted: Array.isArray(grants) && grants.length > 0,
  };
}

/**
 * Credit a referrer when a referred learner becomes an active paying
 * subscriber for the first time. Idempotent per (referrer, referred) pair.
 */
async function maybeCreditReferral(client: any, usedByProfileId: string | null | undefined): Promise<void> {
  if (!client || !usedByProfileId) return;
  try {
    const { data: profile } = await client
      .from('student_profiles')
      .select('id, referral_code, email, full_name')
      .eq('id', usedByProfileId)
      .maybeSingle();
    const code = (profile?.referral_code || '').trim().toUpperCase();
    if (!code) return;

    const { data: owner } = await client
      .from('referral_codes')
      .select('user_id')
      .eq('code', code)
      .maybeSingle();
    if (!owner?.user_id || owner.user_id === usedByProfileId) return;

    const { data: awarded, error: rpcError } = await client.rpc('credit_referral_bonus', {
      _referrer: owner.user_id,
      _referred: usedByProfileId,
      _code: code,
    });
    if (rpcError) {
      console.warn('Referral credit RPC failed:', rpcError.message);
      return;
    }

    if (!awarded) return;

    // Grant the free month as an extra row in `subscriptions`.
    const bonusEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    await client.from('subscriptions').insert([
      {
        user_id: owner.user_id,
        provider: 'referral_bonus',
        provider_subscription_id: `referral-bonus-${owner.user_id}-${Date.now()}`,
        plan_id: 'free-month',
        status: 'active',
        current_period_end: bonusEnd,
        raw_event: { reason: 'referral-30' },
      },
    ]);
    await client
      .from('student_profiles')
      .update({ subscription_status: 'active' })
      .eq('id', owner.user_id);

    // Best-effort email to the referrer.
    try {
      const { data: ownerProfile } = await client
        .from('student_profiles')
        .select('email, full_name')
        .eq('id', owner.user_id)
        .maybeSingle();
      if (ownerProfile?.email) {
        await sendMail({
          to: ownerProfile.email,
          subject: 'Congratulations — 30 people subscribed using your code!',
          text: `Hi ${ownerProfile.full_name || 'there'},\n\nCongratulations — 30 learners have subscribed to MyTutorZA using your referral code. Your next month is on us.\n\n— The MyTutorZA team`,
          html: `<p>Hi ${ownerProfile.full_name || 'there'},</p><p><strong>Congratulations — 30 learners have subscribed using your code. Your next month is on us.</strong></p><p>Talk soon,<br/>The MyTutorZA team</p>`,
        });
      }
    } catch (mailErr: any) {
      console.warn('Referral congrats email failed:', mailErr?.message || mailErr);
    }
  } catch (err: any) {
    console.warn('maybeCreditReferral error:', err?.message || err);
  }
}

/**
 * Funnel attribution to paid: when a subscription first becomes active, mark
 * the matching CRM lead (by learner email) as won so /ops metrics show which
 * sources/campaigns actually produce paying subscribers. Best-effort only —
 * the marketing tables are optional and must never break billing.
 */
async function markLeadWonForEmail(client: any, email: string | null | undefined): Promise<void> {
  const e = String(email || '').trim().toLowerCase();
  if (!client || !e) return;
  try {
    const now = new Date().toISOString();
    await client
      .from('marketing_leads')
      .update({ stage: 'won', last_touch_at: now, updated_at: now })
      .eq('email', e);
  } catch {
    // Attribution is best-effort; billing must never fail because of it.
  }
}

async function markLeadWonForProfileId(client: any, profileId: string | null | undefined): Promise<void> {
  if (!client || !profileId) return;
  try {
    const { data } = await client.from('student_profiles').select('email').eq('id', profileId).maybeSingle();
    await markLeadWonForEmail(client, data?.email);
  } catch {
    // Best-effort only.
  }
}

function computeBillingAccess(row: any, enforced: boolean): BillingAccess {
  const status = String(row?.subscription_status || 'none').toLowerCase();
  const trialMs = row?.trial_expires_at ? new Date(row.trial_expires_at).getTime() : 0;
  const trialActive = status === 'trial' && (!trialMs || trialMs > Date.now());
  const paidActive = status === 'active' || status === 'past_due';
  const isAdmin = isAdminProfile(row);
  const active = isAdmin || !enforced || paidActive || trialActive;
  const daysLeft = trialMs ? Math.max(0, Math.ceil((trialMs - Date.now()) / 86400000)) : undefined;

  return {
    status,
    active,
    enforced,
    isAdmin,
    trialEndsAt: row?.trial_expires_at || undefined,
    plan: row?.plan_id || undefined,
    provider: row?.provider || undefined,
    currentPeriodEnd: row?.current_period_end || undefined,
    daysLeft,
  };
}

async function findProfileByEmail(client: any, email: string) {
  if (!client || !email) return null;
  const { data } = await client
    .from('student_profiles')
    .select('*')
    .ilike('email', email)
    .limit(1)
    .maybeSingle();
  return data || null;
}

/**
 * STATE+SUBJECT HARD-LOCK resolution: merge the request body's
 * state/country/nation/grade with the learner's stored signup profile
 * (student_profiles by email). Body values win when the client sends them;
 * DB values fill gaps so an omitted field can never silently drop the
 * state lock (or default to the wrong country). This is curriculum
 * resolution only — unrelated to the Firmament psychometric profile.
 */
/**
 * Server-authoritative Firmament profile for an agent request.
 * Loads the learner's stored snapshot by verified email and resolves it via
 * resolveAuthoritativeFirmamentProfile (recompute-from-answers preferred).
 * The client-body copy is only a legacy fallback and is sanitised — never
 * trusted verbatim. Also kills cross-device staleness: agents always apply
 * the latest DB snapshot, not a stale localStorage copy.
 */
async function loadAuthoritativeFirmamentProfile(email: string, bodyProfile: any): Promise<any> {
  const client = getServiceSupabaseClient();
  if (!client || !email) {
    return resolveAuthoritativeFirmamentProfile({ storedRow: null, studentProfile: null, bodyProfile });
  }
  try {
    const profile = await findProfileByEmail(client, email);
    if (!profile?.id) {
      return resolveAuthoritativeFirmamentProfile({ storedRow: null, studentProfile: null, bodyProfile });
    }
    const { data: row } = await client
      .from('firmament_profiles')
      .select('*')
      .eq('user_id', profile.id)
      .maybeSingle();
    return resolveAuthoritativeFirmamentProfile({
      storedRow: row || null,
      studentProfile: profile,
      bodyProfile,
    });
  } catch {
    return resolveAuthoritativeFirmamentProfile({ storedRow: null, studentProfile: null, bodyProfile });
  }
}

async function resolveLearnerRegion(
  email: string,
  body: { state?: string; country?: string; nation?: string; grade?: string },
): Promise<{ state: string; country: string; nation: string; grade: string; subjects: any[] }> {
  const merged = {
    state: String(body.state || '').trim(),
    country: String(body.country || '').trim(),
    nation: String(body.nation || '').trim(),
    grade: String(body.grade || '').trim(),
    subjects: [] as any[],
  };
  try {
    if (email) {
      const client = getServiceSupabaseClient();
      const profile = client ? await findProfileByEmail(client, email) : null;
      if (profile) {
        if (!merged.state && profile.state) merged.state = String(profile.state).trim();
        if (!merged.country && profile.country) merged.country = String(profile.country).trim();
        if (!merged.nation && profile.nation) merged.nation = String(profile.nation).trim();
        if (!merged.grade && profile.grade) merged.grade = String(profile.grade).trim();
        if (Array.isArray(profile.subjects)) merged.subjects = profile.subjects;
      }
    }
  } catch {
    // Fall back to body values only — never block the agent on resolution.
  }
  return merged;
}

async function latestSubscriptionFor(client: any, profileId: string) {
  if (!client || !profileId) return null;
  const { data } = await client
    .from('subscriptions')
    .select('*')
    .eq('user_id', profileId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data || null;
}

/** Returns true when the request has already been rejected with a 402. */
async function rejectWithoutAgentAccess(
  req: Request,
  res: Response,
  agent?: string,
  options?: { skipTrialBump?: boolean },
): Promise<boolean> {
  // Server-to-self batch calls carry the ops token (admin/run, batch routes).
  if (isOpsRequest(req)) return false;

  const enforced = subscriptionsConfigured();
  const client = getServiceSupabaseClient();

  // Never brick the app before billing is live or when persistence is missing.
  if (!enforced || !client) return false;

  // Identity comes from the verified Supabase session, never the claimed email.
  const authed = await getAuthedUser(req);
  if (!authed) {
    if (AUTH_ENFORCED) {
      res.status(401).json({
        error: 'Authentication required. Please sign in again.',
        code: 'AUTH_REQUIRED',
      });
      return true;
    }
    if (!String(req.body?.email || req.body?.userEmail || '').trim()) return false;
  }
  const email = authed?.email || String(req.body?.email || req.body?.userEmail || '').trim().toLowerCase();
  if (authed && req.body && typeof req.body === 'object') req.body.email = authed.email;

  const profile = await findProfileByEmail(client, email);
  if (!profile) {
    // Fail closed: an unknown email gets no AI. (Onboarding creates the
    // profile row before any agent is reachable in the UI.)
    if (AUTH_ENFORCED) {
      res.status(403).json({
        error: 'Your learner profile could not be found. Please finish sign-up, then try again.',
        code: 'PROFILE_REQUIRED',
      });
      return true;
    }
    return false;
  }

  // The named admin account is never metered, gated or charged.
  if (isAdminProfile(profile)) return false;

  const access = computeBillingAccess(profile, true);
  if (access.active && access.status !== 'trial') return false;

  if (access.active && access.status === 'trial') {
    // Exam generation is a paid-only feature, even during the trial.
    if (agent === 'exam') {
      res.status(402).json({
        error: 'Exam generation unlocks with a subscription. Your trial covers Tutoring and Study only.',
        code: 'TRIAL_EXAM_LOCKED',
        access,
      });
      return true;
    }

    const limits = TRIAL_MESSAGE_LIMITS[agent || ''];
    if (limits) {
      const usage = await getTrialUsage(email);
      const prefix = agent === 'study' ? 'study' : 'tutoring';
      const userCount = Number(usage[`${prefix}User` as keyof TrialUsage] || 0);
      const aiCount = Number(usage[`${prefix}Ai` as keyof TrialUsage] || 0);
      if (userCount >= limits.user || aiCount >= limits.ai) {
        access.trialUsage = usage;
        res.status(402).json({
          error: `Your ${agent} trial messages are used up. Subscribe to keep learning without limits.`,
          code: 'TRIAL_LIMIT_REACHED',
          access,
        });
        return true;
      }
      if (!options?.skipTrialBump) void bumpTrialUsage(email, agent as string, 'user');
    }
    return false;
  }

  res.status(402).json({
    error: 'Your subscription has ended. Subscribe to continue using the Tutoring, Study and Exam agents.',
    code: 'SUBSCRIPTION_REQUIRED',
    access,
  });
  return true;
}

app.get('/api/billing/status', async (req: Request, res: Response) => {
  const authed = await getAuthedUser(req);
  if (!authed && AUTH_ENFORCED && subscriptionsConfigured() && getServiceSupabaseClient()) {
    return res.status(401).json({ error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
  }
  const email = authed?.email || String((req.query.email as string) || '').trim().toLowerCase();
  const id = authed ? '' : String((req.query.id as string) || '').trim();
  const configured = subscriptionsConfigured();
  const client = getServiceSupabaseClient();

  if (!client) {
    return res.json({
      success: true,
      configured,
      enforced: false,
      access: computeBillingAccess({}, false),
    });
  }

  try {
    let profile: any = null;
    if (id) {
      const { data } = await client.from('student_profiles').select('*').eq('id', id).maybeSingle();
      profile = data || null;
    } else if (email) {
      profile = await findProfileByEmail(client, email);
    }

    if (!profile) {
      return res.json({
        success: true,
        configured,
        enforced: configured,
        access: computeBillingAccess({}, configured),
      });
    }

    const sub = await latestSubscriptionFor(client, profile.id);
    const access = computeBillingAccess(profile, configured);
    access.isAdmin = isAdminProfile(profile);
    access.trialUsage = await getTrialUsage(email || profile.email || '');
    if (sub) {
      access.plan = sub.plan_id || access.plan;
      access.provider = sub.provider || access.provider;
      access.currentPeriodEnd = sub.current_period_end || access.currentPeriodEnd;
    }

    return res.json({
      success: true,
      configured,
      enforced: configured,
      access,
      profile: {
        id: profile.id,
        email: profile.email,
        subscriptionStatus: profile.subscription_status,
        trialEndsAt: profile.trial_expires_at,
        isAdmin: access.isAdmin,
        trialUsage: access.trialUsage,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

app.get('/api/billing/paypal/plans', (_req: Request, res: Response) => {
  return res.json({ configured: subscriptionsConfigured(), plans: PAYPAL_PUBLIC_PLANS });
});

app.post('/api/billing/paypal/create-subscription', async (req: Request, res: Response) => {
  const { planKey, userId, email: rawEmail, returnUrl, cancelUrl } = req.body || {};
  const email = String(rawEmail || '').trim().toLowerCase();
  const plan = PAYPAL_PLANS[planKey];
  if (!plan || !plan.planId) return res.status(400).json({ error: 'Unknown or unconfigured plan' });
  if (!email) return res.status(400).json({ error: 'email required' });

  try {
    // Resolve the database profile id so the PayPal webhook can map the
    // subscription back to the learner.
    let profileId = '';
    const client = getServiceSupabaseClient();
    if (client) {
      const profile = await findProfileByEmail(client, email);
      profileId = profile?.id || '';
    }
    // Never accept a caller-supplied user id as the billing binding when a
    // profile lookup is possible — custom_id must come from our own records.
    if (!profileId && !client && typeof userId === 'string' && /^[0-9a-f-]{36}$/i.test(userId)) {
      profileId = userId;
    }

    // Only ever send learners back to our own origin after PayPal approval
    // (blocks open-redirect/phishing via forged return/cancel URLs).
    const ownOrigin = (() => {
      for (const candidate of [process.env.APP_URL || '', `${req.protocol}://${req.get('host') || ''}`]) {
        try {
          const u = new URL(candidate);
          if (u.protocol === 'https:' || u.protocol === 'http:') return u.origin;
        } catch { /* try next */ }
      }
      return '';
    })();
    const safeCallback = (raw: any, fallbackPath: string) => {
      try {
        const u = new URL(String(raw || ''));
        if (ownOrigin && u.origin === ownOrigin) return u.toString();
      } catch { /* fall through */ }
      return `${ownOrigin || process.env.APP_URL || ''}${fallbackPath}`;
    };

    const token = await paypalAccessToken();
    const r = await fetch(`${PAYPAL_BASE}/v1/billing/subscriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        plan_id: plan.planId,
        custom_id: profileId,
        application_context: {
          brand_name: 'MyTutorZA',
          user_action: 'SUBSCRIBE_NOW',
          return_url: safeCallback(returnUrl, '/?paypal=success'),
          cancel_url: safeCallback(cancelUrl, '/?paypal=cancel'),
        },
      }),
    });
    const j: any = await r.json();
    const approval = (j.links || []).find((l: any) => l.rel === 'approve');
    if (!approval) return res.status(500).json({ error: j.message || 'No approval link', raw: j });
    return res.json({ subscriptionId: j.id, approvalUrl: approval.href, status: j.status });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || String(err) });
  }
});

/**
 * Confirms a PayPal subscription on return from checkout. This makes access
 * work even when the webhook is delayed or not configured.
 */
app.post('/api/billing/paypal/confirm', async (req: Request, res: Response) => {
  const { subscriptionId, email: rawEmail } = req.body || {};
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!subscriptionId) return res.status(400).json({ error: 'subscriptionId required' });
  if (!subscriptionsConfigured()) {
    return res.json({ success: false, configured: false, error: 'Payments are not configured.' });
  }

  try {
    const token = await paypalAccessToken();
    const r = await fetch(`${PAYPAL_BASE}/v1/billing/subscriptions/${encodeURIComponent(subscriptionId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const j: any = await r.json();
    if (!r.ok) {
      return res.status(400).json({ success: false, error: j.message || 'PayPal verification failed' });
    }

    const status = String(j.status || '').toLowerCase();
    const nextBilling = j.billing_info?.next_billing_time || null;
    const client = getServiceSupabaseClient();
    let profile: any = null;

    // Plan allowlist: only our configured PayPal plans may ever grant access.
    const knownPlanIds = Object.values(PAYPAL_PLANS).map((p) => p.planId).filter(Boolean);
    if (knownPlanIds.length && j.plan_id && !knownPlanIds.includes(String(j.plan_id))) {
      return res.status(400).json({ success: false, error: 'Unknown PayPal plan', code: 'UNKNOWN_PLAN' });
    }

    // Identity: verified session email first, then the server-set custom_id,
    // then the claimed email (Buttons flow carries no custom_id).
    const authed = await getAuthedUser(req);
    const effectiveEmail = authed?.email || email;

    if (client) {
      let customProfile: any = null;
      if (j.custom_id) {
        const { data } = await client.from('student_profiles').select('*').eq('id', j.custom_id).maybeSingle();
        customProfile = data || null;
      }
      const emailProfile = effectiveEmail ? await findProfileByEmail(client, effectiveEmail) : null;
      if (customProfile && emailProfile && String(customProfile.id) !== String(emailProfile.id)) {
        return res.status(409).json({ success: false, error: 'This subscription belongs to a different account.', code: 'BILLING_BINDING_MISMATCH' });
      }
      profile = customProfile || emailProfile;

      // Detect first-time-active transition to credit the referrer.
      const { data: prior } = await client
        .from('subscriptions')
        .select('status,user_id')
        .eq('provider_subscription_id', subscriptionId)
        .maybeSingle();
      if (prior?.user_id && profile?.id && String(prior.user_id) !== String(profile.id)) {
        return res.status(409).json({ success: false, error: 'This subscription is already linked to another account.', code: 'SUBSCRIPTION_ALREADY_LINKED' });
      }
      const wasActive = String(prior?.status || '').toLowerCase() === 'active';

      await client.from('subscriptions').upsert(
        {
          user_id: profile?.id || j.custom_id || prior?.user_id || null,
          provider: 'paypal',
          provider_subscription_id: subscriptionId,
          plan_id: j.plan_id || null,
          status,
          current_period_end: nextBilling,
          raw_event: j,
        },
        { onConflict: 'provider_subscription_id' }
      );

      if (profile?.id) {
        await client
          .from('student_profiles')
          .update({ subscription_status: status })
          .eq('id', profile.id);
      }

      if ((profile?.id || j.custom_id) && String(status).toLowerCase() === 'active' && !wasActive) {
        await maybeCreditReferral(client, profile?.id || j.custom_id);
        await markLeadWonForEmail(client, profile?.email || effectiveEmail);
      }
    }

    const access = computeBillingAccess(
      {
        subscription_status: status,
        trial_expires_at: profile?.trial_expires_at,
        plan_id: j.plan_id,
        provider: 'paypal',
        current_period_end: nextBilling,
      },
      true
    );

    return res.json({ success: true, configured: true, status, access });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

app.post('/api/billing/paypal/webhook', async (req: Request, res: Response) => {
  const webhookId = process.env.PAYPAL_WEBHOOK_ID;
  const headers = req.headers;
  try {
    const token = await paypalAccessToken();
    const verifyBody = {
      auth_algo: headers['paypal-auth-algo'],
      cert_url: headers['paypal-cert-url'],
      transmission_id: headers['paypal-transmission-id'],
      transmission_sig: headers['paypal-transmission-sig'],
      transmission_time: headers['paypal-transmission-time'],
      webhook_id: webhookId,
      webhook_event: req.body,
    };
    const vr = await fetch(`${PAYPAL_BASE}/v1/notifications/verify-webhook-signature`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(verifyBody),
    });
    const vj: any = await vr.json();
    if (vj.verification_status !== 'SUCCESS') {
      return res.status(400).json({ error: 'Invalid signature' });
    }
  } catch (err: any) {
    return res.status(400).json({ error: 'Verification failed: ' + (err?.message || err) });
  }

  const event = req.body || {};
  const eventType = event.event_type;
  const resource = event.resource || {};
  const subId = resource.id || resource.billing_agreement_id;
  const status = String(resource.status || '').toLowerCase();
  const uid = resource.custom_id;
  const nextBilling = resource.billing_info?.next_billing_time || null;
  const supa = getServiceSupabaseClient();
  if (supa && subId) {
    try {
      // Detect first-time-active transition to credit the referrer.
      const { data: prior } = await supa
        .from('subscriptions')
        .select('status,user_id')
        .eq('provider_subscription_id', subId)
        .maybeSingle();
      const wasActive = String(prior?.status || '').toLowerCase() === 'active';
      // Preserve an existing account link when the event carries no custom_id
      // (SDK Buttons flow) instead of wiping it to null.
      const linkUid = uid || prior?.user_id || null;

      await supa.from('subscriptions').upsert(
        {
          user_id: linkUid,
          provider: 'paypal',
          provider_subscription_id: subId,
          plan_id: resource.plan_id || null,
          status: status || eventType,
          current_period_end: nextBilling,
          raw_event: event,
        },
        { onConflict: 'provider_subscription_id' }
      );
      if (linkUid && status) {
        await supa
          .from('student_profiles')
          .update({ subscription_status: status })
          .eq('id', linkUid);
      }

      const statusNow = String(status).toLowerCase();
      if (linkUid && statusNow === 'active' && !wasActive) {
        await maybeCreditReferral(supa, linkUid);
        await markLeadWonForProfileId(supa, linkUid);
      }
    } catch (e: any) {
      console.error('Webhook DB upsert failed:', e?.message || e);
    }
  }
  return res.json({ received: true });
});

// ---------------------------------------------------------------------
// PADDLE BILLING ROUTES (primary MoR)
// ---------------------------------------------------------------------
app.get('/api/billing/paddle/config', (_req: Request, res: Response) => {
  return res.json({
    configured: paddleConfigured(),
    provider: 'paddle',
    environment: PADDLE_ENV,
    clientToken: PADDLE_CLIENT_TOKEN,
    webhookSecretConfigured: Boolean(PADDLE_WEBHOOK_SECRET),
    prices: PADDLE_PUBLIC_PRICES,
  });
});

/**
 * Moves every Plan A subscription that has completed its 12 promotional months
 * onto the standard rate. Intended to be called by a daily cron:
 *   curl -X POST https://www.mytutorza.online/api/billing/paddle/reconcile \
 *        -H "x-cron-secret: $CRON_SECRET"
 */
app.post('/api/billing/paddle/reconcile', async (req: Request, res: Response) => {
  const secret = String(process.env.CRON_SECRET || '').trim();
  const provided = String(req.headers['x-cron-secret'] || '').trim();
  if (!secret || !secretsMatch(provided, secret)) {
    return res.status(403).json({ success: false, error: 'Forbidden' });
  }
  if (!PADDLE_API_KEY) {
    return res.status(503).json({ success: false, error: 'Paddle API key not configured' });
  }

  const promoIds = paddlePromoPriceIds();
  if (!promoIds.length) {
    return res.json({ success: true, checked: 0, steppedUp: 0, error: 'No promo/standard price pair configured' });
  }

  const now = Date.now();
  const steppedUp: string[] = [];
  const errors: string[] = [];
  let checked = 0;
  let after: string | undefined;

  try {
    for (let page = 0; page < 25; page += 1) {
      const qs = new URLSearchParams();
      qs.set('per_page', '200');
      qs.set('status', 'active');
      qs.set('price_id', promoIds.join(','));
      if (after) qs.set('after', after);
      const json = await paddleApi(`/subscriptions?${qs.toString()}`);
      const subs = Array.isArray(json?.data) ? json.data : [];
      for (const sub of subs) {
        checked += 1;
        const startedRaw = sub?.started_at || sub?.first_billed_at || sub?.created_at;
        const started = startedRaw ? new Date(startedRaw).getTime() : NaN;
        if (!Number.isFinite(started)) continue;
        const cutoff = new Date(started + PADDLE_PROMO_DAYS * 86_400_000);
        if (now < cutoff.getTime()) continue; // still inside the promo window
        try {
          const moved = await paddleMoveSubscriptionToStandard(
            String(sub.id),
            'promo_40_days_elapsed',
            sub?.custom_data,
          );
          if (moved) steppedUp.push(String(sub.id));
        } catch (e: any) {
          errors.push(`${sub.id}: ${e?.message || e}`);
        }
      }
      const pagination = json?.meta?.pagination || {};
      if (!pagination.has_more || !pagination.next) break;
      const match = String(pagination.next).match(/[?&]after=([^&]+)/);
      after = match ? decodeURIComponent(match[1]) : undefined;
      if (!after) break;
    }
  } catch (e: any) {
    return res.status(500).json({ success: false, error: e?.message || String(e), steppedUp, errors });
  }

  return res.json({ success: true, checked, steppedUp: steppedUp.length, subscriptions: steppedUp, errors });
});

app.post('/api/billing/paddle/confirm', async (req: Request, res: Response) => {
  const { transactionId, email: rawEmail } = req.body || {};
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!transactionId) return res.status(400).json({ success: false, error: 'transactionId required' });
  if (!paddleConfigured() || !PADDLE_API_KEY) {
    return res.json({ success: false, configured: false, error: 'Paddle is not configured.' });
  }

  try {
    const txResp = await paddleApi(`/transactions/${encodeURIComponent(String(transactionId))}?include=subscription`);
    const tx = txResp?.data || txResp;
    const status = String(tx?.status || '').toLowerCase();
    const subscriptionId = String(tx?.subscription_id || tx?.subscription?.id || '');
    const custom = tx?.custom_data || {};
    const priceId = tx?.details?.line_items?.[0]?.price_id || tx?.items?.[0]?.price?.id || null;
    const nextBilling = tx?.subscription?.next_billed_at || tx?.billing_period?.ends_at || null;

    const client = getServiceSupabaseClient();
    let profile: any = null;
    if (client) {
      if (email) profile = await findProfileByEmail(client, email);
      if (!profile && custom?.userId) {
        const { data } = await client.from('student_profiles').select('*').eq('id', custom.userId).maybeSingle();
        profile = data || null;
      }
      if (!profile && custom?.email) {
        profile = await findProfileByEmail(client, String(custom.email).toLowerCase());
      }

      // Binding integrity: the Paddle-side custom_data (fetched server-side)
      // is authoritative. If it contradicts the resolved profile, refuse —
      // this stops subscription/referral hijacking via tampered checkout data.
      const customEmail = String(custom?.email || '').trim().toLowerCase();
      if (profile && customEmail && String(profile.email || '').toLowerCase() !== customEmail) {
        return res.status(409).json({ success: false, error: 'Checkout email does not match this account.', code: 'BILLING_BINDING_MISMATCH' });
      }
      if (profile && custom?.userId && String(profile.id) !== String(custom.userId)) {
        return res.status(409).json({ success: false, error: 'Checkout account does not match this account.', code: 'BILLING_BINDING_MISMATCH' });
      }

      const providerSubId = subscriptionId || `paddle-tx-${transactionId}`;
      const { data: prior } = await client
        .from('subscriptions')
        .select('status,user_id')
        .eq('provider_subscription_id', providerSubId)
        .maybeSingle();
      // A provider subscription already linked to a different learner can
      // never be re-linked (no stealing/replaying subscription ids).
      if (prior?.user_id && profile?.id && String(prior.user_id) !== String(profile.id)) {
        return res.status(409).json({ success: false, error: 'This subscription is already linked to another account.', code: 'SUBSCRIPTION_ALREADY_LINKED' });
      }
      const wasActive = String(prior?.status || '').toLowerCase() === 'active';
      const mappedStatus = status === 'completed' || status === 'paid' || status === 'active' ? 'active' : status || 'pending';

      // Promo guard: Plan A $19.99 may be used once per account. Lapsed/canceled
      // subscribers must not be able to re-take the promo price.
      if (isPaddlePromoPrice(priceId) && profile && (await profileHasUsedPromo(client, profile))) {
        return res.status(409).json({
          success: false,
          error: 'This promotional price has already been used on this account. Please choose the standard plan.',
          promoUsed: true,
        });
      }

      await client.from('subscriptions').upsert(
        {
          user_id: profile?.id || custom?.userId || prior?.user_id || null,
          provider: 'paddle',
          provider_subscription_id: providerSubId,
          plan_id: priceId,
          status: mappedStatus,
          current_period_end: nextBilling,
          raw_event: tx,
        },
        { onConflict: 'provider_subscription_id' },
      );

      if (profile?.id) {
        await client.from('student_profiles').update({ subscription_status: mappedStatus }).eq('id', profile.id);
        if (mappedStatus === 'active') {
          await markPromoUsed(client, profile.id, priceId);
        }
      }

      if ((profile?.id || custom?.userId) && mappedStatus === 'active' && !wasActive) {
        await maybeCreditReferral(client, profile?.id || custom?.userId);
        await markLeadWonForEmail(client, profile?.email || email);
      }
    }

    const mappedStatus = status === 'completed' || status === 'paid' || status === 'active' ? 'active' : status || 'pending';
    const access = computeBillingAccess(
      {
        subscription_status: mappedStatus,
        trial_expires_at: profile?.trial_expires_at,
        plan_id: priceId,
        provider: 'paddle',
        current_period_end: nextBilling,
      },
      true,
    );

    return res.json({ success: true, configured: true, status: mappedStatus, access });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

app.post('/api/billing/paddle/webhook', async (req: Request, res: Response) => {
  const rawBody = (req as any).rawBody || JSON.stringify(req.body || {});
  const signature = String(req.headers['paddle-signature'] || '');
  // FAIL CLOSED: without the webhook secret we cannot trust any event, so
  // subscription state is never mutated. Set PADDLE_WEBHOOK_SECRET on the server.
  if (!PADDLE_WEBHOOK_SECRET) {
    return res.status(503).json({ error: 'Webhook secret not configured' });
  }
  if (!verifyPaddleSignature(rawBody, signature)) {
    return res.status(400).json({ error: 'Invalid Paddle signature' });
  }

  const event = req.body || {};
  const eventType = String(event?.event_type || '');
  const data = event?.data || {};
  const subscriptionId = String(data?.subscription_id || data?.id || '');
  const statusRaw = String(data?.status || '').toLowerCase();
  const mappedStatus =
    statusRaw === 'active' || statusRaw === 'trialing' ? 'active'
      : statusRaw === 'past_due' ? 'past_due'
      : statusRaw === 'paused' ? 'paused'
      : statusRaw === 'canceled' || statusRaw === 'cancelled' ? 'canceled'
      : statusRaw || eventType.toLowerCase();
  const custom = data?.custom_data || {};
  const uid = custom?.userId || null;
  const nextBilling = data?.next_billed_at || data?.current_billing_period?.ends_at || null;
  const priceId = data?.items?.[0]?.price?.id || data?.details?.line_items?.[0]?.price_id || null;

  const supa = getServiceSupabaseClient();
  let priorStatus: string | null = null;
  if (supa && subscriptionId) {
    try {
      const { data: prior } = await supa
        .from('subscriptions')
        .select('status,user_id')
        .eq('provider_subscription_id', subscriptionId)
        .maybeSingle();
      priorStatus = prior?.status ? String(prior.status).toLowerCase() : null;
      const wasActive = priorStatus === 'active';

      // Binding integrity: never let checkout custom_data point a paid
      // subscription at an account whose email contradicts the payer email.
      // Preserve any existing link when the event carries no user id.
      let effectiveUid: string | null = uid ? String(uid) : prior?.user_id ? String(prior.user_id) : null;
      if (effectiveUid) {
        const { data: uidProfile } = await supa
          .from('student_profiles')
          .select('id,email')
          .eq('id', effectiveUid)
          .maybeSingle();
        const customEmail = String(custom?.email || '').trim().toLowerCase();
        if (uidProfile && customEmail && String(uidProfile.email || '').toLowerCase() !== customEmail) {
          console.warn('Paddle webhook: custom_data email mismatch — event ignored for binding.');
          return res.json({ received: true, ignored: 'binding_mismatch' });
        }
        if (prior?.user_id && String(prior.user_id) !== effectiveUid) {
          console.warn('Paddle webhook: subscription already linked to another account — link preserved.');
          effectiveUid = String(prior.user_id);
        }
      } else if (String(custom?.email || '').trim()) {
        const byEmail = await findProfileByEmail(supa, String(custom.email).trim().toLowerCase());
        effectiveUid = byEmail?.id || null;
      }
      const linkUid = effectiveUid;

      await supa.from('subscriptions').upsert(
        {
          user_id: linkUid,
          provider: 'paddle',
          provider_subscription_id: subscriptionId,
          plan_id: priceId,
          status: mappedStatus,
          current_period_end: nextBilling,
          raw_event: event,
        },
        { onConflict: 'provider_subscription_id' },
      );

      if (linkUid && mappedStatus) {
        await supa.from('student_profiles').update({ subscription_status: mappedStatus }).eq('id', linkUid);
      }
      if (linkUid && mappedStatus === 'active' && !wasActive) {
        await maybeCreditReferral(supa, linkUid);
        await markLeadWonForProfileId(supa, linkUid);
      }
    } catch (e: any) {
      console.error('Paddle webhook DB upsert failed:', e?.message || e);
    }
  }

  // "Missed month => standard rate": once a Plan A subscription recovers from
  // past_due/paused it no longer qualifies for the promo price, so move it to
  // the standard rate from the next billing period. Paddle blocks price changes
  // while a subscription is past_due, which is why this runs on recovery.
  if (
    subscriptionId &&
    mappedStatus === 'active' &&
    (priorStatus === 'past_due' || priorStatus === 'paused') &&
    priceId &&
    PADDLE_PROMO_TO_STANDARD[priceId]
  ) {
    try {
      await paddleMoveSubscriptionToStandard(subscriptionId, `recovered_from_${priorStatus}`, custom);
    } catch (e: any) {
      console.error('Paddle promo step-up after recovery failed:', e?.message || e);
    }
  }

  return res.json({ received: true });
});

// ---------------------------------------------------------------------
app.post('/api/termtests/generate', async (req: Request, res: Response) => {
  if (await rejectWithoutAgentAccess(req, res, 'exam')) return;
  const { subject, grade, term, examType, durationMinutes, country, state, nation } = req.body || {};
  const sub = subject || 'Mathematics';
  const grd = grade || 'Grade 12';
  const termEmail = String(req.body?.email || '').trim().toLowerCase();
  const learnerRegion = await resolveLearnerRegion(termEmail, { state, country, nation, grade: grd });
  const effState = learnerRegion.state || String(state || '');
  const effNation = learnerRegion.nation || nation;
  const countryCode = String(learnerRegion.country || country || 'US').toUpperCase();
  const trm = term || (countryCode === 'ZA' ? 'Term 1' : 'Unit 1');
  const exam = examType || (countryCode === 'US' ? 'Exam' : countryCode === 'UK' ? 'Mock Exam' : 'Term Test');
  const dur = Number(durationMinutes) || 60;

  // Country-correct grounding (US state standards / UK boards / ZA CAPS vault).
  const framework = getCurriculumDirective({
    subject: sub,
    grade: grd,
    topic: trm,
    state: effState,
    country: countryCode,
    nation: effNation,
  });
  const examiner =
    countryCode === 'US'
      ? 'an experienced US state / Advanced Placement chief examiner'
      : countryCode === 'UK'
        ? 'an experienced UK exam-board chief examiner (GCSE / A-level / SQA mark-scheme conventions)'
        : 'a DBE Senior Chief Examiner';

  const systemInstruction = `
You are ${examiner}. Generate a ${exam} for ${grd} ${sub} (${trm}).
Duration: ${dur} minutes. Include sections, questions, mark allocations, examiner traps, and an official answer sheet with rubrics.
Ground all content in the learner's curriculum framework:
${framework}
${countryCode === 'US' ? buildUsStandardsNotes({ subject: sub, grade: grd, state: effState, topic: trm, feature: 'exam' }) : ''}

Return valid JSON with:
{
  "title": string,
  "subject": string,
  "grade": string,
  "term": string,
  "examType": string,
  "durationMinutes": number,
  "totalMarks": number,
  "instructions": string[],
  "sections": [ { "title": string, "questions": [ { "number": string, "prompt": string, "type": "mcq"|"calculation"|"short"|"essay", "marks": number, "rubric": string, "examinerTrap": string, "solution": string } ] } ],
  "answerSheet": [ { "question": string, "answer": string, "marking": string } ],
  "essayCriteria": string
}
`.trim();

  let paper: any = null;
  const termTestEmail = String(req.body?.email || '').trim().toLowerCase();
  const termTestResult = await runAiAgent({
    agent: 'term_tests',
    email: termTestEmail,
    system: systemInstruction,
    user: `Generate the ${exam} now for ${grd} ${sub} (${trm}).`,
    jsonMode: true,
    temperature: 0.3,
    timeoutMs: 90000,
    maxTokens: 6000,
  });
  const termTestText = termTestResult.reply;
  if (termTestResult.quotaExceeded) {
    return res.status(402).json({
      error: 'Your AI usage limit for this month has been reached. Subscribe to continue generating exams.',
      code: 'AI_QUOTA_EXCEEDED',
      quota: termTestResult.quota,
    });
  }
  if (termTestText) {
    try {
      let cleaned = termTestText.trim();
      if (cleaned.startsWith('```'))
        cleaned = cleaned
          .replace(/^```json\s*/, '')
          .replace(/^```\s*/, '')
          .replace(/\s*```$/, '');
      paper = JSON.parse(cleaned);
    } catch (err) {
      console.warn('Term test generation error:', err);
    }
  }

  if (!paper) {
    return res.status(503).json({ error: 'AI provider not available or generation failed' });
  }

  const client = getServiceSupabaseClient() || getSupabaseServerClient(req);
  let id: string | null = null;
  if (client) {
    try {
      const { data } = await client
        .from('term_tests')
        .insert([
          {
            subject: sub,
            grade: grd,
            term: trm,
            exam_type: exam,
            duration_minutes: dur,
            paper,
            answer_sheet: paper.answerSheet || null,
          },
        ])
        .select('id')
        .single();
      id = data?.id || null;
    } catch (err) {
      console.warn('Term test insert error:', err);
    }
  }

  return res.json({ success: true, id, paper });
});

app.get('/api/termtests', async (req: Request, res: Response) => {
  const client = getServiceSupabaseClient() || getSupabaseServerClient(req);
  if (!client) return res.json({ items: [] });
  const { data, error } = await client
    .from('term_tests')
    .select('*')
    .order('generated_at', { ascending: false });
  if (error) return res.status(400).json({ error: error.message });
  return res.json({ items: data || [] });
});

// ---------------------------------------------------------------------
// BATCH CONTENT GENERATION (async-friendly; call in chunks)
// ---------------------------------------------------------------------
app.get('/api/admin/run', async (req: Request, res: Response) => {
  if (rejectUnlessOps(req, res)) return;
  const limit = Number(req.query.limit || 3);
  try {
    const index = await buildCapsVaultIndex();
    const generated: any[] = [];
    const combos = [
      { subject: 'Mathematics (Pure)', grade: 'Grade 12', term: 'Term 1', exam: 'Term Test' },
    ];
    for (
      let i = 0;
      i < Math.min(limit, combos.length) && generated.length < limit;
      i++
    ) {
      const c = combos[i];
      try {
        const r = await fetch(`http://localhost:${port}/api/termtests/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-ops-token': String(process.env.OPS_TOKEN || '') },
          body: JSON.stringify({
            subject: c.subject,
            grade: c.grade,
            term: c.term,
            examType: c.exam,
            durationMinutes: 60,
          }),
        });
        const data = await r.json();
        generated.push({ ...c, ok: !!data?.success, id: data?.id || null });
      } catch (err: any) {
        generated.push({ ...c, ok: false, error: err?.message });
      }
    }
    return res.json({ ingest: { pdfs: index.processed }, generated });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || String(err) });
  }
});

app.post('/api/batch/generate-all', async (req: Request, res: Response) => {
  if (rejectUnlessOps(req, res)) return;
  const { subjects, grades, terms, exams } = req.body || {};
  const subjectList =
    Array.isArray(subjects) && subjects.length ? subjects : ['Mathematics (Pure)'];
  const gradeList = Array.isArray(grades) && grades.length ? grades : ['Grade 12'];
  const termList =
    Array.isArray(terms) && terms.length
      ? terms
      : ['Term 1', 'Term 2', 'Term 3', 'Term 4'];
  const examList =
    Array.isArray(exams) && exams.length
      ? exams
      : ['Term Test', 'June Mid-Year Exam', 'November Final Exam'];

  const results: any[] = [];
  outer: for (const subject of subjectList) {
    for (const grade of gradeList) {
      for (const term of termList) {
        for (const exam of examList) {
          if (results.length >= 5) break outer;
          try {
            const r = await fetch(`http://localhost:${port}/api/termtests/generate`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-ops-token': String(process.env.OPS_TOKEN || '') },
              body: JSON.stringify({
                subject,
                grade,
                term,
                examType: exam,
                durationMinutes: 60,
              }),
            });
            const data = await r.json();
            results.push({
              subject,
              grade,
              term,
              exam,
              ok: !!data?.success,
              id: data?.id || null,
            });
          } catch (err: any) {
            results.push({
              subject,
              grade,
              term,
              exam,
              ok: false,
              error: err?.message,
            });
          }
        }
      }
    }
  }

  return res.json({ batch: true, generated: results.length, results });
});

// ---------------------------------------------------------------------
// AUTO-NOTES BATCH (one chapter/term per call, respecting model limits)
// ---------------------------------------------------------------------
app.post('/api/notes/batch-generate', async (req: Request, res: Response) => {
  if (rejectUnlessOps(req, res)) return;
  const { subject, grade, terms, country, state, nation } = req.body || {};
  const sub = subject || 'Mathematics';
  const grd = grade || 'Grade 12';
  const countryCode = String(country || 'US').toUpperCase();
  const termList =
    Array.isArray(terms) && terms.length ? terms : ['Units 1-10'];
  const results: any[] = [];

  for (const term of termList) {
    try {
      const framework = getCurriculumDirective({
        subject: sub,
        grade: grd,
        topic: term,
        state,
        country: countryCode,
        nation,
      });
      const r = await fetch(`http://localhost:${port}/api/notes/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-ops-token': String(process.env.OPS_TOKEN || '') },
        body: JSON.stringify({
          subject: sub,
          grade: grd,
          term,
          country: countryCode,
          state,
          nation,
          chapter: `${term} Curriculum Coverage`,
          section: 'Core curriculum blocks',
          text: framework,
          sourceFile: framework ? 'US/UK directive' : 'Curriculum vault',
        }),
      });
      const data = await r.json();
      results.push({ term, ok: !!data?.success, id: data?.id || null });
    } catch (err: any) {
      results.push({ term, ok: false, error: err?.message });
    }
  }

  return res.json({ batch: true, subject: sub, grade: grd, results });
});

// ---------------------------------------------------------------------
// CHUNKED NOTES GENERATION (one chapter/section at a time)
// ---------------------------------------------------------------------
app.post('/api/notes/generate', async (req: Request, res: Response) => {
  if (await rejectWithoutAgentAccess(req, res)) return;
  const { subject, grade, term, chapter, section, text, sourceFile, country, state, nation } = req.body || {};
  if (!subject || !grade || !term || !chapter) {
    return res.status(400).json({ error: 'subject, grade, term, chapter required' });
  }
  const countryCode = String(country || 'US').toUpperCase();
  const curriculum = describeCurriculum(countryCode, state, nation);
  const framework = getCurriculumDirective({ subject, grade, topic: chapter, state, country: countryCode, nation });
  const excerpt = (text ? text : framework).slice(0, 4000);
  const isMathOrPhysics = /math|physic|science/i.test(subject);
  const hardLock = isMathOrPhysics
    ? '\\nHARD RULE: Every formula in the chapter MUST be generated with full notation, variables explained, and examples. No omission.'
    : '';

  const frameworkName =
    countryCode === 'US'
      ? `State standards-aligned (AP/EOC, ${curriculum.regionLabel})`
      : countryCode === 'UK'
        ? `UK curriculum-aligned (${curriculum.ukFramework.qualifications})`
        : 'DBE CAPS';
  const systemInstruction = `
You are an expert ${frameworkName} study notes generator. Create concise, accurate study notes for:
Subject: ${subject}  Grade: ${grade}  Term: ${term}
Chapter: ${chapter}  Section: ${section || 'General'}
GROUNDING FRAMEWORK: ${framework}${hardLock}

Source excerpt:
${excerpt}

Return valid JSON:
{
  "summary": string,
  "topics": [ { "heading": string, "details": string } ],
  "keyPoints": string[],
  "formulas": [ { "name": string, "formula": string, "variables": string, "when": string, "example": string } ],
  "terminology": [ { "term": string, "definition": string } ],
  "examinerTips": string[]
}
`.trim();

  let paper: any = null;
  const notesEmail = String(req.body?.email || '').trim().toLowerCase();
  const notesResult = await runAiAgent({
    agent: 'notes',
    email: notesEmail,
    system: systemInstruction,
    user: `Generate study notes for this chapter only.`,
    jsonMode: true,
    temperature: 0.3,
    timeoutMs: 90000,
    maxTokens: 4000,
  });
  const textRaw = notesResult.reply;
  if (textRaw) {
    try {
      let cleaned = textRaw.trim();
      if (cleaned.startsWith('```'))
        cleaned = cleaned
          .replace(/^```json\s*/, '')
          .replace(/^```\s*/, '')
          .replace(/\s*```$/, '');
      paper = JSON.parse(cleaned);
    } catch (err: any) {
      console.warn('Note gen error:', err?.message);
    }
  }

  if (notesResult.quotaExceeded) {
    return res.status(402).json({
      error: 'Your AI usage limit for this month has been reached. Subscribe to continue generating study notes.',
      code: 'AI_QUOTA_EXCEEDED',
      quota: notesResult.quota,
    });
  }

  if (!paper) {
    return res
      .status(503)
      .json({ error: 'Generation failed (model unavailable or parse error)' });
  }

  const client = getServiceSupabaseClient() || getSupabaseServerClient(req);
  let id: string | null = null;
  if (client) {
    try {
      const { data } = await client
        .from('subject_notes')
        .upsert(
          [
            {
              subject,
              grade,
              term,
              chapter,
              section: section || null,
              content: paper,
              formulas: paper.formulas || [],
              source_file: sourceFile || null,
            },
          ],
          { onConflict: 'subject,grade,term,chapter,section' },
        )
        .select('id')
        .single();
      id = data?.id || null;
    } catch (err) {
      console.warn('Note save error:', err);
    }
  }

  return res.json({ success: true, id, note: paper });
});

app.get('/api/notes', async (req: Request, res: Response) => {
  const { subject, grade, term } = req.query as any;
  const client = getServiceSupabaseClient() || getSupabaseServerClient(req);
  if (!client) return res.json({ items: [] });
  let q = client.from('subject_notes').select('*').order('generated_at', { ascending: true });
  if (subject) q = q.eq('subject', subject);
  if (grade) q = q.eq('grade', grade);
  if (term) q = q.eq('term', term);
  const { data, error } = await q;
  if (error) return res.status(400).json({ error: error.message });
  return res.json({ items: data || [] });
});

// ---------------------------------------------------------------------
// PROFILE & FIRMAMENT SYNC
// ---------------------------------------------------------------------

/** Map the client Firmament profile into the `firmament_profiles` column shape. */
function firmamentRowFromProfile(firmamentProfile: any, answers: any) {
  return {
    cognitive_score: firmamentProfile?.cognitiveScore || null,
    processing_speed: firmamentProfile?.processingSpeed || null,
    retention_profile: firmamentProfile?.retentionProfile || null,
    // The client has used both names across versions.
    scaffold_needs: firmamentProfile?.scaffoldNeeds || firmamentProfile?.supportNeeds || null,
    firmament_rules: Array.isArray(firmamentProfile?.firmamentRules)
      ? firmamentProfile.firmamentRules
      : [],
    life_path: firmamentProfile?.lifePath || {},
    mercury: firmamentProfile?.mercury || {},
    // cognitive_vector is JSONB, so the 8-dimension vector and the LLM guide
    // travel with it without requiring a schema migration.
    cognitive_vector: {
      ...(firmamentProfile?.cognitiveVector || {}),
      dimensions: firmamentProfile?.dimensions || undefined,
      cognitiveProfileGuide: firmamentProfile?.cognitiveProfileGuide || undefined,
    },
    raw_answers: sanitizeAnswerMap(answers || firmamentProfile?.rawAnswers),
    calculated_at: firmamentProfile?.calculatedAt || new Date().toISOString(),
  };
}

/**
 * Upsert the learner row (by email) and replace the Firmament snapshot.
 * Shared by POST /api/profile/sync and POST /api/profile/get.
 */
async function persistProfileBundle(
  client: any,
  profileInput: any,
  firmamentProfile: any,
  answers: any,
  authUserId?: string | null
): Promise<{ profileId: string | null; profileError?: string; firmamentSaved: boolean }> {
  const safeProfile = profileInput || {};
  const email = String(safeProfile.email || '').trim().toLowerCase();

  const referralCode = typeof safeProfile.referralCode === 'string'
    ? safeProfile.referralCode.trim().toUpperCase()
    : typeof safeProfile.referral_code === 'string'
      ? safeProfile.referral_code.trim().toUpperCase()
      : undefined;

  // Only the profile fields we own are written; trial fields are preserved on
  // update so re-saving a profile never restarts a learner's trial.
  const profileFields: Record<string, any> = {
    full_name: safeProfile.fullName || safeProfile.full_name || null,
    email: email || null,
    phone: safeProfile.phone || null,
    date_of_birth: safeProfile.dateOfBirth || safeProfile.date_of_birth || null,
    grade: safeProfile.grade || null,
    country: safeProfile.country || null,
    nation: safeProfile.nation || null,
    state: safeProfile.state || null,
    subjects: safeProfile.subjects || [],
    account_role: safeProfile.accountRole || safeProfile.account_role || null,
    child_name: safeProfile.childName || safeProfile.child_name || null,
    guardian_email: safeProfile.guardianEmail || safeProfile.guardian_email || null,
  };

  if (referralCode) {
    profileFields.referral_code = referralCode;
  }

  // Bind the row to the verified Supabase Auth user so RLS own-row policies
  // (auth.uid() = user_id) can scope direct client access. Never overwritten
  // with a caller-claimed id.
  if (authUserId) {
    profileFields.user_id = authUserId;
  }

  let profileId: string | null = null;
  let profileError: string | undefined;

  if (email) {
    const existing = await client
      .from('student_profiles')
      .select('id')
      .ilike('email', email)
      .limit(1)
      .maybeSingle();

    if (existing.data?.id) {
      profileId = existing.data.id;
      const upd = await client
        .from('student_profiles')
        .update({ ...profileFields, updated_at: new Date().toISOString() })
        .eq('id', profileId);
      if (upd.error) profileError = upd.error.message;
    }
  }

  if (!profileId) {
    const ins = await client
      .from('student_profiles')
      .insert([
        {
          ...profileFields,
          trial_started_at: new Date().toISOString(),
          trial_expires_at: new Date(Date.now() + TRIAL_DURATION_MS).toISOString(),
          subscription_status: 'trial',
        },
      ])
      .select('id')
      .single();
    if (ins.error) profileError = ins.error.message;
    profileId = ins.data?.id ?? null;
  }

  if (!profileId) return { profileId: null, profileError, firmamentSaved: false };

  // Only replace the Firmament snapshot when a new one is supplied. A
  // pre-quiz save (subjects/grade/DOB) must never wipe an existing profile.
  let firmamentSaved = false;
  if (firmamentProfile) {
    await client.from('firmament_onboarding_answers').delete().eq('user_id', profileId);
    await client.from('firmament_profiles').delete().eq('user_id', profileId);

    const cleanAnswers = sanitizeAnswerMap(answers || firmamentProfile?.rawAnswers);
    if (Object.keys(cleanAnswers).length) {
      const rows = Object.entries(cleanAnswers).map(([qid, label]) => ({
        user_id: profileId,
        question_id: Number(qid),
        answer_label: String(label),
      }));
      const { error: ansErr } = await client.from('firmament_onboarding_answers').insert(rows);
      if (ansErr) console.warn('Onboarding answers insert error:', ansErr.message);
    }

    const { error: firmErr } = await client
      .from('firmament_profiles')
      .insert([{ user_id: profileId, ...firmamentRowFromProfile(firmamentProfile, answers) }]);
    if (!firmErr) firmamentSaved = true;
    else console.warn('Firmament profile insert error:', firmErr.message);
  }

  return { profileId, profileError, firmamentSaved };
}

app.post('/api/profile/sync', async (req: Request, res: Response) => {
  const { profile, firmamentProfile, answers } = req.body || {};
  const client = getServiceSupabaseClient() || getSupabaseServerClient(req);
  if (!client) {
    return res.json({ success: true, synced: false, message: 'Supabase not configured' });
  }

  try {
    const authed = await getAuthedUser(req);
    if (!authed && AUTH_ENFORCED && subscriptionsConfigured()) {
      return res.status(401).json({ success: false, synced: false, error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
    }
    const saved = await persistProfileBundle(
      client,
      authed ? { ...profile, email: authed.email } : profile,
      firmamentProfile,
      answers || firmamentProfile?.rawAnswers,
      authed?.id || null
    );
    if (!saved.profileId) {
      return res.json({
        success: true,
        synced: false,
        error: saved.profileError || 'profile not saved',
      });
    }
    return res.json({
      success: true,
      synced: true,
      syncedProfile: true,
      syncedFirmament: saved.firmamentSaved,
    });
  } catch (err: any) {
    console.warn('Profile sync failed:', err?.message || err);
    return res.json({ success: true, synced: false, error: err?.message || String(err) });
  }
});

// ---------------------------------------------------------------------
// FIRMAMENT PROFILE — save on POST, read on GET
// ---------------------------------------------------------------------
/**
 * POST /api/profile/get
 * Accepts the calculated Firmament profile (plus the learner profile/answers),
 * stores it in Supabase (`student_profiles` + `firmament_profiles`) and returns
 * the persisted record.
 *
 * Payload: { email, profile?: {...}, firmament: {...}, answers?: { [qid]: label } }
 * The legacy shape `{ action: 'save', profile, email }` is also accepted.
 */
app.post('/api/profile/get', async (req: Request, res: Response) => {
  const body = req.body || {};
  const profileInput = body.profile || {};
  const firmamentProfile =
    body.firmament || body.firmamentProfile || body.profile?.firmament || null;
  const answers =
    body.answers || body.onboardingAnswers || firmamentProfile?.rawAnswers || {};
  const authed = await getAuthedUser(req);
  if (!authed && AUTH_ENFORCED && subscriptionsConfigured()) {
    return res.status(401).json({ success: false, error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
  }
  const claimedEmail = String(body.email || profileInput.email || '').trim().toLowerCase();
  const email = authed?.email || claimedEmail;

  if (!email) {
    return res.status(400).json({ success: false, error: 'email required' });
  }

  const client = getServiceSupabaseClient() || getSupabaseServerClient(req);
  if (!client) {
    return res.json({
      success: true,
      persisted: false,
      reason: 'supabase_not_configured',
      profile: null,
      firmament: null,
    });
  }

  try {
    const saved = await persistProfileBundle(
      client,
      { ...profileInput, email },
      firmamentProfile,
      answers,
      authed?.id || null
    );

    if (!saved.profileId) {
      return res
        .status(500)
        .json({ success: false, error: saved.profileError || 'could not save profile' });
    }

    const { data: profile } = await client
      .from('student_profiles')
      .select('*')
      .eq('id', saved.profileId)
      .maybeSingle();
    const { data: firmament } = await client
      .from('firmament_profiles')
      .select('*')
      .eq('user_id', saved.profileId)
      .maybeSingle();

    return res.json({
      success: true,
      persisted: true,
      profileId: saved.profileId,
      profile: profile || null,
      firmament: firmament || null,
      firmamentSaved: saved.firmamentSaved,
    });
  } catch (err: any) {
    console.error('Profile save failed:', err?.message || err);
    return res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

/**
 * GET /api/profile/get?email=... (or ?id=...)
 * Returns the stored learner profile and Firmament snapshot.
 */
app.get('/api/profile/get', async (req: Request, res: Response) => {
  const authed = await getAuthedUser(req);
  if (!authed && AUTH_ENFORCED && subscriptionsConfigured()) {
    return res.status(401).json({ error: 'Authentication required. Please sign in again.', code: 'AUTH_REQUIRED' });
  }
  const email = authed?.email || String((req.query.email as string) || '').trim().toLowerCase();
  const id = authed ? '' : String((req.query.id as string) || '').trim();
  if (!email && !id) return res.status(400).json({ error: 'email or id required' });

  const client = getServiceSupabaseClient() || getSupabaseServerClient(req);
  if (!client) {
    return res.json({
      success: false,
      profile: null,
      firmament: null,
      reason: 'supabase_not_configured',
    });
  }

  try {
    let query = client.from('student_profiles').select('*');
    query = id ? query.eq('id', id) : query.ilike('email', email);
    const { data: profile, error } = await query.maybeSingle();
    if (error) console.warn('Profile read error:', error.message);

    let firmament = null;
    if (profile?.id) {
      const { data: f } = await client
        .from('firmament_profiles')
        .select('*')
        .eq('user_id', profile.id)
        .maybeSingle();
      firmament = f || null;
    }

    return res.json({ success: true, profile: profile || null, firmament });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || String(err) });
  }
});

// ---------------------------------------------------------------------
// PASSWORD RECOVERY (Supabase Auth + branded email)
// The reset link is generated with the Supabase service role key and emailed
// through the configured SMTP mailbox (e.g. lexiparcio@gmail.com).
// ---------------------------------------------------------------------
app.get('/api/auth/mail-status', (req: Request, res: Response) => {
  if (rejectUnlessOps(req, res)) return;
  const admin = getServiceSupabaseClient();
  return res.json({
    supabaseAuthAvailable: !!admin,
    smtpConfigured: isMailConfigured(),
  });
});

app.post('/api/auth/request-password-reset', async (req: Request, res: Response) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return res.status(400).json({ ok: false, error: 'Please provide a valid email address.' });
  }

  const admin = getServiceSupabaseClient();
  if (!admin) {
    return res.json({
      ok: true,
      delivered: false,
      reason: 'supabase_not_configured',
      message:
        'Password reset by email needs Supabase Auth to be configured (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY).',
    });
  }

  if (!isMailConfigured()) {
    return res.json({
      ok: true,
      delivered: false,
      reason: 'smtp_not_configured',
      message:
        'Email delivery is not configured yet (SMTP_HOST / SMTP_USER / SMTP_PASS / SMTP_FROM).',
    });
  }

  const appUrl =
    process.env.APP_URL || `${req.protocol}://${req.get('host') || 'localhost'}`;

  try {
    const { data, error } = await admin.auth.admin.generateLink({
      type: 'recovery',
      email,
      options: { redirectTo: appUrl },
    });

    const link = (data as any)?.properties?.action_link || (data as any)?.action_link;

    // Never reveal whether an account exists for this address.
    if (error || !link) {
      console.warn('Password reset link generation failed:', error?.message || 'no link');
      return res.json({
        ok: true,
        delivered: false,
        reason: 'link_failed',
        message: 'If that email has an account, a reset link has been sent.',
      });
    }

    await sendMail({
      to: email,
      subject: 'Reset your MyTutorZA password',
      text: `Reset your MyTutorZA password using this link (expires shortly):
${link}

If you did not request this, you can ignore this email.`,
      html: `
        <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#0f172a;border-radius:16px;color:#e2e8f0">
          <h2 style="margin:0 0 8px;color:#ffffff">Reset your password</h2>
          <p style="margin:0 0 16px;font-size:14px;color:#94a3b8">
            Tap the button below to choose a new password for your MyTutorZA learner account.
          </p>
          <p style="margin:0 0 20px">
            <a href="${link}" style="display:inline-block;background:#0ea5e9;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:700;font-size:14px">
              Choose a new password
            </a>
          </p>
          <p style="margin:0;font-size:12px;color:#64748b">
            If you did not request this, you can safely ignore this email.
          </p>
        </div>`,
    });

    return res.json({ ok: true, delivered: true, message: 'Reset link sent.' });
  } catch (err: any) {
    console.warn('Password reset email failed:', err?.message || err);
    return res.json({
      ok: true,
      delivered: false,
      reason: 'send_failed',
      message: 'We could not send the email right now. Please try again shortly.',
    });
  }
});

app.get('/api/profile/status', (req: Request, res: Response) => {
  const client = getServiceSupabaseClient() || getSupabaseServerClient(req);
  res.json({
    supabaseConfigured: !!client,
    profileSyncAvailable: !!client,
  });
});

// ---------------------------------------------------------------------
// PDF-TOC → NOTES
// ---------------------------------------------------------------------
app.get('/api/caps/toc', (req: Request, res: Response) => {
  const { pdfFile } = req.query as any;
  if (!pdfFile) return res.status(400).json({ error: 'pdfFile required' });
  const tocPath = path.resolve(process.cwd(), 'caps_vault', 'manifest-toc.json');
  if (!fs.existsSync(tocPath)) return res.json({ toc: [], message: 'Run /api/caps/ingest first' });
  const enriched = JSON.parse(fs.readFileSync(tocPath, 'utf-8'));
  const entry = (enriched.tocIndex || []).find((e: any) => e.file === pdfFile);
  if (!entry) return res.json({ toc: [], message: 'PDF not in TOC index' });
  return res.json({
    file: pdfFile,
    subject: entry.subject,
    grade: entry.grade,
    term: entry.term,
    toc: entry.toc,
  });
});

app.post('/api/notes/generate-from-pdf-toc', async (req: Request, res: Response) => {
  if (rejectUnlessOps(req, res)) return;
  const { subject, grade, term, pdfFile, maxChapters } = req.body || {};
  if (!subject || !grade || !term || !pdfFile)
    return res.status(400).json({ error: 'subject, grade, term, pdfFile required' });
  const vaultRoot = path.resolve(process.cwd(), 'caps_vault');
  const fullPath = path.resolve(vaultRoot, pdfFile);
  if (!fullPath.startsWith(vaultRoot + path.sep)) {
    return res.status(400).json({ error: 'Invalid pdfFile' });
  }
  if (!fs.existsSync(fullPath)) return res.status(404).json({ error: 'PDF not found' });
  const { extractPdfText } = await import('./serverPdfIngestion');
  const fullText = await extractPdfText(fullPath);
  if (!fullText || fullText.length < 50) return res.status(400).json({ error: 'No extractable text' });
  const toc = detectTOC(fullText);
  const chapters = splitByTOC(fullText, toc);
  const tocContext = toc.map((t: any) => `${'  '.repeat(t.level - 1)}${t.title}`).join('\n');
  const limit = Number(maxChapters || chapters.length);
  const results: any[] = [];
  for (let i = 0; i < Math.min(limit, chapters.length); i++) {
    const ch = chapters[i];
    const caps = getCurriculumDirective({ subject, grade, topic: ch.title, country: 'ZA' });
    const systemInstruction = `You are a DBE CAPS study notes generator.\n\nTABLE OF CONTENTS:\n${tocContext}\n\nWrite notes for chapter: ${ch.title}\nSubject: ${subject} Grade: ${grade} Term: ${term}\n\nCAPS reference:\n${caps}\n\nSource:\n${ch.content.slice(
      0,
      5000,
    )}\n\nReturn valid JSON: {"summary": string, "topics": [{"heading": string, "details": string}], "keyPoints": string[], "formulas": [{"name": string, "formula": string, "variables": string, "when": string, "example": string}], "terminology": [{"term": string, "definition": string}], "examinerTips": string[]}`;
    let paper: any = null;
    try {
      const raw = await callChatCompletion({
        system: systemInstruction,
        user: 'Generate notes for this chapter.',
        jsonMode: true,
        temperature: 0.3,
        timeoutMs: 90000,
      });
      if (raw) {
        let c = raw.trim();
        if (c.startsWith('```')) c = c.replace(/^```json\s*/, '').replace(/^```\s*/, '').replace(/\s*```$/, '');
        paper = JSON.parse(c);
      }
    } catch (err: any) {
      console.warn('err:', err?.message);
    }
    if (!paper) {
      results.push({ chapter: ch.title, ok: false, error: 'Generation failed' });
      continue;
    }
    const client = getServiceSupabaseClient();
    let id: string | null = null;
    if (client) {
      try {
        const { data } = await client
          .from('subject_notes')
          .upsert(
            [
              {
                subject,
                grade,
                term,
                chapter: ch.title,
                section: ch.level === 2 ? ch.title : null,
                content: paper,
                formulas: paper.formulas || [],
                source_file: pdfFile,
                generated_at: new Date().toISOString(),
              },
            ],
            { onConflict: 'subject,grade,term,chapter,section' },
          )
          .select('id')
          .single();
        id = data?.id || null;
      } catch (err) {
        console.warn('save err:', err);
      }
    }
    results.push({ chapter: ch.title, ok: true, id });
  }
  return res.json({ success: true, pdfFile, chaptersProcessed: results.length, results });
});

app.post('/api/notes/batch-from-pdfs-toc', async (req: Request, res: Response) => {
  if (rejectUnlessOps(req, res)) return;
  const { subject, grade, term, maxPdfs, maxChaptersPerPdf } = req.body || {};
  const sub = subject || 'Mathematics (Pure)';
  const grd = grade || 'Grade 12';
  const trm = term || 'Term 1';
  const pdfLimit = Number(maxPdfs || 5);
  const chLimit = Number(maxChaptersPerPdf || 5);
  const manifestPath = path.resolve(process.cwd(), 'caps_vault', 'manifest.json');
  if (!fs.existsSync(manifestPath)) return res.json({ error: 'No manifest' });
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
  const files: string[] = Array.isArray(manifest?.files) ? manifest.files : [];
  const matched = pickPdfs(files, sub, grd).slice(0, pdfLimit);
  const all: any[] = [];
  const { extractPdfText } = await import('./serverPdfIngestion');
  for (const file of matched) {
    try {
      const fullText = await extractPdfText(path.resolve(process.cwd(), 'caps_vault', file));
      if (!fullText || fullText.length < 50) continue;
      const toc = detectTOC(fullText);
      const chapters = splitByTOC(fullText, toc);
      const tocContext = toc.map((t: any) => `${'  '.repeat(t.level - 1)}${t.title}`).join('\n');
      for (let i = 0; i < Math.min(chLimit, chapters.length); i++) {
        const ch = chapters[i];
        const caps = getCurriculumDirective({ subject: sub, grade: grd, topic: ch.title, country: 'ZA' });
        const sys = `You are a DBE CAPS study notes generator.\n\nTABLE OF CONTENTS:\n${tocContext}\n\nWrite notes for: ${ch.title}\nSubject: ${sub} Grade: ${grd} Term: ${trm}\n\nCAPS reference:\n${caps}\n\nSource:\n${ch.content.slice(
          0,
          5000,
        )}\n\nReturn valid JSON: {"summary": string, "topics": [{"heading": string, "details": string}], "keyPoints": string[], "formulas": [{"name": string, "formula": string, "variables": string, "when": string, "example": string}], "terminology": [{"term": string, "definition": string}], "examinerTips": string[]}`;
        let paper: any = null;
        try {
          const raw = await callChatCompletion({
            system: sys,
            user: 'Generate notes.',
            jsonMode: true,
            temperature: 0.3,
            timeoutMs: 90000,
          });
          if (raw) {
            let c = raw.trim();
            if (c.startsWith('```')) c = c.replace(/^```json\s*/, '').replace(/^```\s*/, '').replace(/\s*```$/, '');
            paper = JSON.parse(c);
          }
        } catch (err: any) {
          console.warn('err:', err?.message);
        }
        if (!paper) {
          all.push({ file, chapter: ch.title, ok: false });
          continue;
        }
        const client = getServiceSupabaseClient();
        if (client) {
          try {
            await client.from('subject_notes').upsert(
              [
                {
                  subject: sub,
                  grade: grd,
                  term: trm,
                  chapter: ch.title,
                  section: ch.level === 2 ? ch.title : null,
                  content: paper,
                  formulas: paper.formulas || [],
                  source_file: file,
                  generated_at: new Date().toISOString(),
                },
              ],
              { onConflict: 'subject,grade,term,chapter,section' },
            );
          } catch (err) {
            console.warn('save:', err);
          }
        }
        all.push({ file, chapter: ch.title, ok: true });
      }
    } catch (err: any) {
      console.warn('pdf err:', err);
    }
  }
  return res.json({
    success: true,
    pdfsProcessed: matched.length,
    totalChapters: all.length,
    results: all,
  });
});

// ---------------------------------------------------------------------
// CAPS CATALOG MATCHING
// ---------------------------------------------------------------------
function gradeMatches(fn: string, grade: string): boolean {
  return capsMatchGrade(fn, grade);
}

function pickPdfs(files: string[], subject: string, grade: string): string[] {
  return pickCapsFiles({ files, subject, grade, kind: 'content', limit: 50 });
}

app.post('/api/termtests/debug', async (req: Request, res: Response) => {
  if (rejectUnlessOps(req, res)) return;
  const c = getServiceSupabaseClient();
  if (!c) return res.status(500).json({ error: 'No Supabase client' });
  const info = {
    hasServiceKey: !!process.env.SUPABASE_SERVICE_ROLE_KEY,
    hasAnonKey: !!process.env.SUPABASE_ANON_KEY,
  };
  const pr = await c
    .from('term_tests')
    .insert({
      subject: 'probe',
      grade: 'probe',
      term: 'probe',
      exam_type: 'probe',
      duration_minutes: 1,
      paper: { t: 1 },
      answer_sheet: null,
    })
    .select()
    .single();
  if (pr.error)
    return res
      .status(400)
      .json({ ok: false, info, error: pr.error.message, code: pr.error.code, hint: pr.error.hint, details: pr.error.details });
  await c.from('term_tests').delete().eq('id', pr.data.id);
  return res.json({ ok: true, info });
});

// ---------------------------------------------------------------------
// ---------------------------------------------------------------------
// MARKETING / INTENT SCORING (Apify scouting -> AI scoring -> CRM pipeline)
// ---------------------------------------------------------------------
const APIFY_API_TOKEN = process.env.APIFY_API_TOKEN || '';
const APIFY_ACTOR_ID = process.env.APIFY_ACTOR_ID || 'apify/facebook-posts-scraper';

app.post('/api/marketing/intent-score', async (req: Request, res: Response) => {
  if (rejectUnlessOps(req, res)) return;
  const signals = Array.isArray(req.body?.signals) ? req.body.signals.slice(0, 30) : [];
  const icp = String(req.body?.icp || 'Students/parents in US/UK/ZA looking for affordable AI tutoring, exam prep, homework help, or study support.').slice(0, 1000);
  if (!signals.length) return res.status(400).json({ error: 'signals[] required' });

  const prompt = [
    'You are a lead-intent scoring agent for MyTutorZA (AI tutoring app).',
    'Score each signal for buying/subscribe intent and fit to the ICP.',
    'Return STRICT JSON: {"results":[{"index":number,"score":0-100,"label":"cold|warm|optimistic|hot","reason":string,"suggestedReply":string}]}',
    `ICP: ${icp}`,
    'Signals:',
    ...signals.map((s: any, i: number) => `#${i} source=${String(s?.source||'unknown')} author=${String(s?.author||'')} engagement=${String(s?.engagement||'')} url=${String(s?.url||'')} text=${String(s?.text||'').slice(0,500)}`),
  ].join('\n');

  try {
    const result = await runAiAgent({
      agent: 'marketing',
      email: String(req.body?.email || 'marketing@local'),
      messages: [
        { role: 'system', content: 'Return valid JSON only.' },
        { role: 'user', content: prompt },
      ],
      jsonMode: true,
      temperature: 0.2,
      maxTokens: 1200,
    });
    if (result.quotaExceeded) {
      return res.status(402).json({ ok: false, error: 'AI_QUOTA_EXCEEDED', quota: result.quota });
    }
    const raw = result.reply || '{"results":[]}';
    let parsed: any = { results: [] };
    try { parsed = JSON.parse(raw); } catch { parsed = { results: [], raw }; }
    return res.json({ ok: true, provider: result.provider || null, ...parsed });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || String(err) });
  }
});

app.post('/api/marketing/apify-scout', async (req: Request, res: Response) => {
  if (rejectUnlessOps(req, res)) return;
  if (!APIFY_API_TOKEN) return res.status(400).json({ error: 'APIFY_API_TOKEN not configured' });
  const actorId = String(req.body?.actorId || APIFY_ACTOR_ID).replace(/\//g, '~');
  const input = (req.body?.input && typeof req.body.input === 'object') ? req.body.input : {};
  try {
    const url = `https://api.apify.com/v2/acts/${encodeURIComponent(actorId)}/run-sync-get-dataset-items?token=${encodeURIComponent(APIFY_API_TOKEN)}`;
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const text = await r.text();
    let items: any = null;
    try { items = JSON.parse(text); } catch { items = text; }
    if (!r.ok) return res.status(r.status).json({ error: 'Apify run failed', detail: items });
    const list = Array.isArray(items) ? items : [];
    return res.json({ ok: true, actorId, count: list.length, items: list.slice(0, 50) });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || String(err) });
  }
});

// ---------------------------------------------------------------------
// ADMIN: ingest US state reference installments into state_reference (RAG)
// Protected by CRON_SECRET. Runs on the server (Render) so no local RAM/VOYAGE needed.
// ---------------------------------------------------------------------
app.post('/api/admin/ingest-state-reference', async (req: Request, res: Response) => {
  const secret = String(process.env.CRON_SECRET || '').trim();
  const provided = String(req.headers['x-cron-secret'] || '').trim();
  if (!secret || !secretsMatch(provided, secret)) return res.status(401).json({ error: 'Unauthorized' });

  const dir = path.resolve(process.cwd(), 'us_installments');
  if (!fs.existsSync(dir)) return res.status(400).json({ error: `Folder not found: ${dir}` });
  if (!process.env.VOYAGE_API_KEY) {
    return res.status(400).json({ error: 'VOYAGE_API_KEY is not configured on this server.' });
  }
  const client = getServiceSupabaseClient();
  if (!client) return res.status(503).json({ error: 'Supabase service client not configured' });

  const { embedTexts } = await import('./serverEmbeddings');
  const { chunkInstallment } = await import('./serverStateChunks');

  try {
    const tableCheck = await client.from('state_reference').select('id').limit(1);
    if (tableCheck.error) {
      return res.status(400).json({ error: `state_reference not ready: ${tableCheck.error.message}. Run supabase/state_reference.sql first.` });
    }

    const files = fs.readdirSync(dir).filter((f) => /\.md$/i.test(f) && !/^readme\.md$/i.test(f)).sort();
    const results: any[] = [];
    for (const file of files) {
      const state = path.basename(file, path.extname(file)).replace(/[-_]/g, ' ').trim();
      const text = fs.readFileSync(path.join(dir, file), 'utf8');
      const chunks = chunkInstallment(text);
      if (!chunks.length) { results.push({ state, file, status: 'skipped', reason: 'no chunks' }); continue; }

      const embeddings = await embedTexts(chunks.map((c) => c.content));
      if (!embeddings) { results.push({ state, file, status: 'failed', reason: 'embeddings failed' }); continue; }

      const { error: delError } = await client.from('state_reference').delete().eq('state', state);
      if (delError) results.push({ state, file, warning: `delete: ${delError.message}` });

      const rows = chunks.map((chunk, i) => ({
        state,
        subject: chunk.subject,
        grade_band: chunk.gradeBand,
        title: `${state} ${chunk.gradeBand} ${chunk.subject} installment ${i + 1}`,
        content: chunk.content,
        embedding: embeddings[i] || null,
      }));
      let insError: any = null;
      for (let i = 0; i < rows.length && !insError; i += 50) {
        ({ error: insError } = await client.from('state_reference').insert(rows.slice(i, i + 50)));
      }
      if (insError) results.push({ state, file, status: 'failed', reason: insError.message });
      else results.push({ state, file, status: 'ok', chunks: rows.length });
    }

    const ok = results.filter((r) => r.status === 'ok').length;
    return res.json({ ok: true, files: files.length, ingested: ok, results });
  } catch (e: any) {
    return res.status(500).json({ ok: false, error: e?.message || String(e) });
  }
});

// ---------------------------------------------------------------------
// MARKETING OPS (additive module — scouting, CRM, Firmament law, content)
// Mounted after the legacy marketing routes so those keep working unchanged.
// ---------------------------------------------------------------------
app.use(
  '/api/marketing',
  createMarketingRouter({
    runAiAgent,
    getSupabase: getServiceSupabaseClient,
  }),
);

// Public tracked landing links: /r/<slug> -> click counted -> destination+?ref=
app.get('/r/:slug', createTrackRedirectHandler(getServiceSupabaseClient));

// Separate operations console (plain HTML/JS, no build, outside the SPA).
app.use('/ops', express.static(path.join(process.cwd(), 'ops'), { index: 'index.html', maxAge: 0 }));

// ---------------------------------------------------------------------
// PUSH NOTIFICATIONS (Web Push — PWA)
// Durable store: `push_subscriptions` table (supabase/push_subscriptions.sql)
// so subscriptions survive redeploys/restarts. The in-memory Map remains as
// the fallback when Supabase (or the table) is unavailable.
// ---------------------------------------------------------------------
type PushEntry = { subscription: any; userEmail: string | null; createdAt: number };

async function listPushSubscriptions(): Promise<PushEntry[]> {
  const client = getServiceSupabaseClient();
  if (client) {
    try {
      const { data, error } = await client.from('push_subscriptions').select('*');
      if (!error && Array.isArray(data) && data.length) {
        return data.map((r: any) => ({
          subscription: r.subscription,
          userEmail: r.user_email || null,
          createdAt: r.created_at ? new Date(r.created_at).getTime() : Date.now(),
        }));
      }
      if (!error && Array.isArray(data)) return [];
    } catch {
      // Table missing (SQL not run yet) — fall through to the in-memory map.
    }
  }
  return Array.from(pushSubscriptions.values());
}

async function upsertPushSubscription(key: string, entry: PushEntry): Promise<void> {
  pushSubscriptions.set(key, entry);
  const client = getServiceSupabaseClient();
  if (!client) return;
  try {
    const { error } = await client.from('push_subscriptions').upsert(
      {
        endpoint: key,
        subscription: entry.subscription,
        user_email: entry.userEmail,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'endpoint' },
    );
    if (error) console.warn('push_subscriptions upsert skipped:', error.message);
  } catch {
    // In-memory copy already stored; durable write retries on next subscribe.
  }
}

async function deletePushSubscription(key: string): Promise<void> {
  pushSubscriptions.delete(key);
  const client = getServiceSupabaseClient();
  if (!client) return;
  try {
    await client.from('push_subscriptions').delete().eq('endpoint', key);
  } catch {
    // Best-effort.
  }
}

app.post('/api/push/subscribe', async (req: Request, res: Response) => {
  const subscription = req.body?.subscription;
  if (!subscription?.endpoint) {
    return res.status(400).json({ error: 'Push subscription endpoint missing' });
  }
  const key = String(subscription.endpoint);
  if (key.length > 2048) return res.status(400).json({ error: 'Push subscription endpoint invalid' });
  const authed = await getAuthedUser(req);
  const userEmail = authed?.email || (AUTH_ENFORCED && subscriptionsConfigured() ? null : req.body?.userEmail || null);
  await upsertPushSubscription(key, { subscription, userEmail, createdAt: Date.now() });
  return res.json({ ok: true, endpoint: key });
});

app.post('/api/push/unsubscribe', async (req: Request, res: Response) => {
  const endpoint = req.body?.endpoint;
  if (endpoint) await deletePushSubscription(String(endpoint));
  return res.json({ ok: true });
});

app.get('/api/push/subscriptions', async (req: Request, res: Response) => {
  if (rejectUnlessOps(req, res)) return;
  return res.json({ subscriptions: await listPushSubscriptions() });
});

app.post('/api/push/send', async (req: Request, res: Response) => {
  if (rejectUnlessOps(req, res)) return;
  const { title, body, url, userEmail } = req.body || {};
  const payload = JSON.stringify({
    title: String(title || 'MyTutorZA'),
    body: String(body || 'You have a new tutoring moment waiting.'),
    url: String(url || '/'),
  });
  const targets = (await listPushSubscriptions()).filter((entry) => {
    if (userEmail && entry.userEmail && entry.userEmail !== userEmail) return false;
    return true;
  });
  const results: Array<{ endpoint: string; ok: boolean; error?: string }> = [];
  for (const entry of targets) {
    const endpointKey = String(entry.subscription?.endpoint || '');
    try {
      const result = await webpush.sendNotification(entry.subscription, payload, { TTL: 60 });
      results.push({ endpoint: endpointKey, ok: true });
    } catch (err: any) {
      results.push({ endpoint: endpointKey, ok: false, error: err?.message || String(err) });
      await deletePushSubscription(endpointKey);
    }
  }
  return res.json({ ok: true, sent: results.length, results });
});

// STATIC ASSETS (Vite build output) + SPA FALLBACK
// Hash-named assets are safe to cache forever; everything else is fresh.
// ---------------------------------------------------------------------
const distDir = path.join(__dirname, 'dist');

const isHashedAsset = (filePath: string): boolean => {
  const base = path.basename(filePath);
  return /^.+-[A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+$/.test(base);
};

if (fs.existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      index: false,
      maxAge: 0, // browser must revalidate; hashed assets get immutable below
      setHeaders: (res, filePath) => {
        if (isHashedAsset(filePath)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        }
      },
    }),
  );
}

app.get('/api/version', (_req: Request, res: Response) => {
  res.json({ buildId: BUILD_ID });
});

// Public policy pages (Paddle website verification requires reachable
// Terms / Privacy / Refund URLs). Served before the SPA catch-all.
for (const page of ['terms', 'privacy', 'refunds']) {
  app.get(`/${page}`, (_req: Request, res: Response) => {
    const file = path.join(distDir, `${page}.html`);
    if (fs.existsSync(file)) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.sendFile(file);
    }
    return res.status(404).type('text/plain').send('Not found');
  });
}

app.get('*', (req: Request, res: Response) => {
  // Never swallow API routes into the SPA shell.
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: `Unknown API route: ${req.path}` });
  }
  const indexFile = path.join(distDir, 'index.html');
  if (fs.existsSync(indexFile)) {
    // The HTML shell is never cached: every page load gets the fresh bundle.
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    return res.sendFile(indexFile);
  }
  return res
    .status(500)
    .type('text/plain')
    .send('Client build not found. Run `bun run build` to generate dist/.');
});

// ---------------------------------------------------------------------
// NOTE: profile routes (/api/profile/sync and /api/profile/get) are
// registered earlier in this file, BEFORE the SPA catch-all. Registering a
// GET route after `app.get('*')` makes it unreachable.
// ---------------------------------------------------------------------

// ---------------------------------------------------------------------
// START SERVER
// Cloud Run requires listening on 0.0.0.0 and the PORT env var (8080).
// ---------------------------------------------------------------------
const host = '0.0.0.0';
/**
 * Internal scheduler for the two cron jobs, so billing step-ups and due
 * marketing publishes happen even without an external cron service:
 *   - POST /api/billing/paddle/reconcile  (daily — Plan A $19.99 → $29.99)
 *   - POST /api/marketing/publish-due     (every 15 minutes)
 * Calls the real endpoints over loopback with the CRON_SECRET header.
 * Disable with INTERNAL_CRONS=off (e.g. when using an external cron).
 * Note: on Render's free tier the instance sleeps when idle — timers only
 * fire while the process is awake; the first run after boot catches up.
 */
function startInternalCrons(): void {
  if (String(process.env.INTERNAL_CRONS || 'on').trim().toLowerCase() === 'off') {
    console.log('[cron] internal scheduler disabled (INTERNAL_CRONS=off).');
    return;
  }
  const secret = String(process.env.CRON_SECRET || '').trim();
  if (!secret) {
    console.warn('[cron] CRON_SECRET is not set — internal scheduler DISABLED. Add CRON_SECRET in Render Environment.');
    return;
  }
  const call = async (label: string, pathname: string) => {
    try {
      const r = await fetch(`http://127.0.0.1:${port}${pathname}`, {
        method: 'POST',
        headers: { 'x-cron-secret': secret },
      });
      const j: any = await r.json().catch(() => null);
      console.log(`[cron] ${label} -> ${r.status}`, j ? JSON.stringify(j).slice(0, 160) : '');
    } catch (e: any) {
      console.warn(`[cron] ${label} failed:`, e?.message || e);
    }
  };
  const reconcile = () => void call('paddle-reconcile', '/api/billing/paddle/reconcile');
  const publishDue = () => void call('marketing-publish-due', '/api/marketing/publish-due');
  setTimeout(reconcile, 120_000);
  setInterval(reconcile, 24 * 60 * 60 * 1000);
  setTimeout(publishDue, 60_000);
  setInterval(publishDue, 15 * 60 * 1000);
  console.log('[cron] internal scheduler started (paddle-reconcile daily, publish-due every 15m).');
}

const server = app.listen(port, host, () => {
  console.log(`Server listening on http://${host}:${port}`);
  startInternalCrons();
  console.log(`Static build: ${fs.existsSync(distDir) ? distDir : 'MISSING (run bun run build)'}`);

  // Warm the CAPS retrieval index in the background when it is missing (fresh
  // deployment or cleared disk). Without this the curriculum vault silently
  // returns no matches; the request path itself never waits on it.
  const capsIndexFile = path.resolve(process.cwd(), 'caps_vault', 'manifest-toc.json');
  if (fs.existsSync(path.resolve(process.cwd(), 'caps_vault')) && !fs.existsSync(capsIndexFile)) {
    void buildCapsVaultIndex()
      .then((result) => {
        console.log(`CAPS vault index built: ${result.processed}/${result.total} documents`);
      })
      .catch((err) => {
        console.warn('CAPS vault index warmup failed:', err?.message || err);
      });
  }
});

server.on('error', (err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});

// Keep the container alive on stray rejections but always log them.
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
});

for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, () => {
    console.log(`${sig} received, shutting down.`);
    server.close(() => process.exit(0));
  });
}

