// A part of a run that a laptop plays instead of GitHub's job (kit-laptop-claim-2712). A claim is the branch
// claim/<run>/<lane>-<i> of the runner repository: GitHub makes a branch of one name once, so one laptop holds a part.
//
// The laptop (scripts/kitClaim.mjs) makes the branch, THEN reads the state of the job, and lays CLAIM_FILE on the branch only when the
// job has not begun; else the branch goes. The job begins, THEN looks for the branch. So whichever is later sees the other:
//   no branch                 the job plays its part
//   a branch, no CLAIM_FILE   the laptop has not decided: the job asks again, up to UNDECIDED_MS, then plays (the laptop died)
//   a branch with CLAIM_FILE  the job ends at once, with no report; the laptop's report comes as REPORT_FILE of that branch
// The laptop decides within DECIDE_MS of making the branch, which is less than UNDECIDED_MS, so it never decides after the job gave up.
//
// The verdict job reads the claims of the run before it judges (collect). A part with a report of its own job keeps that report. A
// claim given back is a part with no report, and a part with no report is RED: nothing here can make a run greener than it is.
import fs from 'node:fs';
import path from 'node:path';
import { RUN_LANES } from './kitShard.mjs';

export const CLAIM_FILE = 'claim.json';
export const REPORT_FILE = 'report.json';
export const DECIDE_MS = 90_000;
export const UNDECIDED_MS = 180_000;
export const ASK_EVERY_MS = 10_000;
/** How long the verdict waits for the report of a laptop, from the time of its claim. */
export const REPORT_MS = 120 * 60_000;
/** A laptop has no Mac. */
export const CLAIM_LANES = Object.freeze(Object.keys(RUN_LANES).filter((lane) => lane !== 'ios'));

/** Pure: { lane, i } of «release-web-12», or null. */
export function partOf(text) {
  const m = /^([a-z-]+)-([1-9]\d?)$/.exec(text ?? '');
  return m && CLAIM_LANES.includes(m[1]) ? { lane: m[1], i: Number(m[2]) } : null;
}
export const claimsOf = (run) => `claim/${run}/`;
export const claimBranch = (run, { lane, i }) => `${claimsOf(run)}${lane}-${i}`;

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** The runner repository, read with the job's own token: the body of an address, null for 404, a throw for anything else. */
function reader(env, ask) {
  for (const k of ['GITHUB_API_URL', 'GITHUB_REPOSITORY', 'GITHUB_RUN_ID', 'GITHUB_TOKEN']) if (!env[k]) throw new Error(`${k} is not set`);
  return async (rest) => {
    const res = await ask(`${env.GITHUB_API_URL}/repos/${env.GITHUB_REPOSITORY}/${rest}`, { headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(30_000) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`GitHub answered HTTP ${res.status}`);
    return res.json();
  };
}
const fileOn = async (read, branch, name) => {
  const got = await read(`contents/${name}?ref=${encodeURIComponent(branch)}`);
  return got && JSON.parse(Buffer.from(got.content, 'base64').toString('utf8'));
};

/** `mine <lane> <i/N>`: says taken=1 to the next steps of the job when a laptop holds its part. What cannot be read is played. */
export async function mineMain([lane, shard], { env = process.env, ask = fetch, out = console.log, sleep = pause, now = Date.now } = {}) {
  const part = partOf(`${lane}-${/^(\d+)\/\d+$/.exec(shard ?? '')?.[1]}`);
  if (!part) throw new Error('usage: mine <web|app|release-web|release-app> <i/N>');
  const say = (taken, line) => { out(line); if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, `taken=${taken}\n`); return 0; };
  try {
    const read = reader(env, ask); const branch = claimBranch(env.GITHUB_RUN_ID, part); const end = now() + UNDECIDED_MS;
    for (;;) {
      if (!await read(`git/ref/heads/${branch}`)) return say(0, 'no laptop holds this part: this job plays it');
      if (await fileOn(read, branch, CLAIM_FILE)) return say(1, 'a laptop plays this part: this job ends here');
      if (now() >= end) return say(0, 'a laptop asked for this part and never decided: this job plays it');
      await sleep(ASK_EVERY_MS);
    }
  } catch (e) { return say(0, `the claims could not be read (${e.message}): this job plays its part`); }
}

/** `claims <folder>`: lays the reports of the laptops beside those of the jobs, waiting for those still played. Always 0: the verdict judges. */
export async function collectMain([dir], { env = process.env, ask = fetch, out = console.log, sleep = pause, now = Date.now } = {}) {
  if (!dir) throw new Error('usage: claims <folder of the shard results>');
  const read = reader(env, ask);
  const refs = await read(`git/matching-refs/heads/${claimsOf(env.GITHUB_RUN_ID)}`) ?? [];
  const names = refs.map((r) => r.ref.slice(`refs/heads/${claimsOf(env.GITHUB_RUN_ID)}`.length)).filter(partOf);
  for (const name of names) {
    const branch = claimBranch(env.GITHUB_RUN_ID, partOf(name));
    const file = path.join(dir, `shard-${name}`, `shard-${name}.json`);
    if (fs.existsSync(file)) { out(`${name}: its own job reported, the claim is not read`); continue; }
    for (let end = null; ;) {
      let report; let claim;
      try {
        report = await fileOn(read, branch, REPORT_FILE);
        claim = report ?? await fileOn(read, branch, CLAIM_FILE);
      } catch (e) { out(`${name}: ${e.message}, asked again`); claim = {}; }
      if (report) {
        fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(report));
        out(`${name}: played by a laptop`); break;
      }
      if (!claim) { out(`${name}: the claim was given back or never decided, and no job reported`); break; }
      end ??= Math.min(Date.parse(claim.at) || Infinity, now()) + REPORT_MS;
      if (now() >= end) { out(`${name}: a laptop claimed it and sent no report`); break; }
      await sleep(ASK_EVERY_MS * 3);
    }
  }
  return 0;
}
