// The one command of the runner (tests-parallel-ci-2112). It is only ever started, never imported, so it asks no «am I the
// main module»: that question answered wrong ends a job with exit 0 and nothing done.
//   node runner/cli.mjs plan                           the jobs of a run of named specs or units, ONLY and LANES (kitShard.mjs, namedUnits.mjs)
//   node runner/cli.mjs fetch <web|app|ios>            the closed inputs (fetchInputs.mjs)
//   node runner/cli.mjs shard <web|app|ios|release-web|release-app> i/N [--dry]  one job (runShard.mjs)
//   node runner/cli.mjs clean <the same lane> i/N      the studios of this job go (cleanStudio.mjs)
//   node runner/cli.mjs eye <the same lane> i/N        the pictures of this job, sealed, go to the closed door (eye.mjs); never red
//   node runner/cli.mjs mine <lane> i/N                taken=1 for the next steps when a laptop plays this part (claim.mjs)
//   node runner/cli.mjs claims <folder>                the reports of the laptops, before the verdict (claim.mjs)
//   node runner/cli.mjs verdict <folder>               the one verdict (verdict.mjs; with ONLY, of what it names)
//   node runner/cli.mjs guard <folder>                 the guard of the public copy (copyGuard.mjs)
import { collectMain, mineMain } from './claim.mjs';
import { main as clean } from './cleanStudio.mjs';
import { main as guard } from './copyGuard.mjs';
import { main as eye } from './eye.mjs';
import { main as fetchLane } from './fetchInputs.mjs';
import { isRelease, namedVerdictMain, planMain } from './kitShard.mjs';
import { namedUnitsMain, planUnitsMain } from './namedUnits.mjs';
import { firstLine } from './redact.mjs';
import { main as shard } from './runShard.mjs';
import { main as verdict } from './verdict.mjs';

const { ONLY, LANES } = process.env;
const units = Boolean(ONLY) && isRelease(LANES ?? ''); // named units of one release lane, else named specs
const COMMANDS = { plan: units ? planUnitsMain : planMain, fetch: fetchLane, shard, clean, eye, mine: mineMain, claims: collectMain, verdict: units ? namedUnitsMain : ONLY ? namedVerdictMain : verdict, guard };
const [name, ...args] = process.argv.slice(2);
try {
  if (!Object.hasOwn(COMMANDS, name ?? '')) throw new Error(`usage: node runner/cli.mjs ${Object.keys(COMMANDS).join('|')} ...`);
  process.exitCode = await COMMANDS[name](args);
} catch (e) { console.log(`::error::${firstLine(e?.message)}`); process.exitCode = 1; }
