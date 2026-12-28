// release/apk: what looks different at 412 px between two builds, from the text geometry passNarrow.ts records per screen.
// node --experimental-strip-types tests/stand-pass/release/apk/narrowDiff.ts <apk-narrow-before.json> <apk-narrow-after.json>
/* global process, console */
import fs from 'node:fs';

/** Run-dependent words (dates, times, order numbers) are levelled, so two walks on different minutes compare. */
const level = (row: string) => { const [t, ...box] = row.split('|'); return [t.replace(/\d+/g, '#'), ...box.map(Number)] as [string, ...number[]]; };
const screens = (f: string) => new Map<string, string[]>(JSON.parse(fs.readFileSync(f, 'utf8')).screens.filter((s: any) => s.w === 412 && s.geo).map((s: any) => [`${s.item} ${s.name}`, s.geo]));
const a = screens(process.argv[2]), b = screens(process.argv[3]);
for (const [name, before] of a) {
  const after = b.get(name); if (!after) { console.log('MISSING after:', name); continue; }
  const left = after.map(level);
  const gone: string[] = [];
  for (const row of before.map(level)) {
    const i = left.findIndex((x) => x[0] === row[0] && [1, 2, 3, 4].every((k) => Math.abs((x[k] as number) - (row[k] as number)) <= 1));
    if (i < 0) gone.push(row.join('|')); else left.splice(i, 1);
  }
  console.log(gone.length || left.length ? 'DIFF' : 'SAME', name, gone.length || left.length ? `\n  before only: ${gone.slice(0, 12).join(' ; ')}\n  after only:  ${left.slice(0, 12).map((x) => x.join('|')).join(' ; ')}` : '');
}
