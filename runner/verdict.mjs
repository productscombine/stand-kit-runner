// The ONE verdict of a run (tests-parallel-ci-2112, CTO 8380): `node runner/cli.mjs verdict <folder of the shard results>`.
// GREEN only when every shard of every lane reported, each walked exactly the files the split gives it, together they make the
// full list of that platform by the maps, every spec passed and every job ended well. A lost, missing, doubled or foreign shard is
// RED. One platform is never a proof for another. A case that stopped at a step only the native shell can take is listed on its
// own and not counted as passed; a stop the map does not name, or a passed Android case with no evidence, is RED.
import fs from 'node:fs';
import path from 'node:path';
import { LANES, PLATFORMS, laneSpecs, platformMap, readStops, readWeights, splitShards } from './kitShard.mjs';
import { redact } from './redact.mjs';

const same = (a, b) => a.length === b.length && a.every((x, k) => x === b[k]);

/** What each lane must report: { web: [[spec, ...], ...], ... }, and `full`, the list of each platform by the maps (platformMap). */
export function expectedShards(root) {
  const weights = readWeights(path.join(root, 'weights.json'));
  return { full: platformMap(root), lanes: Object.fromEntries(Object.entries(LANES).map(([lane, n]) => [lane, splitShards(laneSpecs(root, lane), n, weights)])) };
}

/** Pure: { green, why, notExercised, counts }, the last three lists of lines. `jobs` = the result of each lane's jobs as GitHub names it. */
export function judge({ results, expected, jobs, build, sha }) {
  const why = []; const notExercised = []; const counts = [];
  for (const [lane, shards] of Object.entries(expected.lanes)) {
    if (jobs?.[lane]?.result !== 'success') why.push(`${lane}: its jobs ended «${jobs?.[lane]?.result ?? 'unknown'}»`);
    const full = expected.full[lane];
    const walked = new Set(); const passed = new Set(); const stopped = new Set();
    shards.forEach((files, k) => {
      const name = `${lane} ${k + 1}/${shards.length}`;
      const own = results.filter((r) => r?.lane === lane && r.i === k + 1);
      if (own.length !== 1) {
        why.push(`${name}: ${own.length ? `${own.length} reports` : 'no report'}`);
        for (const s of own.flatMap((r) => (Array.isArray(r.specs) ? r.specs : []))) walked.add(s.spec); // doubled, so not counted as passed; not lost either
        return;
      }
      const [r] = own;
      const rows = Array.isArray(r.specs) ? r.specs : [];
      const got = rows.map((s) => s.spec);
      if (r.n !== shards.length) why.push(`${name}: it reports ${r.i}/${r.n}`);
      if (r.build !== build || r.sha !== sha) why.push(`${name}: a report of another build or another copy of the kit`);
      if (!same([...got].sort(), [...files].sort())) why.push(`${name}: its files are not the files of this shard`);
      const bad = rows.filter((s) => s.verdict !== 'PASS');
      for (const s of rows) {
        walked.add(s.spec);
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
  }
  const foreign = results.filter((r) => !expected.lanes[r?.lane]?.[r?.i - 1]);
  if (foreign.length) why.push(`${foreign.length} report(s) of no shard of this run`);
  return { green: why.length === 0, why, notExercised, counts };
}

export function main([dir], { root = process.cwd(), env = process.env, out = console.log } = {}) {
  const expected = expectedShards(root);
  const files = fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.json')) : [];
  const results = files.map((f) => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; } });
  let jobs = null;
  try { jobs = JSON.parse(env.JOBS); } catch { /* unknown jobs are red below */ }
  const said = judge({ results, expected, jobs, build: env.BUILD, sha: env.GITHUB_SHA });
  const { green } = said;
  const [why, notExercised, counts] = [said.why, said.notExercised, said.counts].map((list) => list.map((l) => redact(l)));
  const lines = [`STAND KIT ${green ? 'GREEN' : 'RED'} build ${env.BUILD} kit ${env.GITHUB_SHA}: ${results.length} of ${Object.values(expected.lanes).flat().length} shard(s) reported`, ...counts, ...notExercised, ...why.map((w) => `- ${w}`)];
  for (const l of lines) out(l);
  if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
  if (env.VERDICT_FILE) fs.writeFileSync(env.VERDICT_FILE, `${JSON.stringify({ verdict: green ? 'GREEN' : 'RED', build: env.BUILD, sha: env.GITHUB_SHA, run: env.GITHUB_RUN_ID ?? null, counts, notExercised, why }, null, 1)}\n`);
  return green ? 0 : 1;
}
