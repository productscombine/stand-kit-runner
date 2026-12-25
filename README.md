# Stand kit runner

Release checks of a test stand, run in parallel on GitHub's machines. This repository is a copy made by code: do not edit
it here, the next copy replaces the whole tree. Each commit names the source commit it was copied from.

- `tests/stand-pass/`: the walks (Playwright).
- `runner/`: the split into shards, the fetch of the inputs, the run of one shard, the removal of its studio, the verdict.
- `.github/workflows/stand-kit.yml`: web jobs, Android emulator jobs, iOS simulator jobs, one verdict. How many of each: `LANES` in
  `runner/kitShard.mjs`.

The walks do not run from this repository alone. Their helpers, the app builds and the stand's keys are fetched at run time
with a key only this repository's settings hold (`STAND_INPUTS_URL`, `STAND_INPUTS_KEY`). A pull request starts nothing,
and a fork has no key.

Every case is walked once per platform: a case green on web proves nothing for the Android app. The verdict is GREEN only when
every shard reported, the file lists of each platform make the full list of that platform, and every spec passed. A missing
shard is RED. «Re-run failed jobs» runs only the red shards again.

Some Android walks reach a step only the native shell can take (a file pick, a download, another app, a second sign-in) and
stop there. The verdict lists each one, «NOT EXERCISED ON ANDROID: <spec> from <step> (<kind>)», and does not count it as passed.
A stop that `tests/stand-pass/screen-cases.json` does not name for the spec is RED, and so is a passed Android walk that left no
evidence.

The stand must be on for the whole run. It switches itself off after 2 hours with no sign-in, and the sign-ins of the walks
keep it on. A job that gets no answer from it stops before it makes a studio and says «the stand is off»: the shard is RED with
every spec NOT RUN, which is no verdict on the build. No job wakes the stand: wake it on the laptop with the command the line
names, then «Re-run failed jobs».

The inputs must be made from the same source commit as this copy, or every job stops before its walk and names both commits.

GitHub Free runs at most 20 jobs at once, 5 of them on macOS. A run has more shards than that (`LANES`), so the rest wait
in GitHub's queue until a place is free: a waiting shard is neither red nor green, the verdict waits for it, and the run only
takes longer. `runner/waiting.mjs` tells a run that waits from one that runs; no job here asks it, as it would take a place.
