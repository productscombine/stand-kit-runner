// pass-1-4-b7-narrow: the findings of the run JSONs, one line per distinct defect with the widths and screens it showed on.
//   node summary.ts <STAND_PASS_OUT> [kind ...]
/* global process, console */
import fs from 'node:fs';
const [dir, ...kinds] = process.argv.slice(2);
const all = new Map(); const errs = new Map(); const screens = {};
for (const f of fs.readdirSync(dir).filter((x) => /^(routes|states).*\.json$/.test(x))) {
  const j = JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8'));
  for (const s of j.screens) {
    (screens[j.width] ??= []).push({ f, s });
    for (const x of s.findings ?? []) {
      const k = `${x.kind}|${x.a.replace(/\d+/g, '#')}|${(x.b || '').replace(/\d+/g, '#')}`;
      const e = all.get(k) ?? { ...x, widths: new Set(), where: [], maxPx: 0 };
      e.widths.add(j.width); e.maxPx = Math.max(e.maxPx, x.px); e.where.push(`${j.width} ${s.studio} ${s.screen} ${x.shot}`); all.set(k, e);
    }
    if (s.error) errs.set(`${j.width} ${s.screen}`, s.error);
  }
}
for (const [w, l] of Object.entries(screens)) console.log('width', w, 'screen states', l.length);
const by = {}; for (const e of all.values()) (by[e.kind] ??= []).push(e);
console.log(Object.fromEntries(Object.entries(by).map(([k, v]) => [k, v.length])));
for (const k of kinds) for (const e of (by[k] ?? [])) console.log(`${k} [${[...e.widths].sort()}] ${e.maxPx}px «${e.a.slice(0, 45)}»${e.b ? ' x «' + e.b.slice(0, 45) + '»' : ''} ${e.extra} n=${e.where.length} @ ${e.where[0].slice(0, 110)}`);
if (errs.size) console.log('errors', [...errs].slice(0, 10));
