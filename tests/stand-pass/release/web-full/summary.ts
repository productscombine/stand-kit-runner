// PASS / FAIL / COULD-NOT-CHECK over every result file of the evidence folder: node tests/stand-pass/release/web-full/summary.ts
import fs from 'node:fs';
import path from 'node:path';
import { outDir } from './standEnv.ts';

const D = outDir();
for (const f of fs.readdirSync(D).filter((x) => x.endsWith('.json') && !/state|passCrawl|crawl/.test(x)).sort()) {
  const j = JSON.parse(fs.readFileSync(path.join(D, f), 'utf8'));
  const items = j.checks ?? j.flows ?? [];
  const n = (r) => items.filter((x) => x.result === r).length;
  console.log([f, 'PASS ' + n('PASS'), 'FAIL ' + n('FAIL'), 'CNC ' + n('COULD-NOT-CHECK'), j.pageErrors?.length ? 'pageErrors ' + j.pageErrors.length : ''].join('\t'));
  for (const x of items.filter((y) => y.result !== 'PASS')) console.log('    ', x.result, x.name ?? x.flow, '|', String(x.seen ?? x.note ?? '').slice(0, 200));
}
