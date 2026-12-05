# Agent Handoff Memory — Production Readiness and Next To-Dos

Last updated: 2026-12-04

## Production status

The current feature bundle is ready to ship after the PR is merged and Vercel finishes the production deployment. Firestore rules have been updated by the owner in Firebase Console.

Validated locally:
- `npm run build` completes successfully.
- Known build output includes Vite warnings about bundle size and Firebase dynamic/static imports; these are not production blockers.

## Completed in this feature bundle

1. **Session/auth hardening**
   - Explicit logout marker.
   - Safe localStorage wrapper.
   - Auth event versioning.
   - Fallback timer for auth boot.
   - Cached local session restore for child/offline resume.
   - Full local session clear on explicit logout.

2. **Mobile/blank-screen reduction**
   - Boot fallback card in `index.html`.
   - Mobile-like device heuristic in `App.tsx`.
   - Lightweight Landing mode via `disableHeavyEffects`.
   - Compact Login mode via `compactMode`.

3. **Child/adventurer independent sign-in support**
   - Normalized `children_index` lookup.
   - Lightweight child profile snapshot in index.
   - Fallback child profile if index snapshot is missing.
   - Firestore rules keep `children_index` readable but restrict writes/deletes.

4. **Drawing resiliency**
   - Local draft autosave.
   - Draft restore/discard UI.
   - Local queued gallery saves.
   - Retry queue support.
   - Save status messaging.
   - Drawing metadata fields for title/project/version/owner/queued state.

5. **English learning and AI scaffolding**
   - English Quest in Games.
   - Vocabulary, spelling, and reading modes.
   - AI mission generation hook.
   - English progress save/fetch in storage.

6. **Personalized Daily Learning Path**
   - Daily path generation on Home.
   - English, math, creative, story, and wisdom tasks.
   - Focus skill, task skill, learning reason, XP, minutes, and completion state.
   - Local daily path cache.
   - Local learning streak cache.
   - Parent/Teacher dashboard summaries.

## Engagement loop and voice (2026-12-04)

- **All rewards go through `services/progress.ts`.** Use `grantRewards()` for XP/coins/badges and `updateStats()` for other progress. Both read the latest stats first. Do not spread a `stats` copy from component state into `saveGameStats()`; that overwrote rewards earned elsewhere.
- **Daily quests complete from real play.** Pages call `trackEvent()`; `QUEST_RULES` in `progress.ts` decide completion. Every quest in `daily-challenges.ts` must have a rule (a test checks this). Finishing all three grants the daily chest (+100 XP, +50 coins).
- **Daily learning path ticks off when the matching activity is done**, not when the task is tapped.
- **Streak** lives in `gameStats.journey.streak`. Any XP-earning activity counts. Every 7 days earns a "camp rest" (max 2) that covers a missed day automatically.
- **Explorer kit (coin shop):** items in `data/explorer-items.ts`, bought with `buyItem()`, shown by `ExplorerAvatar`.
- **Sync:** XP/coins/badges are written only as `increment()`/`arrayUnion()` deltas. Unsent deltas wait in a per-profile ledger in localStorage (`tiwaton_pending_stats_<id>`) and flush one at a time (overlapping flushes double-count). `subscribeToGameStats()` merges cloud + pending; progress fields take the furthest value. Mountain progress and quest completions are mirrored into `gameStats.journey`.
- **Voice:** `server/routes/tts.routes.cjs` serves free Microsoft Edge neural voices (client ported from BiblefuelStudio). Characters: coach, narrator, hero, elder. Clips are cached in memory and on disk. `services/audio.ts` plays clips and falls back to browser speech. Coach lines are in `services/coach.ts`: encouraging only, never mocking.
- Set `EDGE_TTS_ENABLED=false` on the server to turn neural voice off.

### Child sign-in (server-issued tokens)
- Children sign in with `POST /api/auth/child-login` (`server/routes/auth.routes.cjs`). The server checks the PIN with Firebase Admin and returns a custom token with claims `{ tenantId, childId, childLogin: true }`. The client calls `signInWithCustomToken`, so child sessions can save to Firestore and progress follows them across devices.
- `App.tsx` checks those claims first in `bootstrapAuthenticatedSession` and restores the child with `StorageService.restoreChildSession()`. Never send a child token user through `syncFromFirestore`.
- PINs are stored only as `passwordHash` (PBKDF2-SHA256, same format in `services/pin-hash.ts` and `server/lib/pin-hash.cjs`), compared case-insensitively. The server upgrades old plain-text records on first sign-in, and also secures every remaining one each time it starts with `FIREBASE_SERVICE_ACCOUNT` set (`server/lib/secure-children-index.cjs`; turn off with `SECURE_CHILD_INDEX_ON_START=false`). `npm run secure-child-index` does the same by hand.
- Wrong PINs are limited per IP and per name (15-minute window).
- `firestore.rules`: `children_index` is readable only by the owning family and rejects a `password` field; a child token may read its own profile and update only `gameStats`, and read/write its own subcollections.
- If the server has no `FIREBASE_SERVICE_ACCOUNT`, child-login answers 503 and the client falls back to the old browser check, which only works until the new rules are published.
- Local testing: `VITE_USE_FIREBASE_EMULATORS=true` points the app at the emulators; the server uses them when `FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST` and `GCLOUD_PROJECT` are set.
- Remaining limit: names are global keys in `children_index`, so two families with a child of the same name (and no class code) can't both use plain-name sign-in. The rules now stop the second family overwriting the first.

### Speed Trail (times-table speed + ghost race)
- `components/SpeedTrail.tsx` (Arcade → Speed Trail): 60-second runs on chosen tables, number pad + keyboard, answers check automatically once enough digits are typed.
- `services/fact-speed.ts`: per-fact speed (3×7 = 7×3) stored in `gameStats.speed`; slow/wrong/unseen facts are picked more (about 2× for a weak fact); ranks from the average of the last 40 answers (a wrong answer counts as 10s), first rank after 20 answers; the best run's answer times are the ghost.
- Rank-ups play a 7-second 2D cartoon built in Remotion (`remotion/RankUpScene.tsx`, via `components/RankUpCinematic.tsx`): run-in, three jumps with squash/stretch and dust, flag plant, badge drop with shake, letter-by-letter rank name, cheer. The character is `remotion/cartoon/Explorer.tsx`, an SVG rig posed by numbers (`runPose`, `CROUCH`, `AIR`, `CHEER`…; arm angles: 0 = down, + forward, − back). Reuse it for future cut-scenes. Drawn hats exist for each `hat-*` kit item., lazy-loaded (~119 KB gzipped) and prefetched when a race starts. Reduced motion shows the final frame as a still. Keep scene animation frame-driven (no CSS transitions) so it can also render to video.
- Remotion is free for individuals and companies of up to 3 people; larger organisations need a Remotion company licence.

### Production state (2026-12-05)
- **`firestore.rules` in this repo now matches what is published in the Firebase console** (published 2026-12-05 11:54). Before that, the console had drifted from the repo, so the repo version was never deployed. Treat the console as the source of truth and update this file whenever rules change there. The previous live rules are kept in `docs/firestore-rules-live-backup-2026-12-05.rules`.
- **Known bug in the live rules (not fixed on purpose):** `isActiveMember()` calls `memberDoc(tenantId).exists()`, which isn't valid in Firestore rules. It always errors, which counts as "deny", so members added to a tenant (STAFF/ADMIN, guardians via `guardianUids`) have never had access; only tenant owners (`request.auth.uid == tenantId`) do. The fix is `exists(/databases/$(database)/documents/tenants/$(tenantId)/members/$(request.auth.uid))`. It widens access in production, so decide and test before changing it.
- Render `tiwaton-adventure` has `FIREBASE_SERVICE_ACCOUNT` set (Admin SDK key for `firebase-adminsdk-fbsvc@tiwaton-family-adventure`). `CORS_ORIGIN` must include every frontend domain: currently `tiwaton-adventure.vercel.app`, `tiwaton-adventure-git-main.vercel.app` and `tiwaton.segunalabi.co.uk`.

## Immediate production checklist

Before/after merge:
1. Confirm Firebase rules are published in Firebase Console.
2. Merge the PR into the production branch (`master`/main production branch).
3. Wait for Vercel production deployment to show `Ready`.
4. Open the production URL in a private/incognito mobile browser session.
5. Test:
   - Cold mobile open: no long blank/dark screen.
   - Refresh mobile 2–3 times.
   - Child/adventurer sign-in without parent/teacher already signed in.
   - Sign out, refresh, confirm it does not resume the prior signed-in account after explicit logout.
   - Drawing autosave: draw, wait, refresh, restore draft.
   - Drawing failed-save behavior if network is interrupted.
   - Games → English Quest.
   - Home daily path completion.
   - Parent/Teacher daily path and English progress panels.

## Remaining non-blocking to-dos for future agents

These are not blockers for the current production deploy, but they are the next recommended moat improvements.

### P1 — Cloud sync Daily Learning Path
Currently the daily path and streak are local-first. Move daily paths and streaks to Firestore under each child so progress follows the child across devices and dashboards can view it remotely.

Suggested files:
- `services/storage.ts`
- `types.ts`
- `pages/Home.tsx`
- `pages/ParentDashboard.tsx`
- `pages/TeacherDashboard.tsx`
- `firestore.rules`

### P1 — Make AI English missions fully interactive
AI mission currently generates/display questions and records generation. Add answer selection, grading, explanation feedback, XP/coins, and saved scored progress.

Suggested files:
- `pages/Games.tsx`
- `services/storage.ts`
- `types.ts`

### P1 — Add automated regression checks
Add scripts and tests for the flows that previously broke:
- mobile boot fallback renders,
- auth-null does not blank the app,
- explicit logout clears session,
- child global login works from `children_index`,
- drawing draft restore works,
- English Quest opens without runtime errors.

Suggested files:
- `package.json`
- `tests/` or `e2e/`
- Playwright/Vitest config if introduced.

### P2 — Improve bundle performance
Vite currently warns about large chunks. Add code splitting for heavy pages/features, especially Games/Drawing/Firebase imports.

Suggested files:
- `App.tsx`
- `pages/Games.tsx`
- `pages/Drawing.tsx`
- `vite.config.ts`

### P2 — Visible queued-save manager
Drawing has local queued saves. Add a visible “Pending saves” manager so kids/parents know what is waiting to sync and can retry manually.

Suggested files:
- `pages/Drawing.tsx`
- `services/storage.ts`

### P2 — Add more subject tracks
Current path subjects are English, Math, Art, Story, and Bible/Wisdom. Add Science, Geography, Coding, Social Studies, and Phonics.

Suggested files:
- `types.ts`
- `pages/Home.tsx`
- `pages/Games.tsx`
- new subject-specific components if needed.

### P2 — Teacher assignment mode
Allow teachers to create a class assignment that appears in each student's daily path.

Suggested files:
- `pages/TeacherDashboard.tsx`
- `pages/Home.tsx`
- `services/storage.ts`
- `types.ts`
- `firestore.rules`

## Notes for future agents

- Do not remove the `children_index` public read rule unless you redesign child/adventurer login. Independent child login depends on a public lookup plus protected writes.
- Do not clear all local profile/session cache on every Firebase `null` auth event; child/offline cached sessions rely on local restore unless explicit logout marker is present.
- Keep mobile startup lightweight; avoid adding heavy animated/3D effects before the user reaches Home.
- Run `npm run build` before handing work back.
- If conflicts are resolved in GitHub, always rebuild afterward. The repeated Vercel `Expected ')' but found 'catch'` issue came from conflict-resolution syntax damage.
