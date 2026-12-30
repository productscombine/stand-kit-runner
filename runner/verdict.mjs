// The ONE verdict of a run (tests-parallel-ci-2112, CTO 8380): `node runner/cli.mjs verdict <folder of the shard results>`.
// GREEN only when every shard of every lane reported, each walked exactly the files the split gives it, together they make the
// full list of that platform by the maps, every spec passed and every job ended well. A lost, missing, doubled or foreign shard is
// RED. One platform is never a proof for another. A case that stopped at a step only the native shell can take is listed on its
// own and not counted as passed; a stop the map does not name, or a passed case that wrote no result, is RED.
// The first line names the build the site of the stand was, as the web jobs asked it: two builds in one run are RED.
// The release lanes (release-web, release-app) are read the same way: every group of groups.ts at every width, once, all its steps
// passed. What their walks could not check is no red; the first line counts it by group, so a rise is seen.
// A run of some lanes only (LANES of the job) is never GREEN: when all it walked passed, its word is PART.
import fs from 'node:fs';
import path from 'node:path';
import { LANES, PLATFORMS, RELEASE_LANES, RUN_LANES, hungLine, laneSpecs, lanesOf, platformMap, readStops, readWeights, releaseKit, siteOf, splitShards, unitKey, unitOf } from './kitShard.mjs';
import { redact } from './redact.mjs';
import { openText } from './runShard.mjs';
import { walkJobs } from './waiting.mjs';

const same = (a, b) => a.length === b.length && a.every((x, k) => x === b[k]);

/**
 * What each lane must report: { web: [[spec, ...], ...], ... }, and `full`, the list of each platform by the maps (platformMap).
 * `release`: the same of the release lanes, their full lists from groups.ts and widths.ts, never from the split or a report.
 */
export async function expectedShards(root) {
  const weights = readWeights(path.join(root, 'weights.json'));
  const { units, steps } = await releaseKit(root);
  return { release: { full: units, steps, lanes: Object.fromEntries(Object.entries(RELEASE_LANES).map(([lane, n]) => [lane, splitShards(units[lane], n, weights)])) }, full: platformMap(root), lanes: Object.fromEntries(Object.entries(LANES).map(([lane, n]) => [lane, splitShards(laneSpecs(root, lane), n, weights)])) };
}

const isCount = (n) => Number.isInteger(n) && n >= 0;
/** Pure: why a unit of a report is no pass, or ''. Its steps must be the steps of its group, each of them passed, and it must say how many checks stayed open. */
function unitFault(u, steps) {
  if (!steps) return 'is of no group';
  const rows = Array.isArray(u.steps) ? u.steps : [];
  if (u.verdict !== 'PASS') return String(u.verdict);
  if (!same(rows.map((s) => JSON.stringify([s?.shard, s?.env])), steps.map((s) => JSON.stringify([s.shard, s.env])))) return 'its steps are not the steps of the group';
  const bad = rows.filter((s) => s.verdict !== 'PASS');
  if (bad.length) return `${bad.length} step(s) did not pass`;
  return isCount(u.open) && u.open >= rows.reduce((n, s) => n + (isCount(s.open) ? s.open : NaN), 0) ? '' : 'it does not say how many checks stayed open';
}

/**
 * Pure: { why, passed, notJudged, open } of one release lane: `passed` = how many units no step of which is red, `notJudged` = how many of those
 * left something unchecked, `open` = every unit that did.
 */
export function judgeUnits({ lane, results, release, build, sha }) {
  const why = []; const times = new Map(); const passed = new Set(); const open = [];
  const shards = release.lanes[lane]; const full = release.full[lane];
  const say = (key) => { const { group, width } = unitOf(key); return `${group} ${width}`; };
  shards.forEach((units, k) => {
    const name = `${lane} ${k + 1}/${shards.length}`;
    const own = results.filter((r) => r?.lane === lane && r.i === k + 1);
    const rows = own.flatMap((r) => (Array.isArray(r.units) ? r.units : [])).map((u) => ({ ...u, key: unitKey(u?.group, u?.width) }));
    for (const u of rows) times.set(u.key, (times.get(u.key) ?? 0) + 1);
    if (own.length !== 1) { why.push(`${name}: ${own.length ? `${own.length} reports` : 'no report'}`); return; }
    const [r] = own;
    if (r.n !== shards.length) why.push(`${name}: it reports ${r.i}/${r.n}`);
    if (r.build !== build || r.sha !== sha) why.push(`${name}: a report of another build or another copy of the kit`);
    if (!same(rows.map((u) => u.key).sort(), [...units].sort())) why.push(`${name}: its units are not the units of this job`);
    const bad = rows.map((u) => [u, unitFault(u, Object.hasOwn(release.steps, u.group ?? '') ? release.steps[u.group] : null)]).filter(([, f]) => f);
    for (const u of rows) { if (!bad.some(([x]) => x === u)) passed.add(u.key); if (u.open > 0) open.push(u); }
    if (r.verdict !== 'GREEN' || bad.length) why.push(`${name}: ${r.verdict}${bad.length ? `: ${bad.map(([u, f]) => `${say(u.key)} ${f}`).join(', ')}` : ''}`);
  });
  const lists = [['NOT WALKED', full.filter((u) => !times.has(u))], ['WALKED TWICE', [...times].filter(([, n]) => n > 1).map(([u]) => u)], ['A UNIT OF NO GROUP', [...times.keys()].filter((u) => !full.includes(u))]];
  for (const [what, list] of lists) if (list.length) why.push(`${what} ON ${PLATFORMS[lane]}: ${list.map(say).join(', ')}`);
  const well = full.filter((u) => passed.has(u) && times.get(u) === 1);
  return { why, open, passed: well.length, notJudged: well.filter((u) => open.some((o) => o.key === u)).length };
}

/**
 * Pure: { verdict, green, why, notExercised, counts, sums }: three lists of lines, and the sums of the first line. `jobs` = the result of
 * each lane's jobs as GitHub names it, `lanes` = the lanes this run was started for.
 */
export function judge({ results, expected, jobs, build, sha, lanes = Object.keys(RUN_LANES) }) {
  const why = []; const notExercised = []; const counts = []; const open = [];
  const n = { specs: 0, ofSpecs: 0, units: 0, ofUnits: 0 };
  for (const lane of Object.keys(RUN_LANES)) {
    const ended = jobs?.[lane]?.result ?? 'unknown';
    if (ended !== (lanes.includes(lane) ? 'success' : 'skipped')) why.push(`${lane}: its jobs ended «${ended}»${lanes.includes(lane) ? '' : ', and this run was not started for them'}`);
  }
  for (const [lane, shards] of Object.entries(expected.lanes).filter(([l]) => lanes.includes(l))) {
    const full = expected.full[lane];
    const walked = new Set(); const passed = new Set(); const stopped = new Set();
    shards.forEach((files, k) => {
      const name = `${lane} ${k + 1}/${shards.length}`;
      const own = results.filter((r) => r?.lane === lane && r.i === k + 1);
      if (own.length !== 1) {
        why.push(`${name}: ${own.length ? `${own.length} reports` : 'no report'}`);
        for (const s of own.flatMap((r) => (Array.isArray(r.specs) ? r.specs : []))) walked.add(s?.spec); // doubled, so not counted as passed; not lost either
        return;
      }
      const [r] = own;
      const rows = (Array.isArray(r.specs) ? r.specs : []).map((s) => s ?? {});
      const got = rows.map((s) => s.spec);
      if (r.n !== shards.length) why.push(`${name}: it reports ${r.i}/${r.n}`);
      if (r.build !== build || r.sha !== sha) why.push(`${name}: a report of another build or another copy of the kit`);
      if (!same([...got].sort(), [...files].sort())) why.push(`${name}: its files are not the files of this shard`);
      const bad = rows.filter((s) => s.verdict !== 'PASS');
      for (const s of rows) {
        walked.add(s.spec);
        if (s.hung) notExercised.push(hungLine(lane, s));
        if (s.verdict !== 'PASS') continue;
        const said = readStops(lane, s.spec, s.notExercised, full[s.spec]);
        if (said.passed) passed.add(s.spec);
        if (said.listed.length) stopped.add(s.spec);
        notExercised.push(...said.listed); why.push(...said.why);
      }
      if (r.verdict !== 'GREEN' || bad.length) why.push(`${name}: ${r.verdict}${bad.length ? `: ${bad.map((s) => `${s.spec} ${s.verdict}`).join(', ')}` : ''}`);
    });
    const lost = Object.keys(full).filter((s) => !walked.has(s)).sort();
    if (lost.length) why.push(`NOT WALKED ON ${PLATFORMS[lane]}: ${lost.join(', ')}`);
    const extra = [...walked].filter((s) => !Object.hasOwn(full, s));
    if (extra.length) why.push(`${lane}: ${extra.length} spec(s) that are not of its list`);
    counts.push(`${PLATFORMS[lane]}: passed ${passed.size}, not exercised ${stopped.size}, of ${Object.keys(full).length}`);
    n.specs += passed.size; n.ofSpecs += Object.keys(full).length;
  }
  for (const lane of Object.keys(expected.release.lanes).filter((l) => lanes.includes(l))) {
    const said = judgeUnits({ lane, results, release: expected.release, build, sha });
    why.push(...said.why); open.push(...said.open);
    counts.push(`${PLATFORMS[lane]}: passed ${said.passed} of ${expected.release.full[lane].length} unit(s)${openText(said.open)}`);
    n.units += said.passed; n.ofUnits += expected.release.full[lane].length;
  }
  const foreign = results.filter((r) => !lanes.includes(r?.lane) || !(expected.lanes[r.lane] ?? expected.release.lanes[r.lane])?.[r.i - 1]);
  if (foreign.length) why.push(`${foreign.length} report(s) of no shard of this run`);
  const site = siteOf(results, lanes);
  why.push(...site.why);
  const sums = [...(n.ofSpecs ? [`specs passed ${n.specs} of ${n.ofSpecs}`] : []), ...(n.ofUnits ? [`release units passed ${n.units} of ${n.ofUnits}`] : [])].join(', ') + openText(open);
  const verdict = why.length ? 'RED' : lanes.length < Object.keys(RUN_LANES).length ? 'PART' : 'GREEN';
  return { verdict, green: verdict === 'GREEN', why, notExercised, counts, sums, site: site.text };
}

export async function main([dir], { root = process.cwd(), env = process.env, out = console.log } = {}) {
  const expected = await expectedShards(root);
  const files = fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.json')) : [];
  const results = files.map((f) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; } });
  let jobs = null;
  try { jobs = JSON.parse(env.JOBS); } catch { /* unknown jobs are red below */ }
  let said; let lanes = [];
  try { lanes = lanesOf(env.LANES); said = judge({ results, expected, jobs, build: env.BUILD, sha: env.GITHUB_SHA, lanes }); } catch (e) { said = { verdict: 'RED', why: [e.message], notExercised: [], counts: [], sums: 'nothing was judged' }; }
  const { verdict } = said;
  const [why, notExercised, counts] = [said.why, said.notExercised, said.counts].map((list) => list.map((l) => redact(l)));
  const lines = [`STAND KIT ${verdict} build ${env.BUILD}${said.site ?? ''} kit ${env.GITHUB_SHA}: ${results.length} of ${walkJobs(lanes)} shard(s) reported, ${redact(said.sums)}${verdict === 'PART' ? `; only ${lanes.join(',')}: no verdict on the build` : ''}`, ...counts, ...notExercised, ...why.map((w) => `- ${w}`)];
  for (const l of lines) out(l);
  if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
  if (env.VERDICT_FILE) fs.writeFileSync(env.VERDICT_FILE, `${JSON.stringify({ verdict, lanes, build: env.BUILD, sha: env.GITHUB_SHA, run: env.GITHUB_RUN_ID ?? null, counts, notExercised, why }, null, 1)}\n`);
  return verdict === 'RED' ? 1 : 0;
}
