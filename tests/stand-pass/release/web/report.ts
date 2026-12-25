// pass-1-4-b7-narrow: turns the run JSONs into the PASS/FAIL report. A screen state FAILs when it holds at
// least one finding matched to a product defect below; every defect was confirmed on a shot by the run.
//   node report.ts <STAND_PASS_OUT> <report.md> <build sha>
/* global process, console */
import fs from 'node:fs';
import path from 'node:path';
const [dir, out, sha] = process.argv.slice(2);
const wiz = (s) => s.screen.startsWith('wizard order');
const is = (kind, x) => x.kind === kind;
const D = [
  ['N-01', 'Order wizard, step «Стадии и исполнители»: the whole screen drags sideways (long work name in a truncate span widens it)', (x, s) => wiz(s) && is('screen-hscroll', x)],
  ['N-02', 'Order wizard, step «Планирование»: the planned dates are cut with an ellipsis («21 дека…», «4 январ…»)', (x, s) => wiz(s) && is('ellipsis', x) && /^\d+ (декабря|января) \d{4}/.test(x.a)],
  ['N-03', 'Executor picker (wizard, order card): long names clipped mid-letter, «без ставки» cut to «б», «без навыка» cut', (x) => x.a === 'без ставки' || x.a === 'без навыка'],
  ['N-04', 'Order card «Планирование»: the «Бокс» select runs off the right edge (long workbay name)', (x) => is('control-offscreen', x)],
  ['N-05', 'Order card «Дата сдачи»: the date value is cut', (x, s) => !wiz(s) && is('ellipsis', x) && x.a.startsWith('20 декабря 2026')],
  ['N-06', 'Studio, payouts «По людям»: amounts overlap each other; «Потенциально» cut', (x) => (is('overlap-text', x) && x.a.includes('₽') && x.b.includes('₽')) || (is('ellipsis', x) && x.a === 'Потенциально')],
  ['N-07', 'Studio, payouts «Даты»: the date range row overflows, the screen drags sideways', (x) => is('screen-hscroll', x) && x.a.startsWith('Потенциально')],
  ['N-08', 'Client card: the surname in the big title is broken mid-word', (x, s) => is('word-broken', x) && s.screen.startsWith('/clients')],
  ['N-09', 'Client card: the whole screen drags 8 px sideways (funnel strip; re-check after #5026)', (x) => is('screen-hscroll', x) && x.px < 12],
  ['N-10', 'Client history rows: lines clipped mid-letter or cut («Визит: …», «Не дозвонились», «Вернули в «Новый»», «готова … · …»)', (x, s) => s.screen.startsWith('/clients') && ((is('clipped-x', x) && /^(Восстановительная полировка кузова|готова )/.test(x.a)) || (is('ellipsis', x) && /^(Визит: |Не дозвонились|Вернули в )/.test(x.a)))],
  ['N-11', 'Contract step: a long surname crosses the document table cell, the preview drags sideways', (x, s) => is('screen-hscroll', x) && s.screen.includes('/documents/contract')],
  ['N-12', 'Role edit, «Заказы»: the visibility description is squeezed to a word per line and the select overlaps it', (x) => is('overlap-text-control', x) && x.a.startsWith('Какие заказы')],
  ['N-13', 'Inspection template edit: the «Доп. проверка» toggle label runs off the screen', (x, s) => is('screen-hscroll', x) && s.screen.includes('/settings/inspections')],
  ['N-14', 'Dialog «Начать «…»?»: the close button overlaps the title', (x) => is('overlap-text-control', x) && x.b === 'Close'],
  ['N-15', 'Client edit «Профиль клиента»: a long car name runs into «Удалить автомобиль»', (x) => is('overlap-text-control', x) && x.b === 'Удалить автомобиль'],
  ['N-16', 'Category constructor: the system stage names are cut («Разб…», «Рабо…», «Сбор…», «Проверка», «Выдача»)', (x, s) => is('ellipsis', x) && s.screen.startsWith('/settings/categories/new') && /^(Осмотр|Разборка|Работа|Сборка|Проверка|Выдача)$/.test(x.a)],
  ['N-17', 'Input placeholders cut', (x) => is('placeholder-cut', x)],
  ['N-18', 'Studio profile: the help line «Используются для авто-расчёта плановой даты с…» is cut with an ellipsis', (x) => x.a.startsWith('Используются для авто-расчёта')],
  ['N-19', 'Service form: the category dropdown is wider than the screen and runs off the right edge', (x) => is('offscreen', x)],
];
const runs = fs.readdirSync(dir).filter((f) => /^(routes|states).*\.json$/.test(f))
  .map((f) => ({ f, j: JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) }));
// The first wizard run stopped on a harness click; its rerun replaces the wizard states of that width.
const reran = new Set(runs.filter((r) => r.f.startsWith('states-wizards-')).map((r) => r.j.width));
const states = runs.flatMap(({ f, j }) => j.screens
  .filter((s) => !(reran.has(j.width) && /^states-\d/.test(f) && s.screen.startsWith('wizard ')))
  .map((s) => ({ ...s, width: j.width })));
const widths = [320, 360, 375];
const base = (s) => `${s.studio} ${s.screen.replace(/ (->|\[).*$/, '').replace(/\/[0-9a-f]{8}[0-9a-f-]*/g, '/:id')}`;
const hits = D.map(() => new Map());
const count = {};
for (const w of widths) count[w] = { states: 0, fail: 0, failNo9: 0, screens: new Set(), bad: new Set(), low: new Set() };
for (const s of states) {
  const c = count[s.width];
  c.states += 1; c.screens.add(base(s));
  const ids = new Set();
  for (const x of s.findings ?? []) {
    if (x.kind === 'button-low') c.low.add(x.a);
    const i = D.findIndex(([, , m]) => m(x, s));
    if (i < 0) continue;
    ids.add(i);
    const e = hits[i].get(s.width) ?? { px: [], shot: x.shot, screen: s.screen, texts: new Map(), n: 0 };
    e.px.push(x.px); e.n += 1;
    const t = x.b ? `«${x.a.slice(0, 60)}» x «${x.b.slice(0, 60)}»` : `«${x.a.slice(0, 60)}»`;
    e.texts.set(t, Math.max(e.texts.get(t) ?? 0, x.px));
    hits[i].set(s.width, e);
  }
  if (ids.size) { c.fail += 1; c.bad.add(base(s)); }
  if ([...ids].some((i) => D[i][0] !== 'N-09')) c.failNo9 += 1;
}
const evidence = out.replace(/\.md$/, '-evidence');
fs.mkdirSync(evidence, { recursive: true });
const L = [];
L.push('# pass-1.4-b7-narrow: narrow-width sweep of release 1.4 build 7', '',
  `Build on the stand front at start and end: \`${sha}\`. Chromium phone viewport, light skin, 320 / 360 / 375 px.`,
  'Studios: fresh (onboarding), empty, stress (long names, 8-digit prices, all funnel steps, orders in every status) created on staging; web stand pair read only.', '',
  '## Counts', '', '| Width | Screen states | PASS | FAIL | FAIL without N-09 | Distinct screens | Screens with a FAIL |', '|---|---|---|---|---|---|---|');
for (const w of widths) { const c = count[w]; L.push(`| ${w} | ${c.states} | ${c.states - c.fail} | ${c.fail} | ${c.failNo9} | ${c.screens.size} | ${c.bad.size} |`); }
L.push('', 'A screen state is one route or one opened sheet / dialog / tab / wizard step; one defect can fail many states of the same screen.',
  'px = how much is cut, overlapped or off screen; for N-08 it is the width of the broken word (its box is 172 px).',
  'Page errors: none. Console errors: 404 on GET /login (known), 409 on POST /api/v1/stage/transition while the explorer tapped stage buttons (observation).', '',
  `## Product FAILs (${D.length})`, '');
D.forEach(([id, title], i) => {
  L.push(`### ${id}. ${title}`);
  if (!hits[i].size) L.push('- NOT MATCHED in the run data');
  for (const w of widths) {
    const e = hits[i].get(w);
    if (!e) continue;
    const texts = [...e.texts].sort((a, b) => b[1] - a[1]).slice(0, id === 'N-17' ? 20 : 4).map(([t, px]) => `${t} ${px} px`).join('; ');
    const shot = `${id}-${w}.png`;
    const src = path.join(dir, 'shots', e.shot);
    const has = fs.existsSync(src);
    if (has) fs.copyFileSync(src, path.join(evidence, shot));
    L.push(`- ${w}: screen \`${e.screen.replace(/\/([0-9a-f]{8})[0-9a-f-]+/g, '/$1').slice(0, 90)}\`; ${texts}; shot ${has ? `${path.basename(evidence)}/${shot}` : 'missing'}`);
  }
  L.push('');
});
L.push('Seen by eye on a shot, not measured by the audit: N-20, stage library at 320, the input value «Разборка» is cut (shot ' + `${path.basename(evidence)}/N-20-320.png).`, '');
const n20 = path.join(dir, 'shots', 'states-320-186-s1.png');
if (fs.existsSync(n20)) fs.copyFileSync(n20, path.join(evidence, 'N-20-320.png'));
L.push('## Already known or already fixed (not counted)', '',
  '- r14-12 funnel labels overlap (fix in PR #5026): seen at 320 and 375 too, not only 360. Re-check all three widths on build 8.',
  '- /settings/specialties subtitle cut.',
  '- Settings hub, section and import rows: subtitles cut with an ellipsis. Build 7 lacks #5001 (3112e48e3), which is already in staging.', '',
  '## Observations (not counted as FAIL)', '',
  '- Long user data is truncated with an ellipsis in lists and cards (client, car, service, role, workbay names, payout order lines).',
  '- Week calendar: narrow columns cut plates and «← ранее», ghost visit blocks overlay orders (by design of the grid).',
  '- History header «История · …» is cut; at 320 the summary amount cards put «₽» on its own line.',
  '- A single 34-letter service word with no spaces is broken mid-word in the service list.',
  '- Excluded as harness noise: working-hours overlaps (an open time popover lies over the page), calendar grid scroll.', '',
  '## Controls under 40 px tall (design-wide, not counted per screen)', '',
  ...widths.map((w) => `- ${w}: ${count[w].low.size} distinct labels.`),
  'Smallest: «Подсказка про дату сдачи» 14 px; 16 px: «Договор не подписан, открыть», «из категории», «Понятно», «Сделаю позже», «Добавить инструкцию», dialog close; 20 px: «Удалить специальность», «Сменить цвет», «Закрыть»; 24 px: the back links of settings and cards; 32 px: «Договор не нужен», «Подписать позже», «Начать без договора», stage up / down / delete, payout period chips; 36 px: «Печать», «К договору», «К заказу», stage chips. Full list per screen: the run JSONs.', '',
  'How to repeat: seed.ts, then crawl.ts per width (P14_W), then report.ts, all in tests/stand-pass/release/web/.', '');
fs.writeFileSync(out, L.join('\n'));
console.log(widths.map((w) => `${w}: ${count[w].states} states, ${count[w].fail} FAIL (${count[w].failNo9} without N-09), screens ${count[w].screens.size}/${count[w].bad.size} bad, low ${count[w].low.size}`).join('\n'));
console.log(D.map(([id], i) => `${id}:${[...hits[i].keys()].sort().join('/') || 'NONE'}`).join(' '));
