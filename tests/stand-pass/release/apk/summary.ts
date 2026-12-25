// release/apk: PASS / FAIL / COULD-NOT-CHECK over the evidence of the walks (STAND_PASS_OUT, or test-results/stand-pass).
// node --experimental-strip-types tests/stand-pass/release/apk/summary.ts
import fs from 'node:fs';
import path from 'node:path';
import { outDir } from '../../standPass.ts';

const dir = outDir();
const total: Record<string, number> = { PASS: 0, FAIL: 0, 'COULD-NOT-CHECK': 0 };
for (const f of fs.readdirSync(dir).filter((x) => /^apk-.*\.json$/.test(x)).sort()) {
  const r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const n: Record<string, number> = { PASS: 0, FAIL: 0, 'COULD-NOT-CHECK': 0 };
  for (const c of r.checks ?? []) { n[c.result]++; total[c.result]++; }
  console.log(f, JSON.stringify(n), 'page errors', (r.pageErrors ?? []).length, r.endedAt ? '' : '(not ended)');
  for (const c of r.checks ?? []) if (c.result !== 'PASS') console.log('  ', c.result, c.name, '|', c.seen);
}
console.log('TOTAL', JSON.stringify(total));
