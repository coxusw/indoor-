# Touchline · Indoor Coach

A working, mobile-first indoor soccer lineup planner for a girls’ team. Built with React, TypeScript and Vite. No server, account, subscription or database is needed.

**Site:** https://coxusw.github.io/indoor-/

## Publish on GitHub Pages

1. Open **Settings → Pages** in this repository.
2. Under **Build and deployment**, select **GitHub Actions** as the source. This is a one-time administrator action if the connected integration cannot enable Pages.
3. Push to `main`. The **Test and deploy to GitHub Pages** workflow installs dependencies, runs the scheduling tests, builds, uploads `dist`, and deploys it. You can also run the workflow manually from Actions.
4. Open https://coxusw.github.io/indoor-/ after the deployment finishes.

Vite’s base path is `/indoor-/`, matching the confirmed repository name, including its trailing hyphen. There is no client-side URL routing, so opening or refreshing the Pages URL works directly. If you rename the repository, update `base` in `vite.config.ts` and this URL.

## Use it from your phone

Open the site in Safari on your iPhone. For a convenient icon, use **Share → Add to Home Screen**. Use the menu at the upper left to switch between the planner, flyer, season, roster and saved games.

1. The initial November 7, 2026 draft contains the ten confirmed players. Beth, Emerson, Hattie, Kristy and Margot are unchecked. Edit the date/opponent if needed.
2. Tap attendance rows to confirm who is coming. The app accepts **every roster count of seven or more**, including 7, 8, 9, 10, 11, 12, 13, 14 and 15, as well as added players. Fewer than seven cannot generate a 7v7 plan.
3. Choose automatic goalkeepers or select two players. Use **Lock order** to assign the selected first and second halves. A non-volunteer requires both manual selection and the explicit override checkbox. Set optional kickoff field-position locks.
4. Press **Generate**. Review the starting formation, substitutions, bench and per-player totals on the generated flyer. Regenerate for a new seeded variation.
5. At actual kickoff, press **Confirm Kickoff / Record Starters**. Only the seven at 42:00 receive starts. Attendance is committed once. Draft generation never changes season statistics.
6. After the game, press **Complete game / Record minutes**. This records planned minutes; if reality differed, correct the actual attendance, kickoff roles and minutes under **Season Tracker → Edit actual results**. Use decimal minutes in that editor: 10:30 = 10.5. A repeated confirmation replaces the same record rather than adding another game.
7. **Saved Games** opens drafts/current plans or the separate **Recorded plan** snapshot captured when recording. Regenerating does not silently replace recorded results or their snapshot. Corrected results are used for stats; the snapshot remains the coaching plan, not a reconstruction of unscheduled on-field changes.

New games always start with **empty attendance**. Each game saves independently and automatically. Attendance, keeper choices, date, starter locks or roster changes mark an old plan outdated; regenerate it before printing or recording. Completed history is preserved when a roster player is removed (archived).

## Scheduling rules and fairness

- Exactly seven distinct available players each interval: 1 GK, 3 D, 1 M, 2 F. Field eligibility is enforced. The engine rejects contradictory locks or insufficient eligible positions rather than inventing a lineup.
- Countdown clock 42:00 → 0:00; halftime at 21:00. Two different willing selected keepers each play exactly 21:00 in goal. With seven present, both stay on the pitch all game; the app warns that resting the incoming goalkeeper is impossible.
- With a bench, the second-half keeper must be benched immediately before halftime. This is a hard constraint, not a soft preference. Lineup changes always preserve seven players.
- Goalkeeper selection prefers available primary volunteers Emerson and Maddie, followed by Izzy, Mak and other volunteers. Automatic order uses a seeded random draw weighted toward fewer prior first-half GK starts. For **November 7, 2026 only**, automatic selection puts Maddie first and Izzy second when available and willing; manual selections take precedence.
- Non-goalkeeper minutes are made **as close to even as possible** while keeping substitution events limited. Flexible rosters of 7–15 players use compact, name-independent rotations and achieve equality where compatible with the keeper field shifts. With configured positions or starter locks, the native JavaScript scheduler generates a valid approximate rotation when one is feasible rather than rejecting it solely because exact equality is impossible. Substitution clocks may include seconds, e.g. 33:36 or 25:12. Seven-player games change only at halftime.
- Every new plan uses **1 GK, 3 defenders, 1 midfielder and 2 forwards**. Both selected goalkeepers also receive **equal, meaningful field time** wherever their configured field positions permit: at least **3 minutes each** where feasible, with **14 minutes each** as the shared reward target. This may add a substitution event compared with a plan that leaves each keeper on the bench for the entire opposite half. Keeper field time is prioritized alongside game validity; exact non-goalkeeper equality remains a preference, so the app generates as close to even as practical and shows any difference.
- The two keepers share the same field-time reward when their eligibility allows, so equal 21-minute goalkeeping halves also give them equal total playing time. A thirteen-player flexible roster can give both keepers **31:30 total each (21:00 in goal + 10:30 on the field)** and all eleven non-goalkeepers **21:00 each**. A restriction that prevents equal keeper field time is explicitly labeled as an eligibility exception with each keeper’s actual field and total minutes; it never silently appears as an equal plan.
- After required, equal goalkeeper field time, the scheduler balances non-goalkeeper minutes, limits substitution events, avoids unnecessary individual swaps and preserves positions. The ten-player target remains **35:00 each keeper and 28:00 each other player**. Twelve-player plans now include keeper field time, so older examples with 25:12 for every non-goalkeeper and no keeper field minutes are not the current target. Position restrictions may require different totals; the flyer shows the actual minimum, maximum and gap.
- Kickoff starter scoring favors a lower starts/actual-attendance ratio, with seeded randomness among comparable players and a smaller position-history term. First-half GK history is tracked separately from second-half field starts. Generating is isolated from recording.
- Standard compact rotations are deterministic and independently validated. Custom restrictions use native JavaScript matching and a bounded rotation search, with no WebAssembly download or solver initialization required. This is a practical search, not a proof of a global minimum under every custom restriction. Exact equality is a preference rather than a generation requirement. A sole eligible midfielder, for example, may need more minutes than everyone else; the resulting difference is shown clearly. Fewer than seven attendees, missing willing goalkeepers, and genuinely impossible formation or starter constraints still produce a clear error rather than an invalid lineup. Goalkeeper choices and player availability remain hard constraints.

The seed and all structured intervals are saved, along with version, timestamp and player-name snapshots. The same state and seed reproduce the same intervals; regeneration creates a fresh seed. A recorded plan is preserved separately from later draft variations.

## Flyer, print, download and share

Flyers are rendered from the actual structured plan. The same schedule data supplies the formation, transition OUT/IN lists, keeper moves, each interval, bench and totals. Lilly Minton and Lily Dorsuleski remain distinguishable by full name.

- **Print / PDF:** use browser printing. On iPhone, expand the print preview and use Share to save the PDF. Letter paper is configured. Typical rosters fit on one page; rosters over twelve use a two-page print layout rather than forcing tiny type. Disable the browser’s own print headers/footers if shown.
- **PNG:** downloads a high-resolution image of the current rendered flyer. On iPhone, find it in Files/Downloads. Fonts fall back to system fonts if external font loading is unavailable.
- **Download text:** always-available readable coaching plan.
- **Share:** uses the native share sheet when supported and copies the plan to the clipboard otherwise. Browser permissions and cancellation may affect sharing.

Flyers include the draft ID, version and seed. Outdated plans cannot be downloaded or recorded through the controls; printed stale views have an explicit warning.

## Storage and backups

All roster data, attendance, game drafts, recorded results and preferences are stored under `touchline-season-v1` in **this browser’s localStorage**. **Storage does not sync automatically between devices.** Private browsing, clearing website data, changing browsers or changing the site origin can lose/separate records. The app reports storage failures and offers a recovery export if existing data cannot be read.

Use **Roster & Goalkeepers → Export Backup** regularly. **Import Backup** validates and then replaces the device’s entire season after confirmation. Export before importing. A sidebar export is also available. JSON backups include name/attendance data; store and share them deliberately. Season data is never written to the public GitHub repository or sent to a backend.

**Reset season** clears committed results and recorded snapshots after confirmation, retaining roster and drafts. Removing a game deletes its results after confirmation; statistics are always recalculated from existing records, preventing double counting.

## Local development

Requires Node.js 22+ and npm.

```sh
npm ci
npm run dev
# http://localhost:5173/indoor-/
npm test
npm run build
```

The production output is `dist/`. Deployment needs no environment variables or secrets beyond GitHub Actions’ standard Pages/OIDC permissions. The scheduler runs in a Web Worker so the phone interface remains responsive.

## Verification

`npm test` covers every attendance count 7–15 with multiple seeds, unique available on-field players, formation shape, halftime keeper coverage, incoming-GK rest, full 42-minute timeline, 294-minute totals, the November exception, future randomness, volunteer override safeguards, starter locks, eligibility, deterministic replay, saved reloads, stale attendance edits, draft/stat isolation, idempotent recording and flyer schedule/transition consistency.

`tests/smoke.mjs` exercises a real Chromium phone viewport: initial attendance → generate → PNG download → kickoff → completion → reload → season table → empty future draft → saved flyer → print PDF. Run with a local dev server and Chromium installed (`CHROMIUM_PATH` can override its executable). Optional screenshot/output directory is `ARTIFACT_DIR` (defaults to `/tmp/touchline-artifacts`).

```sh
node tests/smoke.mjs
```

## Main files

- `src/engine.ts`: typed game model, seeded optimizer, independent validator, minutes, transitions, recording and computed statistics.
- `src/worker.ts`: reusable background schedule generation.
- `src/rotations.ts`: compact, name-independent rotations for 7–15 attending, including field shifts for both goalkeepers.
- `src/optimizer.ts`: native JavaScript rotation matching and minute balancing for custom positions and starter locks. No roster data leaves the browser.
- `src/main.tsx`: mobile planner, saved games, roster, season dashboard and actual-results editor.
- `src/Flyer.tsx`: programmatic coaching flyer and text export.
- `src/storage.ts`: persisted-state loading and backup validation.
- `src/style.css`: responsive blue/white design and letter print layout.
- `src/engine.test.tsx`, `tests/smoke.mjs`: engine and real-browser checks.
- `.github/workflows/pages.yml`: test/build/deploy pipeline.

Game duration correction: new plans use 42 minutes (21-minute halves). Existing 45-minute drafts are marked outdated and must be regenerated. Recorded results and historical flyers retain their original duration and minutes; old JSON backups remain compatible. The ten-player target is now 35:00 per goalkeeper (21:00 goal + 14:00 field) and 28:00 for each other player, totaling 294 player-minutes.

Near-even generation update: existing drafts from earlier scheduling rules are marked outdated. Regenerate them; committed results and recorded-plan snapshots remain intact. Generation no longer requires perfect equality when configured positions or starter locks make that impractical. The flyer highlights exact equality when achieved, or the actual non-goalkeeper minute range and gap when it is not, together with the number of substitution events. `node tests/fairness.mjs` verifies the flexible twelve-player screenshot case and custom-position generation in the browser.

Deployment protection: the workflow attempts to select GitHub Actions as the Pages publishing source. It also waits for any active automatic branch-based Pages publishing jobs to finish before uploading the compiled site, preventing an older raw-source build from overwriting the app. This uses the standard Actions read and Pages write permissions.

Formation and keeper-field-time update: new plans use 3 defenders, 1 midfielder and 2 forwards ahead of the goalkeeper. Plans and recorded results store their formation; older records with no formation field retain the original 2 defenders, 1 midfielder and 3 forwards when displayed or corrected. Regenerate older drafts for the new formation and keeper field shifts. Historical flyers and committed results remain unchanged.

Equal-keeper-field-time update: new plans match the two keepers’ field minutes when eligibility permits, rather than giving one a longer reward shift. The flyer and text export show the shared total/field/goal minutes when equal, or an explicit eligibility exception with the actual totals when not. Older saved snapshots keep their original minutes and are labeled historical if their keeper totals differ. Regenerate drafts to apply the correction.
