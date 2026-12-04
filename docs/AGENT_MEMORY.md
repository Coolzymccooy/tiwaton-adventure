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

### Known gaps (next)
- **Child-only sessions are not signed in to Firebase**, so Firestore rejects their writes. Their progress stays on the device in the ledger and syncs only when a parent/teacher is signed in on that device. Proper fix: child login through the server (firebase-admin custom token with `childId` claim) plus a rule allowing `request.auth.token.childId == childId` to update its own doc.
- **`children_index` is world-readable and stores the child password in plain text.** The same server login would let that collection become private.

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
