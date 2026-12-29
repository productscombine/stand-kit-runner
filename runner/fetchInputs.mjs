// The closed inputs of a run (tests-parallel-ci-2112): `node runner/cli.mjs fetch <web|app|ios>`.
//
// They are served per build under STAND_INPUTS_URL (`<url>/<build>/<file>`) to the bearer of STAND_INPUTS_KEY; both are secrets
// of this repository. The files go to $RUNNER_TEMP/stand-inputs, never into the checkout, a log line or an artifact:
//   inputs.json      { "build": "<build>", "target": "stand", "sha": "<source sha>", "files": { "<name>": "<sha256>" } }
//   kit-support.tgz  the helpers the kit imports that are not public (docs/deployment.md of the private repository, how it is made),
//                    made from the same source sha as this copy of the kit, or nothing is run
//   stand.env        the stand's addresses and keys, by the names of STAND_ENV below
//   app.apk          the stand APK of the build (lane app)
//   app-ios.zip      the simulator App.app of the build (lane ios)
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { EYE_FILE, eyeKeys, eyeOn, runOf } from './eye.mjs';
import { listOf } from './kitShard.mjs';

export const LANE_FILES = Object.freeze({
  web: ['kit-support.tgz', 'stand.env'],
  app: ['kit-support.tgz', 'stand.env', 'app.apk'],
  ios: ['kit-support.tgz', 'stand.env', 'app-ios.zip'],
});
/** The only names read from stand.env: a file that arrives over the network sets no other variable of the job. */
export const STAND_ENV = Object.freeze(['STAGING_WORKER_URL', 'STAGING_SUPABASE_URL', 'STAGING_SUPABASE_ANON_KEY', 'STAGING_SUPABASE_SERVICE_ROLE_KEY', 'TEST_CLEANUP_TOKEN', 'IZZI_STAGING_TARGET']);
/** The names whose values are hidden: the addresses and the switch are not secret, and masking `vm` would blur every line. */
export const STAND_SECRETS = Object.freeze(STAND_ENV.filter((k) => /KEY|TOKEN/.test(k)));
export const BUILD_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

/** Pure: stand.env as an object, only the names of STAND_ENV. */
export function parseStandEnv(text) {
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && STAND_ENV.includes(m[1])) out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return out;
}

/** Pure: the source sha a kit-support.tgz was made from (`git archive` writes it first in the tar), or null. */
export function supportSha(tgz) {
  let head;
  try { head = zlib.gunzipSync(tgz).subarray(512, 1024).toString('latin1'); } catch { return null; }
  return /^52 comment=([0-9a-f]{40})\n/.exec(head)?.[1] ?? null;
}

/** Pure: the source sha of a copy, from the subject of its commit (scripts/kitShard.mjs --copy writes it), or null. */
export const copySha = (subject) => /^kit copy of ([0-9a-f]{40})$/.exec(String(subject).trim())?.[1] ?? null;

/** The spec a model walks by a person's eye (tests/stand-pass/ntwalk-person.spec.ts), as the input «only» names it. */
export const PERSON_SPEC = 'person';
/** Pure: the run of such a walk and its own key, or null when this run is of no such spec. The door makes the same key from the same words. The list is read by listOf, as the first job reads it: a run it planned gets its eye. */
export function personOf({ lane, only, runId, attempt, key }) {
  if (!listOf(only).some((s) => s.replace(/^ntwalk-/, '') === PERSON_SPEC)) return null;
  if (!/^\d+$/.test(runId ?? '') || !/^\d+$/.test(attempt ?? '')) throw new Error('inputs: GITHUB_RUN_ID or GITHUB_RUN_ATTEMPT is not set');
  const run = `gh${runId}a${attempt}-${lane}`;
  return { run, key: crypto.createHmac('sha256', key).update(`person:${run}`).digest('hex') };
}

const ASK_AGAIN_MS = 20_000;
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

/**
 * Fetch the files of a lane into `dir`; `copy` is the source sha of the checkout the job runs from. `waitMs`: how long a file that is not there yet (HTTP 404)
 * is asked for again: a job may stand in the line for its machine before its build is made. Every error names a file or a setting, never a value or the address.
 */
export async function fetchInputs({ lane, build, url, key, dir, copy, waitMs = 0, get = fetch, log = console.log, now = Date.now, sleep = pause }) {
  const names = LANE_FILES[lane];
  if (!names) throw new Error(`inputs: no lane «${lane}»`);
  if (!BUILD_RE.test(build ?? '')) throw new Error('inputs: the build name may hold letters, digits, dot, dash and underscore only');
  const unset = [['STAND_INPUTS_URL', url], ['STAND_INPUTS_KEY', key]].filter(([, v]) => !v).map(([k]) => k);
  if (unset.length) throw new Error(`inputs: not set in the settings of this repository: ${unset.join(', ')} (a fork has neither): nothing was run`);
  if (!/^https:\/\//.test(url)) throw new Error('inputs: STAND_INPUTS_URL is not an https address: the key is not sent');
  const till = now() + waitMs;
  const read = async (name) => {
    let res;
    // a redirect is refused: the key goes to the configured host only
    try { res = await get(`${url.replace(/\/+$/, '')}/${build}/${name}`, { headers: { Authorization: `Bearer ${key}` }, redirect: 'error' }); } catch { throw new Error(`inputs: ${name}: no answer, or a redirect`); }
    if (res.status === 404 && now() < till) {
      log(`inputs: ${name} is not there yet, asked again for ${Math.ceil((till - now()) / 60_000)} min more`);
      await sleep(ASK_AGAIN_MS);
      return read(name);
    }
    if (!res.ok) throw new Error(`inputs: ${name}: HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  };
  let list;
  try { list = JSON.parse((await read('inputs.json')).toString('utf8')); } catch (e) { throw e instanceof SyntaxError ? new Error('inputs: inputs.json is not JSON') : e; }
  if (list.build !== build || list.target !== 'stand') throw new Error('inputs: inputs.json is not of this build, or does not name the stand as its target');
  if (!/^[0-9a-f]{40}$/.test(list.sha ?? '')) throw new Error('inputs: inputs.json names no source sha');
  if (list.sha !== copy) throw new Error(`inputs: they are of the source ${list.sha}, this copy of the kit is of ${copy ?? 'no source'}: send both from one sha`);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  await Promise.all(names.map(async (name) => {
    const body = await read(name);
    if (crypto.createHash('sha256').update(body).digest('hex') !== list.files?.[name]) throw new Error(`inputs: ${name}: its sha256 is not the one in inputs.json`);
    if (name === 'kit-support.tgz' && supportSha(body) !== list.sha) throw new Error(`inputs: ${name}: it was not made from the source sha in inputs.json`);
    fs.writeFileSync(path.join(dir, name), body, { mode: 0o600 });
    log(`inputs: ${name}, ${body.length} bytes`);
  }));
}

export async function main([lane], { root = process.cwd(), env = process.env, out = console.log, get = fetch } = {}) {
  if (!env.RUNNER_TEMP) throw new Error('inputs: RUNNER_TEMP is not set');
  const dir = path.join(env.RUNNER_TEMP, 'stand-inputs');
  const copy = copySha(execFileSync('git', ['log', '-1', '--format=%s'], { cwd: root, encoding: 'utf8' }));
  await fetchInputs({ lane, build: env.BUILD, url: env.STAND_INPUTS_URL, key: env.STAND_INPUTS_KEY, dir, copy, waitMs: (Number(env.INPUTS_WAIT_S) || 0) * 1000, get, log: out });
  const stand = parseStandEnv(fs.readFileSync(path.join(dir, 'stand.env'), 'utf8'));
  // GitHub takes these lines as commands and prints none of them; later lines of the job show *** for each value
  for (const k of STAND_SECRETS) if (stand[k]) out(`::add-mask::${stand[k]}`);
  const person = personOf({ lane, only: env.ONLY, runId: env.GITHUB_RUN_ID, attempt: env.GITHUB_RUN_ATTEMPT, key: env.STAND_INPUTS_KEY });
  if (person) {
    out(`::add-mask::${person.key}`);
    fs.writeFileSync(path.join(dir, 'person.json'), JSON.stringify({ url: env.STAND_INPUTS_URL.replace(/\/+$/, ''), ...person }), { mode: 0o600 });
  }
  if (eyeOn(env)) {
    // no later step of the job holds a secret of the repository: what lays the pictures gets the two keys of this run alone
    const keys = eyeKeys(env.STAND_INPUTS_KEY, runOf(env));
    for (const k of [keys.put, keys.seal]) out(`::add-mask::${k}`);
    fs.writeFileSync(path.join(dir, EYE_FILE), JSON.stringify({ url: env.STAND_INPUTS_URL.replace(/\/+$/, ''), run: runOf(env), ...keys }), { mode: 0o600 });
  }
  return 0;
}
