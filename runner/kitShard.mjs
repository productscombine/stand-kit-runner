// The split of the stand-pass kit into shards (tests-parallel-ci-2112). Pure and free of dependencies: the public runner
// repository holds only this folder and tests/stand-pass, so the split its jobs run by and the split its verdict checks by
// live here; scripts/kitShard.mjs of the private repository is the command over the same code.
//
// The order is fixed: the spec files sorted by path, dealt round robin. With a weights file (seconds per spec, measured)
// they are dealt heaviest first, a spec with no weight taking the median. Every spec lands in exactly one shard.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { redact } from './redact.mjs';

export const KIT_DIR = 'tests/stand-pass';
/** The testMatch of tests/stand-pass/playwright.config.ts: what a spec of the kit is. */
export const SPEC_RE = /^ntwalk-.*\.spec\.ts$/;

/**
 * What a job walks, and how many jobs walk it. A lane is a platform, and every case is walked once per platform: `web` is every
 * case the map runs in a desktop browser, `app` every case with an android value (one that is «native-only» runs up to the step
 * only the native shell can take), `ios` every spec that ios/targets.ts marks true. The matrices of
 * .github/workflows/stand-kit.yml hold the same numbers (scripts/kitShard.test.mjs).
 * The free plan runs 20 jobs at once, 3 of them macOS by the max-parallel of our workflow, so the rest wait; the number of web jobs is the lead's and is set again
 * from the first full run (target: under 45 minutes of wall).
 */
export const LANES = Object.freeze({ web: 10, app: 20, ios: 5 });
/**
 * The lanes of the release walks (tests/stand-pass/release) and how many jobs walk each. Their unit is a group of groups.ts at one
 * width of widths.ts, not a spec. No job holds more than UNITS_MAX of them, as a job ends at 6 hours, and all the jobs of a run stay
 * under the 100 that one answer of the GitHub API lists (scripts/kitShard.mjs --status).
 */
export const RELEASE_LANES = Object.freeze({ 'release-web': 40, 'release-app': 20 });
export const UNITS_MAX = 4;
/** Every lane of a run with its number of jobs. */
export const RUN_LANES = Object.freeze({ ...LANES, ...RELEASE_LANES });
export const isRelease = (lane) => Object.hasOwn(RELEASE_LANES, String(lane ?? '').trim());
/** How the public texts name the platform of a lane. */
export const PLATFORMS = Object.freeze({ web: 'WEB', app: 'ANDROID', ios: 'IOS', 'release-web': 'RELEASE WEB', 'release-app': 'RELEASE ANDROID' });

/** The names of a list as a person types it, «a, b»: the spaces are cut; an empty text is a list of none. An empty name between two commas stays and is refused by who reads the list. Every reader of a typed list comes here: one that cuts it by itself reads another list than the first job planned. */
export const listOf = (text) => { const list = String(text ?? '').split(',').map((x) => x.trim()); return list.every((x) => !x) ? [] : list; };

/** The lanes a start names: «all», or names of RUN_LANES with a comma between two. */
export function lanesOf(text) {
  if (text === undefined || String(text).trim() === 'all') return Object.keys(RUN_LANES);
  const named = listOf(text);
  const known = `all, or ${Object.keys(RUN_LANES).join(',')}`;
  if (!named.length) throw new Error(`kit shard: the list of lanes is empty: ${known}`);
  const bad = named.filter((l) => !Object.hasOwn(RUN_LANES, l));
  if (bad.length) throw new Error(`kit shard: no lane «${bad.join(', ')}»: ${known}`);
  return Object.keys(RUN_LANES).filter((l) => named.includes(l));
}

/** A unit of a release lane as one text, the key of the split and of weights.json: `web-crawl-c@320`. */
export const unitKey = (group, width) => `${group}@${width}`;
export const unitOf = (key) => { const at = key.lastIndexOf('@'); return { group: key.slice(0, at), width: key.slice(at + 1) }; };

/**
 * The full lists of the release lanes, from the groups and the widths of the kit: { units: { <lane>: [key, ...] }, steps: { <group>:
 * [{ shard, env }] } }. Both files import nothing but node, so the public copy alone reads them; loaded here, when asked, and not above.
 */
export async function releaseKit(root) {
  const load = (f) => import(pathToFileURL(path.join(root, KIT_DIR, 'release', f)).href);
  const [{ GROUPS, SIGN_UP_PAUSE_MS, widthsOf }, { KIT_WIDTHS, widthArg }] = await Promise.all(['groups.ts', 'widths.ts'].map(load));
  const units = Object.fromEntries(Object.keys(RELEASE_LANES).map((l) => [l, []]));
  for (const g of GROUPS) {
    if (!isRelease(`release-${g.lane}`)) throw new Error(`kit shard: the group ${g.id} is of no release lane («${g.lane}»)`);
    units[`release-${g.lane}`].push(...widthsOf(g.id, KIT_WIDTHS).map((w) => unitKey(g.id, widthArg(w))));
  }
  return { units, steps: Object.fromEntries(GROUPS.map((g) => [g.id, g.steps.map(({ shard, env }) => ({ shard, env }))])), pause: SIGN_UP_PAUSE_MS };
}

const byPath = (a, b) => (a < b ? -1 : a > b ? 1 : 0); // never localeCompare: its order is the machine's

/** Every spec file of the kit under `root`, sorted. */
export const kitSpecs = (root) => fs.readdirSync(path.join(root, KIT_DIR)).filter((f) => SPEC_RE.test(f)).sort(byPath);

/** ios/targets.ts is JSON behind one `export const` line (scripts/screen-cases-ios.mjs writes it). */
export function iosTargets(text) {
  const m = /export const IOS_TARGETS = (\{[\s\S]*\});\s*$/.exec(String(text));
  if (!m) throw new Error(`kit shard: ${KIT_DIR}/ios/targets.ts is not the file its script writes`);
  return JSON.parse(m[1]).specs;
}

/** Pure: does a case run on web or android by its value in the map, and at which kinds of step may it stop? null = it does not run. */
function runsOn(c, target) {
  const v = c.targets?.[target];
  if (v === 'run') return [];
  if (target === 'web' && /^android-only: \S/.test(v ?? '')) return null;
  // «native-only: <kind>: <why> (lacks: <step>)[ | <kind>: ...]», as scripts/lib/screenCasesQueue.mjs nativeOnlyText writes it
  const kinds = target === 'android' && /^native-only: /.test(v ?? '') ? v.slice('native-only: '.length).split(' | ').map((x) => /^([a-z-]+): \S/.exec(x)?.[1]) : [];
  if (!kinds.length || !kinds.every(Boolean)) throw new Error(`kit shard: case ${c.id}: targets.${target} of screen-cases.json is neither «run» nor a named reason`);
  return kinds;
}

/** The full list of each platform, read from the maps and not from the split: { web|app|ios: { <spec>: [the kinds it may stop at] } }. */
export function platformMap(root) {
  const { cases } = JSON.parse(fs.readFileSync(path.join(root, KIT_DIR, 'screen-cases.json'), 'utf8'));
  const out = { web: {}, app: {}, ios: {} };
  for (const c of cases) {
    for (const [lane, target] of [['web', 'web'], ['app', 'android']]) {
      const kinds = runsOn(c, target);
      if (kinds) out[lane][c.spec] = [...new Set([...(out[lane][c.spec] ?? []), ...kinds])];
    }
  }
  const t = iosTargets(fs.readFileSync(path.join(root, KIT_DIR, 'ios/targets.ts'), 'utf8'));
  for (const s of Object.keys(t)) if (t[s] === true) out.ios[s] = [];
  return out;
}

/** The specs of a lane, sorted; `all` = the whole kit. A spec in no lane, or a spec of the maps with no file, stops the split. */
export function laneSpecs(root, lane = 'all') {
  const specs = kitSpecs(root);
  if (lane === 'all') return specs;
  if (!Object.hasOwn(LANES, lane)) throw new Error(`kit shard: no lane «${lane}» (all, ${Object.keys(LANES).join(', ')})`);
  const map = platformMap(root);
  const lost = specs.find((s) => !Object.values(map).some((m) => Object.hasOwn(m, s)));
  if (lost) throw new Error(`kit shard: ${lost} is in no lane by screen-cases.json and ios/targets.ts`);
  const gone = Object.keys(map[lane]).find((s) => !specs.includes(s));
  if (gone) throw new Error(`kit shard: ${gone} of the ${lane} lane is no file of ${KIT_DIR}`);
  return specs.filter((s) => Object.hasOwn(map[lane], s));
}

/** The most jobs a run of named specs may start (the input «only»): the machines GitHub gives this repository at once. */
export const ONLY_MAX = 20;
/** The first job of such a run, which reads the list; a run of whole lanes skips it. */
export const PLAN_JOB = 'The named specs';

/** Why a spec of the kit does not run on a lane, by the maps the lanes are made from; null = it runs. */
function whyNotOn(root, map, lane, spec) {
  if (Object.hasOwn(map[lane], spec)) return null;
  if (lane === 'ios') {
    const v = iosTargets(fs.readFileSync(path.join(root, KIT_DIR, 'ios/targets.ts'), 'utf8'))[spec];
    return v ? String(v).split(':').slice(0, 2).join(':') : 'ios/targets.ts does not name it';
  }
  return Object.values(map).some((m) => Object.hasOwn(m, spec)) ? 'its case in screen-cases.json is not of this platform' : 'no case of screen-cases.json names it';
}

/**
 * The jobs of a run of named specs: { lanes, specs, n }: every lane walks every spec, spec k in its job k of n. `only` = stems with a
 * comma between two, «ntwalk-set-bay-list» or its walk id «set-bay-list»; `lanes` = some of LANES by name. A stem that is no spec of
 * this copy, or that a named lane cannot walk, stops the run and is named, and so are all the others at once: never a quiet skip.
 */
export function namedJobs(root, only, lanes) {
  const no = (why) => { throw new Error(`kit shard: only: ${why}; nothing was started`); };
  const asked = lanes === undefined || String(lanes).trim() === 'all' ? [] : lanesOf(lanes);
  if (!asked.length || asked.some(isRelease)) no(`named specs go with lanes of ${Object.keys(LANES).join(',')}, named one by one; got «${lanes ?? 'all'}»`);
  const stems = listOf(only);
  if (!stems.length) no('the list is empty');
  const odd = stems.filter((s) => !/^[A-Za-z0-9][\w-]*$/.test(s));
  if (odd.length) no(`«${odd.join('», «')}» is no spec stem (letters, digits, dash; a comma between two)`);
  const kit = kitSpecs(root);
  const files = stems.map((s) => [`${s}.spec.ts`, `ntwalk-${s}.spec.ts`].find((f) => kit.includes(f)) ?? null);
  const map = platformMap(root);
  const faults = stems.flatMap((s, k) => {
    if (files[k]) return asked.map((lane) => [lane, whyNotOn(root, map, lane, files[k])]).filter(([, why]) => why).map(([lane, why]) => `${s} cannot run on ${lane} (${why})`);
    return [fs.existsSync(path.join(root, KIT_DIR, `${s}.spec.ts`)) ? `${s} is a file the kit does not walk: name it ntwalk-${s}.spec.ts` : `${s} is no spec of this copy of the kit`];
  });
  if (faults.length) no(faults.join('; '));
  if (new Set(files).size !== files.length) no('a spec is named twice');
  const jobs = files.length * asked.length;
  if (jobs > ONLY_MAX) no(`${files.length} spec(s) on ${asked.length} lane(s) are ${jobs} jobs, a run takes ${ONLY_MAX}`);
  return { lanes: asked, specs: files, n: files.length };
}

/** `cli.mjs plan`, the first job of a run of named specs: the matrix of its lanes as outputs of the step, one list for each lane alike. */
export function planMain(_argv, { root = process.cwd(), env = process.env, out = console.log } = {}) {
  const { lanes, specs, n } = namedJobs(root, env.ONLY, env.LANES);
  if (!env.GITHUB_OUTPUT) throw new Error('kit shard: GITHUB_OUTPUT is not set');
  fs.appendFileSync(env.GITHUB_OUTPUT, `n=${n}\nshards=${JSON.stringify(specs.map((_, k) => k + 1))}\n`);
  for (const lane of lanes) specs.forEach((s, k) => out(`${lane} ${k + 1}/${n}: ${s}`));
  return 0;
}

/** { spec: seconds } of a weights file, or null when there is none. */
export function readWeights(file) {
  if (!file || !fs.existsSync(file)) return null;
  const w = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const [k, v] of Object.entries(w)) if (!Number.isFinite(v) || v < 0) throw new Error(`kit shard: ${file}: ${k} has no number of seconds`);
  return w;
}

/** Pure: `specs` in `n` shards, each sorted by path. One spec per shard at most: an empty shard would report a green of nothing. */
export function splitShards(specs, n, weights = null) {
  const sorted = [...specs].sort(byPath);
  if (new Set(sorted).size !== sorted.length) throw new Error('kit shard: a spec is listed twice');
  if (!Number.isInteger(n) || n < 1 || n > sorted.length) throw new Error(`kit shard: ${n} shard(s) for ${sorted.length} spec(s): need 1..${sorted.length}`);
  const shards = Array.from({ length: n }, () => []);
  if (weights) {
    const known = sorted.map((s) => weights[s]).filter(Number.isFinite).sort((a, b) => a - b);
    const median = known[Math.floor(known.length / 2)] ?? 0;
    const w = (s) => (Number.isFinite(weights[s]) ? weights[s] : median);
    // the heaviest first, each to the job with the least minutes so far that still has room: a job holds no more than UNITS_MAX,
    // or an even split when the list itself is longer
    const room = Math.max(UNITS_MAX, Math.ceil(sorted.length / n));
    const load = Array(n).fill(0);
    for (const s of [...sorted].sort((a, b) => w(b) - w(a) || byPath(a, b))) {
      let to = -1;
      for (let k = 0; k < n; k += 1) if (shards[k].length < room && (to < 0 || load[k] < load[to] || (load[k] === load[to] && shards[k].length < shards[to].length))) to = k;
      shards[to].push(s); load[to] += w(s);
    }
  } else sorted.forEach((s, k) => shards[k % n].push(s));
  return shards.map((s) => s.sort(byPath));
}

/** Pure: the public line of a stop at a native-only step, and of one that the map does not name for the spec. */
export const stopLine = (lane, spec, s, named = true) => `${named ? 'NOT EXERCISED' : 'A STOP THE MAP DOES NOT NAME'} ON ${PLATFORMS[lane]}: ${spec} from ${s?.step ?? 'a step with no name'} (${s?.kind ?? 'no kind'})`;

/**
 * The walks that write no result by their design, each with its reason: a spec of the kit by its file name, a spec of the release walks
 * by its shard name. Every other walk that ended well and left no result is red. scripts/releaseWalkGroups.test.mjs reads this list against the tree.
 */
export const NO_RESULT = Object.freeze({
  'web:probe': 'it only prints how the screens the crawl flagged drag sideways; the crawl judges them',
});

/**
 * Pure: what a passed spec of a lane really says. `notExercised` = the stops its evidence holds, or anything else when there was
 * no result in it. { passed, listed: [line], why: [line] }: `passed` = walked whole; `listed` = the stops the map names; `why` = red.
 */
export function readStops(lane, spec, notExercised, kinds = [], byDesign = NO_RESULT) {
  if (!Array.isArray(notExercised)) {
    const lost = !Object.hasOwn(byDesign, spec);
    return { passed: !lost, listed: [], why: lost ? [`NO EVIDENCE ON ${PLATFORMS[lane]}: ${spec} passed, no result written: nothing says what it judged or whether it stopped`] : [] };
  }
  const named = (s) => kinds.includes(s?.kind);
  return { passed: !notExercised.length, listed: notExercised.filter(named).map((s) => stopLine(lane, spec, s)), why: notExercised.filter((s) => !named(s)).map((s) => stopLine(lane, spec, s, false)) };
}

/** The lanes that walk the site of the stand: each of their jobs asks it which build it is before its units, and says it in `sites`. */
export const WEB_LANES = Object.freeze(['web', 'release-web']);
const SITE_RE = /^[0-9a-f]{7,40}$/;
/**
 * Pure: the build the site of the stand was in a run, { text, why }: `text` = the words of the first line of the verdict, empty when no web lane
 * said it; `why` = red: two builds in one run, or a green web job that does not say which it walked.
 */
export function siteOf(results, lanes) {
  const own = results.filter((r) => WEB_LANES.includes(r?.lane) && lanes.includes(r.lane));
  const said = (r) => (Array.isArray(r.sites) ? r.sites : []);
  const shas = [...new Set(own.flatMap(said).filter((s) => SITE_RE.test(s)))].sort();
  const changed = shas.length > 1;
  return {
    text: shas.length ? ` site ${shas.join(',')}${changed ? ' (the stand changed during the run)' : ''}` : '',
    why: [...(changed ? [`the stand changed during the run: its site answered ${shas.join(' and ')}`] : []),
      ...own.filter((r) => r.verdict === 'GREEN' && !(said(r).length && said(r).every((s) => SITE_RE.test(s)))).map((r) => `${r.lane} ${r.i}: its report does not say which build the site of the stand was`)],
  };
}

/** Pure: «PASS n of k», or «PASS n, NOT JUDGED m of k» when m of them stopped at something they could not check. */
export const passSums = (passed, open, all) => `PASS ${passed}${open ? `, NOT JUDGED ${open}` : ''} of ${all}`;

const COULD_NOT = 'could not check';

/** Pure: the line of a walk the phone hung in: a pass after it is a pass, and is never told in silence. */
export const hungLine = (lane, { spec, verdict }) => `HUNG ONCE ON ${PLATFORMS[lane]}: ${spec}, walked again from its beginning: ${verdict}`;

/** Pure: one spec of a named run on one lane: { word, seconds, notes, red }. `own` = the reports of its job, `kinds` = the stops its case may have. */
function namedRow({ own, lane, spec, n, build, sha, kinds }) {
  const not = (why) => ({ word: 'NOT RUN', seconds: 0, notes: [why], red: true });
  if (own.length !== 1) return not(own.length ? `${own.length} reports` : 'no report of its job');
  const [r] = own;
  if (r.n !== n || r.build !== build || r.sha !== sha) return not('the report is of another run, build or copy of the kit');
  if (!Array.isArray(r.specs) || r.specs.length !== 1 || r.specs[0]?.spec !== spec) return not('the report of its job is not of this spec');
  const { verdict, seconds, notExercised, hung } = r.specs[0];
  const row = (word, notes, red) => ({ word, seconds: Number.isFinite(seconds) ? seconds : 0, notes: [...(hung ? [hungLine(lane, r.specs[0])] : []), ...notes], red });
  if (verdict !== 'PASS') return row(verdict === 'FAIL' ? 'FAIL' : 'NOT RUN', [], true);
  const said = readStops(lane, spec, notExercised, kinds);
  if (said.why.length) return row(COULD_NOT, said.why, true);
  if (r.verdict !== 'GREEN') return row(COULD_NOT, [`the spec passed and its job says ${r.verdict}`], true);
  return said.passed ? row('PASS', [], false) : row(COULD_NOT, said.listed, false);
}

/**
 * Pure: the verdict of a run of named specs. Its word is PART when no named spec is red, else RED, and never GREEN: it walked only what it was
 * asked for. A line for each spec on each lane; a job that left no report is a red line with its spec, whatever GitHub says of the job.
 */
export function judgeNamed({ results, jobs, build, sha, plan, map }) {
  const { lanes, specs, n } = plan;
  const of = (lane, i) => results.filter((r) => r?.lane === lane && r.i === i);
  const rows = lanes.flatMap((lane) => specs.map((spec, k) => ({ lane, spec, ...namedRow({ own: of(lane, k + 1), lane, spec, n, build, sha, kinds: map[lane][spec] }) })));
  const why = Object.keys(RUN_LANES).map((lane) => [lane, jobs?.[lane]?.result ?? 'unknown', lanes.includes(lane) ? 'success' : 'skipped'])
    .filter(([, ended, want]) => ended !== want).map(([lane, ended, want]) => `${lane}: its jobs ended «${ended}»${want === 'success' ? '' : ', and this run was not started for them'}`);
  const foreign = results.filter((r) => !lanes.includes(r?.lane) || !(Number.isInteger(r.i) && r.i >= 1 && r.i <= n));
  if (foreign.length) why.push(`${foreign.length} report(s) of no job of this run`);
  const site = siteOf(results, lanes);
  why.push(...site.why);
  const count = (word) => rows.filter((r) => r.word === word).length;
  const rest = ['FAIL', 'NOT RUN'].filter(count).map((w) => `, ${w} ${count(w)}`).join('');
  return {
    verdict: why.length || rows.some((r) => r.red) ? 'RED' : 'PART', rows, why, site: site.text,
    sums: `${passSums(count('PASS'), count(COULD_NOT), rows.length)}${rest}`,
    lines: rows.map((r) => `${r.lane} ${r.spec.replace(/\.spec\.ts$/, '')}: ${r.word} ${r.seconds} s${r.notes.length ? `: ${r.notes.join('; ')}` : ''}`),
  };
}

/** `cli.mjs verdict <folder>` of a run of named specs: the same first words, exit codes and verdict.json as the verdict of the lanes (verdict.mjs). */
export function namedVerdictMain([dir], { root = process.cwd(), env = process.env, out = console.log } = {}) {
  const files = fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.json')) : [];
  const json = (text) => { try { return JSON.parse(text); } catch { return null; } };
  let said;
  try {
    const plan = namedJobs(root, env.ONLY, env.LANES);
    said = judgeNamed({ results: files.map((f) => json(fs.readFileSync(path.join(dir, f), 'utf8'))), jobs: json(env.JOBS), build: env.BUILD, sha: env.GITHUB_SHA, plan, map: platformMap(root) });
  } catch (e) { said = { verdict: 'RED', lines: [], why: [e.message], sums: 'nothing was walked' }; }
  const [rows, why] = [said.lines, said.why].map((list) => list.map((l) => redact(l)));
  const lines = [`STAND KIT ${said.verdict} build ${env.BUILD}${said.site ?? ''} kit ${env.GITHUB_SHA}: named specs only, ${said.sums}: no verdict on the build`, ...rows, ...why.map((w) => `- ${w}`)];
  for (const l of lines) out(l);
  if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
  if (env.VERDICT_FILE) fs.writeFileSync(env.VERDICT_FILE, `${JSON.stringify({ verdict: said.verdict, lanes: env.LANES, only: env.ONLY, build: env.BUILD, sha: env.GITHUB_SHA, run: env.GITHUB_RUN_ID ?? null, rows, why }, null, 1)}\n`);
  return said.verdict === 'PART' ? 0 : 1;
}

/** `i/N` as numbers; anything else throws. */
export function parseShard(text) {
  const m = /^(\d+)\/(\d+)$/.exec(String(text ?? ''));
  const i = Number(m?.[1]); const n = Number(m?.[2]);
  if (!m || i < 1 || i > n) throw new Error(`kit shard: «${text}» is not i/N with 1 <= i <= N`);
  return { i, n };
}

export const USAGE = 'usage: node scripts/kitShard.mjs --shard i/N [--lane all|web|app|ios] [--weights <file.json>]';

/** The command: the files of one shard, one per line. Returns the exit code. */
export function main(argv, { root, weightsFile = null, out = console.log, err = console.error }) {
  try {
    const opt = {};
    for (let k = 0; k < argv.length; k += 2) {
      const name = argv[k].replace(/^--/, '');
      if (!['--shard', '--lane', '--weights'].includes(argv[k]) || argv[k + 1] === undefined) throw new Error(`kit shard: «${argv[k]}» is not an option with a value`);
      opt[name] = argv[k + 1];
    }
    if (opt.weights && !fs.existsSync(opt.weights)) throw new Error(`kit shard: no weights file ${opt.weights}`);
    const { i, n } = parseShard(opt.shard);
    for (const s of splitShards(laneSpecs(root, opt.lane), n, readWeights(opt.weights ?? weightsFile))[i - 1]) out(`${KIT_DIR}/${s}`);
    return 0;
  } catch (e) { err(e.message); err(USAGE); return 2; }
}
