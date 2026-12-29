// release: THE RUNNER of one group (groups.ts) at one width (cloud-release-walk-groups-2512). From the repo root:
//   node --experimental-strip-types tests/stand-pass/release/group.ts <id> --width <own|320|412> --temp <dir> [--dry]
// 1. The seed: the accounts and studios of THIS group, made by the seed steps of the kit into <temp>/accounts. Their names
//    hold KIT_STUDIO_PREFIX, KIT_RUN (none = the minute), the group and the width; <temp>/made.json { studios, logins } has
//    each of them before it is made, so what a cut run leaves can be removed.
// 2. The steps, one after another, each the command shards.ts prints (one process per spec and width), over one evidence
//    folder <temp>/out. One line each: «GROUP <id> <width> STEP <n>/<N> <shard> <env> PASS|FAIL|NOT RUN <seconds>».
//    A failed step stops nothing, but a step that reads its state file is NOT RUN and its line names the file. The line of a step
//    FAILED for an evidence file with no result the reader knows (countResults) names that file. Under a FAILED step stand up to
//    WHY_LINES lines «GROUP <id> <width> WHY <n> <text>»: the checks that fell and the first line of what playwright threw
//    (reasonsOf), and lines «PHONE»: programs that stopped answering and the window that holds the keys (phoneSaid.ts); under any step up to OPEN_LINES lines «OPEN»: what it could not check, by reason (openReasons); then up to HTTP_LINES lines «HTTP»: what the server refused in that time (refusedOf). The runner of the public log takes the accounts out of them (runShard.mjs `say`); result.json holds none.
// 3. <temp>/result.json { id, width, steps: [{ shard, env, verdict, seconds, open }] }, open = the checks the walk could not make
//    (COULD-NOT-CHECK, not red by itself): no reason, no address, no login. The output of
//    every process stays in <temp>/logs (it can hold what a walk typed: never publish that folder).
// PASS = the process ended with 0, at least one test ran and passed, and the evidence the step wrote holds no FAIL, no error and no
// page error (many walks write a FAIL and go on). Exit 0 = every step PASS, 1 = not, 2 = nothing started.
// --dry (P58_CDP_URL + P58_DRY_URL, a throwaway desktop Chrome): placeholder accounts, no seed, no request; each step must
// start on the stand-in page at the width. Its verdict is DRY, never PASS: a dry run proves nothing about the app.
// Env: STAND_PASS_ENV (or .env.local of the root) with the STAGING_* keys and TEST_CLEANUP_TOKEN; app lane: ANDROID_SERIAL, a running
// emulator with the APK installed (this file starts none); P14_SHA = the build under test.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMain } from '../../../scripts/lib/isMain.mjs';
import { standHosts } from '../../../scripts/lib/stagingVmDeploy.mjs';
import { adbPath } from '../standPass.ts';
import { APP_CLEAR, APP_NETWORK, APP_START, FRESH_LIST, GROUPS, SCRIPT_STEPS, SEEDED_STUDIOS, SEEDS, SEED_STATE, SIGN_UP_PAUSE_MS, stateOf, type Group, type SeedStep, type Step } from './groups.ts';
import { phoneSaid } from './phoneSaid.ts';
import { command, dryWorld, stepEnv } from './shards.ts';
import { parseWidths, widthArg, widthDir, widthLabel } from './widths.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const PW = path.join(ROOT, 'node_modules/@playwright/test/cli.js');
const NODE_TS = ['--experimental-strip-types', '--no-warnings'];

export type Verdict = 'PASS' | 'FAIL' | 'NOT RUN' | 'DRY';
type Env = NodeJS.ProcessEnv;
/** One process: what it is, its arguments for node and its env; `report` = where playwright writes its JSON report, `limit` = ms. */
export type Job = { kind: 'seed' | 'spec' | 'script'; name: string; args: string[]; env: Env; report?: string; limit?: number };
export type Ran = { status: number | null; out: string };
export type Deps = { run: (job: Job) => Ran; adb: (args: string[], env: Env) => void; sleep: (ms: number) => Promise<void>; say: (line: string) => void; now: () => number; phone: (env: Env, seen: Set<string>, red: boolean) => string[] };

const DEPS: Deps = {
  run: (job) => {
    const r = spawnSync(process.execPath, job.args, { cwd: ROOT, env: job.env, encoding: 'utf8', maxBuffer: 1e8, timeout: job.limit ?? 600_000 });
    return { status: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? `\n${r.error.message}` : ''}` };
  },
  adb: (args, env) => { execFileSync(adbPath(env), ['-s', env.ANDROID_SERIAL!, ...args], { stdio: 'pipe', timeout: 180_000 }); },
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  say: (line) => console.log(line),
  now: () => Date.now(),
  phone: (env, seen, red) => phoneSaid((...a) => execFileSync(adbPath(env), ['-s', env.ANDROID_SERIAL!, ...a], { encoding: 'utf8', stdio: 'pipe', maxBuffer: 1e8, timeout: 20_000 }), seen, red),
};

/** The keys the walks and the seeds need, from the env file the walks read. */
function keysOf(file: string): Env {
  const rows = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => /^(STAGING_[A-Z_]+|TEST_CLEANUP_TOKEN)=/.test(l));
  return Object.fromEntries(rows.map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
}

/** What the machine's own env may not decide: the switches of the walks and the folders of this group. */
const OWN = /^(P1[34]_(?!SHA$|DEVSHOT$)|P14B2$|R14_|CASE$|FRESH$|DRAFT_ID$|CRAWL_FROM$|SPEC$|E2E_PART$|KIT_(WIDTHS|OUT_BASE|WIDTH|GROUP|MADE|EYE|EYE_(UNIT|STEP|LANE))$|STAND_PASS_(SECRETS|OUT)$|PASS_PW_OUT$|PLAYWRIGHT_JSON_OUTPUT)/;
const cleanEnv = (env: Env): Env => Object.fromEntries(Object.entries(env).filter(([k]) => !OWN.test(k)));

/** The project of the config a step runs in: WebKit only for P14_ENGINE=webkit (race and photo name a state file, chrome walks). */
export const projectOf = (s: Step): string[] => (/^web/.test(s.shard) ? [`--project=${s.env.P14_ENGINE === 'webkit' ? 'webkit' : 'chrome'}`] : []);

/** `$name` in a value -> what the seed gave; a name it did not give is reported, never passed on. */
export function fill(env: Record<string, string>, gave: Record<string, string>): { env: Record<string, string>; missing: string[] } {
  const missing: string[] = [];
  const out = Object.fromEntries(Object.entries(env).map(([k, v]) => [k, v.replace(/\$([a-z]+(?::\w+)?)/g, (_, name: string) => { if (gave[name] === undefined) missing.push(name); return gave[name] ?? ''; })]));
  return { env: out, missing };
}

type Counts = { pass: number; fail: number; open: number; unknown?: true };
/** The lists of an evidence file whose rows are results: a row with a `result` is a check, a row of the others is one look at one screen. */
export const RESULT_LISTS = ['checks', 'flows', 'screens', 'looks', 'steps'];
/**
 * The results a walk wrote into one evidence file: the lists above, or a file that is one list of checks. FAIL = any text that
 * starts with FAIL at any depth, a row with an `error` (or a look with an `err`), a page error, a part docStateWalk names in `errors`.
 * A file with no result the reader knows is a FAIL too (`unknown`): a walk that wrote another shape is never a pass.
 */
export function countResults(json: unknown): Counts {
  const n: Counts = { pass: 0, fail: 0, open: 0 };
  const rowsOf = (x: unknown): any[] => (Array.isArray(x) ? x.filter((r) => r && typeof r === 'object') : []);
  const visit = (v: unknown, key = ''): void => {
    if (typeof v === 'string') { if (v.startsWith('FAIL')) n.fail += 1; return; }
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) {
      if (key === 'pageErrors') n.fail += v.length;
      for (const r of rowsOf(v)) if (r.error || (key === 'errors' && /^[A-Z]$/.test(r.name ?? ''))) n.fail += 1;
    }
    for (const [k, x] of Object.entries(v)) visit(x, Array.isArray(v) ? '' : k);
  };
  visit(json);
  const count = (r: any, look: boolean): void => {
    if (look && r.err) n.fail += 1;
    if (r.result === 'PASS' || (look && !r.result && !r.error && !r.err)) n.pass += 1; else if (/^(COULD-NOT-CHECK|CNC)/.test(r.result)) n.open += 1;
  };
  if (Array.isArray(json)) for (const r of rowsOf(json)) count(r, false);
  else for (const list of RESULT_LISTS) for (const r of rowsOf((json as Record<string, unknown> | null)?.[list])) count(r, !/^(checks|flows)$/.test(list));
  return n.pass + n.fail + n.open ? n : { ...n, fail: 1, unknown: true };
}

/**
 * Rows that fall on a fault of the app a later release mends: their reason is said with the task that mends it. The step stays red; the
 * reader knows it for an old one. A row goes from here with the change that mends it.
 */
const KNOWN: readonly { task: string; shard: RegExp; row: RegExp }[] = [
  { task: 'older-word-not-sent-2512', shard: /:buildThreeTabs$/, row: /^t1 offline-earlier-word/ },
  { task: 'settings-forms-name-their-base-2412', shard: /:buildThreeTabs$/, row: /^t2 (damage-types-(online|offline): the rows of both tabs stay|a row added on another device|a save of that screen keeps the row)/ },
];
export const known = (shard: string, why: string): string => { const k = KNOWN.find((x) => x.shard.test(shard) && x.row.test(why)); return k ? `KNOWN ${k.task}: ${why}` : why; };

/** How many reasons a red step says, and how long one may be. */
export const WHY_LINES = 6;
export const HTTP_LINES = 6;
export const LONG_LINES = 12;
export const OPEN_LINES = 20;
const WHY_CHARS = 400;
/** One line a public log may hold: no colour codes, no address and no login, cut. */
const line = (s: string) => s.replace(/https?:\/\/[^\s/"'«»)]+/g, '').replace(/[^\s"'«»()=:,;]+@[^\s"'«»()=:,;]+/g, '***').replace(/\u001b\[[0-9;]*m/g, '').replace(/\s+/g, ' ').trim().slice(0, WHY_CHARS); // eslint-disable-line no-control-regex
/** Why an evidence file is red, in the words of the walk: what countResults counts as a fail, each with the name of its row. */
export function reasonsOf(json: unknown): string[] {
  const out: string[] = [];
  const nameOf = (r: any): string => String([r.name, r.id, r.flow, r.item, r.route, r.path, r.label, r.screen].find((x) => typeof x === 'string' || typeof x === 'number') ?? '');
  const visit = (v: unknown, key: string, name: string): void => {
    if (typeof v === 'string') { if (v.startsWith('FAIL')) out.push(line(`${name || key}: ${v}`)); return; }
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) {
      if (key === 'pageErrors') for (const e of v) out.push(line(`page error: ${typeof e === 'string' ? e : JSON.stringify(e)}`));
      for (const x of v) visit(x, key, name);
      return;
    }
    const r = v as Record<string, unknown>; const own = nameOf(r) || name;
    if (typeof r.result === 'string' && r.result.startsWith('FAIL')) out.push(line(`${own}: ${r.seen ?? r.note ?? r.why ?? r.result}`.slice(0, 200) + (r.flow && typeof r.text === 'string' ? ` | on the screen: ${r.text}` : '')));
    if (r.error || r.err) out.push(line(`${own}: ${String(r.error || r.err)}`));
    for (const [k, x] of Object.entries(r)) if (!/^(result|error|err)$/.test(k)) visit(x, k, own);
  };
  visit(json, '', '');
  return [...new Set(out)];
}

/** What the server refused while the walk went on (the walks keep it as `http`): each answer once, with how many times. Ids are cut. */
export function refusedOf(json: unknown): string[] {
  const seen = new Map<string, number>();
  const list = (json as { http?: unknown } | null)?.http;
  for (const h of Array.isArray(list) ? list : []) {
    if (typeof h !== 'string') continue;
    const own = line(h.replace(/\?.*$/, '').replace(/[\w-]*\d[\w-]{7,}/g, '<id>')); seen.set(own, (seen.get(own) ?? 0) + 1);
  }
  return [...seen].map(([h, n]) => `${h} x${n}`);
}

/** The words a screen had to break because they are longer than their line (audit.ts): no red, but said, so that a person sees them. */
export function longOf(json: unknown): string[] {
  const out: string[] = [];
  const visit = (v: unknown): void => {
    if (typeof v === 'string') { if (/^(word-(long|narrow)|told) «/.test(v)) out.push(line(v)); return; }
    if (!v || typeof v !== 'object') return;
    const r = v as Record<string, unknown>;
    if (/^word-(long|narrow)$/.test(String(r.kind))) { out.push(line(`${r.kind} «${r.a}» ${r.extra ?? ''}`)); return; }
    for (const x of Object.values(r)) visit(x);
  };
  visit(json);
  return [...new Set(out)];
}

/** The checks a walk could not make: said under a red step when nothing in it fell (a step with no PASS at all is red too). */
export const openOf = (json: unknown): string[] => ((json as { checks?: any[] } | null)?.checks ?? (Array.isArray(json) ? json : []))
  .filter((r: any) => /^(COULD-NOT-CHECK|CNC)/.test(String(r?.result ?? ''))).map((r: any) => line(`could not check ${r.name ?? ''}: ${r.seen ?? r.note ?? r.why ?? ''}`));

/**
 * The same, one line for each reason: how many checks have it, the reason, one of the checks. Numbers and what a quote or a bracket
 * holds do not make another reason, so 72 checks of one cause are one line and not 72.
 */
export function openReasons(json: unknown): string[] {
  const by = new Map<string, { n: number; seen: string; name: string }>();
  for (const r of ((json as { checks?: any[] } | null)?.checks ?? (Array.isArray(json) ? json : [])).filter((x: any) => /^(COULD-NOT-CHECK|CNC)/.test(String(x?.result ?? '')))) {
    const seen = line(String(r.seen ?? r.note ?? r.why ?? '')) || 'no reason said';
    const key = seen.replace(/«[^»]*»|\{.*|\[.*/g, '').replace(/\d+/g, '0').slice(0, 60);
    const was = by.get(key);
    if (was) was.n += 1; else by.set(key, { n: 1, seen, name: line(String(r.name ?? '')) });
  }
  return [...by.values()].sort((a, b) => b.n - a.n).map((o) => line(`x${o.n} ${o.seen.slice(0, 110)} | ${o.name}`));
}

/** What the runner gives a spec over the time playwright gives it: the start, the browser, the report. */
const SPEC_MARGIN_MS = 300_000;
const ms = (s: string) => Number(s.replaceAll('_', ''));
/** How long a spec may run: each of its tests takes its own test.setTimeout, or the timeout of its folder's config. */
export function specLimit(shard: string): number {
  const [folder, stem] = shard.split(':');
  const config = /\btimeout: ([\d_]+)/.exec(fs.readFileSync(path.join(HERE, folder, 'playwright.config.ts'), 'utf8'));
  if (!config) throw new Error(`${folder}/playwright.config.ts names no timeout`);
  const text = fs.readFileSync(path.join(HERE, folder, `${stem}.ts`), 'utf8');
  const own = [...text.matchAll(/test\.setTimeout\(([\d_]+)\)/g)].map((m) => ms(m[1]));
  const rest = Math.max(0, [...text.matchAll(/^test\(/gm)].length - own.length);
  return Math.max(ms(config[1]), own.reduce((a, b) => a + b, 0) + rest * ms(config[1])) + SPEC_MARGIN_MS;
}

const stamps = (dir: string): Map<string, string> => new Map(!fs.existsSync(dir) ? [] : fs.readdirSync(dir).filter((f) => f.endsWith('.json') && !/^fresh\.json$|-state\.json$/.test(f)).map((f) => { const s = fs.statSync(path.join(dir, f), { bigint: true }); return [f, `${s.mtimeNs}:${s.size}`]; }));

/** What the playwright report says: how many tests ran and passed, and how many did not. A skipped test is neither. */
export function readReport(file: string): { passed: number; bad: number; threw?: string[] } {
  let json: { suites?: unknown[]; errors?: unknown[] };
  try { json = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { passed: 0, bad: 1 }; }
  const out: { passed: number; bad: number; threw?: string[] } = { passed: 0, bad: (json.errors ?? []).length };
  const threw = (e: any) => { const m = line(String(e?.message ?? '').split('\n').find((l) => l.trim()) ?? ''); if (m) (out.threw ??= []).push(m); };
  for (const e of json.errors ?? []) threw(e);
  const visit = (s: any): void => {
    for (const x of s.suites ?? []) visit(x);
    for (const spec of s.specs ?? []) for (const t of spec.tests ?? []) { if (t.status === 'expected') out.passed += 1; else if (t.status !== 'skipped') { out.bad += 1; for (const e of t.results?.at(-1)?.errors ?? []) threw(e); } }
  };
  visit(json);
  return out;
}

/** The verdict of a step from its process, its report and the evidence it wrote. */
export function judge(o: { status: number | null; report: { passed: number; bad: number } | null; counts: Counts }): Verdict {
  if (o.status !== 0 || o.counts.fail) return 'FAIL';
  if (o.report && (o.report.bad || !o.report.passed)) return 'FAIL'; // a spec that only skipped walked nothing
  if (!o.report && !o.counts.pass) return 'FAIL'; // a script is judged by the rows it wrote
  if (o.counts.open && !o.counts.pass) return 'FAIL'; // not one check was made
  return 'PASS';
}

export type GroupResult = { id: string; width: string; steps: { shard: string; env: Record<string, string>; verdict: Verdict; seconds: number; open: number }[] };

/** Run one group at one width. `env` = the machine's env; `temp` = a folder of this run only. */
export async function runGroup(g: Group, w: number, { temp, env = process.env, dry = false, deps = {} }: { temp: string; env?: Env; dry?: boolean; deps?: Partial<Deps> }): Promise<{ ok: boolean; result: GroupResult }> {
  const d: Deps = { ...DEPS, ...deps };
  const width = widthArg(w);
  const at = (...p: string[]) => path.join(temp, ...p);
  fs.mkdirSync(at('logs'), { recursive: true });
  if (fs.existsSync(at('made.json'))) throw new Error('the temp folder holds another run (made.json): give this run a folder of its own');
  fs.writeFileSync(at('made.json'), JSON.stringify({ studios: [], logins: [] }));
  const log = (name: string, text: string) => fs.writeFileSync(at('logs', `${name.replace(/[^\w.-]+/g, '-')}.txt`), text);

  const base = widthDir(at('out'), w);
  const world: Env = { ...cleanEnv(env), KIT_GROUP: g.id, KIT_WIDTH: widthLabel(w), KIT_MADE: at('made.json'), STAND_PASS_OUT: at('out') };
  const gave: Record<string, string> = {};
  const giveAccounts = (dir: string) => { for (const n of SEEDED_STUDIOS) gave[`account:${n}`] = path.join(dir, `${n}.json`); };
  const fresh: Record<string, string> = {};
  /** The seed steps that failed: a whole-group one stops every step, a fresh studio only the steps that walk it. */
  let seedDown = '';

  if (dry) {
    const { STAND_PASS_SECRETS, STAND_PASS_ENV, P14_STUDIO, FRESH } = dryWorld();
    Object.assign(world, { STAND_PASS_SECRETS, STAND_PASS_ENV });
    Object.assign(gave, { studio: P14_STUDIO, svc: 'dry', accounts: path.dirname(STAND_PASS_SECRETS!) });
    giveAccounts(P14_STUDIO!);
    for (const s of g.seed) if (s.as) gave[`fresh:${s.as}`] = FRESH!;
  } else {
    const file = path.resolve(env.STAND_PASS_ENV || path.join(ROOT, '.env.local'));
    Object.assign(world, keysOf(file), { STAND_PASS_ENV: file, IZZI_SECRETS_DIR: at('accounts'), STAND_PASS_SECRETS: at('accounts', 'stand-pass', 'web') });
    fs.mkdirSync(world.STAND_PASS_SECRETS!, { recursive: true });
    fs.mkdirSync(at('out'), { recursive: true });
    gave.accounts = at('accounts', 'stand-pass');
    if (g.lane === 'web') world.PLAYWRIGHT_BASE_URL ||= standHosts(env).front; // docStateWalk.ts opens its own browser on it
    await makeSeed();
  }

  async function makeSeed(): Promise<void> {
    let signedUp = false;
    for (const s of g.seed) {
      const how = SEEDS[s.make];
      if (how.studios && signedUp) await d.sleep(SIGN_UP_PAUSE_MS);
      if (how.studios) signedUp = true;
      const ok = seedOne(s);
      const whole = !s.as || s.as === 'pair';
      if (!ok && whole) { seedDown = s.make; return; } // what comes after it would only make more studios for nothing
      if (!ok && s.as) delete gave[`fresh:${s.as}`];
    }
    if (g.lane === 'app') fs.writeFileSync(at('out', FRESH_LIST), JSON.stringify(fresh, null, 1)); // passG.ts titles reads it, as after passRun.ts seed
  }
  function seedOne(s: SeedStep): boolean {
    const how = SEEDS[s.make];
    const needsId = !how.studios && s.as;
    if (needsId && gave[`fresh:${s.as}`] === undefined) return false;
    const r = d.run({ kind: 'seed', name: s.make, args: [...NODE_TS, path.join(HERE, how.file), ...(needsId ? [gave[`fresh:${s.as}`]] : [])], env: { ...world } });
    log(`seed-${s.make}-${s.as ?? 'all'}`, r.out);
    if (r.status !== 0) return false;
    const lines = r.out.trim().split(/\r?\n/);
    const last = lines.at(-1) ?? '';
    const given = how.gives === 'fresh' ? last.split(' ')[0] : how.gives === 'svc' ? last.match(/^SVC (\S+)$/)?.[1] : how.gives === 'studio' ? last.match(/^DIR (.+)$/)?.[1] : how.gives === 'pair' ? last : 'ok';
    if (!given) return false;
    if (how.gives === 'fresh') { gave[`fresh:${s.as}`] = given; fresh[s.as!] = given; }
    else if (how.gives === 'pair') world.STAND_PASS_SECRETS = given;
    else if (how.gives) gave[how.gives] = given;
    if (how.gives === 'studio') giveAccounts(given);
    return true;
  }

  /** State files whose last writer did not pass. */
  const lost = new Set<string>();
  /** Why a step cannot start: the state file it reads, or the seed step that failed; '' = it can. */
  function blockedBy(s: Step, missing: string[]): string {
    if (dry) return '';
    if (seedDown) return `seed:${seedDown}`;
    if (missing.length) return `seed:${missing[0]}`;
    for (const f of stateOf(s).reads) {
      if (SEED_STATE[f]) { if (!fresh[SEED_STATE[f]]) return f; }
      else if (lost.has(f) || !fs.existsSync(path.join(base, f))) return f;
    }
    return '';
  }

  async function walk(s: Step, n: number, own: Record<string, string>, seen: { open: number; unknown: string[]; why: string[] }): Promise<Verdict> {
    const [folder, stem] = s.shard.split(':'); const script = SCRIPT_STEPS[s.shard];
    const name = `${n}-${stem}`; const report = at('logs', `${name}.report.json`);
    // the recorder (eye.ts) is for the walks alone: a seed gets no KIT_EYE. Its folder is never under `out`, whose new files are read as results
    const eye: Env = env.KIT_EYE ? { KIT_EYE: env.KIT_EYE, KIT_EYE_LANE: `release-${g.lane}`, KIT_EYE_UNIT: `${g.id}-${width}`, KIT_EYE_STEP: `${n} ${s.shard}` } : {};
    const stepWorld: Env = { ...world, ...own, KIT_WIDTHS: width, PASS_PW_OUT: at('pw', name), ...eye };
    if (g.lane === 'app' && !dry) {
      for (const c of APP_NETWORK) d.adb(c, stepWorld);
      await d.sleep(4000);
      if (!s.keep) { for (const c of APP_CLEAR) d.adb(c, stepWorld); await d.sleep(3000); } // the old process is gone before the start
      d.adb(APP_START, stepWorld);
      await d.sleep(12_000);
    }
    const before = stamps(base);
    const job: Job = script
      ? { kind: 'script', name: s.shard, limit: script.limit, args: [...NODE_TS, ...(dry ? ['--check'] : []), path.join(HERE, script.file), ...(dry ? [] : [own[script.arg]])], env: { ...stepWorld, STAND_PASS_OUT: base } }
      : { kind: 'spec', name: s.shard, report, limit: specLimit(s.shard), env: { ...stepWorld, SPEC: `${stem}.ts`, PLAYWRIGHT_JSON_OUTPUT_FILE: report }, args: [PW, 'test', '-c', `tests/stand-pass/release/${folder}/playwright.config.ts`, ...projectOf(s), '--reporter=list,json', '--trace=off', `--output=${at('pw', name)}`] };
    if (script) fs.mkdirSync(base, { recursive: true });
    const r = d.run(job);
    log(name, `${script ? `node ${script.file}` : command({ folder, file: `${stem}.ts` }, w)}\n${stepEnv(s)}\n${r.out}`);
    if (dry) {
      if (script) return r.status === 0 ? 'DRY' : 'FAIL';
      const css = [...r.out.matchAll(new RegExp(`KIT START ${s.shard} \\S+ dry ${widthLabel(w)} css (\\d+) `, 'g'))].map((m) => Number(m[1]));
      return r.status === 0 && css.length > 0 && (!w || css.every((c) => c === w)) ? 'DRY' : 'FAIL';
    }
    const counts: Counts = { pass: 0, fail: 0, open: 0 }; const open: string[] = [];
    for (const [f, stamp] of stamps(base)) {
      if (before.get(f) === stamp) continue;
      let c: Counts; try { const json = JSON.parse(fs.readFileSync(path.join(base, f), 'utf8')); c = countResults(json); seen.why.push(...reasonsOf(json)); open.push(...openOf(json)); seen.long.push(...longOf(json)); seen.reasons.push(...openReasons(json)); seen.http.push(...refusedOf(json)); } catch { c = { pass: 0, fail: 1, open: 0 }; seen.why.push(`${f} is no JSON`); }
      if (c.unknown) seen.unknown.push(f);
      counts.pass += c.pass; counts.fail += c.fail; counts.open += c.open;
    }
    seen.open = counts.open;
    const said = script ? null : readReport(report);
    seen.why.unshift(...(said?.threw ?? []));
    if (r.status !== 0 && !seen.why.length) seen.why.push(line(/^.*Error.*$/m.exec(r.out)?.[0] ?? `the process ended with ${r.status}`));
    if (!seen.why.length) seen.why.push(...open);
    return judge({ status: r.status, report: said, counts });
  }

  const result: GroupResult = { id: g.id, width, steps: [] };
  const told = new Set<string>(); // what the phone said under the steps before
  for (const [i, s] of g.steps.entries()) {
    const from = d.now();
    const { env: own, missing } = fill(s.env, gave);
    const why = blockedBy(s, missing);
    const seen = { open: 0, unknown: [] as string[], why: [] as string[], long: [] as string[], http: [] as string[], reasons: [] as string[] };
    let verdict: Verdict = 'NOT RUN';
    if (!why) try { verdict = await walk(s, i + 1, own, seen); } catch (e: any) { verdict = 'FAIL'; seen.why.unshift(line(String(e?.message ?? e))); log(`${i + 1}-stopped`, String(e?.stack ?? e)); }
    for (const f of stateOf(s).writes) { if (verdict === 'PASS') lost.delete(f); else lost.add(f); }
    const seconds = Math.round((d.now() - from) / 1000);
    result.steps.push({ shard: s.shard, env: s.env, verdict, seconds, open: seen.open });
    fs.writeFileSync(at('result.json'), JSON.stringify(result, null, 1));
    d.say(`GROUP ${g.id} ${width} STEP ${i + 1}/${g.steps.length} ${s.shard} ${stepEnv(s)} ${verdict} ${seconds}${why ? ` ${why}` : ''}${seen.unknown.length ? ` no result in ${seen.unknown.join(', ')}` : ''}`);
    if (verdict === 'FAIL') for (const [k, w] of seen.why.slice(0, WHY_LINES).entries()) d.say(`GROUP ${g.id} ${width} WHY ${i + 1}.${k + 1} ${known(s.shard, w)}`);
    if (verdict === 'FAIL') for (const [k, h] of [...new Set(seen.http)].slice(0, HTTP_LINES).entries()) d.say(`GROUP ${g.id} ${width} HTTP ${i + 1}.${k + 1} ${h}`);
    if (g.lane === 'app' && !dry && !why) for (const [k, l] of d.phone(world, told, verdict === 'FAIL').entries()) d.say(`GROUP ${g.id} ${width} PHONE ${i + 1}.${k + 1} ${l}`);
    for (const [k, w] of [...new Set(seen.long)].slice(0, LONG_LINES).entries()) d.say(`GROUP ${g.id} ${width} LONG ${i + 1}.${k + 1} ${w}`);
    for (const [k, w] of seen.reasons.slice(0, OPEN_LINES).entries()) d.say(`GROUP ${g.id} ${width} OPEN ${i + 1}.${k + 1} ${w}`);
  }
  const good = result.steps.filter((s) => s.verdict === (dry ? 'DRY' : 'PASS')).length;
  const ok = good === g.steps.length && good > 0; const open = result.steps.reduce((n, s) => n + s.open, 0);
  d.say(`GROUP ${g.id} ${width} ${dry ? (ok ? 'DRY GREEN' : 'DRY RED') : ok ? 'GREEN' : 'RED'}: ${good} of ${g.steps.length} step(s)${open ? `, ${open} check(s) could not be checked` : ''}`);
  return { ok, result };
}

const USAGE = 'group: node --experimental-strip-types tests/stand-pass/release/group.ts <id> --width <own|320|412> --temp <dir> [--dry] (the ids: shards.ts --groups)';

export async function main(argv: string[], { env = process.env, deps = {} }: { env?: Env; deps?: Partial<Deps> } = {}): Promise<number> {
  const say = deps.say ?? DEPS.say;
  const refuse = (why: string) => { say(`group: ${why}`); return 2; };
  const dry = argv.includes('--dry');
  const value = (flag: string) => { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : undefined; };
  const g = GROUPS.find((x) => x.id === argv[0]);
  const width = value('--width'); const temp = value('--temp');
  if (!g) return refuse(`no group «${argv[0] ?? ''}»\n${USAGE}`);
  if (!width || !temp || temp.startsWith('--')) return refuse(`--width and --temp are needed\n${USAGE}`);
  let widths: number[];
  try { widths = parseWidths(width); } catch (e: any) { return refuse(e.message); }
  if (widths.length !== 1) return refuse('one run holds one width (own, 320 or 412): each has its own accounts and evidence');
  if (dry && !(env.P58_CDP_URL && env.P58_DRY_URL)) return refuse('--dry needs P58_CDP_URL (a throwaway Chrome with --remote-debugging-port) and P58_DRY_URL');
  if (!dry && (env.P58_CDP_URL || env.P58_DRY_URL)) return refuse('P58_CDP_URL and P58_DRY_URL are for --dry: with them every walk is skipped');
  if (!dry && !fs.existsSync(env.STAND_PASS_ENV || path.join(ROOT, '.env.local'))) return refuse('no env file: STAND_PASS_ENV (or .env.local of the root) holds the STAGING_* keys');
  if (!dry && g.lane === 'app' && !env.ANDROID_SERIAL) return refuse('the app lane needs ANDROID_SERIAL: a running emulator with the APK installed');
  try { return (await runGroup(g, widths[0], { temp: path.resolve(temp), env, dry, deps })).ok ? 0 : 1; } catch (e: any) { return refuse(String(e?.message ?? e)); }
}

// not process.exit(): it cuts the last lines a slow reader has not taken yet
if (isMain(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
