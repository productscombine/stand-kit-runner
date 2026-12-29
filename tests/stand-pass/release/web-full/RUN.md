# The web full-set kit of a release pass (grows only)

First written for 1.4 build 7, reused on build 8. Every spec runs at its own width, 320 and 412 (the kit's
width loop, `../RUN.md`); the narrow crawl of `narrow/` folded into it (`web/crawl.ts`, signed-out screens included). The BUILD SHA of the run is checked against `stage.izzi.pw/version.json` at the start and end.
A new pair: `mkFresh.ts`, `seatFresh.ts`, copy `ntowner2.json` + `seat2-cred.json` into the pair folder, then `seedPair.ts`.

## 1.4 build 7 (first write)

The build 6 full specs reused, with docStateWalk.ts of draft PR #4998 (newest). Webkit phase a of passWrite.ts needs P14_PERSIST=1.
The delta run pass-1-4-b7-web walks r14-6, r14-7, the documents cases, smoke and one order write flow.

| File | What |
|------|------|
| `passWrite.ts` | phases a, b2 (setup), c (catalog edit and restore, booking, «Пришёл»), t (second seat, 403). `P14_SVC` = the service of phase c, «Мойка двигателя» of the walk's own studio (`seedPair.ts` prints it as «SVC <id>»); there is no built-in id: without it the flow `catalog-edit` is FAIL by name. WebKit phase a needs `P14_PERSIST=1` (an ephemeral context refuses Blobs in IndexedDB) |
| `passNew.ts` | `P14_NEW` = blacklist, offline, docflash, analytics, race, offphoto |
| `passDelta.ts` | `P14_B2` = phone, body, draft. Needs `FRESH` |
| `passClass.ts`, `passClassSeat.ts` | CLS-WIN 001, 002, 003 (Esc), `tap`, 005. Need `FRESH` |
| `passCrawl.ts` | every screen once. Run ALONE: it signs the pair out |
| `passExtra.ts` | `P14_X` = drafts (second device), errors |
| `passEarly.ts` | signed photo attached at once |
| `docStateWalk.ts` | r14-8: the state walk of draft PR #4998 (branch feat/dev-r14-doc-state-table), run on the stand. `R14_PARTS=A,B,C,D`, then `E` (copy `browser-ABCD.json` to `browser-BD.json` first). Needs `PLAYWRIGHT_BASE_URL` |
| `passTitles.ts` | r14-9: the fixed titles of the clients area at 360, 412, 430 px. Needs `FRESH` (an empty studio) |
| `mkFresh.ts`, `seatFresh.ts` | a fresh studio and its second seat |

Env: `STAND_PASS_SECRETS` = the pair folder, `STAND_PASS_ENV` = an .env.local with the STAGING_* keys, `STAND_PASS_OUT` =
the evidence folder. Keep `STAND_PASS_OUT` outside a git-synced folder during the run (a sync reverted files mid-run on
20.12) and copy the evidence after. A run: `SPEC=<file> P14_ENGINE=<chrome|webkit> npx playwright test -c
tests/stand-pass/release/web-full/playwright.config.ts --project=<chrome|webkit> --output <own folder>`.

No web pair files on a laptop: make one with `mkFresh.ts` and `seatFresh.ts`, copy `ntowner2.json` and `seat2-cred.json`
into the pair folder, then push a category «Мойка» with the services «Мойка» and «Мойка двигателя» (sync/push-batch) and
set `clientContractsEnabled: true` and `carClassWindowAt` in the settings.
