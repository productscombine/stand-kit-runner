# Release kit: the APK full set (stand APK on an emulator, staging only)

One kit that only grows. Ported from the build 7 kit (branch feat/dev-pass-1-4-b7-full-apk) and the narrow crawl
(branch feat/dev-pass-1-4-b7-narrow). Every account is a studio the run creates.

Env: `STAND_PASS_OUT` (evidence), `STAND_PASS_SECRETS` (the folder `mkPair.ts` prints), `STAND_PASS_ENV` (.env.local),
`ANDROID_HOME`, `ANDROID_SERIAL` (this run's emulator only), `PASS_APK` (sha256 checked first). The CDP port defaults to
the emulator port + 4000, so two runs on one box do not share a forward.

1. `node --experimental-strip-types --env-file=<.env.local> mkPair.ts`: the run's own owner + seat 2.
2. `node --experimental-strip-types passRun.ts seed` then `boot` (restarts ANDROID_SERIAL with -gpu host, installs).
3. `passRun.ts flows:a +flows:b2 new:viewer flows:c flows:e flows:d flows:t new:blacklist new:analytics new:docflash
   new:offline new:extras new:static race flows:cls:001:001 flows:cls:002:002 flows:cls:003b:003b flows:cls:003t:003t
   flows:cls:003u:003u flows:cls5::5 phone:phone-create:phoneC phone:phone-edit:phoneE phone:draft:draft bodies:bodies`
4. Widths: every item of step 3 runs at its own width, 320 and 412 (`../widths.ts`, one process per width, evidence of a
   loop width in `<STAND_PASS_OUT>/w320`, `/w412`); `KIT_WIDTHS=320,412` (or `own`) limits it. The narrow crawl of
   build 7 (`narrow:…`, `wm density`) folded into that loop and is gone: `../RUN.md` «The width loop» maps its cases.

`passG.ts` / `gKit.ts` / `passFunnel.ts` are the build 7 walks of r14-8 and r14-9 (`g:<what>`, `funnel`).
