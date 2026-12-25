// The end of a job (tests-parallel-ci-2112, round 3): `node runner/cli.mjs clean <web|app|ios> i/N` removes the ONE studio this
// job made. Its workflow step runs after a red or a cancelled walk too.
//
// What may be deleted: a studio whose name, read from the stand now and not from a file, is exactly the name this run, attempt,
// lane and shard gave (stand-kit-...). It is asked for as its own owner, so no other account's studio is even seen, and it goes
// through the stand's deletion route only (POST /api/v1/test/cleanup-studio, which prod does not have), without the force
// header. The logins stay: that route does not delete them.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { STAND_SECRETS } from './fetchInputs.mjs';
import { parseShard } from './kitShard.mjs';
import { firstLine } from './redact.mjs';
import { KIT_PREFIX, jobEnv, pairFor, standProblem } from './runShard.mjs';

/** Pure: the studios of `seats` this job may delete: the exact own name, under the prefix. A name without the prefix throws. */
export function ownStudios(seats, name) {
  if (!String(name).startsWith(KIT_PREFIX) || name.length <= KIT_PREFIX.length) throw new Error(`clean: refused: the studio name of a run starts with ${KIT_PREFIX}`);
  return (seats ?? []).filter((s) => s?.studioId && s.studioName === name);
}

async function clean({ lane, i, root, env }) {
  const load = (f) => import(pathToFileURL(path.join(root, 'scripts', f)).href);
  const [{ standHosts }, { loadConfig, makeApi }, { PAIR_FILES, pairDir, studioMeOrNone }] = await Promise.all(['lib/stagingVmDeploy.mjs', 'stand-fill/api.mjs', 'stand-fill/pairs.mjs'].map(load));
  const why = standProblem(env, standHosts(env));
  if (why) throw new Error(`clean: refused: ${why}`);
  const pair = await pairFor({ load, env, lane, i });
  const file = path.join(pairDir(pair, env), `${PAIR_FILES.owner}.json`);
  if (!fs.existsSync(file)) return 0;
  const { email, password } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const cfg = loadConfig(env);
  const api = makeApi(cfg);
  const { studios: seats = [] } = await studioMeOrNone(api, await api.signIn(email, password));
  const own = ownStudios(seats, pair.studio);
  for (const { studioId } of own) {
    const res = await fetch(`${cfg.workerUrl}/api/v1/test/cleanup-studio`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Test-Cleanup-Token': cfg.cleanupToken }, body: JSON.stringify({ studioId }) });
    if (!res.ok) throw new Error(`clean: ${pair.studio} stays on the stand: HTTP ${res.status}`);
    if ((await res.json())?.deleted?.studioRowDeleted !== true) throw new Error(`clean: ${pair.studio} stays on the stand: the route did not delete it`);
  }
  if (seats.length > own.length) throw new Error(`clean: ${seats.length - own.length} studio(s) of this login do not carry the name of this run: left on the stand`);
  return own.length;
}

export async function main([lane, shard], { root = process.cwd(), env: outer = process.env, out = console.log } = {}) {
  const { i, n } = parseShard(shard);
  const env = jobEnv(outer);
  // no account folder: the job stopped before it made a studio
  const made = fs.existsSync(path.join(env.IZZI_SECRETS_DIR, 'stand-pass'));
  try {
    out(`clean ${lane} ${i}/${n}: ${made ? await clean({ lane, i, root, env }) : 0} studio(s) of this job removed`);
    return 0;
  } catch (e) { throw new Error(firstLine(e?.message, STAND_SECRETS.map((k) => env[k]).filter(Boolean))); }
}
