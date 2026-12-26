// The one command of the runner (tests-parallel-ci-2112). It is only ever started, never imported, so it asks no «am I the
// main module»: that question answered wrong ends a job with exit 0 and nothing done.
//   node runner/cli.mjs plan                           the jobs of a run of named specs, ONLY and LANES (kitShard.mjs)
//   node runner/cli.mjs fetch <web|app|ios>            the closed inputs (fetchInputs.mjs)
//   node runner/cli.mjs shard <web|app|ios|release-web|release-app> i/N [--dry]  one job (runShard.mjs)
//   node runner/cli.mjs clean <the same lane> i/N      the studios of this job go (cleanStudio.mjs)
//   node runner/cli.mjs verdict <folder>               the one verdict (verdict.mjs; with ONLY, of named specs: kitShard.mjs)
//   node runner/cli.mjs guard <folder>                 the guard of the public copy (copyGuard.mjs)
import { main as clean } from './cleanStudio.mjs';
import { main as guard } from './copyGuard.mjs';
import { main as fetchLane } from './fetchInputs.mjs';
import { namedVerdictMain, planMain } from './kitShard.mjs';
import { firstLine } from './redact.mjs';
import { main as shard } from './runShard.mjs';
import { main as verdict } from './verdict.mjs';

const COMMANDS = { plan: planMain, fetch: fetchLane, shard, clean, verdict: process.env.ONLY ? namedVerdictMain : verdict, guard };
const [name, ...args] = process.argv.slice(2);
try {
  if (!Object.hasOwn(COMMANDS, name ?? '')) throw new Error(`usage: node runner/cli.mjs ${Object.keys(COMMANDS).join('|')} ...`);
  process.exitCode = await COMMANDS[name](args);
} catch (e) { console.log(`::error::${firstLine(e?.message)}`); process.exitCode = 1; }
