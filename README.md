# Stand kit runner

Release checks of a test stand, run in parallel on GitHub's machines. This repository is a copy made by code: do not edit
it here, the next copy replaces the whole tree. Each commit names the source commit it was copied from.

- `tests/stand-pass/`: the walks (Playwright).
- `runner/`: the split into jobs, the fetch of the inputs, the run of one job, the removal of its studios, the verdict.
- `.github/workflows/closed-run.yml` and `runner/closedRun.mjs`: one closed run, started by hand of our own code. It takes an encrypted
  pack and gives an encrypted result back; its log holds step numbers, seconds and exit codes only.
- `.github/workflows/stand-kit.yml`: five lanes of jobs and one verdict. How many jobs of each: `LANES` and `RELEASE_LANES` in
  `runner/kitShard.mjs`.

| lane | jobs | what one unit is | where it is walked |
|---|---|---|---|
| `web` | 10 | a spec `ntwalk-*` | Chromium |
| `app` | 20 | a spec `ntwalk-*` | the app in an Android emulator |
| `ios` | 5 | a spec `ntwalk-*` | the app in an iOS simulator |
| `release-web` | 40 | a group of `tests/stand-pass/release/groups.ts` at one width (own, 320, 412; the groups of `ONE_WIDTH` at their own alone): 131 units | Chrome and WebKit |
| `release-app` | 20 | the same, 66 units | the app in an Android emulator |

A release job walks its units (two at once in `release-web`, one in `release-app`) by `tests/stand-pass/release/group.ts`: each makes a studio of its own and keeps a
folder of its own. The report names each unit and each step with its verdict and seconds.

A start may name some lanes (the input `lanes`, for example `release-web,release-app`). Write a comma and no space: the runner cuts
the spaces, but the conditions of the jobs read the text as typed, so a lane after a space is skipped and the verdict is RED with its name. The verdict of such a
run says PART when all it walked passed, never GREEN: only a run of all lanes is a verdict on the build.

A start may also name specs (the input `only`, for example `ntwalk-x,ntwalk-y`, with `lanes` of `web,app,ios`). The first job reads the
list and refuses a stem that is no spec of this copy, one that cannot run on a named lane, or more than 20 jobs, before any other job
starts. Then each lane runs one job per spec, each with a studio of its own. The verdict names each spec with its lane and PASS, FAIL,
NOT RUN or «could not check» (it stopped at a step only the native shell can take, or left nothing that says it was whole), and its word
is PART or RED, never GREEN. The first line counts what was not judged apart: `PASS n, NOT JUDGED m of k`. Such runs start from branches `pass-<name>`, copies of a commit that is not merged; they come and go.

With ONE release lane in `lanes`, `only` names units of it, a group at a width: `web-write-c@412,web-looks-w@own`. The same rules hold:
one job per unit, at most 20, a wrong name stops the start, and the word is PART or RED.

The walks do not run from this repository alone. Their helpers, the app builds and the stand's keys are fetched at run time
with a key only this repository's settings hold (`STAND_INPUTS_URL`, `STAND_INPUTS_KEY`). A pull request starts nothing,
and a fork has no key.

Every case is walked once per platform: a case green on web proves nothing for the Android app. The verdict is GREEN only when
every shard reported, the file lists of each platform make the full list of that platform, and every spec passed; for a release lane,
every group at every width once, with all its steps passed. A missing shard is RED, and the units it held are named. What a release
walk could not check is not red: the first line counts it by group. «Re-run failed jobs» runs only the red shards again.

Some Android walks reach a step only the native shell can take (a file pick, a download, another app, a second sign-in) and
stop there. The verdict lists each one, «NOT EXERCISED ON ANDROID: <spec> from <step> (<kind>)», and does not count it as passed.
A stop that `tests/stand-pass/screen-cases.json` does not name for the spec is RED.

A walk of any lane that ended well and wrote no result of its own is RED, «no result written». The walks that write none by design are one
closed list with the reasons, `NO_RESULT` in `runner/kitShard.mjs`.

The first line of the verdict names the build typed at the start and `site`, the build the site of the stand answered to the web jobs before their
units. Two of them in one run are RED: the stand changed during the run.

Each walk job also keeps what it saw: one row and one picture per step, by `tests/stand-pass/release/eye.ts`. At its end, green or red, the
job seals them in one pack (`runner/eye.mjs`) and lays it behind the closed door the inputs come from, for 4 days. Nothing of them is an
artifact, a cache, a summary or a word of the log: the log says only how many went, `eye: N pictures, M MB, laid`, or `eye: not laid (<status>)`,
and that never makes a job red. A job may lay packs of its own run and read none; they are read on a laptop of the source repository with
`node scripts/kitShard.mjs --eye <run id> --out <new folder>`. The input `eye` = `no` turns it off.

A laptop may take a part that still waits for a machine: it makes the branch `claim/<run>/<lane>-<i>` here, the job of that part ends at
its first step, and the laptop's report reaches the verdict by that branch (`runner/claim.mjs`). The iPhone lane is never taken.

An iPhone part keeps three things between two builds, in GitHub's cache: Appium with its driver, the built WebDriverAgent, and what npm
downloaded for the kit (`runner/iosPrepared.mjs`). The key names the kind of Mac, its architecture, the image, Xcode, the simulator runtime,
Node, and the versions of Appium and its driver (`APPIUM`, the one place they are written); for npm the Mac and the sha256 of the lock file. A
value that did not read gives no key: the part prepares itself and says so. Nothing else goes into the cache: whoever may start a run reads it.
Each part ends its preparation with one line, `prepared in N s: cache hit|miss, npm hit|miss, driver, inputs, kit, phone, wait`.
`.github/workflows/stand-kit-warm.yml` fills the driver on the default branch, by hand or once in five days, and takes no Mac while a
run of the stand kit waits or plays.

The stand must be on for the whole run. It switches itself off after 2 hours with no sign-in, and the sign-ins of the walks
keep it on. A job that gets no answer from it stops before it makes a studio and says «the stand is off»: the shard is RED with
every spec NOT RUN, which is no verdict on the build. No job wakes the stand: wake it on the laptop with the command the line
names, then «Re-run failed jobs».

The inputs must be made from the same source commit as this copy, or every job stops before its walk and names both commits. One
command on the laptop, `kitShard.mjs --go` of the source repository, reads the commit from the copy, sends the inputs of it and starts the
run, or starts nothing when the copy moved meanwhile. The three steps by hand (the copy, the inputs, the start) stay for when it fails.
A branch `trial-<name>` is a copy of a commit that is not merged yet; a run of it is started on that branch.

GitHub Free runs at most 20 jobs at once. No more than 3 of ours are on macOS (`max-parallel` of the lane `ios`): it gives about that many Macs, and a job
that waits long for one is cancelled. A run has more shards than that (`LANES`), so the rest wait
in GitHub's queue until a place is free: a waiting shard is neither red nor green, the verdict waits for it, and the run only
takes longer. `runner/waiting.mjs` tells a run that waits from one that runs; no job here asks it, as it would take a place.
