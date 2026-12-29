# release: the one release kit (kit-merge-1-4-2112)

The walks of the 1.4 release passes, in one place. CPO 874 part 2, decided 21.12. Staging only, from a laptop with
the emulator; never prod, never a stand reset. Run from the repo root.

| folder | what | from |
|---|---|---|
| `apk/` | the release APK pass, build 8 (documents states, write flow, narrow widths) | #5047 (merged) |
| `apk-full/` | the APK full set, build 8 (flows, new cases, phone, race, documents states, funnel) | #5050 (merged), on the kit since part 3 |
| `web/` | the web pass, build 8 (documents, write flow, state tables, narrow widths) | #5048 (merged) |
| `web-full/` | the web full set, build 8 (its narrow crawl folded into the width loop, part 3) | #5046 (merged) |

The site and the APK a pass walks are built on GitHub by `scripts/native/github-stand-build.mjs`; the whole order of commands for a
release build is in `docs/deployment.md`, «The site and the APK of a release build on GitHub».

## The shared parts

- `accounts.ts`: the ONE accounts resolver. An account is asked for by NAME only (`account('ntowner2')`,
  `freshAccount(id)`, `studioAccount(dir, 'stress')`); the values stay in `STAND_PASS_SECRETS` (the pair folder), its
  `../fresh/<id>/` and the seeded studio folder. No value and no laptop path lives in the kit.
- `shard.ts`: the ONE `test`. Every spec takes `test` from it and names the screens it walks as tags, unit ids of
  `docs/project-map.json`; a spec with no tag or an unknown one is red before it starts. It prints
  `KIT START <shard> <screens> device <width>` (or `dry <width> css <innerWidth> <url>`) first.
- `widths.ts`: the width loop (below): the widths, their heights and the evidence folder of each.
- `shards.ts`: one spec file = one shard `<folder>:<stem>`, run alone by its folder's config (`SPEC=<file>`).
  `node --experimental-strip-types tests/stand-pass/release/shards.ts` lists them with their command;
  `--screens screens-orders,screens-clients` keeps only the shards that walk a touched screen;
  `--widths 320,412` keeps only these widths of the loop (`own` names the spec's own width);
  `--dry` (with `P58_CDP_URL` + `P58_DRY_URL`, a throwaway desktop Chrome; the dry page carries
  `<meta name="viewport" content="width=device-width">` as the app does) runs each picked shard alone at every picked width
  on placeholder accounts made in a temp folder and is green when each width printed `KIT START … dry <width> css <w>`
  with the stand-in page at exactly that css width. The dry run skips the walk itself (the specs also read the stand from
  node), so it proves the spec loads, its tags, the CDP connection and the width; the walk is proved on the emulator.

- `groups.ts`, `group.ts`: the groups (next section): what one machine runs by itself.
  `shards.ts --groups` lists them, one line per group and width: id, lane, width, steps, screens (`--screens`, `--widths` as above).

## The groups (cloud-release-walk-groups-2512)

A GROUP is the unit one machine runs by itself at one width: its `seed` makes its own accounts, its `steps` run one after another over one
evidence folder, and it shares no account, no studio and no file with another group. `groups.ts` is the one closed list; the items of
`apk-full/passRun.ts` come from the same file. `scripts/releaseWalkGroups.test.mjs` is red when a spec, or a value of a switch a spec
compares with, stands in no group and is not named in `NOT_IN_CLOUD` (the end of `groups.ts`, with the reason).

Run one by hand, from the repo root, into an EMPTY folder of its own:

```
STAND_PASS_ENV=<.env.local> P14_SHA=<the build> node --experimental-strip-types tests/stand-pass/release/group.ts <id> --width <own|320|412> --temp <dir>
```

The env file holds the `STAGING_*` keys (and `TEST_CLEANUP_TOKEN` for the app lane, `mkPair.ts` asks for it). An app group also needs
`ANDROID_SERIAL`, a running emulator with the stand APK installed: `group.ts` starts none, and before each step it clears the app and starts it,
or keeps its state for a step with `keep`, as `passRun.ts` does for an item with «+». `P14_SHA` is needed by the walks that check the build (`passCrawl` of `apk` and `web`,
`web:passDocs`). `passFlows` d and `passRace` open an installed Chrome as the second device.

It prints one line per step, `GROUP <id> <width> STEP <n>/<N> <shard> <env> PASS|FAIL|NOT RUN <seconds>`, and ends with 0 only when every step is PASS. A step is
PASS when its process ended well, a test really ran (a spec that only skipped is red) and the evidence it wrote says so. The reader (`countResults`)
calls it FAIL for any text that starts with `FAIL` at any depth, a row with an `error` and a non-empty `pageErrors`; a file with no result it knows
(`checks`, `flows`, `screens`, `looks`, `steps`, or one list of checks) is FAIL too and the line names the file. A new shape of evidence is red in
`scripts/releaseWalkGroups.test.mjs`. What a walk could not check (COULD-NOT-CHECK) is not red: `open` of the step and the last line count it.
A spec may run as long as its config and its own `test.setTimeout` let it, and 5 minutes more. A failed step stops nothing, but a step that reads its state file is NOT RUN and its line names the file. In `<dir>`:

- `result.json`: id, width, the steps with verdict, seconds and `open`; no reason, no address, no login;
- `made.json`: `{ studios, logins }`, every name written before it is made, so what a cut run left can be removed;
- `accounts/`, `out/` (the evidence), `logs/` (the output of each process, with the reasons): NOT for a public place.

The names of a group hold the run (`KIT_RUN`; with none, the minute), the group and the width, and every studio starts with
`KIT_STUDIO_PREFIX` when it is set. Between two seed steps that each sign a studio up the runner waits 62 seconds, as `passRun.ts seed` does.
`--dry` (with `P58_CDP_URL` + `P58_DRY_URL`) makes no account and starts every step on the stand-in page; its verdict is `DRY`, never PASS.

In no group, each with its reason in `NOT_IN_CLOUD`: phase `a2` of the three write walks, phase `b2` of the web write walks and `offphoto` on WebKit (no fake camera
there), `web:states` `P14_MODE=same` (two builds served locally).
Widths other than the loop's (`web:crawl` with `P14_W=360` or `375`) stay a run by hand.

## A changed place, walked on GitHub's machines (kit-run-named-spec-2612)

What is new or changed in a build is walked by a spec of its own on the branch of the pass, with no wait for a merge and no emulator here:

1. Write the spec on your branch: `tests/stand-pass/ntwalk-pass-<name>.spec.ts` (the kit walks files `ntwalk-*.spec.ts` only). Add its case to
   `tests/stand-pass/screen-cases.json` (`targets.web`, `targets.android`) and run `node scripts/screen-cases-ios.mjs targets --write`: these two
   say on which lanes it runs, and a lane they do not give is refused. Prove it by the dry run, commit.
2. The inputs of the build must be made from the same commit. Give them a build name of their own, so that the inputs of the full run stay:
   `node scripts/kitShard.mjs --inputs <build>-pass-<name> --sha <40 hex> --apk <file> --ios <zip> --env <env file>`.
3. Run it, from the repo root:

```
node scripts/kitShard.mjs --walk --sha <40 hex> --build <build>-pass-<name> --only ntwalk-pass-<name>,ntwalk-x --lanes web,app,ios
```

It copies the kit of that commit to the branch `pass-<sha8>` of the runner repository, starts one job per spec and lane (at most 20), waits, prints
the lines and removes the branch, after a failure too. A second walk of the same commit waits for the first to end. Put the lines into the report
as they are:

- `STAND KIT PART|RED build <build> site <sha> kit <sha>: named specs only, PASS n, NOT JUDGED m of k …`, then
  `<lane> <spec>: PASS|FAIL|NOT RUN|could not check <seconds>` for each spec, then the reasons of the red jobs. It is never a verdict on the
  build. `site` is the build the site of the stand answered (web lanes only): two of them in one run are RED, the stand changed during the run;
- a spec that ended well and wrote no result of its own is RED, «no result written»;
- exit 4 = no named spec is red (NOT JUDGED in the first line counts apart those that stopped at «could not check», where only the native shell
  goes on: that step is walked by hand), 1 = red, 2 = nothing is known: the cause is in the last lines.

It needs `STAND_RUNNER_REPO` and the `gh` sign-in of the laptop. With `STAND_INPUTS_URL` and `STAND_INPUTS_KEY` (the key that only reads) set it
asks the door first and stops when the build is held from another commit. Without them (a laptop holds the key that writes, which cannot read) each
job asks and refuses. Both ways the lines name both commits and the command that sends the inputs: run it, then walk again. It never sends them. No
screenshot is public: the pictures of the steps go sealed behind the door (see «The recorder of every step»), so the reason is a redacted line of up to 900 characters. By parts:
`--copy --sha <40 hex> --branch pass-<name>`, and `--drop-branch pass-<name>` for a branch a cut walk left.

## The recorder of every step (kit-pictures-every-step-2712)

`eye.ts` lies under the walks and no spec calls it: the configs of the kit load it (and `kitFetch.ts` for `tests/e2e`). It is off without
`KIT_EYE`, a folder of its own, never under `out/`, whose new files are read as results. With it each act leaves a row in
`<KIT_EYE>/<unit>/steps.jsonl` and the picture of the screen it LEFT, taken just before the next act and at the end of the walk. An act is a
method of Playwright or of the iPhone shim, a script that moves or presses in the page (`pushState`), a touch by CDP, a word of adb or of the
iPhone's driver. A new one is taught to `eye.ts`, or `scripts/kitEye.test.mjs` is red. Two acts less than 400 ms apart keep their distance: the
first has no picture, its row says `quick`. Acts sent side by side go in the order they came. A picture that fails is a word in its row and
changes nothing of the walk. On Android the picture is the device's own (`adb exec-out screencap`), on the iPhone the driver's; both become
JPEG in CSS pixels at the end of the job. See it on one group: `KIT_EYE=<empty folder>` before the command of «The groups». How a run is
read: `docs/deployment.md`, «The pictures of a run».

## The width loop (rules 919, kit-merge-1-4-p3-2212)

Builds 1 to 4 never set 320 or 360, and 10 of the 12 late 1.4 finds were in the code since build 3. So `shard.ts` runs
EVERY kit spec, web and android, at 320 and 412 css px as well as at its own width:

- each `test(...)` is registered once per width as `<title> [own]`, `<title> [w320]`, `<title> [w412]`;
- android (`apk`, `apk-full`): every page of `chromium.connectOverCDP` gets `Emulation.setDeviceMetricsOverride` (the
  WebView viewport over CDP, kept for the test); web: every new context of the `browser` fixture and of
  `chromium/webkit.launch`, and `launchPersistentContext` of both, gets the width as its viewport (a spec's own height is replaced by 640 at 320,
  915 at 412). A walk that opens a browser another way is red in `scripts/releaseWalkGroups.test.mjs`. A walk
  that sets a table of widths itself (`walkWidths` of `widths.ts`: the narrow, the layers, the taps, the texts, the states)
  walks each of them in one run only: 320 and 412 in the runs of the loop, the others in the run at the own width. One that
  sizes the DEVICE (`wm size`) first takes off the width emulated over CDP (`deviceSizes` of `deviceSize.ts`): that one lies over
  the device's own size or falls off at the first screenshot. `web-full:passTitles` still measures its table at every width;
- evidence: own width in `STAND_PASS_OUT` as before, a loop width in `STAND_PASS_OUT/w320`, `/w412` (it starts from the
  `fresh.json` and `*-state.json` the run left in the base folder, so the chains between shards hold at every width);
- the specs read the evidence folder when they load, so ONE process runs ONE width: `KIT_WIDTHS=<own|320|412>` (the
  commands `shards.ts` lists, and `apk-full/passRun.ts`, which runs each item at each width). A process given several
  widths outside a dry run stops before it starts.

The narrow crawls of `web-full/narrow/` and `apk-full/crawl.ts` (with their seed, audit, report and summary) folded into
this loop and are removed. Which width run covers each old crawl case:

| old crawl case | covered by |
|---|---|
| `web-full/narrow:crawl` `P14_PART=routes` (stress, empty, fresh, web pair READ ONLY) at 320 | `web:crawl [w320]` `P14_PART=routes` (the same crawl, `P14_STUDIO` from `web/seed.ts`) and `web-full:passCrawl [w320]` |
| the same at 412 | `web:crawl [w412]` `P14_PART=routes`, `web-full:passCrawl [w412]` |
| the same at 360, 375 | `web:crawl [own]` with `P14_W=360` / `375` (its own width) |
| `web-full/narrow:crawl` signed out (`/login`, `/invite`, `/invite?token`, `/auth/recovery`) | `web:crawl [w320]`, `[w412]` `P14_PART=routes` (the block moved into `web/crawl.ts`, `P14_ONLY=signedout`) |
| `web-full/narrow:crawl` `P14_PART=states` (wizards, explore) at 320 / 412 | `web:crawl [w320]` / `[w412]` `P14_PART=states` |
| `web-full/narrow:probe` (sideways drag) | `web:probe [w320]`, `[w412]` |
| `apk-full/crawl.ts` `narrow:routes:<stress\|empty\|fresh>:320` (APK, `wm density`) | `apk:passNarrow [w320]` (the APK narrow walk on `apk/narrow/seed.ts` studios), `apk-full:passCrawl [w320]`, `apk:passCrawl [w320]` |
| the same at 412 | `apk:passNarrow [w412]`, `apk-full:passCrawl [w412]`, `apk:passCrawl [w412]` |
| `apk-full/crawl.ts` `narrow:states:<wizards\|explore\|explore-settings>:320 / 412` | `apk:passNarrow [w320]` / `[w412]` (its wizard and settings screens) and every android spec at that width |
| `apk-full/crawl.ts` at 360 | LEFT: 360 is not a loop width; `apk:passNarrow [own]` with `P14_W` holding 360 measures it |

`web-full/narrow/playwright.config.ts` and `standEnv.ts` stay (no spec) only while `scripts/lib/standSites.mjs` names
them; that list is outside the kit (QUESTIONS of the PR).

Before a shard on the emulator: `adb shell am force-stop` the app and start it again (see `apk/RUN.md` for the env:
`STAND_PASS_SECRETS`, `STAND_PASS_OUT`, `STAND_PASS_ENV`, `ANDROID_HOME`, `ANDROID_SERIAL`, `P14_SHA`).

## Every spec, its screens and its shard

The column «group» names the groups of `groups.ts` that walk the shard (`-c` = Chrome, `-w` = WebKit). «Needs before it» says what the seed of the group makes;
by hand the same steps come first. «The web pair» = `mkFresh.ts`, `seatFresh.ts`, then `seedPair.ts <fresh id>` (copies the two account files into the pair
folder, pushes the category and the services, sets the two settings). «The app pair» = `mkPair.ts`.

| shard | spec | screens | group | needs before it |
|---|---|---|---|---|
| `apk:passCrawl` | `apk/passCrawl.ts` | screens-auth, app-layout, screens-orders, screens-clients, screens-bookings, screens-settings | apk-crawl | the app pair; signs it out: alone |
| `apk:passCard` | `apk/passCard.ts` | screens-orders, app-order-documents | apk-acts | the app pair |
| `apk:passOwn` | `apk/passOwn.ts` | screens-orders, app-order-documents | apk-acts | the app pair |
| `apk:passAct` | `apk/passAct.ts` | screens-orders, app-order-documents | apk-act-wait | the app pair |
| `apk:passLanded` | `apk/passLanded.ts` | screens-orders, app-order-documents | apk-act-landed | the app pair |
| `apk:passDocs` | `apk/passDocs.ts` (`P14_B5=r144`, then `docs`) | screens-orders, app-order-documents | apk-docs | the app pair |
| `apk:passWrite` | `apk/passWrite.ts` | screens-clients, screens-orders, screens-payouts | apk-write | the app pair; for the long-name run the studios of `apk/narrow/seed.ts` (`P14_ACCOUNT=stress`, `STAND_PASS_SECRETS` = their folder) |
| `apk:passNarrow` | `apk/passNarrow.ts` | screens-clients, screens-orders, screens-settings, screens-notifications, screens-studio | apk-narrow | the studios of `apk/narrow/seed.ts` (`P14_STUDIO`); the rows of `P14_CHANGE=1` last |
| `apk:newRows` | `apk/newRows.ts` (`P15_PART`) | screens-clients, screens-bookings, screens-orders | apk-new | the app pair |
| `apk:newRowsMore` | `apk/newRowsMore.ts` (`P15_PART`) | screens-orders, screens-clients, screens-settings | apk-new2 | the app pair |
| `apk:newRowsOwed` | `apk/newRowsOwed.ts` (`P15_PART`) | screens-orders, screens-clients, app-order-documents | apk-new3 | the app pair |
| `apk:narrowCarried` | `apk/narrowCarried.ts` (`P15_ONLY`) | screens-orders, screens-settings, screens-clients | apk-carried | the studios of `apk/narrow/seed.ts` (`P14_STUDIO`) |
| `apk:oldScreens` | `apk/oldScreens.ts` | screens-orders | apk-new3 | the app pair |
| `apk:buildThreeTaps` | `apk/buildThreeTaps.ts` (`P16_PART`) | screens-clients, screens-orders | apk-taps | the app pair |
| `apk:buildThreeNarrow` | `apk/buildThreeNarrow.ts` (`P16_ONLY`) | screens-orders, screens-clients, screens-settings | apk-carried | the studios of `apk/narrow/seed.ts` (`P14_STUDIO`) |
| `apk:buildFourLayers` | `apk/buildFourLayers.ts` (`P16_PART`) | screens-clients, screens-orders, screens-settings | apk-doors, apk-inside | the app pair |
| `apk:buildFourText` | `apk/buildFourText.ts` (`P16_PART`) | screens-clients | apk-text | the app pair |
| `apk:lastClock` | `apk/lastClock.ts` over `clockWalk.ts` (`P14_VARIANTS`, `P14_KINDS`, `P14_ONLY`) | screens-orders, app-core | apk-clock | the app pair; it moves the clock of the emulator and puts it back |
| `apk:signInFresh` | `apk/signInFresh.ts` (`P16_N`) | screens-auth, app-auth | apk-first | the app pair; it clears the app |
| `web:passCrawl` | `web/passCrawl.ts` (`P14_ENGINE`) | screens-auth, app-layout, screens-orders, screens-clients, screens-bookings, screens-settings | web-crawl-c, web-crawl-w | the web pair; signs it out: alone |
| `web:passDocs` | `web/passDocs.ts` (`P14_B7`, `P14_ENGINE`) | screens-orders, app-order-documents | web-acts-c, web-acts-w (r146, r147 printed and signed, r1410), web-docs-c, web-docs-w (failed, stale, ready, docs) | the web pair |
| `web:passWrite` | `web/passWrite.ts` (`P14_PHASE`, `P14_ENGINE`) | screens-clients, screens-orders, screens-payouts, screens-settings, screens-bookings | web-write-c, web-write-w, web-long (long names) | the web pair; phases in order a, b2, b3, c, t (`p14w-<engine>-state.json`); web-long: the studios of `web/seed.ts` (`P14_ACCOUNT`). WebKit: a with `P14_PERSIST=1`, no b2. Phase c takes the service of its catalog-edit from `P14_SVC` (what `seedPair.ts` prints); with none that flow is COULD-NOT-CHECK |
| `web:states` | `web/states.ts` (`P14_MODE`) | screens-clients, screens-orders, screens-payouts, screens-studio, app-layout | web-states-c, web-states-w | the studios of `web/seed.ts`, new ones per engine; rows, then change (it uses up the leads) |
| `web:crawl` | `web/crawl.ts` (`P14_W`, `P14_PART`) | screens-orders, screens-clients, screens-studio, screens-settings, screens-notifications, screens-onboarding, app-layout | web-narrow (states), web-long (routes) | the studios of `web/seed.ts`; routes also the web pair (as `<STAND_PASS_SECRETS>/web`) |
| `web:probe` | `web/probe.ts` | app-layout, screens-orders, screens-clients, screens-settings, screens-studio | web-narrow | the studios of `web/seed.ts` |
| `web:ordersViews` | `web/ordersViews.ts` | screens-orders | web-narrow, web-looks-* | the studios of `web/seed.ts` |
| `web:newRows` | `web/newRows.ts` (`P15_PART`, `P14_ENGINE`) | screens-clients, screens-bookings, screens-orders | web-new-* | a fresh pair of accounts (`STAND_PASS_SECRETS`) |
| `web:newRowsMore` | `web/newRowsMore.ts` (`P15_PART`, `P14_ENGINE`) | screens-orders, screens-clients, screens-settings | web-new2-* | a fresh pair of accounts |
| `web:narrowCarried` | `web/narrowCarried.ts` (`P14_ENGINE`) | screens-orders, screens-settings, screens-clients | web-carried-* | the studios of `web/seed.ts` (`P14_STUDIO`, read only) |
| `web:lastClock` | `web/lastClock.ts` over `clockWalk.ts` (`P14_VARIANTS`, `P14_KINDS`, `P14_ONLY`, `P14_ENGINE`) | screens-orders, app-core | web-clock-* | a fresh pair of accounts |
| `web:buildThreeTaps` | `web/buildThreeTaps.ts` (`P16_PART`, `P14_ENGINE`) | screens-clients, screens-orders | web-taps-* | a fresh pair of accounts |
| `web:buildThreeNarrow` | `web/buildThreeNarrow.ts` (`P16_ONLY`, `P14_ENGINE`) | screens-orders, screens-clients, screens-settings | web-carried-* | the `stress` studio of `web/seed.ts` as `ntowner2.json`, `P14_STUDIO` |
| `web:buildThreeTabs` | `web/buildThreeTabs.ts` (`P16_PART`, `P14_ENGINE`) | screens-orders, screens-settings | web-tabs-* | a fresh pair of accounts |
| `web:buildFourLayers` | `web/buildFourLayers.ts` (`P16_PART`, `P14_ENGINE`) | screens-clients, screens-orders, screens-settings | web-doors-*, web-inside-* | a fresh pair of accounts |
| `web:buildFourText` | `web/buildFourText.ts` (`P16_PART`, `P14_ENGINE`) | screens-clients | web-taps-* | a fresh pair of accounts |
| `web-full:passWrite` | `web-full/passWrite.ts` (`P14_PHASE`) | screens-clients, screens-orders, screens-payouts, screens-settings, screens-bookings | wf-write-c, wf-write-w; with `P14_ENGINE=race` wf-race-c, wf-race-w; with `photo` wf-photo-c, wf-photo-w | the web pair; phases in order a, b2, b3, c, t (`P14_SVC` of c = what `seedPair.ts` prints). WebKit: a with `P14_PERSIST=1`, no b2 |
| `web-full:passNew` | `web-full/passNew.ts` (`P14_NEW`) | screens-clients, screens-orders, app-order-documents, screens-analytics | wf-fresh-* (blacklist, offline), wf-write-* (analytics), wf-early-* (docflash), wf-race-* (race), wf-handover-* (handover), wf-photo-c (offphoto) | a fresh studio each for blacklist and offline; the web pair for the others. race reads `p14w-race-state.json` of `passWrite` a, b2, handover the one of `passEarly` prep, offphoto `p14w-photo-state.json` of `passWrite` a; docflash needs two orders with papers |
| `web-full:passDelta` | `web-full/passDelta.ts` (`P14_B2`) | screens-clients, screens-drafts, worker-routes | wf-delta-c, wf-delta-w | a fresh studio for each of phone, body, draft |
| `web-full:passClass` | `web-full/passClass.ts` (`CASE`) | screens-settings, app-layout | wf-class-c, wf-class-w | a fresh studio for each of 001, 002, 003, tap |
| `web-full:passClassSeat` | `web-full/passClassSeat.ts` | screens-settings, app-layout | wf-class-c, wf-class-w | a fresh studio with its seat 2 (`seatFresh.ts`) |
| `web-full:passCrawl` | `web-full/passCrawl.ts` | screens-auth, app-layout, screens-orders, screens-clients, screens-bookings, screens-settings | wf-crawl-c, wf-crawl-w | the web pair; signs it out: alone |
| `web-full:passExtra` | `web-full/passExtra.ts` (`P14_X`) | screens-drafts, screens-orders, screens-bookings, app-layout | wf-photo-c, wf-photo-w (drafts, errors) | the web pair; `p14w-photo-state.json` of `passWrite` a with `P14_ENGINE=photo` |
| `web-full:passEarly` | `web-full/passEarly.ts` (`P14_CASES`) | screens-orders, app-order-documents | wf-early-* (full, printed, annexui), wf-early2-* (ho, gap, annex, refusal), wf-handover-* (prep) | the web pair |
| `web-full:docStateWalk` | `web-full/docStateWalk.ts` (`R14_PARTS`) | screens-orders, app-order-documents | wf-state (B,D then E), wf-state2 (A; C,G) | the web pair; part E reads `browser-BD.json`, which one process of B,D writes |
| `web-full:passTitles` | `web-full/passTitles.ts` | screens-clients | wf-fresh-c, wf-fresh-w | an empty fresh studio |
| `apk-full:passCrawl` | `apk-full/passCrawl.ts` (`passRun.ts crawl`) | screens-auth, app-layout, screens-orders, screens-clients, screens-bookings, screens-settings | af-crawl | the app pair; signs it out: alone |
| `apk-full:passFlows` | `apk-full/passFlows.ts` (`P13_PHASE`, `CASE`; `passRun.ts flows:…`) | screens-orders, app-order-documents, screens-payouts, screens-drafts, screens-clients, screens-settings | af-flows (a, b2, c, e, d, t), af-close (a, b2, b3), af-class (cls 001, 002, 003b), af-class2 (cls 003t, 003u, cls5) | the app pair; phases in order (`p13a-state.json`), b3 closes the order, so it has a group of its own; a fresh studio (`passFresh.ts`) for each cls case, with its seat 2 (`passSeat.ts`) for cls5 |
| `apk-full:passNew` | `apk-full/passNew.ts` (`P14_NEW`; `passRun.ts new:…`) | screens-clients, screens-orders, app-order-documents, screens-analytics | af-flows (viewer), af-new (blacklist, offline, extras), af-close (analytics), af-r148 (docflash), apk-clock (static) | the app pair; `viewer` reads `p13a-state.json` of `flows:a`; docflash needs orders with papers |
| `apk-full:passPhone` | `apk-full/passPhone.ts` (`P14B2`; `passRun.ts phone:…`) | screens-clients, screens-orders, screens-drafts | af-phone (phone-create, phone-edit, draft, draft-leave) | a fresh studio each; draft-leave walks the one of draft |
| `apk-full:passRace` | `apk-full/passRace.ts` (`passRun.ts race`) | screens-orders, app-order-documents | af-new | the app pair; an installed desktop Chrome as the second device |
| `apk-full:passG` | `apk-full/passG.ts` (`P14_G`, `P14_PARTS`; `passRun.ts g:…`) | screens-orders, app-order-documents, screens-clients | af-r148, af-titles | the app pair; `titles` also a fresh studio, by `fresh.json` of the evidence folder |
| `apk-full:passFunnel` | `apk-full/passFunnel.ts` (`passRun.ts funnel`) | screens-clients | af-titles | `b7g-titles-state.json` of `g:titles` |

`apk-full/passBodies.ts` is a script, not a spec: the last step of af-phone, on a fresh studio of its own.
`siteE2e.ts` is a script too: the e2e of the site (`tests/e2e`, the root config) in three parts, web-site-1 to web-site-3. Each test makes and
removes its own studio; one second try, and a test that needed it is said by name as «could not be checked».

Not specs (no `test`, never a shard): `apk/summary.ts`, `apk/narrowDiff.ts`, `apk/narrow/seed.ts`, `apk/narrow/audit.ts`;
`web/seed.ts`, `web/audit.ts`, `web/report.ts`, `web/summary.ts`, `web/summaryNarrow.ts`; `web-full/mkFresh.ts`,
`web-full/seatFresh.ts`, `web-full/seedPair.ts` (seed steps, they read accounts through `accounts.ts` too),
`web-full/summary.ts`; `apk-full/` common, gKit, android, loginViaUi, standEnv, mkPair, mkOrder, passRun (the queue: each
item at each width), passFresh, passSeat, passBodies (`common.ts` and `gKit.ts` take accounts from `accounts.ts`).

## The drafts: what came in and what each dropped spec is covered by

Nothing of the older drafts came in: every spec of theirs is walked by a newer spec of the same case (the test titles
differ only by the build label; checked file by file, 21.12).

| draft | dropped specs | covered by |
|---|---|---|
| #5002 b6 APK | passCrawl, passCard, passOwn, passAct, passDocs, passWrite | `apk:` the same names (build 8) |
| #5014 b7 APK | passCrawl, passCard, passOwn, passAct, passDocs, passWrite, passLanded | `apk:` the same names (build 8) |
| #5007 b6 APK full | passCrawl, passFlows, passFunnel, passG, passNew, passPhone, passRace (+ passBodies, passFresh, passRun, passSeat) | `apk-full/` the same names (#5050, build 8) |
| #5003 b6 web | passCrawl, passDocs, passWrite | `web/` the same names (#5048) |
| #5011 b7 web | passCrawl, passDocs, passWrite | `web/` the same names (#5048) |
| #5005 b6 web full | passClass, passClassSeat, passCrawl, passDelta, passEarly, passExtra, passNew, passTitles, passWrite, docStateWalk | `web-full/` the same names (#5046) |
| #5013 b7 web full | the same as #5005 | `web-full/` the same names (#5046) |
| #5030 b7 narrow | crawl, probe (+ audit, seed, report, summary) | `web/` crawl, probe (#5048) at every width of the loop (`web-full/narrow/` folded, part 3) |

## apk-full: build 8 on the kit (part 3)

`apk-full/` (#5050, build 8) takes `test` from `../shard.ts` with screen tags and its accounts from `../accounts.ts`
(`common.ts` pairCred/freshCred/freshDir, `gKit.ts` cred). Every build 7 case of round 1 (#5020) is in build 8 (compared
spec by spec on 21.12: the same specs, the same case switches and the same check names, the build label aside):

| build 7 spec (#5020) | covered by (build 8) |
|---|---|
| passCrawl, passFlows (`P13_PHASE`, `CASE`), passNew (`P14_NEW`), passPhone (`P14B2`), passRace, passG (`P14_G`), passFunnel | `apk-full:` the same names |
| passBodies, passFresh, passSeat, passRun (not specs) | `apk-full/` the same names |
| the narrow crawl (crawl.ts, seed.ts, audit.ts, summary.ts) | the width loop, «The width loop» above |

LEFT: no build 7 case is missing from build 8.

## Left

- A group is proved by the dry run and by the lock; its first walk on the stand is the first run of the release checks. Which machine takes which group and
  width is the lanes `release-web` and `release-app` of `ci/stand-runner`, not this folder.
