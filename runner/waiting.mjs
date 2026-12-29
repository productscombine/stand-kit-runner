// Is a run of the kit over, running, or waiting for a machine (tests-parallel-android-lane-2312)? Pure. A job that waits is neither
// red nor green: GitHub gives a public repository 20 machines at once, and in busy hours fewer. No job of the workflow sits and
// asks this, as it would take a place itself: `node scripts/kitShard.mjs --status <run id>` of the private repository does.
// A full run has four times more jobs than places, and a release job walks for hours: most of its jobs wait longer than the ceiling.
import { RUN_LANES } from './kitShard.mjs';

/** How many jobs walk in a run of these lanes (the verdict is not one of them). */
export const walkJobs = (lanes = Object.keys(RUN_LANES)) => lanes.reduce((n, l) => n + RUN_LANES[l], 0);

/** A job in the queue for longer than this many minutes is said to be waiting. The lead sets it again from the first full run. */
export const WAIT_CEILING_MIN = 60;

/** The last job of the workflow. It needs all the others, so until they end it waits for them and not for a machine. */
export const VERDICT_JOB = 'Verdict';

/**
 * Pure: { state: 'done'|'running'|'waiting', notStarted, sinceMin } of `jobs` as the GitHub API lists them (the `jobs` of
 * /actions/runs/<id>/jobs). `notStarted` = the jobs that have no machine yet, `sinceMin` = the longest wait among them. A status
 * this code does not know is «not started», never «done»; so is a list with no verdict job in it.
 */
export function runState(jobs, now = Date.now()) {
  if (!Array.isArray(jobs)) throw new Error('the answer holds no list of jobs');
  const at = (j, k) => { const t = Date.parse(j[k]); if (!Number.isFinite(t)) throw new Error(`the job «${j.name}» has no ${k}`); return t; };
  const shards = jobs.filter((j) => j.name !== VERDICT_JOB);
  const shardsOver = shards.length > 0 && shards.every((j) => j.status === 'completed');
  const queue = jobs.filter((j) => !['completed', 'in_progress'].includes(j.status) && (j.name !== VERDICT_JOB || shardsOver));
  const since = queue.map((j) => (j.name === VERDICT_JOB ? Math.max(at(j, 'created_at'), ...shards.map((s) => at(s, 'completed_at'))) : at(j, 'created_at')));
  const longest = since.length ? Math.max(0, now - Math.min(...since)) / 60_000 : 0;
  const done = shardsOver && jobs.every((j) => j.status === 'completed') && jobs.length > shards.length;
  return { state: done ? 'done' : longest > WAIT_CEILING_MIN ? 'waiting' : 'running', notStarted: queue.length, sinceMin: Math.floor(longest) };
}
