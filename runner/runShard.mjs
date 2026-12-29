// One job of the matrix (tests-parallel-ci-2112): `node runner/cli.mjs shard <lane> i/N [--dry]`, from the root of the
// checkout, after the inputs are fetched and kit-support.tgz is unpacked over it.
//
// The walk is the kit's own command (scripts/screen-cases-android.mjs and scripts/screen-cases-ios.mjs `kit`), given the specs
// of this shard only: the seed of the shared order, the order of the walks and the playwright config stay the kit's. The shard
// gets a studio and logins of its own, named by the run and the shard, so no two jobs share an account.
//
// It writes $RUNNER_TEMP/shard-result/shard-<lane>-<i>.json, the only file a job uploads: spec names, verdicts, seconds and
// the native-only steps a walk stopped at (kind and step, read from its evidence), and for the web lanes the build the site of the stand
// said it is (`sites`, asked before the units). The output and the evidence stay on the machine. --dry walks nothing on the stand (P58_CDP_URL and P58_DRY_URL, or their iOS twins)
// and its result says «DRY», which the verdict never takes as green.
//
// A run of named specs (the input «only», here ONLY) gives each job one spec: job i of a lane walks the i-th of the list.
//
// A job of release-web or release-app walks groups of tests/stand-pass/release, each at one width, by the kit's own
// runner (release/group.ts): it makes the studio of the group, walks its steps and writes result.json and made.json into a folder of
// its own, $RUNNER_TEMP/release/<group>-<width>. The report of the job names each unit and each step with its verdict and seconds.
// A spec, or a step of a group, that ended well and wrote no result is red here; the walks that write none by design are NO_RESULT of kitShard.mjs.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { pathToFileURL } from 'node:url';
import { eyeEnv } from './eye.mjs';
import { STAND_SECRETS, parseStandEnv } from './fetchInputs.mjs';
import { KIT_DIR, NO_RESULT, PLATFORMS, WEB_LANES, isRelease, kitSpecs, laneSpecs, namedJobs, parseShard, platformMap, readStops, readWeights, releaseKit, splitShards, unitKey, unitOf } from './kitShard.mjs';
import { namedUnit } from './namedUnits.mjs';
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

/** The number and the attempt of this run, as every name a job gives starts; a run with none makes nothing. */
function runName(env) {
  if (!/^\d+$/.test(env.GITHUB_RUN_ID ?? '') || !/^\d+$/.test(env.GITHUB_RUN_ATTEMPT ?? '')) throw new Error('GITHUB_RUN_ID or GITHUB_RUN_ATTEMPT is not set');
  return `gh${env.GITHUB_RUN_ID}a${env.GITHUB_RUN_ATTEMPT}`;
}

/** What a release job gives group.ts: `run` stands in every login, `prefix` starts every studio, and no other job has either. */
export function releaseNames({ env, lane, i }) {
  const run = `${runName(env)}-${lane}-s${i}`;
  return { run, prefix: `${KIT_PREFIX}${run}` };
}
/** The folder of one unit of a job: its accounts, evidence and logs stay in it. */
export const unitDir = (temp, { group, width }) => path.join(temp, 'release', `${group}-${width}`);
/** The account files the seeds of a unit left, parsed. One that does not parse was cut in the middle and is none. */
export function unitAccounts(dir) {
  const at = path.join(dir, 'accounts');
  return !fs.existsSync(at) ? [] : fs.readdirSync(at, { recursive: true }).map(String).filter((f) => f.endsWith('.json'))
    .flatMap((f) => { try { return [JSON.parse(fs.readFileSync(path.join(at, f), 'utf8'))]; } catch { return []; } }).filter((a) => a?.email && a?.password);
}

/** The logins and the studio of one job, named by the run, the attempt, the lane and the shard: no two jobs share them. */
export async function pairFor({ load, env, lane, i, again = false }) {
  const name = runName(env);
  const [{ PLATFORM_PAIRS }, { shardPair }] = await Promise.all(['stand-fill/plan.mjs', 'lib/screenCasesQueue.mjs'].map(load));
  const target = lane === 'app' ? 'android' : lane;
  // the kit names a pair by the minute, one shard after another on one box; here every job of LANES may start in the same minute
  const run = `${name}-${lane}${again ? '-again' : ''}`;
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

const listIn = (e, name) => (Array.isArray(e?.[name]) ? e[name] : []);
/** Pure: does an evidence file hold a result? A file of a walk that was cut before its first check, or with no list the kit writes, says nothing. */
export const hasResult = (e) => ['checks', 'flows', 'nativeOnly'].some((name) => listIn(e, name).some((row) => row && typeof row === 'object'));

/**
 * Pure: the native-only stops of a spec, [{ kind, step }]. The kit writes one in three forms: `nativeOnly` (ordersWalk.ts nativeStop,
 * for shellWalk.ts too), the note of a check (a walk that goes on after it), the note of a flow (p77). A note is the message of
 * kit.ts NativeOnlyStop, which holds the reason and not the kind: `kinds` is the kit's list { <kind>: { why } }. A reason not in
 * it is the kind «unknown», which no map names. What the walk skips for lack of data on the stand, on the web too, is no stop.
 */
export function stopsOf(files, kinds = {}) {
  const found = files.flatMap((e) => [
    ...listIn(e, 'nativeOnly').map((s) => ({ kind: String(s?.kind ?? 'unknown'), step: String(s?.step ?? 'a step with no name') })),
    ...[...listIn(e, 'checks'), ...listIn(e, 'flows')].map((c) => /^native-only on \w+: ([\s\S]+)$/.exec(c?.note ?? '')?.[1]).filter(Boolean).map((text) => {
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

/** The closed helpers of the kit, by their path under scripts. */
const scriptsOf = (root) => (f) => import(pathToFileURL(path.join(root, 'scripts', f)).href);

/** What stands before every walk of every lane, before a job makes anything: the addresses are the stand's own, and it is on. */
async function standReady({ load, env, lane }) {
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
  return hosts;
}

async function walk({ lane, i, specs, dry, root, temp, env: own, secrets, log, again = false }) {
  const env = again ? { ...own, IOS_APP_ANEW: '1' } : own;
  const load = scriptsOf(root);
  const target = lane === 'app' ? 'android' : lane;
  const hosts = dry ? null : await standReady({ load, env, lane });
  const sites = hosts && WEB_LANES.includes(lane) ? [await standBuild(hosts.front)] : [];
  const accounts = (dir) => { for (const f of fs.readdirSync(dir)) if (f.endsWith('.json')) { const a = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); secrets.push(a.password, a.email); } return dir; };
  const fresh = async () => {
    const [{ loadConfig, makeApi }, { ensurePair, pairDir }, { fillSettings }, { fillCatalogAndClients }, { FILES }] = await Promise.all(
      ['stand-fill/api.mjs', 'stand-fill/pairs.mjs', 'stand-fill/settings.mjs', 'stand-fill/catalog.mjs', 'stand-fill/accounts.mjs'].map(load));
    const pair = await pairFor({ load, env, lane, i, again });
    try { await ensurePair(makeApi(loadConfig(env)), pair, { fillSettings, fillCatalogAndClients, files: FILES, env }); } finally { if (fs.existsSync(pairDir(pair, env))) accounts(pairDir(pair, env)); }
    return pairDir(pair, env);
  };
  const kitDir = path.join(temp, again ? 'kit-again' : 'kit');
  const reportFile = path.join(temp, again ? 'report-again.json' : 'report.json');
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
  const args = ['--shard', '1/1', '--out', kitDir, ...(dry ? ['--dry'] : [])];
  let exit;
  if (lane === 'ios') exit = await kit(args, { ...io, targets: { specs: Object.fromEntries(specs.map((s) => [s, true])) } });
  else {
    const map = JSON.parse(fs.readFileSync(path.join(root, 'tests/stand-pass/screen-cases.json'), 'utf8'));
    exit = await kit(['--target', target, ...args], { ...io, map: { ...map, cases: map.cases.filter((c) => specs.includes(c.spec)) } });
  }
  // a kit that does not load leaves no report: the reason is the first error of its output
  if (!fs.existsSync(reportFile)) log(`playwright made no report: ${firstLine(/^.*Error.*$/m.exec(output)?.[0], secrets)}`);
  // the kit runs this shard as its shard 1 of 1, and gives the walks this folder as STAND_PASS_OUT
  return { exit, report: fs.existsSync(reportFile) ? JSON.parse(fs.readFileSync(reportFile, 'utf8')) : null, evidence: path.join(kitDir, 'shard-1/evidence'), kinds, sites };
}

/** What the driver of the iPhone says when the phone answered nothing for two minutes: the machine was too busy, or the page stood still. */
const HUNG = /remote Safari debugger did not respond/i;
/** The same on an Intel Mac, where a simulator starves for minutes (28.12: 5 reds of a part that an Apple Mac walked green on the same code): the app's page never came up, or the walk ran out of its time. */
const STARVED = /no WEBVIEW context after|Test timeout of \d+ms exceeded/i;
const onIntelMac = () => process.platform === 'darwin' && process.arch === 'x64';
/** Pure: is this row a walk the phone hung in? Only on the iPhone, and only on these errors: every other fall stays a fall. */
export const isHung = (lane, row, isIntel = onIntelMac()) => lane === 'ios' && row?.verdict === 'FAIL' && (HUNG.test(row.why ?? '') || (isIntel && STARVED.test(row.why ?? '')));

const SITE_SHA = /^[0-9a-f]{7,40}$/;
const VERDICTS = ['PASS', 'FAIL', 'NOT RUN', 'DRY'];
/**
 * Pure: one unit as the report of the job names it, from the result.json group.ts left (null = none) and its exit code. The steps are
 * those of groups.ts: one the file does not hold did not run, and a word that is no verdict of group.ts (a skip) is not a pass, nor is a
 * passed step that does not say how many checks it left open.
 */
export function unitRow({ group, width, steps, result, exit }) {
  const own = result?.id === group && result?.width === width && Array.isArray(result.steps) ? result.steps : [];
  const count = (n) => (Number.isFinite(n) && n > 0 ? Math.round(n) : 0);
  const rows = steps.map(({ shard, env }, k) => {
    const r = own[k]?.shard === shard && JSON.stringify(own[k].env) === JSON.stringify(env) ? own[k] : null;
    const told = VERDICTS.includes(r?.verdict) && (r.verdict !== 'PASS' || (Number.isInteger(r.open) && r.open >= 0));
    return { shard, env, verdict: !r ? 'NOT RUN' : told ? r.verdict : 'FAIL', seconds: count(r?.seconds), open: count(r?.open) };
  });
  const all = (v) => rows.length > 0 && rows.every((r) => r.verdict === v);
  const whole = exit === 0 && own.length === rows.length;
  const verdict = whole && all('PASS') ? 'PASS' : whole && all('DRY') ? 'DRY' : !rows.length || all('NOT RUN') ? 'NOT RUN' : 'FAIL';
  return { group, width, verdict, seconds: rows.reduce((n, r) => n + r.seconds, 0), open: rows.reduce((n, r) => n + r.open, 0), steps: rows };
}

/** Pure: « , could not check: <group> <n>, ...» of the units that left something unchecked, or nothing. */
export function openText(units) {
  const by = new Map();
  for (const u of units) if (u.open > 0) by.set(u.group, (by.get(u.group) ?? 0) + u.open);
  return by.size ? `, could not check: ${[...by].sort(([a], [b]) => (a < b ? -1 : 1)).map(([g, n]) => `${g} ${n}`).join(', ')}` : '';
}

/** group.ts for one unit. Its own lines (no reason, no address, no login) go to the log; all it prints stays in job.txt of the machine. */
function groupRun({ args, cwd, env, file, line }) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd, env });
    const keep = (l) => fs.appendFileSync(file, `${l}\n`);
    readline.createInterface({ input: child.stdout }).on('line', (l) => { keep(l); if (l.startsWith('GROUP ')) line(l); });
    readline.createInterface({ input: child.stderr }).on('line', keep);
    child.on('error', () => resolve(1));
    child.on('close', (code) => resolve(code ?? 1));
  });
}

/**
 * The evidence files of a unit that a step may write, by name with their stamp. The state one step leaves for another is no result. `out` and
 * `out/w<width>` are where group.ts keeps them (widths.ts widthDir).
 */
function resultStamps(dir, width) {
  const at = path.join(dir, 'out', ...(/^\d+$/.test(width) ? [`w${width}`] : []));
  if (!fs.existsSync(at)) return new Map();
  return new Map(fs.readdirSync(at).filter((f) => f.endsWith('.json') && !/^(fresh|.+-state)\.json$/.test(f)).map((f) => { const s = fs.statSync(path.join(at, f)); return [f, `${s.mtimeMs}/${s.size}`]; }));
}
/**
 * Reads the lines of group.ts as they come: `silent` = the numbers of the steps that passed and wrote no result, told by `say` as each ends.
 * group.ts walks one step after another and says its line when the step is over, so what changed since the line before is its own.
 */
export function silentSteps({ dir, width, group, say }) {
  const silent = new Set();
  let before = resultStamps(dir, width);
  return { silent, line: (l) => {
    const m = /^GROUP \S+ \S+ STEP (\d+)\/\d+ (\S+) \S+ (PASS|FAIL|NOT RUN|DRY) \d+(?: |$)/.exec(l);
    if (!m) return;
    const now = resultStamps(dir, width);
    const wrote = [...now].some(([f, stamp]) => before.get(f) !== stamp);
    before = now;
    if (m[3] !== 'PASS' || wrote || Object.hasOwn(NO_RESULT, m[2])) return;
    silent.add(Number(m[1]));
    say(`FAIL ${group} ${width}: ${m[2]} ended well, no result written`);
  } };
}

/** The build that stands on the stand: the walks compare the page and the APK with it (P14_SHA), and the verdict names it. A lost answer is asked again. */
async function standBuild(front, sleep = (t) => new Promise((r) => setTimeout(r, t))) {
  let sha;
  for (let k = 0; k < 3 && !SITE_SHA.test(sha ?? ''); k += 1) {
    if (k) await sleep(2000);
    try { sha = (await (await fetch(`${front}/version.json`, { redirect: 'error', signal: AbortSignal.timeout(20_000) })).json())?.build?.sha; } catch { /* said below */ }
  }
  if (!SITE_SHA.test(sha ?? '')) throw new Error('the front of the stand does not say which build it is (version.json): nothing was walked');
  return sha;
}

/** How many units of a lane one machine walks at once. The Android has one emulator; a browser walk waits for the page most of its time. */
export const AT_ONCE = { 'release-web': 2, 'release-app': 1 };
/**
 * The units of one release job, AT_ONCE of them together, each in its own process, folder and studio; two never start closer than `pause`.
 * `done(row)` is called after each, so a job cut in the middle still says what it walked.
 */
async function walkUnits({ lane, i, units, steps, pause, dry, root, temp, env, secrets, log, done, site = () => {}, group = groupRun, sleep = (t) => new Promise((r) => setTimeout(r, t)) }) {
  const own = {};
  let front = null;
  if (!dry) {
    const load = scriptsOf(root);
    const hosts = await standReady({ load, env, lane });
    const { run, prefix } = releaseNames({ env, lane, i });
    Object.assign(own, { KIT_RUN: run, KIT_STUDIO_PREFIX: prefix, P14_SHA: await standBuild(hosts.front, sleep) });
    if (WEB_LANES.includes(lane)) { ({ front } = hosts); site(own.P14_SHA); }
  }
  const walk = async (unit) => {
    const dir = unitDir(temp, unit);
    fs.mkdirSync(dir, { recursive: true });
    const args = ['--experimental-strip-types', '--no-warnings', path.join(root, KIT_DIR, 'release/group.ts'), unit.group, '--width', unit.width, '--temp', dir, ...(dry ? ['--dry'] : [])];
    const heard = silentSteps({ dir, width: unit.width, group: unit.group, say: log });
    const exit = await group({ args, cwd: root, env: { ...env, ...own }, file: path.join(dir, 'job.txt'), line: (l) => { log(l); heard.line(l); } });
    for (const a of unitAccounts(dir)) secrets.push(a.password, a.email);
    let result = null;
    try { result = JSON.parse(fs.readFileSync(path.join(dir, 'result.json'), 'utf8')); } catch { /* none: nothing ran */ }
    for (const n of heard.silent) if (Array.isArray(result?.steps) && result.steps[n - 1]) result.steps[n - 1].verdict = 'FAIL';
    done(unitRow({ ...unit, steps: steps[unit.group], result, exit }));
  };
  const going = new Set();
  let fault = null;
  for (const [k, unit] of units.entries()) {
    if (k && !dry) await sleep(pause); // each unit signs its own studio up
    while (going.size >= (dry ? 1 : AT_ONCE[lane] ?? 1)) await Promise.race(going);
    if (fault) break;
    if (k && front) try { site(await standBuild(front, sleep)); } catch (e) { fault ??= e; break; } // a deploy between two units is another site
    const one = walk(unit).catch((e) => { fault ??= e; }).finally(() => going.delete(one));
    going.add(one);
  }
  await Promise.all(going);
  if (fault) throw fault;
}

async function releaseJob({ lane, i, n, dry, root, outer, out, group, sleep }) {
  const temp = outer.RUNNER_TEMP;
  const { units: full, steps, pause } = await releaseKit(root);
  const units = outer.ONLY ? [namedUnit(full, outer.ONLY, lane, i, n)] : splitShards(full[lane], n, readWeights(path.join(root, 'weights.json')))[i - 1].map(unitOf);
  const rows = units.map((u) => unitRow({ ...u, steps: steps[u.group], result: null, exit: 1 }));
  const secrets = [];
  const sites = new Set();
  const say = (line) => out(redact(line, secrets));
  const write = (verdict) => {
    const dir = path.join(temp, 'shard-result');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `shard-${lane}-${i}.json`), `${JSON.stringify({ lane, i, n, build: outer.BUILD ?? null, sha: outer.GITHUB_SHA ?? null, ...(sites.size ? { sites: [...sites] } : {}), verdict, units: rows }, null, 1)}\n`);
  };
  write('RED');
  let thrown = null;
  try {
    const env = { ...jobEnv(outer, { dry }), ...eyeEnv(outer, lane) };
    for (const k of STAND_SECRETS) if (env[k]) secrets.push(env[k]);
    await walkUnits({ lane, i, units, steps, pause, dry, root, temp, env, secrets, log: say, group, sleep, site: (sha) => sites.add(sha), done: (row) => { rows[rows.findIndex((r) => unitKey(r.group, r.width) === unitKey(row.group, row.width))] = row; write('RED'); } });
  } catch (e) { thrown = e; }
  if (thrown) say(`shard ${lane} ${i}/${n}: ${firstLine(thrown.message, secrets)}`);
  for (const r of rows) say(`${r.verdict} ${r.group} ${r.width} ${r.seconds} s`);
  const passed = rows.filter((r) => r.verdict === 'PASS').length;
  const well = !thrown && rows.every((r) => r.verdict === (dry ? 'DRY' : 'PASS'));
  const verdict = dry ? 'DRY' : well ? 'GREEN' : 'RED';
  write(verdict);
  out(`shard ${lane} ${i}/${n}: ${verdict}, ${PLATFORMS[lane]}: passed ${passed} of ${rows.length} unit(s)${openText(rows)}`);
  return well ? 0 : 1;
}

export async function main(argv, { root = process.cwd(), env: outer = process.env, out = console.log, run = walk, group, sleep } = {}) {
  const [lane, shard] = argv;
  const dry = argv.includes('--dry');
  const { i, n } = parseShard(shard);
  const temp = outer.RUNNER_TEMP;
  if (!temp) throw new Error('shard: RUNNER_TEMP is not set');
  if (isRelease(lane)) return releaseJob({ lane, i, n, dry, root, outer, out, group, sleep });
  const named = outer.ONLY ? namedJobs(root, outer.ONLY, lane) : null;
  if (named && named.n !== n) throw new Error(`shard: ${named.n} named spec(s), and this job is ${i}/${n}`);
  const specs = named ? [named.specs[i - 1]] : splitShards(laneSpecs(root, lane), n, readWeights(path.join(root, 'weights.json')))[i - 1];
  const secrets = [];
  const say = (line) => out(redact(line, secrets));
  let rows = specs.map((spec) => ({ spec, verdict: 'NOT RUN', seconds: 0, why: null, notExercised: null }));
  let exit = 1;
  let sites = [];
  let thrown = null;
  try {
    const env = { ...jobEnv(outer, { dry }), ...eyeEnv(outer, lane) };
    for (const k of STAND_SECRETS) if (env[k]) secrets.push(env[k]);
    const go = (own, again) => run({ lane, i, specs: own, dry, root, temp, env, secrets, log: say, ...(again ? { again } : {}) });
    const kit = kitSpecs(root);
    const read = (r, own) => specRows(r.report, own).map((row) => {
      const files = evidenceOf(r.evidence, row.spec, kit).filter(hasResult);
      // a spec of two tests leaves two files: a stop in a lost one would pass in silence
      const whole = files.length > 0 && files.length >= (row.tests ?? 0);
      return { ...row, notExercised: whole ? stopsOf(files, r.kinds).map((s) => ({ kind: firstLine(s.kind, secrets), step: firstLine(s.step, secrets) })) : null };
    });
    const r = await go(specs);
    exit = r.exit;
    sites = r.sites ?? [];
    rows = read(r, specs);
    // a walk the phone hung in is walked ONCE more, from its beginning, in a studio of its own; its row says so whatever the second walk gives
    const hung = dry ? [] : rows.filter((x) => isHung(lane, x));
    if (hung.length) {
      rows = rows.map((x) => (hung.includes(x) ? { ...x, hung: true } : x));
      for (const h of hung) say(`HUNG ${h.spec} ${h.seconds} s, walked once more from its beginning: ${firstLine(h.why, secrets)}`);
      const own = hung.map((h) => h.spec);
      const second = await go(own, true);
      const anew = read(second, own);
      rows = rows.map((x) => { const k = own.indexOf(x.spec); return k < 0 ? x : { ...anew[k], hung: true }; });
      // the first exit code told of the hung walks too: with no other fall in it, the second one is the word
      if (second.exit === 0 && rows.every((x) => x.verdict === 'PASS')) exit = 0;
    }
  } catch (e) { thrown = e; }
  if (thrown) say(`shard ${lane} ${i}/${n}: ${firstLine(thrown.message, secrets)}`);
  for (const r of rows) say(`${r.verdict} ${r.spec} ${r.seconds} s${r.hung ? ', hung once' : ''}${r.why ? `: ${firstLine(r.why, secrets)}` : ''}`);
  const map = platformMap(root)[lane];
  const said = rows.filter((r) => r.verdict === 'PASS').map((r) => readStops(lane, r.spec, r.notExercised, map[r.spec]));
  if (!dry) for (const line of said.flatMap((s) => [...s.listed, ...s.why])) say(line);
  const verdict = dry ? 'DRY' : exit === 0 && !thrown && rows.every((r) => r.verdict === 'PASS') && !said.some((s) => s.why.length) ? 'GREEN' : 'RED';
  const dir = path.join(temp, 'shard-result');
  fs.mkdirSync(dir, { recursive: true });
  // no reason here: it is in the log, redacted; this file is public as it is, and the step of a stop came through redact() above
  fs.writeFileSync(path.join(dir, `shard-${lane}-${i}.json`), `${JSON.stringify({ lane, i, n, build: outer.BUILD ?? null, sha: outer.GITHUB_SHA ?? null, ...(sites.length ? { sites } : {}), verdict, specs: rows.map(({ spec, verdict: v, seconds, notExercised, hung }) => ({ spec, verdict: v, seconds, ...(hung ? { hung } : {}), notExercised })) }, null, 1)}\n`);
  out(`shard ${lane} ${i}/${n}: ${verdict}, ${PLATFORMS[lane]}: passed ${dry ? said.length : said.filter((s) => s.passed).length}, not exercised ${said.filter((s) => s.listed.length).length}, of ${rows.length}${rows.some((r) => r.hung) ? `, hung once ${rows.filter((r) => r.hung).length}` : ''}`);
  return dry ? exit : verdict === 'GREEN' ? 0 : 1;
}
