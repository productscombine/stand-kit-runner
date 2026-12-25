// Counts PASS / FAIL / COULD-NOT-CHECK over the evidence of the run (../standPass outDir): every json with `checks`
// (passDocs, passCrawl) or `flows` (passWrite). Run: node --experimental-strip-types tests/stand-pass/release/web/summary.ts
import fs from 'node:fs';
import path from 'node:path';
import { outDir } from '../../standPass.ts';

const dir = outDir();
const files = fs.readdirSync(dir).filter((f) => /^(p14b7|p14w|passCrawl)-.*\.json$/.test(f) && !/state\.json$/.test(f)).sort();
const all: Record<string, number> = { PASS: 0, FAIL: 0, 'COULD-NOT-CHECK': 0 };
for (const f of files) {
  const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const n: Record<string, number> = { PASS: 0, FAIL: 0, 'COULD-NOT-CHECK': 0 };
  for (const c of [...(j.checks ?? []), ...(j.flows ?? []).map((x: any) => ({ name: x.flow, result: x.result, seen: x.note }))]) {
    n[c.result]++; all[c.result]++;
    if (c.result !== 'PASS') console.log(`${c.result} ${f}: ${c.name} | ${String(c.seen).slice(0, 300)}`);
  }
  console.log(`${f}: PASS ${n.PASS}, FAIL ${n.FAIL}, CNC ${n['COULD-NOT-CHECK']}${j.endedAt ? '' : ' (not ended)'}`);
}
console.log(`files ${files.length}; PASS ${all.PASS}, FAIL ${all.FAIL}, COULD-NOT-CHECK ${all['COULD-NOT-CHECK']}`);
