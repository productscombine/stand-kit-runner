# Release pass, web: the kit (release 1.4; it only grows)

One kit for every build of the release. Staging only: never prod, never the owner's and the video account of the studio or the 3
masters, no stand reset. Runs on a laptop (stage.izzi.pw, the staging API and the stand secrets are not reachable from a
cloud box).

Build gate: `stage.izzi.pw/version.json` `build.sha` must equal the build under test before the first run and after the
last one; else stop, COULD-NOT-CHECK.

| File | What |
|------|------|
| `passCrawl.ts` | smoke: sign in, every section, sign out. Run it ALONE: the sign out ends the pair's other sessions |
| `passDocs.ts` | documents, `P14_B7` = r147 (`P14_STATUS` printed or signed), r146, failed, stale, ready, docs, r1410 |
| `passWrite.ts` | the order write flow: phases a, b2, b3 (create, contract, inspection, stages, handover, salary, payout) |
| `states.ts` | the state tables (r14-12, r14-13), `P14_MODE` = rows (default), same, change; run it before `crawl.ts`, whose taps book visits and move the leads of the same studio |
| `seed.ts` | fresh studios with long names and large amounts (see RUN-NARROW.md) |
| `ordersViews.ts` | the new «Заказы» with the key `orders-views` on: each view, its sheet and every look, saved and drawn, at `P14_W`; one width at a time, the look follows the person |
| `crawl.ts`, `probe.ts`, `report.ts` | the narrow-width sweep (RUN-NARROW.md) |
| `summary.ts`, `summaryNarrow.ts` | PASS / FAIL / COULD-NOT-CHECK over the evidence |

## Run

```
SPEC=<file> P14_ENGINE=<chrome|webkit> npx playwright test -c tests/stand-pass/release/web/playwright.config.ts --project=<chrome|webkit>
```

Runs side by side need their own `--output` folder.

| Env | What |
|-----|------|
| `P14_SHA` | the sha of the build under test, checked on the page |
| `STAND_PASS_OUT` | the evidence folder |
| `STAND_PASS_ENV` | an .env.local with STAGING_SUPABASE_URL / ANON_KEY, when the tree has none |
| `STAND_PASS_SECRETS` | the web stand pair lives in the `web` folder under the stand-pass secrets; without it `passDocs`, `passWrite` and `passCrawl` sign in as another tester's pair. Run `seed.ts` WITHOUT it |
| `P14_STUDIO` | `states.ts`: the folder `seed.ts` printed as DIR |
| `P14_ACCOUNT`, `P14_SERVICE`, `P14_CONTRACTOR` | `passWrite`: another studio's account file (the seeded `stress.json` has long names), the work searched in the wizard, the executor's name |
| `P14_VARIANTS`, `P14_PARTS`, `P14_WALKS`, `P14_KINDS`, `P14_TAG` | `passDocs` filters and the suffix of its output names |

## states.ts

- `rows`: every row of the tables at `P14_WIDTHS` (320,360,375,412). `P14_ONLY` keeps some scenarios: funnel, titles,
  history, clientEdit, role, studioHelp, serviceForm, payouts, orderCard, wizard.
- `same` (the «at 412 nothing may look different» rows): the same screens of two builds, `P14_URL_A` and `P14_URL_B`,
  compared by text boxes and pixels; the pairs that differ are saved under `shots-states/`. The older build is served
  locally: `vite build` of its commit, then `vite preview` on a free port (the staging API allows any localhost port).
  Judge a row at 412 by this mode, not by `rows`: a cut the older build also had is not a change.
- `change`: a lead's card while it is open changes to refused, back, and client. It USES UP its seeded leads: seed a new
  studio before each engine.

## The store page on stage

While the health answer of staging has `pwaDrain: true`, a handheld browser (an iPhone agent or a touch pointer) gets the
store page instead of the app. The specs walk with a desktop pointer, and WebKit with a desktop Safari agent
(`phoneUA` in `standEnv.ts`), at phone width. This checks layout and behaviour, not the handheld gate.
