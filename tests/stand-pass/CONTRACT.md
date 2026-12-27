# Contract: the screen-to-case map and the Android FIFO queue (test-speed-2411)

One contract for both lanes (CTO V2). Drafted by nativedev 26.11, confirmed by the Teamlead (letter 7001, relayed by
nativelead 2957) with four edits, folded in below: (1) the queue is synced, one file per writer box, and `screen-cases`
joins the ops-repo ALLOW_DIRS; (2) the runner lock is local; (3) a pass is keyed on the head; (4) the stale ceiling.

## 1. The map: `tests/stand-pass/screen-cases.json` (owner nativelead; edited by the PR that changes a screen)

```json
{
  "version": 1,
  "contract": "tests/stand-pass/CONTRACT.md",
  "cases": [{ "id": "p77-web", "spec": "ntwalk-p77.spec.ts", "title": "p77 web", "platforms": ["web"], "walks": "..." }],
  "screens": { "src/app/components/orders/OrderDetails.tsx": ["p77-web", "p77v-video"] },
  "noCase": { "screens": ["src/app/components/..."], "routes": ["/", "analytics", "..."] },
  "floor": { "screens": 218, "routes": 71 }
}
```

- The universe is the TZ's two commands. Screens are the tracked `.tsx` files under `src/app/components`, without
  `/ui/` and without tests (230 on staging 26.11). Routes are every `path:` of `src/app/routes.tsx` (82). A repeated
  path is keyed `#2`, `#3`.
- A case is one Playwright test: `spec` is a file of this folder, and the spec holds `test('<title>`. `platforms` is
  a subset of web, android and ios.
- `screens` names the cases of a screen FILE. A route takes the cases of the screen file it opens. That link is read
  from `routes.tsx` by `scripts/lib/screenCases.mjs` and never written here, so it has one source.
- The map is total. Each screen and each route is mapped or stands in `noCase`. Neither = red. A redirect or a layout
  route opens no file of its own, so it stands in `noCase.routes`.
- `noCase` only shrinks: over `floor` = red. Under it = red until `node scripts/check-screen-map.mjs --lower`.
- The cases of a change are the cases of every mapped screen file it touches: `node scripts/check-screen-map.mjs
  --cases <files...>`. The web part of check:screen-cases runs the `web` ones, the Android part the `android` ones.
- The lock: `npm run check:screen-map` in verify-pr. The tests: `scripts/screenCases.test.mjs`.

## 2. The FIFO queue: `<ops>/screen-cases/queue-<box>.jsonl` (synced by ops-sync; one file per writer box)

Each row is one JSON line, appended only. The state of a PR is its row with the newest `ts` across all
`queue-*.jsonl`. A box writes only its own file, so two boxes never write one file.

| field | who writes | meaning |
|-------|-----------|---------|
| `pr`, `head`, `base` | verify-pr | the PR number, the head sha, the base sha (recorded only) |
| `cases` | verify-pr | the `android` case ids of the change, from the map |
| `measure` | `enqueue` | on a measuring row only: the screen files it was queued for (`node scripts/screen-cases-android.mjs enqueue --screen <file>`, the PR at its pushed head, as if its change touched them) |
| `state` | verify-pr writes `queued`; the runner writes `running`, `pass`, `fail`, `yielded`, `red` | |
| `reason` | runner | for `red`: `no-sdk`, `bridge-missing` (the shell head lacks a bridge, to nativelead), `server-not-on-staging` (CTO V5), `no-map` (the head has no `screen-cases.json`: older than #4671, rebase on staging; checked before any build, never retried), `stale-lock`, `runner-dead`, `device-lost` (the emulator went away under a walk: the walks not run yet are `NOT RUN`, the detail names adb, the emulator exit and `emulator.log`) |
| `detail` | runner | for `red` the named cause; for a `yielded` at the boot, the memory floor line |
| `result` | runner | `{ <caseId>: { verdict: "PASS" \| "FAIL", minutes } }` plus `apkMinutes`; a case repeated after the device cut it carries `again: "relaunch"` (optional: it changes no verdict and no count of walks), its `minutes` hold both tries |
| `log` | runner | the path of the run log (the APK build and each case) |
| `jobSeconds`, `walks` | runner | on `pass`, `fail`, `yielded`: wall seconds from the job's start (npm ci, build, boot, walks) and the cases that ran (CTO V4) |
| `ramMB`, `freeMbBefore`, `freeMbAtPeak` | runner | with `jobSeconds` (16.12, cpo 8168): the peak working set of the emulator tree (emulator.exe and its qemu, sampled every 10 s while it lives, and once after the last walk), the free RAM the tick read before it started, and the free RAM at the sample of the peak. `node scripts/screen-cases-android.mjs measures` lists every measured run over every box file, then the median minutes per PR (the pass and fail runs with a walk) and the median ramMB |
| `ts`, `by` | both | the ISO time and the writer (`verify-pr@<box>`, `runner@<box>`) |

- **Pass key:** `pass` counts for the `head` it names. `base` is recorded, not compared.
- **Lock (local, never synced):** `<gate-logs>/screen-cases-runner.lock` `{ pid, box, pr, startedAt }`. It is taken by
  an exclusive create, and a busy name is read through `scripts/lib/exclusiveCreate.mjs` `heldByAnother`. A lock
  older than the stale ceiling = `red` / `stale-lock`: the PR stays unmerged and is named.
- **Stale ceiling:** 70 min = 2× the measured job (Teamlead 7001 rule 4), rounded up. Measured 27.11 (tester 2047, ONE
  run, not a median, on #4680 e6f3add3c, 50 walks): boot 279 s + walks 1491 s = 1770 s + npm ci 92 s + build 188 s = 2050 s,
  2× = 69 min. Before: 30 min at 8 walks (897 s, 26.11), 45 min at 21 walks (1341 s, tester 2040), 55 min at 29 walks
  (1577 s, tester 2043). Every run now writes its own `jobSeconds` and `walks`: re-set the ceiling from `measures` when the walk count grows.
- **Case not exercised** (nativelead 2979). Measured 27.11 (tester 2043): four walks pass on the pair stand without the
  part of the case they are for, because the stand gives them nothing to walk. Each says so in a NOTE «case not exercised:
  <part>» and in `notExercised` of its evidence file (`Walk.skipped`), so such a green is read as «screen checked, part
  not»:
  - `ord-contract-compose`: phone and position already set, nothing is asked (needs a client with no phone);
  - `ord-stagechk`: the stage under test has 0 checks (needs a stage with checks in the pair catalog);
  - `ord-media`: the order has no photo at its point of WALK_ORDER (needs 1 photo before it);
  - `ord-docs`: the list loads empty (needs a document of the order before it).
  The part 10 walks (nativelead 348) name theirs the same way:
  - `set-svc-list`: menu «Из другой студии» (needs a pair owner with a second studio);
  - `set-bay-list`: «Выше»/«Ниже» (needs two bays in the pair studio);
  - `set-cat-new`: a link added to the chain (needs a walk step on the chain editor; the chain comes pre-filled);
  - `set-bay-new`: the bay as a calendar column (needs a walk step on the calendar).
  The part 11 walks (nativelead 356, 357) name theirs the same way:
  - `set-cls`: a deleted class gone from the service form list (needs a walk step on the service form class prices);
  - `set-upl`: the holder row «Неизвестно кто» and «Позвать» (native shell only: the web holds no device files).
  The part 12 walks (nativelead 2996, 2997), each part with what it needs:
  - `sh-onb-ent`, `sh-onb-stp`: a studio still in setup (the fresh `onboarding` form, the follow-up slice of nativelead 2997);
  - `sh-ntf-go`: a switch to a valid other point; `sh-set-stu-pts`: create a point, empty name, «Перейти», the limit (an
    owner of 2 points from the fresh 2-point form; a point made on the pair cannot be removed in the UI);
  - `sh-auth-inv`: used, expired, archived and a valid token (STAND_PASS_INVITE issued by the lead; a valid one is never
    accepted); `sh-auth-inv-in`: wrong password and offline (a valid token);
  - `sh-auth-rec`: the mail link, the 7/8 rule, success and offline save (a real reset changes a pair login);
  - `sh-doc-anx`: after print, the photo, offline photo (a printed act on an order the walk may photograph);
    `sh-doc-ref`: a signed contract and a studio cancel (a contract signed on an order the walk may cancel);
  - `sh-set-acc`: the owner password (never by a walk); `sh-set-stu`: save offline; `sh-set-stu-hours`: the time zone and
    the calendar grid; `sh-set-app`: a huge logo, a studio that has a logo, notification and camera permissions (OS or
    browser dialogs); `sh-ntf-lst`: pressing «Включить» (a granted permission leaves a push subscription on the server);
    `sh-onb-all`: «пропущен» (a skipped step).
  The walk of the new order screens (orders-views-1312) names its own the same way:
  - `ord-list` (its new screens): the lit place of an allowed stage (the shared order stands at its undone inspection, no other stage is open to it;
    `BoardScreen.test.tsx` holds it); an entry of the calendar, when the studio has none in this week; the time of the
    studio in another zone (`CalendarScreen.test.tsx` holds it).
    The key is put into the GET /settings answer inside the walk until the server names it: then drop `ordersViewsKeyOn`.
  A pair precondition that gives the part its state removes the line here and the NOTE stops on its own.
- **The device settles before the first case, and a walk the device cut is walked again**
  (android-walk-after-boot-settles-2312). Measured on the guest logs of the 7 kept runs of 16.12-23.12: after a cold boot
  Android changes its resource paths by itself (event `configuration_changed: -2147483648`, the flag 80000000, which no
  manifest can declare). The first change comes 11 to 15 s after `boot_progress_enable_screen`, before the app; in 5 of 7
  runs a second one came 1.6, 2.7, 5.7, 8 and 13 s after `wm_on_create_called ... MainActivity`. Android then restarts
  MainActivity (`wm_relaunch_resume_activity: [...MainActivity,80000000]`), its WebView is destroyed and every page handle
  of the walk is dead. Two of the five walks fell of it (#5110, #5211: «Target page, context or browser has been closed»)
  and were told as a FAIL of a PR with no fault; the two runs without a second change passed. So:
  - **The wait.** After «app process» the step «the device settles» reads `adb logcat -d -b events` every 2 s. It ends 3 s
    after a relaunch of our MainActivity by that flag, or 30 s after the app was created when none was seen, then asks the
    app process again. Its line in run.log says which of the two it was and how long it took. It never fails a run: a log
    that cannot be read, or that names no creation of the app, means the full 30 s, and the line says so. A release want
    ends it (`yielded`).
  - **The repeat.** A failed case with such a relaunch between its start and its end was cut by the device: it is walked
    once more on the same device and the second word counts. The first try stays in run.log (`TRY 1 CUT`, then `try 2`), its
    evidence in `<run>/<case>`, the second's in `<run>/<case>-again`. Cut again = the red `could-not-check` with the
    reason, never `fail` (`--requeue` queues the head again). A failed case with no such relaunch is FAIL at once; a
    relaunch by another flag or of another app does not count.
- **Release want:** while one is written, the runner yields at once (`yielded`) and re-queues the PR at the head.
- **Never enqueued:** marked release-fix PRs (TZ answers r3 item 6) and a train verify (r2 item 5).
- **A box without the SDK:** prints `COULD-NOT-CHECK android`, enqueues nothing, and the PR stays unmerged (CTO V3).
- **Green:** verify-pr reads the PR's newest row. Green only when it is `pass` for this `head`; anything else is not green.
- **A change with no android case** is decided first: `no-cases`, exit 0, before verify-pr asks gh for the PR, compares
  the local HEAD with the PR head, reads the queue or looks for the SDK. So the switch ON never reddens a branch that has
  no PR yet, an unpushed commit, or a box without the SDK, unless the change touches an android-mapped screen.
- **The memory floor** (16.12, cpo 8168): before npm ci, the build and the boot, and again right before the boot, the
  runner reads free RAM (`os.freemem()`). Under the AVD's `hw.ramSize` (its `config.ini`) + 1536 MB, or either figure
  unread, the tick yields with the line `memory floor: <free> MB < <need> MB (...)`: before the start the row stays
  `queued`, at the boot it is `yielded` (first on the next pass); never red. izzi-dev-36 is `hw.ramSize=3G`: need 4608 MB.
- **Two owners of one AVD** (04.12 measure finding C): the runner boots its AVD with `-read-only` on its own port 5580,
  so an emulator the developer run launcher started on the same AVD (izzi-dev-36, port 5584) never makes it refuse.
- **Inside a developer run** (finding A): the runner passes `box-ok --self <task>` (the task of `IZZI_DEV_RUN`), and
  box-ok skips that run's lock only when its pid is in the asker's ancestor chain; any other run still holds the box.
- **The switch: OFF since 26.12** (no-laptop-build-2612: no walk on a laptop; the cloud set of a build plays the cases).
  It was ON from 16.12 (decided 27.11, cpo 8168). Why: a screen change reached the Android app with no walk on an Android device, because the part built in
  November stood OFF; it is walked now on a local headless emulator the runner starts only for the walk and stops after,
  no GitHub minutes. The first measured row it went on with: the measuring row of #4873 at 78b2673e3 (16.12, L1, `node scripts/screen-cases-android.mjs measures`): 278 s
  (4.6 min) for 3 walks, npm ci skipped by its stamp, APK 1.81 min (bundle 1.37, Gradle 0.34), boot 1.2 min, walks 0.67 and
  0.66 min; ramMB 4274 (the emulator tree's peak); free RAM 9668 MB before, 4148 MB at the peak. The run before it (6443792f3,
  npm ci 1.23 + 1.13 min, Gradle cold 2.79 min) took 312 s at ramMB 3701, so a first run on a box costs ~1.5 min more.
  `p77v-video` failed both times on its own precondition («no shared order in p77-state.json; run «p77 a» first»): the
  case needed the `p77 a` walk before it, which no map case runs. Since 16.12 (lead round 2, Q1 «A») it makes and
  removes an order of its own. **The first all-PASS row** (the 3-case row of #4873 at 8a137a21f, 16.12 20:13-20:16Z,
  `measures`): 192 s (3.2 min) for 3 walks, all PASS: p77s-seat2-apk 0.39 min, p77v-video 1.44 min (its own order made,
  the video recorded, the order removed), sh-auth-sel 0.25 min; APK 0.47 min (warm trees, bundle 0.36, Gradle 0.06),
  boot 0.44 min; ramMB 4703; free RAM 17187 MB before, 12465 MB at the peak. Over the 5 measured rows of #4873: median
  4.1 min per PR (4 finished runs), median ramMB 4591. Two rows before it (92926348f, 95109d24e) lost the emulator under
  p77v (adb «device not found», then «device offline» with the emulator still running, emulator.log silent); the second is
  the red `device-lost`, not a FAIL. The cause is not found: the run that kept the guest log (`logcat.txt`) passed.

## 3. The code (part 3)

- `scripts/screen-cases-android.mjs`: `verify` (the verify-pr step `npm run check:screen-cases-android`; `--requeue`
  queues a failed head again), `tick [--log <file>]` (one runner pass), `status`, `measures`, `enqueue --screen <file>`
  (a measuring row), `task [--apply]` (the headless scheduled task «IZZI screen-cases runner», every 10 min: node runs
  directly under conhost --headless and the tick appends its own lines to `<gate-logs>/screen-cases-runner.log`; the
  first form, `cmd /c` with a `>>` redirect under conhost, ran with result 0 and wrote nothing, 16.12). The pure rules:
  `scripts/lib/screenCasesQueue.mjs`.
- The switch is `ANDROID_ON_IN_REPO` in the script (a PR flips it for every box at once), `false` since 26.12;
  `IZZI_SCREEN_CASES_ANDROID=0` forces it off for one run, `=1` on.
- A train verify is a run under `IZZI_GATE_SOLO_RERUN=1` (set by scripts/gate.mjs). The release mark is a body line
  `Release: <version>`. An SDK is the first of `ANDROID_HOME`, `ANDROID_SDK_ROOT`, `~/android-toolchain/sdk` that holds
  platforms, platform-tools, the emulator and a system image.
- verify-pr queues only the head of the PR it stands on: a local HEAD that is not the PR's head is COULD-NOT-CHECK
  (push first). `runner-dead`, `stale-lock` and `device-lost` are reds of the box: the same head is queued again on its next verify-pr.
- The run, in order, cheap checks first: `server-not-on-staging` (a file under `cloudflare/worker/src` (not tests),
  `migrations`, `pg` or `schema.sql` that the PR changed and that still differs from origin/staging); `bridge-missing`
  (a `registerPlugin('X')` of the PR's `src` with no `@CapacitorPlugin(name = "X")` in the shell head's `android` or
  `native/android`, or an npm Capacitor plugin the shell's package.json lacks); the memory floor and box-ok on the native lead's channel (both in the tick, before the job; the tick WAITS for the box,
  asking every 30 s for up to 60 min with its own ticket in the box line, IZZI_BOX_LINE_PID = a developer run's launcher
  pid or the tick's own: measured 16.12, a tick that asked once and exited lost its ticket with its pid and stood at the
  back of 8 waiters every 10 min);
  then the web tree at the PR head and the shell tree at origin/native (local, `<trees>/screen-cases/`), `npm ci` on a
  lockfile change, `vite build --mode native` with the shell's `.env.native`, the bundle copied into the shell,
  `cap sync android`, `gradlew :app:assembleDebug --offline`. The map is read at the head (`git show`) before any of it:
  none = `no-map`. The emulator is started by the runner (`emulator-5580`, AVD `IZZI_SCREEN_CASES_AVD`, default
  izzi-dev-36, `-read-only`, no window) after the memory floor holds again, and killed after. After the install the
  runner starts the app the walks attach to (`am start -W` of `PKG`/`ACTIVITY` in `tests/stand-pass/android.ts` at the
  head), waits for its process (a walk attaches to a running app) and then until the device has settled (section 2). Gradle runs by the wrapper's full quoted path (a
  Claude shell sets `NoDefaultCurrentDirectoryInExePath=1`). Each case is one
  `playwright test <spec> --grep <title>` with `ANDROID_SERIAL` set. The emulator's own output goes to `emulator.log` in
  the run folder and the guest's log (`adb logcat -b all`, from the boot to the kill) to `logcat.txt`; after a failed walk the runner asks `adb get-state`: a device that is gone ends the run as the red
  `device-lost` (16.12: the tick at 92926348f lost its device under a walk and the next walk failed on «device not
  found»), never as a FAIL of the PR and never with a walk against a dead device. After the kill the runner removes the
  `-read-only` overlays of its own boot (the `TMP*.tmp` and `TMP*.tmp.qcow2` names new in `<TEMP>/AndroidEmulator` since
  the spawn; measured 16.12: ~150 MB left behind by each run), never a name that was there before. A release want is read every 15 s: the step is
  killed (the runner's own child tree) and the PR is `yielded`.

## 4. The kit: one spec code, two targets (kit-android-target-2112, CPO ruling cpo 859 step 1)

- Every spec takes `app` from `tests/stand-pass/kit.ts`, never `page` or `openWebView()` by itself. Project `web`: `app`
  is the browser page of the config. Project `android`: `app` is the app WebView (`android.ts` openWebView: adb forward to
  `webview_devtools_remote_<pid>`, connectOverCDP), set as a fixture function in the project's `use` (`ANDROID_USE`), so
  the android project never launches a desktop browser. Name the project (`--project=android`): with none, both run, and
  the android one skips each walk with its reason on a box that has no device.
- The walk helpers ask `isNative(p)`: sign-in through the app's own form (`kit.ts` signIn: signInNative), no viewport or
  install bypass in the app (`webFrame`), a full load against the WebView origin (`appGoto`), the hardware back button
  by adb `KEYCODE_BACK` (`back`), a signed-out walk signs the held session out first (`shellWalk.ts` outWalk). The camera,
  microphone and notification permissions are granted by adb before a walk (`android.ts` grantAppPermissions).
- `targets` in each case of the map, `{ web, android }`: `run`; on android `native-only: <kind>: <why> (lacks: <step>)`
  for each kind the spec's code reaches (`NATIVE_ONLY` of `scripts/lib/screenCasesQueue.mjs`: file-pick, download,
  external-app, second-context); on web `android-only: <why>`. A native-only step throws `NativeOnlyStop` on the app
  WebView: the walk ends there with the NOTE «case not exercised: on android from <step> on» and `nativeOnly` in its
  evidence; the checks before it keep their verdicts. The lock: `scripts/screenCasesAndroid.test.mjs` (targetProblems).
- `platforms` stays what the queue walks for a change (section 2); `targets` is what the kit CAN run.
- `node scripts/screen-cases-android.mjs kit [--target android|web] [--serial s[,s]] [--shard i/N | --shards N]
  [--parallel k] [--list] [--dry]`: the specs of the target in WALK_ORDER, cut into N contiguous shards by spec file (N up
  to one spec per shard; every spec in exactly one shard). Each shard: one playwright run on the target project, its own
  fresh studio (`scripts/stand-fill/pairs.mjs` ensurePair with a pair of its own, `stand-kit-<target>-<run>-s<i>` logins,
  account files in `<secrets>/stand-pass/kit-…`), its own adb port (`P58_PORT` 9223 + slot), evidence and test-results
  folder; it prints its seconds and how many of its specs started. Android runs one shard per serial at a time.
- A walk that needs state another walk makes names a reader of `standPass.ts` (`SHARED_READERS` of `sharedSeed.ts`:
  sharedOpenOrder, sharedSignedOrder, sharedClosedOrder, sharedClient, sharedSeatClient, sharedVisit) and gets it in any
  shard (kit-shard-p77-seed-2212): before a shard where a reader runs before `p77 a`, or that holds no `p77 a`, both runners
  (`screen-cases-android.mjs kit`, `screen-cases-ios.mjs`) call `sharedSeed.ts` seedShard. It makes the client, car,
  contractor and order `p77 a` makes (the first «Мойка» service, the contractor on its work stages for 1 500 ₽, the
  contract signed as p77 a signs it) through the stand API as the shard's own owner, no UI and no file pick, and writes
  the shard's `p77-state.json` in p77 a's shape (`client`, `contractor`, `oid`, `closedBy`) plus `p77-seed.json` (what it
  did). The order of a shard is the PATH order Playwright runs it in, never WALK_ORDER: with `p77 a` before every reader
  there is no seed; with a reader before it the shard is seeded and `p77 a` overwrites the state (cloud-walk-state-anchors-2512).
  A contract the app refuses to print fails the seed when a spec of the shard calls sharedSignedOrder or sharedClosedOrder;
  with no such spec it is named in the report. A shard whose only readers want the order closed (the handover act) gets it
  run to handover; with walks of both kinds a second order is closed (`closedOid`). sharedVisit: one planned visit of the
  client, tomorrow at 12:00 of the studio (`visit`). sharedSeatClient: seat 2 is put on a stage of the order that is not the contractor's, and its
  own pull must hold the client. A walk prints each read as
  `KIT SHARED <walk> <field>=<value> (seed|p77 a)`; the runner logs them after the shard. The dry run seeds a placeholder
  order id, never the stand. A seed that throws (stand down, no owner file) leaves only its shard
  `COULD-NOT-CHECK «seed: <reason>»`, its specs not run; the other shards run, the summary names it, the kit exits 3
  (1 stays FAIL). The lock: `scripts/screenCasesAndroid.test.mjs` (the seed reads every field the walks read).
- An anchor is a word or a role of the screen, held by a test on the real screen (`clientAnchors.ts`, `settingsAnchors.ts`),
  never a class of colour; the lock reads every code file of the folder, ios/ and release/ too. A state the screen draws by a fill alone
  (an item of the stage checklist) is read from the computed look (`release/itemState.ts`). A press that follows a fill goes after `leaveField` (kit.ts: on the phone the keyboard goes
  first), and a helper that presses says a press that did not land (`press`, `missed` of ordersWalk.ts) and answers false. A
  failed check ends the walk with what it saw: the path and the short text, up to 200 characters.
- The app process on android: `appUp` (appStart.ts) looks for the process and its WebView socket before every walk attaches and
  starts the app when there is none (no walk of the run saw it yet, or the walk itself stopped or cleared it: `ownStop` on the
  `adb` of a walk). A process a walk of the run saw and that is missing LATER = a FAIL of the walk that finds it (`deathOfApp` of
  android.ts, the release copies call the same), with the system lines of the device log on why it ended, then the app is
  started again for the walks after it. The app up again by itself under ANOTHER pid is the same FAIL: its process of the last
  walk died. A walk that asks for the WebView in a `try` passes the error to `notDeath` first, so a loop does not swallow it.
- The dry run: `P58_CDP_URL` (a throwaway Chrome with --remote-debugging-port) and `P58_DRY_URL` (the page it opens), `kit
  --dry`: placeholder account files, no studio, never the stand. Green when every spec printed `KIT START <spec> android`.
