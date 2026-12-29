// A run of named units of ONE release lane (kit-run-named-unit-2612): `only` = units as weights.json names them, `web-write-c@412`,
// one job each. What was red once is walked again in minutes, and nobody waits for the two hours of the whole lane. The word of such a
// run is PART or RED, never GREEN, as it is for named specs (kitShard.mjs). cli.mjs comes here when ONLY is set and the lane is a release lane.
import fs from 'node:fs';
import path from 'node:path';
import { ONLY_MAX, RUN_LANES, isRelease, listOf, passSums, releaseKit, siteOf, unitOf } from './kitShard.mjs';
import { redact } from './redact.mjs';
import { openText } from './runShard.mjs';
import { judgeUnits } from './verdict.mjs';

/** Pure: { lane, units, n }, unit k in job k of n. A name that is no unit of the lane stops the run, with all the others like it. */
export function namedUnits(full, only, lanes) {
  const no = (why) => { throw new Error(`kit shard: only: ${why}; nothing was started`); };
  if (!isRelease(lanes)) no(`named units go with one release lane, got «${lanes}»`);
  const lane = lanes.trim();
  const units = listOf(only);
  if (!units.length) no('the list is empty');
  const bad = units.filter((u) => !full[lane].includes(u));
  if (bad.length) no(`«${bad.join('», «')}» is no unit of ${lane} (<group>@<width> of tests/stand-pass/release, a comma between two)`);
  if (new Set(units).size !== units.length) no('a unit is named twice');
  if (units.length > ONLY_MAX) no(`${units.length} units are ${units.length} jobs, a run takes ${ONLY_MAX}`);
  return { lane, units, n: units.length };
}

/** `cli.mjs plan` for a release lane: the matrix of its jobs. */
export async function planUnitsMain(_argv, { root = process.cwd(), env = process.env, out = console.log } = {}) {
  const { lane, units, n } = namedUnits((await releaseKit(root)).units, env.ONLY, env.LANES);
  if (!env.GITHUB_OUTPUT) throw new Error('kit shard: GITHUB_OUTPUT is not set');
  fs.appendFileSync(env.GITHUB_OUTPUT, `n=${n}\nshards=${JSON.stringify(units.map((_, k) => k + 1))}\n`);
  units.forEach((u, k) => out(`${lane} ${k + 1}/${n}: ${u}`));
  return 0;
}

/**
 * Pure: { verdict, why, site, sums } of such a run: every named unit reported once, by its own job, passed; every other lane skipped. A unit that
 * left a check open is NOT JUDGED: no red by itself, and never counted as passed.
 */
export function judgeNamedUnits({ results, jobs, build, sha, plan, steps }) {
  const { lane, units } = plan;
  const { why, passed, notJudged, open } = judgeUnits({ lane, results, release: { lanes: { [lane]: units.map((u) => [u]) }, full: { [lane]: units }, steps }, build, sha });
  for (const l of Object.keys(RUN_LANES)) {
    const ended = jobs?.[l]?.result ?? 'unknown';
    if (ended !== (l === lane ? 'success' : 'skipped')) why.push(`${l}: its jobs ended «${ended}»${l === lane ? '' : ', and this run was not started for them'}`);
  }
  const foreign = results.filter((r) => r?.lane !== lane || !(Number.isInteger(r.i) && r.i >= 1 && r.i <= units.length));
  if (foreign.length) why.push(`${foreign.length} report(s) of no job of this run`);
  const site = siteOf(results, [lane]);
  why.push(...site.why);
  return { verdict: why.length ? 'RED' : 'PART', why, site: site.text, sums: `${passSums(passed - notJudged, notJudged, units.length)}${openText(open)}` };
}

/** `cli.mjs verdict <folder>` of such a run: the same first words, exit codes and verdict.json as the other verdicts. */
export async function namedUnitsMain([dir], { root = process.cwd(), env = process.env, out = console.log } = {}) {
  const files = fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.json')) : [];
  const json = (text) => { try { return JSON.parse(text); } catch { return null; } };
  const results = files.map((f) => json(fs.readFileSync(path.join(dir, f), 'utf8')));
  let said;
  try {
    const { units, steps } = await releaseKit(root);
    said = judgeNamedUnits({ results, jobs: json(env.JOBS), build: env.BUILD, sha: env.GITHUB_SHA, plan: namedUnits(units, env.ONLY, env.LANES), steps });
  } catch (e) { said = { verdict: 'RED', why: [e.message], sums: 'nothing was walked' }; }
  const why = said.why.map((l) => redact(l));
  const rows = results.flatMap((r) => (Array.isArray(r?.units) ? r.units : [])).map((u) => redact(`${env.LANES.trim()} ${u?.group} ${u?.width}: ${u?.verdict === 'PASS' && u.open > 0 ? `NOT JUDGED, could not check ${u.open},` : u?.verdict} ${u?.seconds} s`)).sort();
  const lines = [`STAND KIT ${said.verdict} build ${env.BUILD}${said.site ?? ''} kit ${env.GITHUB_SHA}: named units only, ${said.sums}: no verdict on the build`, ...rows, ...why.map((w) => `- ${w}`)];
  for (const l of lines) out(l);
  if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
  if (env.VERDICT_FILE) fs.writeFileSync(env.VERDICT_FILE, `${JSON.stringify({ verdict: said.verdict, lanes: env.LANES, only: env.ONLY, build: env.BUILD, sha: env.GITHUB_SHA, run: env.GITHUB_RUN_ID ?? null, rows, why }, null, 1)}\n`);
  return said.verdict === 'PART' ? 0 : 1;
}

/** The unit a release job walks: its own of the named list. */
export function namedUnit(full, only, lane, i, n) {
  const plan = namedUnits(full, only, lane);
  if (plan.n !== n) throw new Error(`shard: ${plan.n} named unit(s), and this job is ${i}/${n}`);
  return unitOf(plan.units[i - 1]);
}
