// The end of a job (tests-parallel-ci-2112, round 3): `node runner/cli.mjs clean <lane> i/N` removes the ONE studio this
// job made; a release job removes every studio its groups made. Its workflow step runs after a red or a cancelled walk too.
//
// What may be deleted: a studio whose name, read from the stand now and not from a file, is exactly the name this run, attempt,
// lane and shard gave (stand-kit-...). It is asked for as its own owner, so no other account's studio is even seen, and it goes
// through the stand's deletion route only (POST /api/v1/test/cleanup-studio, which prod does not have), without the force
// header. The logins stay: that route does not delete them.
//
// A release job: the names are in made.json of each unit, written before the studio is made, and one of them is deleted only when it
// also starts with the prefix of this job. A seed cut after the sign-up leaves no account file; the login is the job's own throwaway,
// so it is given a new password and asked like the others.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { STAND_SECRETS } from './fetchInputs.mjs';
import { isRelease, parseShard } from './kitShard.mjs';
import { firstLine } from './redact.mjs';
import { KIT_PREFIX, jobEnv, pairFor, releaseNames, standProblem, unitAccounts } from './runShard.mjs';

/** Pure: the studios of `seats` this job may delete: the exact own name, under the prefix. A name without the prefix throws. */
export function ownStudios(seats, name) {
  if (!String(name).startsWith(KIT_PREFIX) || name.length <= KIT_PREFIX.length) throw new Error(`clean: refused: the studio name of a run starts with ${KIT_PREFIX}`);
  return (seats ?? []).filter((s) => s?.studioId && s.studioName === name);
}

/** Pure: the studios of `seats` a release job may delete: a name of its made.json that starts with its prefix and a space. */
export function madeStudios(seats, made, prefix) {
  if (!new RegExp(`^${KIT_PREFIX}gh\\d+a\\d+-release-(web|app)-s\\d+$`).test(prefix)) throw new Error('clean: refused: the prefix is not that of a release job');
  return (seats ?? []).filter((s) => s?.studioId && made.includes(s.studioName) && s.studioName.startsWith(`${prefix} `));
}

/** One studio goes by the deletion route of the stand; null, or why it stays. */
async function remove(cfg, studioId, name) {
  const res = await fetch(`${cfg.workerUrl}/api/v1/test/cleanup-studio`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Test-Cleanup-Token': cfg.cleanupToken }, body: JSON.stringify({ studioId }) });
  if (!res.ok) return `clean: ${name} stays on the stand: HTTP ${res.status}`;
  return (await res.json())?.deleted?.studioRowDeleted === true ? null : `clean: ${name} stays on the stand: the route did not delete it`;
}

/** The stand's modules, once its addresses are the stand's own. */
async function standOf({ root, env }) {
  const load = (f) => import(pathToFileURL(path.join(root, 'scripts', f)).href);
  const [{ standHosts }, { loadConfig, makeApi }, { PAIR_FILES, pairDir, studioMeOrNone }] = await Promise.all(['lib/stagingVmDeploy.mjs', 'stand-fill/api.mjs', 'stand-fill/pairs.mjs'].map(load));
  const why = standProblem(env, standHosts(env));
  if (why) throw new Error(`clean: refused: ${why}`);
  const cfg = loadConfig(env);
  return { load, cfg, api: makeApi(cfg), PAIR_FILES, pairDir, studioMeOrNone };
}

export const CLEAN_AT_ONCE = 6;
/** The studios of a release job. One that cannot be removed stops no other; the first reason is thrown at the end. */
async function cleanRelease({ lane, i, root, env, temp, secrets }) {
  const { prefix } = releaseNames({ env, lane, i });
  const units = fs.readdirSync(temp).map((d) => path.join(temp, d)).flatMap((dir) => { try { return [{ dir, made: JSON.parse(fs.readFileSync(path.join(dir, 'made.json'), 'utf8')) }]; } catch { return []; } });
  if (!units.some((u) => u.made.studios?.length)) return 0;
  const { cfg, api, studioMeOrNone } = await standOf({ root, env });
  /** A login whose account file was never written; null = it was never made. */
  const ownAgain = async (email) => {
    if (!email.startsWith(KIT_PREFIX) || !email.endsWith('@izzi-test.local')) throw new Error('clean: refused: a login that is not of a run');
    const user = await api.findUser(email);
    if (!user) return null;
    const word = crypto.randomBytes(18).toString('base64url');
    secrets.push(word);
    const res = await fetch(`${cfg.supabaseUrl}/auth/v1/admin/users/${user.id}`, { method: 'PUT', headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ password: word }) });
    if (!res.ok) throw new Error(`clean: a login of this job does not open: HTTP ${res.status}`);
    return word;
  };
  let gone = 0; const kept = []; const other = new Set();
  /** The logins of the job, a few at a time: one after another they held the machine for 3.5 to 5.5 minutes. */
  const asks = [];
  for (const { dir, made: { studios = [], logins = [] } } of units) {
    const files = new Map(unitAccounts(dir).map((a) => [a.email, a.password]));
    for (const p of files.values()) secrets.push(p);
    for (const email of logins) asks.push(async () => {
      try {
        const word = files.get(email) ?? await ownAgain(email);
        if (!word) return;
        const { studios: seats = [] } = await studioMeOrNone(api, await api.signIn(email, word));
        const own = madeStudios(seats, studios, prefix);
        for (const s of seats) if (!own.includes(s)) other.add(s.studioId);
        for (const s of own) { const why = await remove(cfg, s.studioId, s.studioName); if (why) kept.push(why); else gone += 1; }
      } catch (e) { kept.push(e.message); }
    });
  }
  await Promise.all(Array.from({ length: CLEAN_AT_ONCE }, async () => { for (let ask = asks.shift(); ask; ask = asks.shift()) await ask(); }));
  if (other.size) kept.push(`clean: ${other.size} studio(s) of these logins do not carry a name this job gave: left on the stand`);
  if (kept.length) throw new Error(`${firstLine(kept[0])} (${gone} removed, ${kept.length} fault(s))`);
  return gone;
}

async function clean({ lane, i, root, env }) {
  const stand = await standOf({ root, env });
  // an iPhone job may have made a second studio, for the walks the phone hung in; one that cannot go does not keep the other
  let gone = 0; let fault = null;
  for (const again of lane === 'ios' ? [false, true] : [false]) try { gone += await cleanPair(stand, { lane, i, env, again }); } catch (e) { fault ??= e; }
  if (fault) throw fault;
  return gone;
}

async function cleanPair({ load, cfg, api, PAIR_FILES, pairDir, studioMeOrNone }, { lane, i, env, again }) {
  const pair = await pairFor({ load, env, lane, i, again });
  const file = path.join(pairDir(pair, env), `${PAIR_FILES.owner}.json`);
  if (!fs.existsSync(file)) return 0;
  const { email, password } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const { studios: seats = [] } = await studioMeOrNone(api, await api.signIn(email, password));
  const own = ownStudios(seats, pair.studio);
  for (const { studioId } of own) { const why = await remove(cfg, studioId, pair.studio); if (why) throw new Error(why); }
  if (seats.length > own.length) throw new Error(`clean: ${seats.length - own.length} studio(s) of this login do not carry the name of this run: left on the stand`);
  return own.length;
}

export async function main([lane, shard], { root = process.cwd(), env: outer = process.env, out = console.log } = {}) {
  const { i, n } = parseShard(shard);
  const env = jobEnv(outer);
  const secrets = STAND_SECRETS.map((k) => env[k]).filter(Boolean);
  const temp = path.join(env.RUNNER_TEMP, 'release');
  // no account folder: the job stopped before it made a studio
  const made = fs.existsSync(isRelease(lane) ? temp : path.join(env.IZZI_SECRETS_DIR, 'stand-pass'));
  try {
    out(`clean ${lane} ${i}/${n}: ${!made ? 0 : isRelease(lane) ? await cleanRelease({ lane, i, root, env, temp, secrets }) : await clean({ lane, i, root, env })} studio(s) of this job removed`);
    return 0;
  } catch (e) { throw new Error(firstLine(e?.message, secrets)); }
}
