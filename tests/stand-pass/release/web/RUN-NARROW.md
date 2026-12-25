# pass-1-4-b7-narrow: how to run the narrow-width sweep

Runs on the laptop (stage.izzi.pw, the staging API and the stand secrets are not reachable from a cloud box).
Staging only; never prod, never the owner's and the video account of the studio or the 3 masters (the kit holds no account value), no stand reset.

0. Build gate: `stage.izzi.pw/version.json` `build.sha` must equal the build under test
   (build 7: `368b535da5fb889b5bc59d830e43906a96e12152`) before step 1 and after step 4; else stop, COULD-NOT-CHECK.
1. Seed fresh studios (writes only into studios it creates; accounts land outside the repo, in
   `<secrets>/stand-pass/fresh/narrow-<stamp>/`):
   `node --env-file=.env.local tests/stand-pass/release/web/seed.ts` and keep the printed `DIR`.
2. Crawl each width (320, 360, 375; 412 is known clean), both parts:
   `P14_W=<w> P14_PART=routes P14_STUDIO=<DIR> npx playwright test -c tests/stand-pass/release/web/playwright.config.ts`
   then the same with `P14_PART=states`. `P14_ONLY=<studio|wizards|explore>` re-runs one slice.
   Evidence: `<STAND_PASS_OUT>/{routes,states}-<w>.json` and `shots/`.
3. Sideways-drag probe of the screens flagged for a horizontal scroll:
   `SPEC=probe.ts P14_STUDIO=<DIR> npx playwright test -c tests/stand-pass/release/web/playwright.config.ts`
4. Report: `node tests/stand-pass/release/web/summaryNarrow.ts <STAND_PASS_OUT>` (every distinct finding),
   then `node tests/stand-pass/release/web/report.ts <STAND_PASS_OUT> <ops-pack>/nativetester/pass-1.4-b7-narrow.md (the laptop ops pack) <sha>`.
   The report counts PASS/FAIL per width and lists each product FAIL (N-01..N-19, N-20 by eye) with screen, width,
   the texts, px and a shot copied into `pass-1.4-b7-narrow-evidence/`.

Not reported (known): r14-12 funnel labels at 360 (fix in PR #5026), the `/settings/specialties` subtitle cut.
