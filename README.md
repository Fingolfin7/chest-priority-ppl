# Rolling Strength

A phone-first strength training log with a library of reusable programs. The sequence advances when a workout is finished instead of resetting every Monday, so missed days never create makeup work.

<p align="center">
  <img src="docs/screenshots/train.png" width="31%" alt="Legs is next, with back squat photos, rest guidance and targets">
  <img src="docs/screenshots/sets.gif" width="31%" alt="Logging three squat sets updates the totals to 25 reps and 1,485 kg, up from 1,420 kg last session, then saving opens the deadlift">
  <img src="docs/screenshots/plan.png" width="31%" alt="Chest-priority program with Push, Pull and Legs in rotation">
</p>

## Logging sets

In Train, start your workout and enter each set's load and reps. Blank loads with reps count as bodyweight. **Fill remaining targets** fills untouched rows with explicit targets and leaves weight adjustments to you. Add extra sets as needed. Tallies and totals update as you type. Volume uses numeric loads as entered, including per-dumbbell weights, and excludes bodyweight. **Save exercise** confirms the current entries and opens the next exercise. The bar at the top keeps the clock and **Finish workout** in reach. Finishing includes every set you entered, saved or not, and adds the workout to history.

## Features

- Persistent next-workout sequence with start, elapsed-time, and finish controls
- Free sessions with exercises chosen as you go, shared progression targets, and no change to the queued programme workout
- Separate Train, Food, Progress, Sessions, and Plan destinations, with focused workout tabs inside Train
- A one-tap food log: meals, snacks, shakes and a supplement checklist, compared with weekly weight change
- Gym-readable exercise rows with work sets, optional warm-ups, rest, cues, and click-to-enlarge public-domain photos
- Crash-safe workout drafts and completed sessions with optional peer-to-peer browser sync
- Previous-session context, per-set target placeholders, and double-progression suggestions
- Edit or delete past sessions (times, bodyweight, notes, exercises, and sets) from Sessions
- A post-workout summary with sets, volume and any lift-goal steps or goals reached
- Optional bodyweight and session notes
- Responsive bodyweight, recorded-volume, and working-weight plots with readable axes, selectable points, previous/next reading controls, and accessible data tables
- A weight or volume chart per lift, every lift's trend and best set, session frequency, and lift goals such as bench 100 kg × 5
- Automatic Autumn sync when a workout is saved, with a clear synced/failed status and Try again
- Workout-history export and restore in structured JSON or spreadsheet-ready CSV, including workout timing, bodyweight, and notes
- Light and dark themes with a remembered toggle
- Installable PWA with offline workout access
- Warm-up, progression, rest, and safety guidance
- Responsive static build for GitHub Pages

## Food log

**Food** is deliberately low effort. Tap + for each meal, snack or shake and tick off supplements. The rule of thumb: **on a plate or in a bowl = meal; eaten from your hand = snack.** Consistency matters more than precision. Use the arrows or the last-7-days strip to fill in a day you forgot. There are no calories, food search or streaks.

A day counts as logged once anything is tapped, and averages use logged days only, so skipping the app never reads as eating nothing. **Food and weight** compares rolling seven-day weeks: average meals, snacks and shakes beside the change in average weight from the week before (within ±0.2 kg is steady). A week is compared only when it has at least 4 logged days and 3 weigh-ins, plus 3 weigh-ins in the week before. Once two comparable weeks share a trend, it shows what a typical day looked like in weeks you gained, held steady or lost.

Food records sync between paired devices and are included in complete backups. Each day is one record; the latest saved edit wins.

## Lift goals

**Progress → Lifts** holds up to three active lift goals, each a weight and rep target such as bench 100 kg × 5, with optional steps at lighter weights and the same reps. A step or goal counts as reached only when a logged set matches or beats both numbers; estimates never award one. Reached steps are starred on the weight chart, a dashed line marks the next one, and the workout summary shows a banner when a session reaches a step or goal.

Between those, progress uses an estimated max (Epley, from sets of up to 12 reps or the goal's reps if higher) so sets at other rep counts still count. The bar runs from your estimate when the goal was set to the goal. "Now" is the best estimate in the four weeks up to your latest session for that lift. Timing appears only with at least four sessions over three weeks of rising estimates in the last eight weeks, as a widened month range. Goals sync between paired devices and are included in complete backups; the latest save or deletion wins.

## Body progress, photos, and programs

The Progress overview connects your goal, weight trend, measurements, photos and training program. **Log weigh-in** records your weight without starting a workout. The chart draws your seven-day average with each day faint behind it; drag along it to read any day. Each local calendar day contributes one reading; an independent entry takes precedence over workout bodyweight. Seven-day averages count only recorded days.

Set a goal weight and optionally select suggested intermediate milestones. A milestone is marked **Hit** on its first reading and **Held** once your average gets there. Held means a trailing seven-day average at or above the target with at least three recorded days. Gaps are allowed; missing readings are never invented.

The Body overview prompts a photo check-in two weeks after your latest photos, and again when the trend sustains a weight milestone unless a photo already falls in that week. Skip clears a prompt and restarts the schedule. Choose every 1 to 4 weeks, or off, in Photos; the setting stays in this browser like the photos.

Short-term outlooks extend recent bodyweight, top working weight and tape trends over 2, 3 or 4 weeks. They use median pairwise slopes and a widening residual-based scenario range, not a calibrated probability or a target. Weight needs 6 recorded days spanning 14 days; lifts need 4 sessions spanning 14 days; tape needs 4 recorded days spanning 21 days. Old, insufficient or implausibly changing data show an explanation instead of an estimate. Working-weight outlooks preserve the entered load convention, show reps for context, and do not estimate maximum strength.

Progress photos are compressed and kept in the dedicated `rolling-ppl-progress-photos` IndexedDB database. Captures inside the app are not written to the phone gallery. Imported originals remain wherever selected. Camera capture requires HTTPS or localhost and permission. In **Photos → Guided camera check-in**, turn on **Ghost** to line up with a saved photo of the same view. Pick a reference on or before the check-in date, adjust opacity, flip the reference if needed and choose a 3 or 10 second timer. Only the live camera image is saved. The app does not estimate measurements or body fat from photos. Browser storage is private to this site/browser profile, not an encrypted vault; clearing site data or losing the device can lose the local copy.

**Progress → Photos → Storage and backups → Cloud backup** offers optional private cloud backup. Sign in once and enable backup; new photos save locally first and upload automatically while the app is open and online. Each photo shows **Backed up** or **Backup pending**. Existing device photos need one explicit **Back up existing photos** action. Enable photo backup on each device with the same account. Missing photos download automatically on sign-in, app startup, foreground resume and reconnect. Photos removed on this device stay off it until you choose **Recover photos** or clear browser data. Removing a device copy keeps its cloud backup unless you explicitly select cloud deletion. Pausing or signing out keeps local copies. An upload still pending cannot be recovered from the cloud.

Cloud photo and records backup use separate AWS S3, Cognito and serverless API resources. The public configuration contains no AWS credentials. See [deployment and recovery instructions](infra/photo-backup/README.md). Cloud backup defaults to 500 photos and 1 GiB per account and is metered by AWS usage; local exports remain useful as a separate copy.

When you open an outlook, the app saves a ready forecast at most once a week per metric. **Compare with forecast from** shows that fixed original forecast alongside recorded results and the latest projection. New readings never rewrite the original. Forecasts start when this feature is used; the app does not invent predictions for earlier dates. Saved forecasts live locally and are included in complete backups.

**Data → Backup** downloads workouts, active drafts, plans, food log, body records, goals, measurements, saved forecasts and optionally photos. Credentials and pairing keys are excluded. Keep the file outside this browser; the displayed timestamp means a download started, not that an external backup was verified. **Data → Restore** validates and merges complete backups or workout-history files, preserving unrelated records. Matching workout IDs use the backup copy; body records use their latest saved version. An existing active workout stays intact; restoring into an empty browser recovers the saved draft. **Data → Workout export** provides workout-only JSON/CSV transfers.

Independent weigh-ins, tape measurements, goals, workouts and training phases use device sync. Photos use explicit file backups or optional account-based cloud backup; they are not sent through device sync. Saved forecasts travel through complete backups. Body edits and deletions merge by record identity and saved timestamp. Update both paired browsers before exchanging this expanded data.

Complete backups have a 300 MiB limit; photo backups support up to 1,000 photos and 256 MiB per file. For larger collections, download a records backup and export photo batches by view/date from **Progress → Photos → Storage and backups**. Individual photos can be downloaded from their preview. A records backup cannot recover photos.

**Plan > My programs** lists one entry per program, including session totals, the last training date and the next workout. **Make current** resumes after the last logged workout in that program. Switching only changes the current selection and queue. Original untagged PPL sessions count toward Chest-priority PPL. Free sessions stay in Sessions and lift history, outside the rotation. Progress groups working sets by program and shows overall body changes from the first to last session, including breaks.

**New program** opens a blank builder or an editable template. The three-day full body, four-day Upper / Lower A/B and five-day Upper / Lower + PPL rotations join the original templates. Days describe the order, with no weekly reset. Name, reorder or duplicate workouts and tap a lift to change its sets, reps, priority or exercise. Choose **Save and use program** to switch now or **Save to library** for later. Editing a saved program keeps your current selection. **View workouts > Previous versions** keeps older prescriptions available, including earlier phases. Sessions and active workouts keep their original prescriptions. Complete backups and device sync keep the existing program and phase IDs.

Training and body tracking run in the offline-capable PWA without an account. Only optional cloud photo backup requires signing in. Install from Chrome on Android or Safari's Add to Home Screen on iPhone. Backups remain necessary even when persistent browser storage is granted.

## Cloud records backup

**Data → Backup → Cloud backup** keeps an automatic copy of workouts, active drafts, plans, the food log, body records, goals, measurements and saved forecasts in the same private account as photo backup. Photos are not included; they use photo backup. Turn it on per browser. It uploads about 30 seconds after a change (at most one upload every 30 seconds while logging), straight away when the app is hidden, and again when the app reopens or comes back online if anything is still waiting. Unchanged records are not re-sent, and a browser with no records never uploads.

Each browser uploads only its own copy, identified by a random ID kept in that browser. A cleared or half-synced browser therefore never replaces another browser's backup. The cloud keeps each browser's latest copy plus its last copy of every UTC day for 90 days. **Data → Restore → Restore from cloud** lists every browser's copy with its workout, food-day and weigh-in counts. Pick the latest or a daily copy, check it, then restore. Restoring merges like a downloaded complete backup and never deletes local records.

The copy is a gzip-compressed records-only complete backup (at most 4 MiB compressed; up to 20 browsers per account). Cloud records backup needs the backup stack from this commit or later; redeploy with `infra/photo-backup/deploy.sh`.

## Local development

Requires Node 22.18 or newer (unit tests import TypeScript directly). Browser regression scripts use isolated Chrome contexts. Run `scripts/test-body-progress.mjs` for logging, camera cleanup and backup/restore; `scripts/test-progress-outlooks.mjs` for synthetic outlooks and a custom programme. Set `PLAYWRIGHT_MODULE` to an installed Playwright module URL and `PROGRESS_TEST_URL` to the running server (these scripts default to port 4187; the dev server uses 4173). For a built preview, `PROGRESS_TEST_PRODUCTION=1` adds offline restoration checks to the body-progress script. Test artifacts stay under ignored `outputs/`.

`scripts/test-cloud-records-backup.mjs` checks records backup sign-in, upload throttling, upload on hide, the empty-browser guard and cloud restore with a mocked account. `scripts/test-cloud-photo-backup.mjs` exercises sign-in, upload retry, recovery, account isolation and deletion with mocked cloud services and synthetic photos. It never uses a personal browser profile or uploads real images. The backend's `test-live.mjs` verifies deployed AWS storage separately. Local development needs a matching callback/origin configuration to use live cloud sign-in; the checked-in config targets the published PWA.

`scripts/test-forecast-history.mjs` checks original/current/recorded curves, immutable backup merges, reload persistence, and saved forecasts with sparse or deleted current history at desktop and phone widths.

```bash
npm install
npm run dev
```

The dev server runs at `http://127.0.0.1:4173`, an origin already allowed by Autumn. Build the production site with `npm run build`; output is written to `dist/`.

## Free sessions

In **Train**, choose **Free session**, then **Add exercise**. Search the shared 966-exercise library by name, muscle or equipment, preview an exercise, and choose **Use this exercise**. Alternatives such as pulldowns and pull-ups are separate choices with their own histories. Programme exercises keep their set/rep prescriptions; other exercises start with editable logging defaults. Targets use the latest logged sets for that exact exercise name. Paired dumbbell lifts default to weight per dumbbell where specified. Saved prescriptions retain their existing conventions. For new holds and cardio intervals, log one rep per effort and put the duration in the session note.

**Plan → Choose from exercise library** uses the same catalogue and previews. Choosing a definition keeps that plan row's sets, reps, rest and priority. Type a custom name in a plan or use **Create** in the free-session search. Custom exercises become reusable after saving a plan or finishing a session, and travel with the existing backup/device-sync records.

The [Campus Square equipment guide](docs/form-factory-campus.md) maps stations to library searches and links to the club tour.

Exercise definitions are separate from prescriptions. The 876 imported records are supplemented by 94 exercises with original text cues in `src/data/supplementalExercises.ts` and [paired demonstrations](docs/exercise-media.md). Four equivalent pairs share one entry when browsing. Saved names still appear separately so each keeps its history. Equipment corrections and default load conventions live in `src/data/exerciseMetadata.ts`. Search synonyms live in `src/data/exerciseAliases.ts`. Search for "straight bar pressdown" to log a distinct straight-bar exercise. Earlier "Cable triceps pushdown" sets stay under that name. The Free Exercise DB snapshot is bundled for offline search; its images load only when a preview or exercise card is displayed. Downloaded library images are cached separately and retained across app upgrades. An unseen image needs internet; missing images do not block logging. The original programme's images remain bundled and available offline. Existing names, storage keys, plans, records and backup schemas are preserved; adopting the library does not rewrite history.

Upstream definitions and image URLs are pinned to a commit. To deliberately refresh the catalogue, run `node scripts/import-exercise-catalog.mjs <full-upstream-commit-sha>` and review the changes and identity mappings in `src/exerciseLibrary.ts`. Keep older exercise identities available if upstream ever removes a record. Source license: `src/data/FREE-EXERCISE-DB-LICENSE.md`.

Save exercises and finish as usual. The session appears in Sessions and updates the same lift history used by your main programme, while your queued programme workout stays next. Selections and entered sets recover after a reload and are included in device sync and backups. An exercise with entered sets cannot be removed until those sets are cleared.

## Edit past sessions

Open **Sessions**, tap a workout to see its sets, then choose **Edit session**. **Delete session** removes one logged by mistake; its sets leave lift history on every paired browser, and an Autumn record is not deleted. Correct the start/end time, bodyweight, note, loads, or reps; add missed exercises/sets or remove incorrect entries. **Save changes** updates the session and its progression history together. **Cancel editing** discards the draft. Existing session and set IDs are preserved, and the active workout and next-workout sequence stay intact. If the session changes on another device while the editor is open, reopen it before saving.

Edits sync to paired Rolling Strength browsers. For a workout linked to Autumn, use **Update in Autumn** on its session card. Compare the current start time, finish time, note, and bodyweight reading with the Rolling Strength values. Choose the changed fields to send and, if needed, edit the proposed note to carry over text written in Autumn. **Apply selected changes** updates the linked session. If the Autumn session changes during review, refresh the preview and choose the fields again.

## Autumn sync

Open **More → Autumn**, connect with an Autumn username/password or API token, and choose the current gym project. Select any optional subprojects, then press **Confirm project and sync**. Connecting or picking a project alone sends nothing. Confirm again after reconnecting, changing the destination, or upgrading from a version that guessed the project. The password is used only for sign-in and is never stored. The returned token stays in that browser and is excluded from Rolling Strength backups.

Once confirmed, each saved workout is sent automatically. The workout summary shows Sending, Synced, or the failure reason with **Try again**; the Autumn button shows a count of failed sessions. Sessions from the last three days that never reached Autumn (closed tab, offline) are retried when the app opens or comes back online. Workouts already assigned to another project wait until that project is confirmed. Autumn deduplicates by session ID, so retries never create duplicates.

If the gym project tracks a bodyweight number in Autumn (a metric in kg or lb, or named like "Bodyweight"), the bodyweight entered when finishing a workout is logged as that session's reading, converted to pounds when the metric uses them. Progress-tab weigh-ins from the last three days, including ones from paired browsers, are sent as project readings dated on their day; edits update them and deleting a weigh-in removes the reading it created. A reading already in Autumn for the same day and weight is linked instead of duplicated. The Autumn panel says whether the chosen project tracks bodyweight.

## Sync your phone and laptop

Open **Devices → Show my QR** on your laptop. On your phone, open **Devices → Scan QR code**, allow the camera, and point it at the laptop. The browsers link and start syncing automatically; no copied link or extra approval is needed. The code authorizes one browser, expires after five minutes, and can be cancelled or closed. The camera stops after a successful scan, when you close the scanner, or when the app moves into the background. **Use a pairing link instead** remains available when a camera is unavailable. After an update, refresh both browsers and show a fresh QR. The scanner uses a full-width square view, compact QR data, and native QR detection where available, with a pixel decoder fallback.

Keep the app open on both devices for the first sync. Approved browsers reconnect automatically when available; **Sync now** retries a connection. Each paired browser shows whether it is connected, whether it is up to date, and when its last sync was acknowledged. **Pause sync** stops networking while local logging continues.

Workout history, bodyweight, notes, entered sets, active workouts, exercise save checkpoints, and the next workout travel between browsers. The app keeps a complete local copy in each browser. There is no central workout database and no sync account. Autumn credentials and display preferences stay in their original browser. Devices cannot fetch updates while every browser holding those updates is closed or suspended; mobile browsers should be kept in the foreground during a transfer.

Stable workout and set identities prevent duplicate records when a transfer repeats. Automerge exchanges missing changes and combines edits to different fields. Independent edits to the same field remain available under **Changes to review** until you choose the correct value. Deletions are recorded so a stale browser cannot silently restore a deleted record. Independently logging the same real workout twice still creates two distinct records.

Every browser has a private ECDH key stored in IndexedDB. Pairing authenticates the exchanged public keys with a temporary secret; subsequent connections authenticate paired keys and encrypt transfers. PeerJS Cloud provides signaling, with STUN used to discover connection routes. The default configuration does not provide a TURN relay: restrictive firewalls or some mobile networks may prevent connection. Try the same Wi-Fi on both devices if they cannot connect. Connection setup services do not store workout history.

Use **Remove** beside a paired device to stop syncing with it. Removal records reach other connected paired browsers and propagate to offline browsers when they reconnect. Already received copies cannot be erased remotely. To rejoin, show a fresh code on one updated device and scan it on the other. The scan repairs stale pairings automatically, even if both devices were removed offline. Each new removal still blocks automatic reconnection. Pair each additional browser with at least one existing device; changes can pass through devices as they reconnect.

The sync store is kept locally in IndexedDB as a compacted document plus small incremental changes, alongside the original one-time migration snapshot. A synchronous recovery journal protects edits while database commits finish. A peer is acknowledged only after received changes are saved. Keep using **Data → Workout export** for independent backups; normal JSON/CSV exports contain workout data, not device private keys or the complete merge history. Use one Rolling Strength tab per browser profile while logging or syncing.

Validation: `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build`. The optional `node scripts/test-peer-sync.mjs` browser check uses Playwright with installed Chrome in isolated contexts and synthetic data. Install Playwright separately or set `PLAYWRIGHT_MODULE` to its module URL. Run the dev server first; `SYNC_TEST_URL` overrides its URL. Set `SYNC_TEST_PRODUCTION=1` when testing a production preview to also verify service-worker offline reload. Screenshots are saved under ignored `outputs/peer-sync/`. `node scripts/test-pairing-scanner.mjs` verifies QR decoding, automatic linking, and camera cleanup using synthetic camera frames in isolated browsers (no webcam access). Camera cases use `SCANNER_FRAME=720x1280` (default), `1080x1920`, or `1280x720`; `SCANNER_QR_TOP=1` checks an off-center code. QR frames are scaled down and slightly blurred to exercise phone-like input.

Development references: [Automerge](https://automerge.org/docs/reference/documents/conflicts/), [PeerJS](https://peerjs.com/client/getting-started), and [WebRTC security](https://www.rfc-editor.org/rfc/rfc8827.html).

The Progress tab plots up to 24 bodyweight readings. Volume is the sum of recorded numeric load × reps for each exercise session, while working weight is the heaviest completed set. Exercise selections are remembered per chart. Dumbbell values stay as entered (per dumbbell), and bodyweight/text loads are excluded from kilogram charts.

Both JSON and current CSV backups restore workout-level bodyweight and notes. Older lift-only Rolling PPL CSV files remain importable; they simply contain no workout metadata to restore.

Under **Data**, choose **Workout export** or **Restore**. Export with **Download**, **Share…** (the device share sheet: Drive, WhatsApp, email, AirDrop and other installed apps) or **Copy to clipboard**. Choose JSON for workout history including sync receipts, or CSV for spreadsheets. Use **Data → Backup** for the complete app including body records and photos.

**Share…** opens the device share sheet, where you pick the app; browsers cannot preselect a share target, and available apps depend on the device and file type. The button only appears where the browser can share files. No transfer option opens a provider website. When file sharing is unavailable, use Download or Copy to clipboard and attach or paste the backup in the app. Desktop browsers (and any device that has refused a JSON share once) receive JSON as `.json.txt` — Edge on Windows reports it can share `.json` but then refuses — which this app imports without renaming. Import from a cloud provider in the device file picker, a saved attachment, or pasted JSON/CSV. Imports merge by record ID and preserve unrelated history.

Workouts are timed and completed locally first. Autumn sync then posts one completed session with the original start/end timestamps and a stable UUID, so an interrupted retry cannot create a duplicate.

This project provides general workout organization and technique reminders, not medical care.

The original library uses [Free Exercise DB](https://github.com/yuhonas/free-exercise-db#license). Its maintainers caution that the data license does not establish rights to the photographs. The 94 supplemental exercises use 17 real-person video still pairs and 77 illustrated pairs. See [sources, licenses and modifications](docs/exercise-media.md).
