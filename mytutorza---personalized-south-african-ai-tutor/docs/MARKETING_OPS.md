# Marketing Ops (scouting → CRM → content → publish)

This is an **additive** backend module. It does not import or change anything used
by Tutoring, Study, Roadmap or Exam, and its UI lives at `/ops` — outside the
student app.

```
Apify scout ─▶ AI intent scoring ─▶ CRM (Supabase) ─▶ content (bounded by
Firmament law) ─▶ calendar ─▶ publish/manual ─▶ metrics
```

## 1. Create the tables (one time)

Run [`supabase/marketing.sql`](../supabase/marketing.sql) in the Supabase SQL
editor. It creates:

| table | purpose |
| --- | --- |
| `marketing_leads` | scouted prospects + landing-page email captures |
| `marketing_content` | generated posts/reels/emails + calendar + violations |
| `marketing_metrics_daily` | optional daily funnel rollups |
| `firmament_instructions` | versioned, time-boxed rules the AI must obey |

RLS is enabled with no public policies, so only the server (service role) can
read or write them.

## 2. Environment

Set these locally and on Render (see `.env.example`):

| key | why |
| --- | --- |
| `OPS_TOKEN` | unlocks `/ops` and `/api/marketing/*` (except public capture) |
| `MARKETING_AGENT_EMAIL` | identity used for LLM quota accounting |
| `APIFY_API_TOKEN` | scouting |
| `APIFY_ACTOR_ID` | default actor (e.g. `apify/facebook-posts-scraper`) |
| `N8N_WEBHOOK_URL` | optional publish relay for TikTok/IG/etc. |
| `META_PAGE_ID` + `META_PAGE_ACCESS_TOKEN` | optional native Facebook Page posting |
| `VITE_OAUTH_PROVIDERS` | `google,apple` to show social sign-in (after enabling providers in Supabase) |

## 3. Open the console

`https://www.mytutorza.online/ops/` → paste `OPS_TOKEN`. The page only stores the
token in that browser's `localStorage`.

Tabs: **Dashboard** (pipeline + quick scout), **Leads**, **Content**,
**Calendar**, **Firmament Law**, **Agent**.

## 4. Apify key — what to do with it

1. Put it in `APIFY_API_TOKEN` (local `.env` **and** Render → Environment).
2. In `/ops` → Dashboard → Quick actions, enter an actor and its JSON input, e.g.
   ```json
   { "query": "ai tutor", "maxItems": 20 }
   ```
3. Click **Scout + score**. The server runs the actor, maps items to signals,
   scores them 0–100 with the LLM, upserts them into `marketing_leads`, and shows
   the counts.

Actor output is mapped defensively (`url`/`postUrl`/`link`, `ownerUsername`,
`text`/`caption`, etc.), so most social scrapers work without changes.

## 5. Capture funnel (landing pages / ads)

`POST /api/marketing/leads/capture` is public (rate-limited, honeypot field
`company`):

```js
await fetch('/api/marketing/leads/capture', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    email: 'parent@example.com',
    name: 'Sam',
    role: 'parent',          // parent | student | teacher | other
    country: 'US',
    source: 'tiktok-bio',
    consent: true,
  }),
});
```

The sign-up/onboarding flow also stores `account_role`, `child_name` and
`guardian_email` on `student_profiles` (see `supabase/onboarding_roles.sql`), so
parents and students are distinguishable in the product as well as the CRM.

## 6. Firmament Law (bounded instructions)

“Law” = instruction sets the AI must stay inside. Each set has:

- `body` — the instruction text,
- `scope` — `marketing` | `content` | `scout` | `all`,
- `effective_from` / `effective_to` — so rules apply **per time window**,
- `guardrails` — machine-checkable limits:
  ```json
  {
    "banned_phrases": ["guaranteed", "100% pass"],
    "required_phrases": ["5-hour free trial"],
    "max_caption_chars": 2200
  }
  ```

Every generation stores `instruction_version` and `violations`. Content with
violations is saved as **blocked** and cannot be published. Publishing a new law
increments the version, so old content keeps the version that produced it.

Base law always applies: no guaranteed grades, no fake testimonials/stats, exact
pricing, address parents/guardians, no extra personal data collection.

## 7. Agent

`POST /api/marketing/agent/run` with `{ "goal": "...", "maxSteps": 4 }` runs a
small tool loop on top of the existing LLM adapters:

`scout_leads`, `score_leads`, `create_content`, `schedule_content`, `draft_email`,
`get_metrics`, `finish`.

It cannot call tutoring endpoints. Every step is returned in the trace shown in
`/ops` → Agent.

## 8. Publishing

`POST /api/marketing/content/:id/publish`:

1. **Facebook Page** — posts natively when `META_PAGE_ID` +
   `META_PAGE_ACCESS_TOKEN` are set.
2. **Automation webhook** — if `N8N_WEBHOOK_URL` is set, the copy is POSTed so
   n8n/Make/Zapier can publish to TikTok/Instagram/YouTube.
3. **Manual** — otherwise the row is marked `ready` and the exact copy is shown
   for posting by hand.

TikTok/IG direct posting requires their app review and tokens; the webhook path
lets you ship before that.

## 9. API reference (all require `x-ops-token`, except capture)

| method + path | purpose |
| --- | --- |
| `POST /leads/capture` | public email capture |
| `GET /leads?stage=&label=&q=` | list/filter leads |
| `PATCH /leads/:id` | stage, notes, tags, touch |
| `POST /leads/:id/score` | re-score one lead |
| `POST /scout` | Apify → score → CRM |
| `GET/POST /instructions` | list / publish a law version |
| `PATCH /instructions/:id` | enable/disable or edit |
| `POST /content/generate` | generate bounded copy |
| `GET /content` · `PATCH /content/:id` | library / edit / schedule |
| `POST /content/:id/publish` | publish or mark ready |
| `GET /calendar?days=21` | upcoming queue |
| `GET /metrics` | pipeline + content summary |
| `POST /agent/run` | agent tool loop |

## 10. CRM choice

The CRM is Supabase-native, so it works today with zero new accounts. If you
later want HubSpot Free, mirror leads with a scheduled job against
`GET /leads` and `PATCH /leads/:id` (stage is the pipeline field). Don't pay for
a CRM at 0 contacts.
