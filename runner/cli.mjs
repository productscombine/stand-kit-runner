// The one command of the runner (tests-parallel-ci-2112). It is only ever started, never imported, so it asks no «am I the
// main module»: that question answered wrong ends a job with exit 0 and nothing done.
//   node runner/cli.mjs fetch <web|app|ios>            the closed inputs (fetchInputs.mjs)
//   node runner/cli.mjs shard <web|app|ios> i/N [--dry]  one shard (runShard.mjs)
//   node runner/cli.mjs clean <web|app|ios> i/N        the studio of this job goes (cleanStudio.mjs)
//   node runner/cli.mjs verdict <folder>               the one verdict (verdict.mjs)
//   node runner/cli.mjs guard <folder>                 the guard of the public copy (copyGuard.mjs)
import { main as clean } from './cleanStudio.mjs';
import { main as guard } from './copyGuard.mjs';
import { main as fetchLane } from './fetchInputs.mjs';
import { firstLine } from './redact.mjs';
import { main as shard } from './runShard.mjs';
import { main as verdict } from './verdict.mjs';

const COMMANDS = { fetch: fetchLane, shard, clean, verdict, guard };
const [name, ...args] = process.argv.slice(2);
try {
  if (!Object.hasOwn(COMMANDS, name ?? '')) throw new Error(`usage: node runner/cli.mjs ${Object.keys(COMMANDS).join('|')} ...`);
  process.exitCode = await COMMANDS[name](args);
} catch (e) { console.log(`::error::${firstLine(e?.message)}`); process.exitCode = 1; }
