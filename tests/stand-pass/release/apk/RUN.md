# release/apk: the release pass of the stand APK

One kit that only grows (rules 4d805dd): the walks of the build 7 APK pass and the narrow audit of build 7, in one folder.
Run on the laptop against staging only; never prod, never the owner's and the video account of the studio or the 3 masters (by name, the kit holds no account value), no stand reset.
The specs drive the installed APK's WebView over CDP (`android.ts`), one spec at a time.

Environment: `STAND_PASS_SECRETS` = the android pair folder, `STAND_PASS_OUT` = the evidence folder, `STAND_PASS_ENV` = an
`.env.local` with the `STAGING_*` keys, `ANDROID_HOME`, `ANDROID_SERIAL`, `P14_SHA` = the build under test.
Gate: `stage.izzi.pw/version.json` `build.sha` equals `P14_SHA` at the start and at the end; the APK's sha256 matches.

`SPEC=<file> [P14_B5=<what>] npx playwright test -c tests/stand-pass/release/apk/playwright.config.ts`

Before a spec, `adb shell am force-stop` the app and start it again: print screens and share sheets left by an earlier
walk stack over it, and a finish that waits on its own share sheet then never opens the completion screen (a false FAIL).
After a fresh boot also dismiss a «system UI is not responding» dialog. A `-read-only` emulator forgets the install.

| spec | what |
|---|---|
| `passCrawl.ts` | smoke: sign in, every route, sign out |
| `passCard.ts`, `passOwn.ts`, `passAct.ts`, `passLanded.ts` | the documents state rows (r14-6, r14-7, r14-10, r14-11) |
| `passDocs.ts` (`P14_B5=r144`, then `docs`) | handover, contract, addendum, refusal and every documents case on one order |
| `passWrite.ts` | one order write flow: create, contract, stages, handover, salary, payout. `P14_SERVICE` = a long work name, `P14_CTR` = a long executor name, `P14_ACCOUNT=stress` with `STAND_PASS_SECRETS` = the seeded studio |
| `passNarrow.ts` | r14-12 and r14-13 at 320 / 360 / 375 / 412 px (device `wm size`, reset at the end) |
| `buildThreeTaps.ts` | 1.5 build 3: a real touch double tap on «Сохранить» (`P16_PART=save`) and on the other doors that open a layer (`doors`); `P16_WIDTHS`, `P16_PAUSES`, `P16_DOORS` narrow it |
| `buildThreeNarrow.ts` | 1.5 build 3: the narrow fixes f2..f7; `P16_ONLY`, `P16_LOOKS`, `P14_STUDIO` = the seeded studio |
| `buildFourLayers.ts` | 1.5 build 4, g1: a double tap with a finger on every door of a sheet, window or question, then one tap outside (`P16_PART=doors`); swipe and hold inside (`inside`); `P16_WIDTHS`, `P16_DOORS` narrow it. Touches in `buildFourTouch.ts` |
| `buildFourText.ts` | 1.5 build 4, g2..g4: the name on the client card, the line of steps, a long note in the history; `P16_PART=name,line,history` |
| `signInFresh.ts` | `pm clear`, first sign-in, the process is watched for 60 s; `P16_N` rounds (10). It clears the app: run it last |

`passNarrow.ts` reads a seeded studio: `node --env-file=.env.local tests/stand-pass/release/apk/narrow/seed.ts`, then
`P14_STUDIO=<the printed DIR> P14_TAG=<build>`; `P14_CHANGE=1` adds the rows that change a lead while its card is open.
To compare 412 px with the build before, run it on that APK first (`P14_W=412`), then `narrowDiff.ts <before> <after>`.
Counts: `node --experimental-strip-types tests/stand-pass/release/apk/summary.ts`.
