# PWA QA checklist

Run this **after** the current commit is deployed and `/api/version` returns the
new `buildId`. Test on real devices where possible.

## 0. Automated sanity (from any shell)

```bash
curl -sI https://www.mytutorza.online/manifest.webmanifest | findstr /i "content-type"
curl -s  https://www.mytutorza.online/manifest.webmanifest | findstr /i "name start_url display icons"
curl -sI https://www.mytutorza.online/sw.js | findstr /i "content-type"
```

Expected: `application/manifest+json`, `text/javascript` (or
`application/javascript`), and the manifest contains `name`, `start_url`,
`display: standalone`, and 192/512 icons. If either returns `text/html`, the
server is falling through to the SPA shell — fix deploy first.

Run Lighthouse (Chrome DevTools → Lighthouse → *Progressive Web App*) on
`https://www.mytutorza.online`. Installability + service worker must pass.

## 1. Install matrix

| Browser / device | How to install | Expected |
| --- | --- | --- |
| Chrome (Android) | ⋮ → *Add to Home screen* / install banner | icon added, opens standalone, splash uses theme colour |
| Chrome (desktop) | install icon in address bar, or ⋮ → *Cast, save and share → Install* | app window, no browser chrome |
| Samsung Internet | ☰ → *Add page to* → *Home screen* | icon added, standalone |
| Edge (desktop) | ⋯ → *Apps* → *Install this site as an app* | app window |
| Edge (Android) | ⋯ → *Add to phone* | icon added |
| Firefox (Android) | ⋮ → *Install* (recent versions) or *Add to Home screen* | shortcut created; full PWA install support varies by version |
| Safari (iOS/iPadOS) | Share → *Add to Home Screen* | icon added, opens standalone; **no** `beforeinstallprompt` on iOS |
| Safari (macOS) | File → *Add to Dock* (Sonoma+) | app in Dock |

Notes:
- iOS never fires `beforeinstallprompt`; the in-app install prompt must be a
  custom banner with share-sheet instructions.
- Firefox Android does not expose the install prompt API the same way; a home
  screen shortcut is the expected outcome.
- After installing, open the app once **online** so the service worker precaches
  the shell before testing offline.

## 2. Offline behaviour

Only **past sessions** and **study sessions** are expected offline; live AI
calls are not.

1. Open 2–3 tutoring/study sessions online.
2. Go offline (airplane mode / DevTools → Network → Offline).
3. Reload the installed app:
   - shell loads (no browser error page),
   - past sessions list opens and transcripts render,
   - a new AI message fails gracefully with a clear “you’re offline” message,
   - Study tab can open saved packs/notes.
4. Reconnect → queue syncs (background sync) and new messages work.

Record: shell cached? sessions visible? graceful error? sync on reconnect?

## 3. Push notifications

1. Open Settings → enable notifications → grant permission.
2. Confirm `POST /api/push/subscriptions` returns 200 (DevTools → Network).
3. Send a test push from the server (`VAPID_*` must be set on Render).
4. Lock the device / background the app → notification arrives → tapping opens
   the app on the right tab.
5. Test on: Chrome Android, Edge desktop, Firefox Android (uses its own push
   service), iOS Safari **only after** the PWA is installed to the home screen
   (iOS 16.4+).

Negative check: deny permission → app still works, no console crash.

## 4. Sign-up / onboarding (new flow)

- [ ] First screen asks **parent/guardian** vs **student**.
- [ ] Parent path asks for child's first name, captures parent email, shows the
      “hand the device to …” screen, then the child finishes the questions.
- [ ] Student path accepts the student's own email or a parent's email.
- [ ] If `VITE_OAUTH_PROVIDERS` is set and Google/Apple are enabled in Supabase,
      the social buttons appear and return to onboarding with the email filled.
- [ ] Completing onboarding stores `account_role` / `child_name` and the learner
      name shown in the app is the child's (parent path).
- [ ] Closing mid-onboarding and reopening resumes at the furthest completed step.

## 5. Regression spot-checks (must be unchanged)

- [ ] Trial: 5 hours, Tutoring/Study capped at 12 user / 11 AI messages, Exam
      locked.
- [ ] Subscription gates Tutoring/Study/Roadmap/Exam.
- [ ] Admin `lulu lavender` unlimited.
- [ ] Referral code still accepted at sign-up.
- [ ] Regional UI still switches US / UK / ZA.
- [ ] `/ops` is not linked from the student app and does not affect it.

## 6. Acceptance log

| Test | Device/browser | Date | Pass | Notes |
| --- | --- | --- | --- | --- |
| Install |  |  |  |  |
| Offline sessions |  |  |  |  |
| Push |  |  |  |  |
| Parent onboarding |  |  |  |  |
| Student onboarding |  |  |  |  |
| Social sign-in |  |  |  |  |
