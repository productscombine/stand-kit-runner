// The e2e of the site (tests/e2e, the root playwright.config.ts) as a step of the release walks, so that no laptop plays it: its first
// test was the one part of the full set with no machine of GitHub. node --experimental-strip-types siteE2e.ts <part>/<parts>
// The tests travel in the closed bundle (SUPPORT_PATHS of scripts/kitShard.mjs). Each makes a studio of its own and removes it.
// One second try, as on any slow machine: a test that passed only then is said by name, and is no clean pass.
import './kitFetch.ts';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isMain } from '../../../scripts/lib/isMain.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
type Row = { name: string; result: 'PASS' | 'FAIL' | 'COULD-NOT-CHECK'; note?: string };

/** Every test of a report of playwright, one row each; a test that skips itself on this screen width is no row. */
export function rowsOf(report: any): Row[] {
  const rows: Row[] = [];
  const visit = (suite: any): void => {
    for (const spec of suite.specs ?? []) for (const t of spec.tests ?? []) {
      if (t.status === 'skipped') continue;
      const why = (t.results ?? []).map((r: any) => r.error?.message ?? r.errors?.[0]?.message).find(Boolean) ?? `status ${t.status}`;
      const name = `${spec.file} ${t.projectName} «${spec.title}»`;
      if (t.status === 'expected') rows.push({ name, result: 'PASS' });
      else if (t.status === 'flaky') rows.push({ name, result: 'COULD-NOT-CHECK', note: `passed at the second try, the first: ${why}` });
      else rows.push({ name, result: 'FAIL', note: why });
    }
    (suite.suites ?? []).forEach(visit);
  };
  (report?.suites ?? []).forEach(visit);
  for (const e of report?.errors ?? []) rows.push({ name: 'the run itself', result: 'FAIL', note: String(e?.message ?? e) });
  if (!rows.length) rows.push({ name: 'the run itself', result: 'FAIL', note: 'no test ran' });
  return rows;
}

export function main([part]: string[], env = process.env, run: typeof spawnSync = spawnSync): number {
  if (!/^[1-9]\/[1-9]$/.test(part ?? '')) { console.error('siteE2e.ts <part>/<parts>'); return 2; }
  const out = env.STAND_PASS_OUT!; const [i] = part.split('/');
  const report = path.join(env.PASS_PW_OUT ?? out, 'site-e2e-report.json');
  fs.mkdirSync(path.dirname(report), { recursive: true });
  const r = run(process.execPath, [path.join(ROOT, 'node_modules/@playwright/test/cli.js'), 'test', '-c', path.join(ROOT, 'playwright.config.ts'), `--shard=${part}`, '--workers=2', '--retries=1', '--reporter=list,json', '--trace=off', `--output=${path.join(path.dirname(report), 'site-e2e')}`], {
    cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'],
    // the tests ask the stand from node too, by the kit's law of a busy sign-in
    env: { ...env, E2E_ENV_FILE: env.STAND_PASS_ENV, PLAYWRIGHT_JSON_OUTPUT_FILE: report, NODE_OPTIONS: `--experimental-strip-types --no-warnings --import=${pathToFileURL(path.join(HERE, 'kitFetch.ts')).href}` },
  });
  let said: unknown = null;
  try { said = JSON.parse(fs.readFileSync(report, 'utf8')); } catch { /* no report: «no test ran» is said below */ }
  const rows = rowsOf(said);
  if (r.status !== 0 && rows.every((x) => x.result !== 'FAIL')) rows.push({ name: 'the run itself', result: 'FAIL', note: `the process ended with ${r.status}` });
  fs.writeFileSync(path.join(out, `site-e2e-${i}.json`), JSON.stringify({ checks: rows }, null, 1));
  return rows.some((x) => x.result === 'FAIL') ? 1 : 0;
}

if (isMain(import.meta.url)) process.exitCode = main(process.argv.slice(2));
