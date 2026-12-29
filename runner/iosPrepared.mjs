// What an iPhone part keeps between two builds (ios-part-prepared-2812): Appium with its driver, the built WebDriverAgent, and the
// npm download folder of the kit. The workflows keep and take it by actions/cache; this file makes the keys and judges what came back.
//   node runner/iosPrepared.mjs key       the key of the driver, or none and why; where Appium lies, for the next steps
//   node runner/iosPrepared.mjs make      a kept driver that fits is used; what does not fit is installed and built here
//   node runner/iosPrepared.mjs npm-key   the key of the npm folder, from the package-lock.json of the unpacked kit
//   node runner/iosPrepared.mjs times i   the one line of the seconds; the same numbers go into the report of part i
//   node runner/iosPrepared.mjs look      for the warm workflow: the Macs to fill, or none while a run of the kit waits or plays
//
// The repository is public and whoever may start a run reads its cache. So only the folders below are ever kept, and the driver is
// saved before the closed inputs are on the machine. scripts/kitShard.test.mjs of the source repository holds the closed list.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** The one place of the exact pair: driver 13 needs a server of ^4. Raise both together (npm view appium-xcuitest-driver peerDependencies). */
export const APPIUM = Object.freeze({ server: '4.1.0', driver: '13.11.2' });

/** The folders of the driver. The workflows name `appium`, `home` and `products` as the paths of the cache. */
export const foldersOf = (temp) => {
  const at = path.join(temp, 'ios-prepared');
  return { appium: path.join(at, 'appium'), home: path.join(at, 'home'), wda: path.join(at, 'wda'), products: path.join(at, 'wda/Build/Products') };
};

/** Pure: a key of named parts, or no key and the names of what did not read. A value of an odd form did not read: it would blur two keys into one. */
function keyOf(head, parts) {
  const lost = Object.keys(parts).filter((k) => !/^\w[\w.-]*$/.test(parts[k] ?? ''));
  if (lost.length) return { key: null, why: `did not read: ${lost.join(', ')}` };
  return { key: [head, ...Object.entries(parts).map(([k, v]) => `${k}=${v}`)].join('-'), why: null };
}

/** Pure: { key, why } of the driver. It names all that Appium, its driver and the built WebDriverAgent depend on. */
export const driverKey = ({ mac, arch, image, xcode, runtime, node } = {}, { server, driver } = APPIUM) => keyOf('ios-driver', { mac, arch, image, xcode, runtime, node, appium: server, xcuitest: driver });

/** Pure: { key, why } of the npm download folder; `lock` is the sha256 of package-lock.json. npm takes other packages on another Mac. */
export const npmKey = ({ mac, arch, lock } = {}) => keyOf('ios-npm', { mac, arch, lock });

/** Pure: «26.1-17B55» of `xcodebuild -version`, or null. */
export function xcodeOf(text) {
  const m = /^Xcode ([\d.]+)\s+Build version (\w+)\s*$/.exec(text ?? '');
  return m && `${m[1]}-${m[2]}`;
}

/** Pure: «26.1-23B80» of the runtime the phone is made of, the newest iOS of `simctl list runtimes available -j`, or null. */
export function runtimeOf(json) {
  let list;
  try { list = JSON.parse(json).runtimes; } catch { return null; }
  const last = (Array.isArray(list) ? list : []).filter((r) => /iOS/.test(r?.name)).sort((a, b) => String(a.version).localeCompare(String(b.version), undefined, { numeric: true })).pop();
  return last?.version && last.buildversion ? `${last.version}-${last.buildversion}` : null;
}

/**
 * Pure: what is wrong with a driver, { appium, wda }, null = nothing. `server` and `driver` = the versions that lie there, `archs` =
 * what lipo says of the program of WebDriverAgent (null = there is no app), `arch` = this Mac.
 */
export function driverProblem({ server, driver, archs, arch }, want = APPIUM) {
  const appium = server !== want.server || driver !== want.driver ? `Appium is ${server ?? 'not there'}, its driver ${driver ?? 'not there'}` : null;
  let wda = null;
  if (!archs) wda = 'there is no app of WebDriverAgent';
  else if (!arch || !archs.trim().split(/\s+/).includes(arch)) wda = `WebDriverAgent is of ${archs.trim()}, this Mac is ${arch || 'unknown'}`;
  return { appium, wda };
}

const sh = (cmd, args, o = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 300_000, maxBuffer: 64 << 20, ...o });
/** The answer of a program, or null: a value that did not read costs the cache and never the part. */
const ask = (run, ...a) => { try { return run(...a); } catch { return null; } };
const arcOf = (run) => ask(run, 'uname', ['-m'])?.trim() ?? null;
const say = (file, line) => { if (file) fs.appendFileSync(file, `${line}\n`); };
const mark = (env, name, n) => say(path.join(env.RUNNER_TEMP, 'ios-times'), `${name}=${n}`);

function tellKey(what, { key, why }, { env, out }) {
  out(key ? `prepared: the key of ${what} is ${key}` : `prepared: no key of ${what}, ${why}: this part prepares it itself`);
  say(env.GITHUB_OUTPUT, `key=${key ?? ''}`);
  return 0;
}

function keyMain(_, { env, out, run }) {
  const at = foldersOf(env.RUNNER_TEMP);
  say(env.GITHUB_ENV, `APPIUM_HOME=${at.home}`);
  say(env.GITHUB_PATH, path.join(at.appium, 'bin'));
  return tellKey('the driver', driverKey({
    mac: env.MAC, arch: arcOf(run), image: env.ImageVersion, node: process.versions.node.split('.')[0],
    xcode: xcodeOf(ask(run, 'xcodebuild', ['-version'])), runtime: runtimeOf(ask(run, 'xcrun', ['simctl', 'list', 'runtimes', 'available', '-j'])),
  }), { env, out });
}

function npmKeyMain(_, { env, out, run, root }) {
  const lock = ask(() => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, 'package-lock.json'))).digest('hex'));
  return tellKey('the npm folder', npmKey({ mac: env.MAC, arch: arcOf(run), lock }), { env, out });
}

const programOf = (at) => path.join(at.products, 'Debug-iphonesimulator/WebDriverAgentRunner-Runner.app/WebDriverAgentRunner-Runner');
function stateOf(at, run) {
  const version = (dir) => ask(() => JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version) ?? null;
  const program = programOf(at);
  return driverProblem({
    server: fs.existsSync(path.join(at.appium, 'bin/appium')) ? version(path.join(at.appium, 'lib/node_modules/appium')) : null,
    driver: version(path.join(at.home, 'node_modules/appium-xcuitest-driver')),
    archs: fs.existsSync(program) ? ask(run, 'lipo', ['-archs', program]) : null, arch: arcOf(run),
  });
}

function buildAgent(at, { env, out, run }) {
  fs.rmSync(at.wda, { recursive: true, force: true });
  const own = ['node_modules/appium-xcuitest-driver/node_modules', 'node_modules'].map((d) => path.join(at.home, d, 'appium-webdriveragent')).find((d) => fs.existsSync(path.join(d, 'WebDriverAgent.xcodeproj')));
  if (!own) throw new Error('prepared: the driver holds no WebDriverAgent.xcodeproj');
  const file = path.join(env.RUNNER_TEMP, 'wda.log');
  const log = fs.openSync(file, 'w');
  try {
    run('xcodebuild', ['build-for-testing', '-project', 'WebDriverAgent.xcodeproj', '-scheme', 'WebDriverAgentRunner', '-destination', 'generic/platform=iOS Simulator', '-derivedDataPath', at.wda,
      `ARCHS=${arcOf(run)}`, 'ONLY_ACTIVE_ARCH=NO', 'CODE_SIGNING_ALLOWED=NO', 'COMPILER_INDEX_STORE_ENABLE=NO', 'GCC_TREAT_WARNINGS_AS_ERRORS=0'], { cwd: own, stdio: ['ignore', log, log], timeout: 0 });
  } catch {
    const lines = fs.readFileSync(file, 'utf8').trimEnd().split('\n');
    for (const l of [...lines.filter((x) => /error|FAILED/.test(x)).slice(0, 20), ...lines.slice(-5)]) out(l);
    throw new Error('prepared: WebDriverAgent did not build');
  } finally { fs.closeSync(log); }
}

/** KEPT = what the cache step answered. Anything but «true» (a miss, an error, no key) may have left half a folder: all is made anew. */
function makeMain(_, { env, out, run, now }) {
  const at = foldersOf(env.RUNNER_TEMP);
  const from = now();
  const kept = env.KEPT === 'true';
  const old = kept ? stateOf(at, run) : { appium: 'nothing was kept', wda: 'nothing was kept' };
  for (const why of new Set(Object.values(old).filter(Boolean))) out(`prepared: ${why}: made anew`);
  if (old.appium) {
    for (const d of [at.appium, at.home]) fs.rmSync(d, { recursive: true, force: true });
    fs.mkdirSync(at.home, { recursive: true });
    const quiet = { env: { ...env, APPIUM_HOME: at.home }, stdio: ['ignore', 'inherit', 'inherit'], timeout: 0 };
    run('npm', ['i', '-g', '--prefix', at.appium, `appium@${APPIUM.server}`, '--no-audit', '--no-fund'], quiet);
    run(path.join(at.appium, 'bin/appium'), ['driver', 'install', `xcuitest@${APPIUM.driver}`], quiet);
  }
  // the agent is built from the sources of the driver: another driver, another agent
  if (old.appium || old.wda) buildAgent(at, { env, out, run });
  const left = Object.values(stateOf(at, run)).filter(Boolean);
  if (left.length) throw new Error(`prepared: ${left.join('; ')}, after it was made here`);
  const s = Math.round((now() - from) / 1000);
  const hit = kept && !old.appium && !old.wda;
  mark(env, 'hit', hit ? 1 : 0); mark(env, 'driver', s);
  out(hit ? 'prepared: the kept driver fits, nothing was installed or built' : `prepared: the driver was made here in ${s} s`);
  return 0;
}

const STEPS = ['driver', 'inputs', 'kit', 'phone', 'wait'];
/** Pure: the numbers of the marks the steps left, one «name=number» a line; a name said twice is summed. A step not reached has none. */
export function preparedOf(text, now) {
  const got = {};
  for (const [, k, v] of String(text ?? '').matchAll(/^([a-z]+)=(\d{1,12})$/gm)) got[k] = (got[k] ?? 0) + Number(v);
  const total = got.start ? Math.max(0, (got.walk ?? Math.round(now / 1000)) - got.start) : null;
  return Object.fromEntries([['total', total], ['hit', got.hit], ['npm', got.npm], ...STEPS.map((k) => [k, got[k]])].filter(([, v]) => Number.isFinite(v)));
}
/** Pure: the one line of a part. */
export function preparedLine(p) {
  const word = (v) => (v === undefined ? 'not reached' : v ? 'hit' : 'miss');
  return `prepared in ${p.total ?? 'unknown'} s: cache ${word(p.hit)}, npm ${word(p.npm)}, ${STEPS.map((k) => (p[k] === undefined ? `${k} not reached` : `${k} ${p[k]} s`)).join(', ')}`;
}

function timesMain([i], { env, out, now }) {
  const p = preparedOf(ask(() => fs.readFileSync(path.join(env.RUNNER_TEMP, 'ios-times'), 'utf8')), now());
  out(preparedLine(p));
  const file = path.join(env.RUNNER_TEMP, 'shard-result', `shard-ios-${i}.json`);
  const report = ask(() => JSON.parse(fs.readFileSync(file, 'utf8')));
  if (report) fs.writeFileSync(file, `${JSON.stringify({ ...report, prepared: p }, null, 1)}\n`);
  return 0;
}

/** The kinds of Mac as the workflows name them. */
export const MACS = Object.freeze({ arm: 'macos-26', intel: 'macos-26-intel' });
/** Every state of a run that is not over, as the list of GitHub takes it. */
const GOING = ['queued', 'in_progress', 'waiting', 'pending', 'requested'];

/** Macs are few: none is taken for the cache while a run of the kit wants them. An answer that is no number is an error and no «free». */
async function lookMain(_, { env, out, get }) {
  const asked = env.MAC_ASKED || 'both';
  if (asked !== 'both' && !Object.hasOwn(MACS, asked)) throw new Error('look: the Mac is arm, intel or both');
  const macs = asked === 'both' ? Object.values(MACS) : [MACS[asked]];
  let going = 0;
  for (const status of GOING) {
    const res = await get(`${env.GITHUB_API_URL}/repos/${env.GITHUB_REPOSITORY}/actions/workflows/stand-kit.yml/runs?status=${status}&per_page=1`, { headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(30_000) });
    const n = res.ok ? (await res.json()).total_count : null;
    if (!Number.isInteger(n)) throw new Error(`look: GitHub did not say how many runs are ${status} (HTTP ${res.status}): no Mac was taken`);
    going += n;
  }
  out(going ? `look: ${going} run(s) of the stand kit wait or play: no Mac is taken now` : `look: no run of the stand kit, filled on ${macs.join(' and ')}`);
  say(env.GITHUB_OUTPUT, `macs=${JSON.stringify(going ? [] : macs)}`);
  return 0;
}

const COMMANDS = { key: keyMain, make: makeMain, 'npm-key': npmKeyMain, times: timesMain, look: lookMain };
export async function main([name, ...args], { env = process.env, out = console.log, run = sh, now = Date.now, get = fetch, root = process.cwd() } = {}) {
  if (!Object.hasOwn(COMMANDS, name ?? '')) throw new Error(`usage: node runner/iosPrepared.mjs ${Object.keys(COMMANDS).join('|')}`);
  if (!env.RUNNER_TEMP) throw new Error('prepared: RUNNER_TEMP is not set');
  return COMMANDS[name](args, { env, out, run, now, get, root });
}

if (process.argv[1]?.endsWith('iosPrepared.mjs')) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.log(`::error::${String(e?.message).split('\n')[0]}`); process.exitCode = 1; });
}
