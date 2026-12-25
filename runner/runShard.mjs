// One job of the matrix (tests-parallel-ci-2112): `node runner/cli.mjs shard <web|app|ios> i/N [--dry]`, from the root of the
// checkout, after the inputs are fetched and kit-support.tgz is unpacked over it.
//
// The walk is the kit's own command (scripts/screen-cases-android.mjs and scripts/screen-cases-ios.mjs `kit`), given the specs
// of this shard only: the seed of the shared order, the order of the walks and the playwright config stay the kit's. The shard
// gets a studio and logins of its own, named by the run and the shard, so no two jobs share an account.
//
// It writes $RUNNER_TEMP/shard-result/shard-<lane>-<i>.json, the only file a job uploads: spec names, verdicts, seconds and
// the native-only steps a walk stopped at (kind and step, read from its evidence). The output and the evidence stay on the machine. --dry walks nothing on the stand (P58_CDP_URL and P58_DRY_URL, or their iOS twins)
// and its result says «DRY», which the verdict never takes as green.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { STAND_SECRETS, parseStandEnv } from './fetchInputs.mjs';
import { PLATFORMS, kitSpecs, laneSpecs, parseShard, platformMap, readStops, readWeights, splitShards } from './kitShard.mjs';
import { firstLine, redact } from './redact.mjs';

/** The name every studio of a run starts with: a run deletes no other (cleanStudio.mjs). */
export const KIT_PREFIX = 'stand-kit-';

/** The environment of a job: the runner's own, the stand's names of stand.env, and account folders inside RUNNER_TEMP. */
export function jobEnv(outer, { dry = false } = {}) {
  const temp = outer.RUNNER_TEMP;
  if (!temp) throw new Error('RUNNER_TEMP is not set');
  const envFile = path.join(temp, 'stand-inputs/stand.env');
  const stand = dry || !fs.existsSync(envFile) ? {} : parseStandEnv(fs.readFileSync(envFile, 'utf8'));
  const env = { ...outer, ...stand, STAND_PASS_ENV: envFile, IZZI_ROOT: path.join(temp, 'izzi'), IZZI_SECRETS_DIR: path.join(temp, 'izzi-secrets') };
  // the kit's modules read these two when they are loaded
  Object.assign(process.env, { IZZI_ROOT: env.IZZI_ROOT, IZZI_SECRETS_DIR: env.IZZI_SECRETS_DIR });
  return env;
}

/** The logins and the studio of one job, named by the run, the attempt, the lane and the shard: no two jobs share them. */
export async function pairFor({ load, env, lane, i }) {
  if (!/^\d+$/.test(env.GITHUB_RUN_ID ?? '') || !/^\d+$/.test(env.GITHUB_RUN_ATTEMPT ?? '')) throw new Error('GITHUB_RUN_ID or GITHUB_RUN_ATTEMPT is not set');
  const [{ PLATFORM_PAIRS }, { shardPair }] = await Promise.all(['stand-fill/plan.mjs', 'lib/screenCasesQueue.mjs'].map(load));
  const target = lane === 'app' ? 'android' : lane;
  // the kit names a pair by the minute, one shard after another on one box; here every job of LANES may start in the same minute
  const run = `gh${env.GITHUB_RUN_ID}a${env.GITHUB_RUN_ATTEMPT}-${lane}`;
  return { ...shardPair(PLATFORM_PAIRS.find((p) => p.key === target) ?? PLATFORM_PAIRS[0], { run, i, target }), studio: `${KIT_PREFIX}${run}-s${i}` };
}

/** Pure: why this run may not start, or null. Every address must be the stand's own, as the kit's resolver names it. */
export function standProblem(env, hosts) {
  const same = (a, b) => { try { return new URL(a).origin === new URL(b).origin; } catch { return false; } };
  if (!same(env.STAGING_WORKER_URL, hosts.api)) return 'STAGING_WORKER_URL is not the stand';
  if (!same(env.STAGING_SUPABASE_URL, hosts.auth)) return 'STAGING_SUPABASE_URL is not the sign-in of the stand';
  if (env.PLAYWRIGHT_BASE_URL && !same(env.PLAYWRIGHT_BASE_URL, hosts.front)) return 'PLAYWRIGHT_BASE_URL is not the front of the stand';
  return null;
}

/** Pure: playwright's JSON report as one row per asked spec. A spec that did not run, or only skipped, is not a pass. */
export function specRows(report, specs) {
  const tests = [];
  const visit = (suite, file) => {
    const f = suite.file ?? file;
    for (const s of suite.specs ?? []) for (const t of s.tests ?? []) tests.push({ file: path.posix.basename(String(s.file ?? f).replaceAll('\\', '/')), ...t });
    for (const x of suite.suites ?? []) visit(x, f);
  };
  for (const s of report?.suites ?? []) visit(s, s.file);
  return specs.map((spec) => {
    const own = tests.filter((t) => t.file === spec);
    const results = own.flatMap((t) => t.results ?? []);
    const seconds = Math.round(results.reduce((x, r) => x + (r.duration ?? 0), 0) / 1000);
    const bad = own.find((t) => !['expected', 'skipped'].includes(t.status));
    if (bad) return { spec, verdict: 'FAIL', seconds, why: (bad.results ?? []).map((r) => r.error?.message).find(Boolean) ?? bad.status };
    if (!own.some((t) => t.status === 'expected')) return { spec, verdict: 'NOT RUN', seconds, why: own.length ? own.flatMap((t) => t.annotations ?? []).map((a) => a.description).find(Boolean) ?? 'skipped' : report?.errors?.[0]?.message ?? 'no test of it in the report' };
    return { spec, verdict: 'PASS', seconds, why: null, tests: own.filter((t) => t.status === 'expected').length };
  });
}

const specId = (spec) => spec.replace(/^ntwalk-|\.spec\.ts$/g, '');
/** Files of the evidence folder that carry p77's name and are no evidence of its walk: the shared order, the report of the seed. */
const NOT_EVIDENCE = ['p77-state.json', 'p77-seed.json'];

/**
 * The evidence a spec left in `dir`, parsed: <id>.json, or <id>-<more>.json (one file per test of the spec, or per phase of p77).
 * A file belongs to the longest spec id it starts with: cli-list-seat2.json is never the evidence of cli-list. One that does not
 * parse was cut in the middle and is none.
 */
export function evidenceOf(dir, spec, kit) {
  if (!dir || !fs.existsSync(dir)) return [];
  const ids = kit.map(specId);
  const owner = (name) => ids.filter((id) => name === id || name.startsWith(`${id}-`)).sort((a, b) => b.length - a.length)[0];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json') && !NOT_EVIDENCE.includes(f) && owner(f.slice(0, -'.json'.length)) === specId(spec))
    .flatMap((f) => { try { return [JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))]; } catch { return []; } });
}

/**
 * Pure: the native-only stops of a spec, [{ kind, step }]. The kit writes one in three forms: `nativeOnly` (ordersWalk.ts nativeStop,
 * for shellWalk.ts too), the note of a check (a walk that goes on after it), the note of a flow (p77). A note is the message of
 * kit.ts NativeOnlyStop, which holds the reason and not the kind: `kinds` is the kit's list { <kind>: { why } }. A reason not in
 * it is the kind «unknown», which no map names. What the walk skips for lack of data on the stand, on the web too, is no stop.
 */
export function stopsOf(files, kinds = {}) {
  const found = files.flatMap((e) => [
    ...(e?.nativeOnly ?? []).map((s) => ({ kind: String(s?.kind ?? 'unknown'), step: String(s?.step ?? 'a step with no name') })),
    ...[...(e?.checks ?? []), ...(e?.flows ?? [])].map((c) => /^native-only on \w+: ([\s\S]+)$/.exec(c?.note ?? '')?.[1]).filter(Boolean).map((text) => {
      const [kind, k] = Object.entries(kinds).find(([, x]) => text.includes(`: ${x.why}; lacks: `)) ?? ['unknown'];
      return { kind, step: text.slice(0, text.indexOf(k ? `: ${k.why}; lacks: ` : ': ')) };
    }),
  ]);
  return [...new Map(found.map((s) => [JSON.stringify([s.kind, s.step]), s])).values()];
}

/** Pure: is some script of the built app naming this host? The iOS bundle id is one for the stand and prod, so its code is read. */
export function appNames(dir, host) {
  return fs.readdirSync(dir, { recursive: true }).some((f) => /\.js$/.test(String(f)) && fs.readFileSync(path.join(dir, String(f)), 'utf8').includes(host));
}

async function walk({ lane, i, specs, dry, root, temp, env, secrets, log }) {
  const load = (f) => import(pathToFileURL(path.join(root, 'scripts', f)).href);
  const target = lane === 'app' ? 'android' : lane;
  if (!dry) {
    const { standHosts } = await load('lib/stagingVmDeploy.mjs');
    const hosts = standHosts(env);
    const why = standProblem(env, hosts);
    if (why) throw new Error(`the run was refused: ${why}`);
    if (lane === 'ios' && !(env.IOS_APP_PATH && appNames(env.IOS_APP_PATH, new URL(hosts.api).host))) throw new Error('the run was refused: the iOS app is not a build of the stand');
    // the stand on the VM is off when idle: asked before the job makes anything; an answer of any status is a stand that is on
    if (hosts.target === 'vm') {
      const { STAND_UP_CMD, requireStandAwake } = await load('lib/standAwake.mjs');
      if (!(await requireStandAwake(hosts.health)).ok) throw new Error(`the stand is off: this is no verdict on the build. Wake it on the laptop (${STAND_UP_CMD}), then press «Re-run failed jobs»`);
    }
  }
  const accounts = (dir) => { for (const f of fs.readdirSync(dir)) if (f.endsWith('.json')) { const a = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); secrets.push(a.password, a.email); } return dir; };
  const fresh = async () => {
    const [{ loadConfig, makeApi }, { ensurePair, pairDir }, { fillSettings }, { fillCatalogAndClients }, { FILES }] = await Promise.all(
      ['stand-fill/api.mjs', 'stand-fill/pairs.mjs', 'stand-fill/settings.mjs', 'stand-fill/catalog.mjs', 'stand-fill/accounts.mjs'].map(load));
    const pair = await pairFor({ load, env, lane, i });
    try { await ensurePair(makeApi(loadConfig(env)), pair, { fillSettings, fillCatalogAndClients, files: FILES, env }); } finally { if (fs.existsSync(pairDir(pair, env))) accounts(pairDir(pair, env)); }
    return pairDir(pair, env);
  };
  const reportFile = path.join(temp, 'report.json');
  let output = '';
  const spawnShard = (args, opts) => new Promise((resolve) => {
    const child = spawn('npx', [...args, '--trace=off', '--reporter=list,json'], { cwd: root, env: { ...opts.env, PLAYWRIGHT_JSON_OUTPUT_FILE: reportFile } });
    const take = (d) => { output += d; fs.appendFileSync(opts.logFile, d); };
    child.stdout.on('data', take); child.stderr.on('data', take);
    child.on('error', () => resolve({ exit: 1, output }));
    child.on('close', (code) => resolve({ exit: code ?? 1, output }));
  });
  const { kit, IOS_NEEDS } = await load(lane === 'ios' ? 'screen-cases-ios.mjs' : 'screen-cases-android.mjs');
  const kinds = IOS_NEEDS ?? (await load('lib/screenCasesQueue.mjs')).NATIVE_ONLY;
  const io = { env, log, spawnShard, ...(dry ? {} : { fresh }) };
  const args = ['--shard', '1/1', '--out', path.join(temp, 'kit'), ...(dry ? ['--dry'] : [])];
  let exit;
  if (lane === 'ios') exit = await kit(args, { ...io, targets: { specs: Object.fromEntries(specs.map((s) => [s, true])) } });
  else {
    const map = JSON.parse(fs.readFileSync(path.join(root, 'tests/stand-pass/screen-cases.json'), 'utf8'));
    exit = await kit(['--target', target, ...args], { ...io, map: { ...map, cases: map.cases.filter((c) => specs.includes(c.spec)) } });
  }
  // a kit that does not load leaves no report: the reason is the first error of its output
  if (!fs.existsSync(reportFile)) log(`playwright made no report: ${firstLine(/^.*Error.*$/m.exec(output)?.[0], secrets)}`);
  // the kit runs this shard as its shard 1 of 1, and gives the walks this folder as STAND_PASS_OUT
  return { exit, report: fs.existsSync(reportFile) ? JSON.parse(fs.readFileSync(reportFile, 'utf8')) : null, evidence: path.join(temp, 'kit/shard-1/evidence'), kinds };
}

export async function main(argv, { root = process.cwd(), env: outer = process.env, out = console.log, run = walk } = {}) {
  const [lane, shard] = argv;
  const dry = argv.includes('--dry');
  const { i, n } = parseShard(shard);
  const temp = outer.RUNNER_TEMP;
  if (!temp) throw new Error('shard: RUNNER_TEMP is not set');
  const specs = splitShards(laneSpecs(root, lane), n, readWeights(path.join(root, 'weights.json')))[i - 1];
  const secrets = [];
  const say = (line) => out(redact(line, secrets));
  let rows = specs.map((spec) => ({ spec, verdict: 'NOT RUN', seconds: 0, why: null, notExercised: null }));
  let exit = 1;
  let thrown = null;
  try {
    const env = jobEnv(outer, { dry });
    for (const k of STAND_SECRETS) if (env[k]) secrets.push(env[k]);
    const r = await run({ lane, i, specs, dry, root, temp, env, secrets, log: say });
    exit = r.exit;
    const kit = kitSpecs(root);
    rows = specRows(r.report, specs).map((row) => {
      const files = evidenceOf(r.evidence, row.spec, kit);
      // a spec of two tests leaves two files: a stop in a lost one would pass in silence
      const whole = files.length > 0 && files.length >= (row.tests ?? 0);
      return { ...row, notExercised: whole ? stopsOf(files, r.kinds).map((s) => ({ kind: firstLine(s.kind, secrets), step: firstLine(s.step, secrets) })) : null };
    });
  } catch (e) { thrown = e; }
  if (thrown) say(`shard ${lane} ${i}/${n}: ${firstLine(thrown.message, secrets)}`);
  for (const r of rows) say(`${r.verdict} ${r.spec} ${r.seconds} s${r.why ? `: ${firstLine(r.why, secrets)}` : ''}`);
  const map = platformMap(root)[lane];
  const said = rows.filter((r) => r.verdict === 'PASS').map((r) => readStops(lane, r.spec, r.notExercised, map[r.spec]));
  for (const line of said.flatMap((s) => [...s.listed, ...s.why])) say(line);
  const verdict = dry ? 'DRY' : exit === 0 && !thrown && rows.every((r) => r.verdict === 'PASS') && !said.some((s) => s.why.length) ? 'GREEN' : 'RED';
  const dir = path.join(temp, 'shard-result');
  fs.mkdirSync(dir, { recursive: true });
  // no reason here: it is in the log, redacted; this file is public as it is, and the step of a stop came through redact() above
  fs.writeFileSync(path.join(dir, `shard-${lane}-${i}.json`), `${JSON.stringify({ lane, i, n, build: outer.BUILD ?? null, sha: outer.GITHUB_SHA ?? null, verdict, specs: rows.map(({ spec, verdict: v, seconds, notExercised }) => ({ spec, verdict: v, seconds, notExercised })) }, null, 1)}\n`);
  out(`shard ${lane} ${i}/${n}: ${verdict}, ${PLATFORMS[lane]}: passed ${said.filter((s) => s.passed).length}, not exercised ${said.filter((s) => s.listed.length).length}, of ${rows.length}`);
  return dry ? exit : verdict === 'GREEN' ? 0 : 1;
}
