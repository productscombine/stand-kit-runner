// Release pass, web: the rows of a fix's state table walked one by one at the narrow widths, plus «412 looks like the
// previous build». SPEC=states.ts, P14_STUDIO = the folder seed.ts printed, P14_ENGINE = chrome | webkit.
//   P14_MODE=rows (default): every scenario at P14_WIDTHS (320,360,375,412) on PLAYWRIGHT_BASE_URL; PASS/FAIL per state.
//   P14_MODE=same: every scenario at 412 on P14_URL_A (previous build) and P14_URL_B (this build), text/control boxes and
//     pixels compared. Both are local previews built with the same env (see RUN.md), so only the code differs.
//   P14_MODE=change: r14-12 «steps change while the card is open» (lead, refused, back, client) at 320/360/412.
// P14_ONLY = comma list of scenario names. Writes only into the studio seed.ts made. Output <STAND_PASS_OUT>/p14s-*.json.
import { onPageError } from '../airOff';
import { chromium, webkit, type Page, type Locator, type BrowserContext } from '@playwright/test';
import { test } from '../shard';
import { walkWidths } from '../widths';
import { studioAccount } from '../accounts';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { loginViaUi } from './loginViaUi';
import { outDir } from './standEnv';
import { AUDIT, auditScreen } from './audit';
import { phoneUA } from './standEnv';
import { standHosts } from '../../../../scripts/lib/stagingVmDeploy.mjs';

const MODE = process.env.P14_MODE || 'rows';
const ENG = process.env.P14_ENGINE || 'chrome';
const ONLY = (process.env.P14_ONLY || '').split(',').filter(Boolean);
const TAG = process.env.P14_TAG ? '-' + process.env.P14_TAG : '';
const DIR = outDir().replace(/\\/g, '/');
const SH = `${DIR}/shots-states`;
const SD = process.env.P14_STUDIO!;
const HEIGHT: Record<number, number> = { 320: 640, 360: 740, 375: 812, 412: 892 };
const WIDTHS = process.env.P14_WIDTHS ? process.env.P14_WIDTHS.split(',').map(Number) : walkWidths([320, 360, 375, 412]);
const json = (f: string) => JSON.parse(fs.readFileSync(`${SD}/${f}`, 'utf8'));
const out: any = { mode: MODE, engine: ENG, startedAt: new Date().toISOString(), checks: [], builds: {}, pageErrors: [], notes: [] };
const save = () => fs.writeFileSync(`${DIR}/p14s-${MODE}-${ENG}${TAG}.json`, JSON.stringify(out, null, 1));
const chk = (name: string, ok: boolean | 'CNC', seen: string) => { out.checks.push({ name, result: ok === 'CNC' ? 'COULD-NOT-CHECK' : ok ? 'PASS' : 'FAIL', seen: String(seen).slice(0, 700) }); save(); console.log('CHK', ok === 'CNC' ? 'CNC' : ok ? 'PASS' : 'FAIL', name, '|', String(seen).slice(0, 300)); };

type Res = { ok: boolean | 'CNC'; seen: string };
/** One screen state: rows mode judges it, same mode photographs it. */
type At = (id: string, label: string, judge: () => Promise<Res>) => Promise<void>;

const push = (p: Page, u: string) => p.evaluate((x) => { window.history.pushState({}, '', x); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, u);
const go = async (p: Page, u: string, ms = 2000) => { await push(p, '/notifications'); await p.waitForTimeout(250); await push(p, u); await p.waitForTimeout(ms); await dismiss(p); };
const dismiss = async (p: Page) => { for (const n of ['Позже', 'Понятно', 'Не сейчас']) { const b = p.getByRole('button', { name: n, exact: true }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); } };
const vis = (l: Locator) => l.isVisible().catch(() => false);
const vw = (p: Page) => p.evaluate(() => document.documentElement.clientWidth);
const audit = (p: Page) => p.evaluate(AUDIT) as Promise<any[]>;
const drag = (list: any[]) => list.filter((f) => f.kind === 'page-hscroll' || f.kind === 'screen-hscroll').map((f) => `${f.kind} ${f.px}px`);
const brief = (list: any[]) => list.map((f) => `${f.kind} «${String(f.a).slice(0, 40)}»${f.b ? ' x «' + String(f.b).slice(0, 30) + '»' : ''} ${f.px}px`).join('; ');
const full = async (p: Page, name: string) => auditScreen(p, async (s) => { const f = `${name}-${ENG}${s}.png`; await p.screenshot({ path: `${SH}/${f}` }); return f; });

/** Words of an element that sit on two lines, and whether the word would have fitted the element's own line. */
const brokenWords = (l: Locator) => l.evaluate((el) => {
  const res: { word: string; fits: boolean; width: number; box: number }[] = [];
  const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const s = n.textContent || ''; const re = /[^\s\-/‐–—.,@_+()«»·]{2,}/g; let m: RegExpExecArray | null;
    const st = getComputedStyle(n.parentElement!); const g = document.createElement('canvas').getContext('2d')!;
    g.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`; (g as any).letterSpacing = st.letterSpacing === 'normal' ? '0px' : st.letterSpacing;
    while ((m = re.exec(s))) {
      const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
      const tops = [...r.getClientRects()].filter((q) => q.width > 1).map((q) => q.top);
      if (tops.length > 1 && Math.abs(tops[0] - tops[tops.length - 1]) > 4) {
        const width = g.measureText(m[0]).width, box = n.parentElement!.clientWidth;
        res.push({ word: m[0], fits: width <= box, width: Math.round(width), box });
      }
    }
  }
  return res;
});

// ---------------------------------------------------------------- scenarios
const next = async (p: Page) => { await p.getByRole('button', { name: /^(Далее|Продолжить)/ }).last().click(); await p.waitForTimeout(1500); };

async function wizard(p: Page, w: number, at: At) {
  await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('form-draft:')).forEach((k) => localStorage.removeItem(k)));
  await go(p, '/orders/create');
  const search = p.getByPlaceholder(/Имя|телефон|клиент/i).first();
  await search.fill('Заказов'); await p.waitForTimeout(900);
  await p.getByRole('button').filter({ hasText: 'Заказов' }).first().click(); await p.waitForTimeout(1200);
  const s = p.getByPlaceholder('Найти услугу или комплекс');
  for (let i = 0; i < 2 && !(await vis(s)); i++) await next(p);
  await s.click();
  for (const q of ['Восстановительная полировка кузова', 'Антигравийная плёнка на весь', 'Комплексная шумоизоляция']) {
    await s.fill(q); await p.waitForTimeout(600);
    await p.getByRole('button').filter({ hasText: q }).filter({ hasText: '₽' }).first().click(); await p.waitForTimeout(700);
  }
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  const done = new Set<string>();
  for (let k = 0; k < 8; k++) {
    if (await vis(p.getByRole('button', { name: /^Создать заказ$/ }).last())) break;
    await next(p);
    const body = await p.locator('body').innerText();
    if (!done.has('stages') && /Стадии заказа собраны/.test(body)) {
      done.add('stages');
      await at('N-01', 'wizard stages step, long work name', async () => {
        const l = await audit(p);
        const names = await p.locator('button span.truncate').evaluateAll((els) => els.map((e) => { const h = e as HTMLElement; const b = h.closest('button')!.getBoundingClientRect(); const r = h.getBoundingClientRect(); return { t: (h.textContent || '').slice(0, 30), cut: h.scrollWidth > h.clientWidth + 1, inside: r.right <= b.right + 0.5, ell: getComputedStyle(h).textOverflow === 'ellipsis' }; }));
        const long = names.filter((n) => n.cut);
        return { ok: !drag(l).length && names.every((n) => n.inside) && long.every((n) => n.ell), seen: `drag [${drag(l)}]; names ${names.length}, ellipsized ${long.length}, outside the row ${names.filter((n) => !n.inside).length}` };
      });
      const ex = p.getByRole('button', { name: /Исполнитель/ }).first();
      if (await vis(ex)) {
        await ex.scrollIntoViewIfNeeded(); await ex.click(); await p.waitForTimeout(1000);
        await at('N-03w', 'executor picker in the wizard', async () => executorPicker(p));
        await p.keyboard.press('Escape'); await p.waitForTimeout(600);
      }
    }
    const dates = p.locator('button[aria-expanded] span.break-words, button[aria-expanded] span.truncate').filter({ hasText: /(января|декабря)/ });
    if (!done.has('plan') && (await dates.count()) >= 2) {
      done.add('plan');
      await at('N-02', 'wizard planning step, planned dates', async () => {
        await dates.first().scrollIntoViewIfNeeded();
        const d = await dates.evaluateAll((els) => els.map((e) => { const h = e as HTMLElement; return { t: h.textContent || '', cut: h.scrollWidth > h.clientWidth + 1 }; }));
        const l = await audit(p);
        const ell = l.filter((f) => ['ellipsis', 'clipped-x', 'word-broken'].includes(f.kind) && /(января|декабря|^\d{1,2}$|^\d{4}$)/.test(f.a));
        return { ok: d.every((x) => !x.cut && /(января|декабря) \d{4}/.test(x.t)) && !ell.length && !drag(l).length, seen: `${d.map((x) => x.t + (x.cut ? ' CUT' : '')).join(' | ')}; ${brief(ell)} drag [${drag(l)}]` };
      });
      const bay = p.locator('[data-slot="select-trigger"]').last();
      if (await vis(bay)) {
        await bay.scrollIntoViewIfNeeded(); await bay.click(); await p.waitForTimeout(600);
        const item = p.getByRole('option').filter({ hasText: 'Бокс полировки' }).first();
        if (await vis(item)) {
          await item.click(); await p.waitForTimeout(600);
          await at('N-04w', 'wizard workbay select, long name', async () => selectFit(p, bay));
        } else await p.keyboard.press('Escape');
      }
    }
  }
  for (const [k, id] of [['stages', 'N-01'], ['plan', 'N-02']] as const) if (!done.has(k)) chk(`${id} ${w} wizard step not reached`, 'CNC', k);
}

async function executorPicker(p: Page): Promise<Res> {
  const tags = p.getByText(/^без (ставки|навыка)$/);
  if (!(await tags.count())) return { ok: 'CNC', seen: 'no «без ставки» / «без навыка» tag in sight' };
  await tags.first().scrollIntoViewIfNeeded();
  const cut = await tags.evaluateAll((els) => els.filter((e) => e.getClientRects().length).map((e) => {
    const r = e.getBoundingClientRect(); let lost = 0;
    for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { if (getComputedStyle(a).overflowX !== 'visible') { const b = a.getBoundingClientRect(); lost = Math.max(lost, r.right - b.right, b.left - r.left); } }
    return Math.round(Math.max(lost, r.right - document.documentElement.clientWidth, (e as HTMLElement).scrollWidth - (e as HTMLElement).clientWidth) * 10) / 10;
  }));
  const l = (await audit(p)).filter((f) => ['clipped-x', 'overlap-text', 'offscreen', 'overlap-text-control'].includes(f.kind));
  const bad = l.filter((f) => /без (ставки|навыка)|Преображен|Старообрядцев|Малиновская|Всеволод/.test(f.a + f.b));
  const d = drag(await audit(p));
  return { ok: cut.every((x) => x <= 1) && !bad.length && !d.length, seen: `tags ${cut.length}, cut px [${cut}]; ${brief(bad)} drag [${d}]` };
}

/** A radix select with studio data: inside the screen, value on one line with an ellipsis when too long, list inside too. */
async function selectFit(p: Page, trig: Locator): Promise<Res> {
  const width = await vw(p);
  const t = await trig.evaluate((e) => { const r = e.getBoundingClientRect(); const v = e.querySelector('[data-slot="select-value"]') as HTMLElement | null; const s = v ? getComputedStyle(v) : null; const q = v?.getBoundingClientRect(); return { l: r.left, r: r.right, over: v ? v.scrollWidth > v.clientWidth + 1 : false, ell: s?.textOverflow === 'ellipsis' && s?.display === 'block', inside: q ? q.right <= r.right + 0.5 : false, text: v?.textContent || '' }; });
  const closed = drag(await audit(p));
  await trig.click(); await p.waitForTimeout(700);
  const c = await p.locator('[data-slot="select-content"]').first().evaluate((e) => { const r = e.getBoundingClientRect(); const cut = [...e.querySelectorAll<HTMLElement>('[role="option"]')].filter((o) => o.scrollWidth > o.clientWidth + 1).length; return { l: r.left, r: r.right, cut }; });
  await p.screenshot({ path: `${SH}/select-open-${width}-${ENG}-${Date.now()}.png` });
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  const ok = t.l >= -0.5 && t.r <= width + 0.5 && t.inside && (!t.over || t.ell) && c.l >= -0.5 && c.r <= width + 0.5 && c.cut === 0 && !closed.length;
  return { ok, seen: `vw ${width}; trigger ${Math.round(t.l)}..${Math.round(t.r)}, value «${t.text.slice(0, 30)}» ${t.over ? (t.ell ? 'ellipsis' : 'CUT') : 'whole'}; list ${Math.round(c.l)}..${Math.round(c.r)}, cut options ${c.cut}; drag [${closed}]` };
}

async function orderCard(p: Page, w: number, at: At) {
  const ids = json('ids.json');
  await go(p, '/orders/' + ids.orders.fresh, 3000);
  const sel = p.locator('select').filter({ has: p.locator('option', { hasText: 'Бокс полировки' }) }).first();
  if (!(await vis(sel))) { const h = p.getByRole('button', { name: /Планирование/ }).first(); await h.scrollIntoViewIfNeeded(); await h.click(); await p.waitForTimeout(900); }
  if (await vis(sel)) {
    const v = await sel.locator('option', { hasText: 'Бокс полировки' }).first().getAttribute('value');
    if ((await sel.inputValue()) !== v) { await sel.selectOption(v!); await p.waitForTimeout(1500); }
    await sel.scrollIntoViewIfNeeded(); await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
    await at('N-04', 'order card «Планирование», workbay select with a long name', async () => {
      const width = await vw(p);
      const r = await sel.evaluate((e) => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, ell: getComputedStyle(e).textOverflow }; });
      await sel.screenshot({ path: `${SH}/N-04-select-${width}-${ENG}.png` });
      const d = drag(await audit(p));
      return { ok: r.l >= 0 && r.r <= width + 0.5 && r.ell === 'ellipsis' && !d.length, seen: `vw ${width}; select ${Math.round(r.l)}..${Math.round(r.r)}, text-overflow ${r.ell}; drag [${d}]` };
    });
  } else chk(`N-04 ${w} order card select not found`, 'CNC', 'no workbay select on the order card');
  const stage = p.getByRole('button', { name: /Не назначен/ }).first();
  if (await vis(stage)) {
    await stage.scrollIntoViewIfNeeded(); await stage.click(); await p.waitForTimeout(900);
    await at('N-03c', 'executor picker on the order card', async () => executorPicker(p));
  } else chk(`N-03c ${w} no unassigned stage on the order card`, 'CNC', '');
  await go(p, '/orders/' + ids.orders.fresh, 2500);
  const jump = p.getByRole('button', { name: /Антигравийная плёнка на весь кузов/ });
  let opened = false;
  for (let i = 0; i < Math.min(4, await jump.count()) && !opened; i++) {
    await jump.nth(i).scrollIntoViewIfNeeded(); await jump.nth(i).click().catch(() => {}); await p.waitForTimeout(1000);
    opened = await vis(p.getByTestId('jump-confirm-line'));
  }
  if (!opened) { chk(`N-14 ${w} dialog «Начать «…»?» not opened`, 'CNC', ''); return; }
  await at('N-14', 'dialog «Начать «…»?», long stage name', async () => {
    const width = await vw(p);
    const r = await p.getByTestId('jump-confirm-line').evaluate((t) => {
      const range = document.createRange(); range.selectNodeContents(t);
      const dlg = t.closest('[role="dialog"], [role="alertdialog"]')!; const close = [...dlg.querySelectorAll('button')].find((b) => /Close|Закрыть/i.test(b.textContent || b.getAttribute('aria-label') || ''));
      const c = close?.getBoundingClientRect(); const rects = [...range.getClientRects()];
      return { title: (t.textContent || '').slice(0, 60), close: !!close, hit: c ? rects.some((q) => q.right > c.left && q.left < c.right && q.bottom > c.top && q.top < c.bottom) : false, over: rects.some((q) => q.right > dlg.getBoundingClientRect().right || q.left < dlg.getBoundingClientRect().left) };
    });
    return { ok: r.close ? !r.hit && !r.over : 'CNC', seen: `vw ${width}; «${r.title}»; close cross ${r.close ? (r.hit ? 'OVER the title' : 'clear') : 'not found'}; title past dialog ${r.over}` };
  });
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);
}

async function payouts(p: Page, w: number, at: At) {
  await go(p, '/studio?tab=payouts', 4000);
  const people = p.getByRole('button', { name: 'По людям', exact: true }).first();
  if (await vis(people)) { await people.click(); await p.waitForTimeout(1500); }
  await at('N-06', 'payouts «По людям», 8-digit amounts', async () => {
    const l = await full(p, `N-06-${w}`);
    const bad = l.filter((f) => (f.kind === 'overlap-text' && /₽/.test(f.a) && /₽/.test(f.b)) || (['ellipsis', 'clipped-x'].includes(f.kind) && /^Потенциально$|₽/.test(f.a)) || (f.kind === 'offscreen' && /₽|Потенциально/.test(f.a)) || f.kind === 'word-broken' && /Потенциально|₽/.test(f.a + f.b));
    const sums = await p.getByText(/\d[\d\s ]{6,}₽/).count();
    return { ok: !bad.length && !drag(l).length, seen: `long amounts ${sums}; ${brief(bad)} drag [${drag(l)}]` };
  });
  await go(p, '/studio?tab=payouts', 3500);
  const d = p.getByRole('button', { name: 'Даты', exact: true }).first();
  await d.click(); await p.waitForTimeout(1500);
  await at('N-07', 'payouts «Даты», date range row', async () => {
    const width = await vw(p);
    const boxes = await p.locator('input[type="date"]').first().evaluate((i) => [...i.parentElement!.children].map((c) => { const r = c.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top }; }));
    const l = await audit(p);
    return { ok: boxes.every((b) => b.l >= 0 && b.r <= width + 0.5) && !drag(l).length, seen: `vw ${width}; row items right ${boxes.map((b) => Math.round(b.r))}, lines ${new Set(boxes.map((b) => Math.round(b.t / 20))).size}; drag [${drag(l)}]` };
  });
}

const PHONES: Record<string, string> = { a: '+79001110001', sar: '+79001110002', met: '+79001110014', ref: '+79001110015', black: '+79001110017', nophone: 'nophone', vis: '+79001110013', zak: '+79001110018', back: '+79001110019' };

async function titles(p: Page, w: number, at: At) {
  const ids = json('ids.json');
  for (const k of ['a', 'sar', 'met', 'ref', 'black', 'nophone', 'vis']) {
    await go(p, '/clients/' + ids.clients[PHONES[k]]);
    await at(`N-08-${k}`, 'client card title, long surname', async () => {
      const h = p.locator('h1').first();
      const broken = await brokenWords(h);
      const r = await h.evaluate((e) => ({ t: e.textContent || '', over: (e as HTMLElement).scrollWidth > (e as HTMLElement).clientWidth + 1, lines: Math.round(e.clientHeight / parseFloat(getComputedStyle(e).lineHeight)), clamped: e.scrollHeight > e.clientHeight + 2 }));
      const d = drag(await audit(p));
      return { ok: broken.every((b) => !b.fits) && !r.over && !d.length, seen: `«${r.t}» lines ${r.lines}${r.clamped ? ' +ellipsis' : ''}; split ${broken.map((b) => `${b.word} (${b.width}/${b.box}px${b.fits ? ' FITS the line' : ', wider than the line'})`).join(', ') || 'none'}; past box ${r.over}; drag [${d}]` };
    });
  }
}

async function history(p: Page, w: number, at: At) {
  const ids = json('ids.json');
  for (const [k, path] of [['a', ''], ['a', '/history'], ['sar', ''], ['sar', '/history'], ['zak', '/history'], ['back', ''], ['met', ''], ['vis', '']]) {
    if (!ids.clients[PHONES[k]]) continue;
    await go(p, '/clients/' + ids.clients[PHONES[k]] + path, 2500);
    await at(`N-10-${k}${path ? '-history' : ''}`, 'client history rows', async () => {
      const rows = p.locator('[lang="ru"].w-full.py-3');
      const n = await rows.count();
      if (!n) return { ok: 'CNC', seen: 'no history row on the screen' };
      await rows.first().scrollIntoViewIfNeeded();
      const cut: string[] = [], split: string[] = [], texts: string[] = [];
      for (let i = 0; i < n; i++) {
        const row = rows.nth(i);
        const r = await row.evaluate((e) => [...e.querySelectorAll<HTMLElement>('div, span')].filter((x) => !x.closest('.sr-only') && [...x.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim())).map((x) => { const s = getComputedStyle(x); const b = x.getBoundingClientRect(), o = e.getBoundingClientRect(); return { t: (x.textContent || '').slice(0, 45), cut: x.scrollWidth > x.clientWidth + 1 && x.clientWidth > 0 && s.overflowX !== 'visible' && s.textOverflow !== 'ellipsis' && !(s as any).webkitLineClamp?.match(/\d/), out: b.right > o.right + 0.5 }; }));
        texts.push(r.map((x) => x.t).join(' / '));
        cut.push(...r.filter((x) => x.cut || x.out).map((x) => x.t));
        split.push(...(await brokenWords(row)).filter((b) => b.fits).map((b) => `${b.word} ${b.width}/${b.box}`));
      }
      await rows.last().scrollIntoViewIfNeeded(); await p.screenshot({ path: `${SH}/N-10-${k}${path ? '-h' : ''}-${w}-${ENG}.png` });
      const l = await audit(p); const over = l.filter((f) => ['overlap-text', 'clipped-x'].includes(f.kind));
      if (split.length) out.notes.push(`N-10 ${w} ${k}${path}: hyphenated although the word fits a line: ${split.join(', ')}`);
      return { ok: !cut.length && !over.length && !drag(l).length, seen: `rows ${n}; cut [${cut.join(' ; ')}]; ${brief(over)} drag [${drag(l)}]; split-though-fits [${split}]; ${texts.join(' || ').slice(0, 300)}` };
    });
  }
}

async function role(p: Page, w: number, at: At) {
  const ids = json('ids.json');
  await go(p, '/settings/roles/' + ids.role, 2500);
  const sec = p.getByRole('button', { name: /^Заказы/ }).first(); await sec.scrollIntoViewIfNeeded(); await sec.click(); await p.waitForTimeout(900);
  const label = p.getByText(/^Какие заказы сотрудник видит/).first(); await label.scrollIntoViewIfNeeded();
  await at('N-12', 'role «Заказы», visibility description and select', async () => {
    const r = await label.evaluate((t) => { let row = t.parentElement!; while (!row.querySelector('select')) row = row.parentElement!; const s = row.querySelector('select')!.getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(t); const rects = [...range.getClientRects()]; return { w: t.getBoundingClientRect().width, hit: rects.some((q) => q.right > s.left + 0.5 && q.left < s.right - 0.5 && q.bottom > s.top + 0.5 && q.top < s.bottom - 0.5), sr: s.right, lines: new Set(rects.map((q) => Math.round(q.top))).size }; });
    const l = await audit(p); const bad = l.filter((f) => ['overlap-text-control', 'word-broken', 'control-offscreen'].includes(f.kind));
    return { ok: !r.hit && r.w >= 140 && r.sr <= (await vw(p)) + 0.5 && !bad.length && !drag(l).length, seen: `label ${Math.round(r.w)}px, ${r.lines} lines; select over text ${r.hit}; select right ${Math.round(r.sr)}; ${brief(bad)} drag [${drag(l)}]` };
  });
}

async function clientEdit(p: Page, w: number, at: At) {
  const ids = json('ids.json');
  await go(p, `/clients/${ids.clients[PHONES.a]}?edit=1`, 2500);
  const del = p.getByRole('button', { name: 'Удалить автомобиль' });
  await del.first().scrollIntoViewIfNeeded();
  await at('N-15', 'client edit, long car name beside «Удалить автомобиль»', async () => {
    const width = await vw(p);
    const r = await del.evaluateAll((els) => els.map((b) => { const row = b.parentElement!; const icon = b.querySelector('svg')!.getBoundingClientRect(); const bb = b.getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(row.firstElementChild!); const rects = [...range.getClientRects()].filter((q) => q.width > 1); const name = (row.textContent || '').trim(); return { name, right: bb.right, hit: rects.some((q) => q.right > icon.left - 1 && q.left < icon.right && q.bottom > icon.top && q.top < icon.bottom), textPast: rects.some((q) => q.right > bb.left + 8.5) }; }));
    const l = await full(p, `N-15-${w}`); const bad = l.filter((f) => /Удалить автомобиль/.test(f.a + f.b));
    return { ok: r.length > 0 && r.every((x) => !x.hit && !x.textPast && x.right <= width + 8.5) && !bad.length && !drag(l).length, seen: `${r.map((x) => `«${x.name.slice(0, 30)}» icon hit ${x.hit}, text into button ${x.textPast}`).join('; ')}; ${brief(bad)} drag [${drag(l)}]` };
  });
}

async function studioHelp(p: Page, w: number, at: At) {
  await go(p, '/settings/studio', 2500);
  const help = p.getByText(/Используются для авто-расчёта/).first(); await help.scrollIntoViewIfNeeded();
  await at('N-18', 'studio profile help line', async () => {
    const r = await help.evaluate((e) => { const h = e as HTMLElement; const range = document.createRange(); range.selectNodeContents(h); const rects = [...range.getClientRects()]; let lost = 0; for (let a: HTMLElement | null = h; a && a !== document.body; a = a.parentElement) if (getComputedStyle(a).overflowX !== 'visible') { const b = a.getBoundingClientRect(); lost = Math.max(lost, ...rects.map((q) => q.right - b.right)); } return { t: h.textContent || '', lost, lines: new Set(rects.map((q) => Math.round(q.top))).size, over: h.scrollWidth - h.clientWidth }; });
    const d = drag(await audit(p));
    return { ok: r.lost <= 1 && !d.length, seen: `«${r.t}» lines ${r.lines}, cut ${Math.round(r.lost)}px; drag [${d}]` };
  });
}

async function serviceForm(p: Page, w: number, at: At) {
  const ids = json('ids.json');
  await go(p, '/settings/services/' + ids.services[0], 2500);
  const trig = p.locator('[data-slot="select-trigger"]').filter({ hasText: 'Восстановительная полировка и многослойная' }).first();
  await trig.scrollIntoViewIfNeeded();
  await at('N-19', 'service form, long category in the select', async () => selectFit(p, trig));
}

const LEADS: [string, string, number][] = [['new', '+79001110010', 0], ['contacted', '+79001110011', 1], ['thinking', '+79001110012', 2], ['visit_set', '+79001110013', 3], ['arrived', '+79001110014', 4]];

/** The stage line of the open client card, measured. */
const measureLine = (p: Page) => p.evaluate(() => {
  const label = document.querySelector('[data-step-label]'); if (!label) return null;
  let sc = label.parentElement!; while (sc && !/auto|scroll/.test(getComputedStyle(sc).overflowX)) sc = sc.parentElement!;
  let card = sc.parentElement!; while (card && !/(^|\s)p-4(\s|$)/.test(card.className)) card = card.parentElement!;
  const s = sc.getBoundingClientRect(), c = card.getBoundingClientRect();
  const inner = [...sc.querySelectorAll('[data-step-label]')].map((l) => { const g = document.createRange(); g.selectNodeContents(l); const rs = [...g.getClientRects()]; return { t: l.textContent!, l: Math.min(...rs.map((r) => r.left)), r: Math.max(...rs.map((r) => r.right)), top: Math.min(...rs.map((r) => r.top)), b: Math.max(...rs.map((r) => r.bottom)) }; });
  const exit = document.querySelector('button[aria-label="Причина отказа"]')?.getBoundingClientRect();
  const overlap: string[] = [];
  for (let i = 0; i < inner.length; i++) for (let j = i + 1; j < inner.length; j++) { const a = inner[i], b = inner[j]; const x = Math.min(a.r, b.r) - Math.max(a.l, b.l), y = Math.min(a.b, b.b) - Math.max(a.top, b.top); if (x > 0.5 && y > 1) overlap.push(`${a.t}/${b.t} ${x.toFixed(1)}`); }
  const cells = [...sc.querySelectorAll('[data-step-label]')].map((l) => l.parentElement!.getBoundingClientRect());
  return { labels: inner, overlap, sl: sc.scrollLeft, sw: sc.scrollWidth, cw: sc.clientWidth, s: { l: s.left, r: s.right }, card: { l: c.left, r: c.right }, exit: exit ? { l: exit.left, r: exit.right } : null, cells: cells.map((q) => ({ l: q.left, r: q.right })), vw: document.documentElement.clientWidth };
});
const lineSeen = (m: any) => `vw ${m.vw}; scroll ${m.sw}/${m.cw} at ${Math.round(m.sl)}; clip ${Math.round(m.s.l)}..${Math.round(m.s.r)} in card ${Math.round(m.card.l)}..${Math.round(m.card.r)}${m.exit ? `; «Отказ» from ${m.exit.l.toFixed(1)} (gap ${(m.exit.l - m.s.r).toFixed(1)})` : ''}; steps ${m.labels.map((x: any) => x.t).join(',')}; overlap [${m.overlap}]`;
const inCard = (m: any) => m.s.l >= m.card.l - 0.5 && m.s.r <= m.card.r + 0.5;

async function funnel(p: Page, w: number, at: At) {
  const ids = json('ids.json');
  const rows: [string, string, 'lead' | 'refused' | 'client', number][] = [...LEADS.map(([k, ph, i]) => [k, ph, 'lead', i] as [string, string, 'lead', number]), ['refused', '+79001110015', 'refused', -1], ['client', '+79001110001', 'client', -1]];
  for (const [name, phone, kind, cur] of rows) {
    await go(p, '/clients/' + ids.clients[phone], 2500);
    for (const pos of ['on open', 'scrolled to the end']) {
      if (pos !== 'on open') { await p.evaluate(() => { let e = document.querySelector('[data-step-label]')?.parentElement; while (e && !/auto|scroll/.test(getComputedStyle(e).overflowX)) e = e.parentElement; if (e) e.scrollLeft = 10000; }); await p.waitForTimeout(500); }
      await at(`r14-12-${name}${pos === 'on open' ? '' : '-end'}`, `stage line, ${kind} ${name}, ${pos}`, async () => {
        const m = await measureLine(p);
        if (!m) return { ok: 'CNC', seen: 'no stage line on the card' };
        await p.screenshot({ path: `${SH}/r14-12-${name}-${pos === 'on open' ? 'open' : 'end'}-${w}-${ENG}.png` });
        const d = drag(await audit(p));
        const scrolls = m.sw > m.cw + 1;
        let ok = !m.overlap.length && !d.length && inCard(m);
        let extra = '';
        if (kind === 'lead') {
          if (w < 412) ok = ok && scrolls; else ok = ok && !scrolls;
          if (pos === 'on open') { const c = m.cells[cur]; const sight = !!c && c.l >= m.s.l - 1 && c.r <= m.s.r + 1; ok = ok && sight; extra = `; current step «${m.labels[cur]?.t}» in sight ${sight}`; }
        } else if (kind === 'refused') {
          ok = ok && scrolls && !!m.exit && m.exit.l - m.s.r >= 5.5 && m.exit.r <= m.card.r + 0.5;
        } else ok = ok && !scrolls;
        return { ok, seen: lineSeen(m) + extra + `; drag [${d}]` };
      });
    }
  }
}

const SCEN: Record<string, (p: Page, w: number, at: At) => Promise<void>> = { funnel, titles, history, clientEdit, role, studioHelp, serviceForm, payouts, orderCard, wizard };

// ---------------------------------------------------------------- browser
async function open(base: string): Promise<{ c: BrowserContext; p: Page; close: () => Promise<void> }> {
  const a = studioAccount(SD, 'stress');
  const b = await (ENG === 'webkit' ? webkit : chromium).launch();
  const c = await b.newContext({ ...phoneUA(ENG), isMobile: true, viewport: { width: 412, height: 892 }, deviceScaleFactor: 2, baseURL: base, locale: 'ru-RU', timezoneId: 'Europe/Moscow', serviceWorkers: 'block', reducedMotion: 'reduce' });
  const p = await c.newPage(); p.setDefaultTimeout(15_000); p.setDefaultNavigationTimeout(60_000);
  await p.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch {} });
  onPageError(p, (e) => { out.pageErrors.push(String(e).slice(0, 200)); });
  await loginViaUi(p, a.email, a.password); await p.waitForTimeout(6000); await dismiss(p);
  return { c, p, close: () => b.close() };
}
const buildOf = (p: Page) => p.evaluate(async () => (await (await fetch('/version.json', { cache: 'no-store' })).json())?.build?.sha as string);

/** Text and control boxes of what is on screen, for the «nothing looks different» comparison. */
const boxes = (p: Page) => p.evaluate(() => {
  const res: string[] = []; const n = (x: number) => Math.round(x);
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t = tw.nextNode(); t; t = tw.nextNode()) { if (!t.textContent!.trim()) continue; const g = document.createRange(); g.selectNodeContents(t); for (const r of g.getClientRects()) if (r.width > 1 && r.bottom > 0 && r.top < innerHeight) res.push(`T ${t.textContent!.trim().slice(0, 30)} @${n(r.left)},${n(r.top)} ${n(r.width)}x${n(r.height)}`); }
  for (const e of document.querySelectorAll('button,input,select,textarea,h1')) { const r = e.getBoundingClientRect(); if (r.width > 1 && r.bottom > 0 && r.top < innerHeight) res.push(`C ${e.tagName} ${(e.textContent || '').slice(0, 20)} @${n(r.left)},${n(r.top)} ${n(r.width)}x${n(r.height)}`); }
  return res;
});
const sharp = createRequire(import.meta.url)('sharp');
async function pixelDiff(a: Buffer, b: Buffer) {
  const [x, y] = await Promise.all([a, b].map((i) => sharp(i).raw().toBuffer({ resolveWithObject: true })));
  if (x.info.width !== y.info.width || x.info.height !== y.info.height) return -1;
  let n = 0; const ch = x.info.channels;
  for (let i = 0; i < x.data.length; i += ch) if (Math.abs(x.data[i] - y.data[i]) + Math.abs(x.data[i + 1] - y.data[i + 1]) + Math.abs(x.data[i + 2] - y.data[i + 2]) > 24) n++;
  return n;
}

test(`states ${MODE} ${ENG}${TAG}`, { tag: ['@screens-clients', '@screens-orders', '@screens-payouts', '@screens-studio', '@app-layout'] }, async () => {
  test.setTimeout(3_000_000);
  fs.mkdirSync(SH, { recursive: true });
  const names = Object.keys(SCEN).filter((k) => !ONLY.length || ONLY.includes(k));
  const run = async (name: string, p: Page, w: number, at: At) => {
    try { await SCEN[name](p, w, at); } catch (e: any) { chk(`${name} ${w} scenario stopped`, 'CNC', String(e?.message ?? e).slice(0, 400)); await p.screenshot({ path: `${SH}/stopped-${name}-${w}-${ENG}${TAG}.png` }).catch(() => {}); }
  };

  if (MODE === 'rows') {
    const { p, close } = await open(process.env.PLAYWRIGHT_BASE_URL ?? standHosts(process.env).front);
    out.builds.start = await buildOf(p);
    for (const w of WIDTHS) {
      await p.setViewportSize({ width: w, height: HEIGHT[w] });
      for (const name of names) await run(name, p, w, async (id, label, judge) => { try { const r = await judge(); chk(`${id} @${w}: ${label}`, r.ok, r.seen); if (r.ok !== true) await p.screenshot({ path: `${SH}/bad-${id}-${w}-${ENG}${TAG}.png` }); } catch (e: any) { chk(`${id} @${w}: ${label}`, 'CNC', String(e?.message ?? e).slice(0, 300)); } });
    }
    out.builds.end = await buildOf(p);
    await close();
  }

  if (MODE === 'same') {
    const shots: Record<string, Record<string, { png: Buffer; box: string[] }>> = { a: {}, b: {} };
    for (const [side, url] of [['a', process.env.P14_URL_A!], ['b', process.env.P14_URL_B!]] as const) {
      const { p, close } = await open(url);
      out.builds[side] = await buildOf(p);
      for (const name of names) await run(name, p, 412, async (id) => {
        await p.waitForTimeout(900);
        const box = await boxes(p);
        shots[side][id] = { png: await p.screenshot({ animations: 'disabled' }), box };
      });
      await close();
    }
    for (const id of new Set([...Object.keys(shots.a), ...Object.keys(shots.b)])) {
      const a = shots.a[id], b = shots.b[id];
      if (!a || !b) { chk(`${id} @412 same as previous build`, 'CNC', `state reached only on ${a ? 'previous' : 'this'} build`); continue; }
      const onlyA = a.box.filter((x) => !b.box.includes(x)), onlyB = b.box.filter((x) => !a.box.includes(x));
      const px = await pixelDiff(a.png, b.png);
      const same = !onlyA.length && !onlyB.length && px >= 0 && px < 60;
      if (!same) { fs.writeFileSync(`${SH}/diff-${id}-${ENG}${TAG}-a.png`, a.png); fs.writeFileSync(`${SH}/diff-${id}-${ENG}${TAG}-b.png`, b.png); }
      chk(`${id} @412 same as previous build`, same, `pixels differing ${px}; boxes only before [${onlyA.slice(0, 5).join(' | ')}] only now [${onlyB.slice(0, 5).join(' | ')}]`);
    }
  }

  if (MODE === 'change') {
    const ids = json('ids.json');
    const { p, close } = await open(process.env.PLAYWRIGHT_BASE_URL ?? standHosts(process.env).front);
    out.builds.start = await buildOf(p);
    const leads: Record<number, string> = { 320: '+79001110031', 360: '+79001110032', 412: '+79001110033' };
    for (const w of WIDTHS.filter((x) => leads[x])) {
      await p.setViewportSize({ width: w, height: HEIGHT[w] });
      const judge = async (step: string, kind: 'lead' | 'refused' | 'client') => {
        await p.waitForTimeout(1500);
        const m = await measureLine(p);
        if (!m) { chk(`r14-12 change @${w}: ${step}`, 'CNC', 'no stage line'); return; }
        const d = drag(await audit(p)); const scrolls = m.sw > m.cw + 1;
        const ok = !m.overlap.length && !d.length && inCard(m) && (kind === 'refused' ? scrolls && !!m.exit && m.exit.l - m.s.r >= 5.5 : kind === 'lead' ? (w < 412 ? scrolls : !scrolls) : !scrolls);
        await p.screenshot({ path: `${SH}/change-${w}-${step.replace(/\W+/g, '_')}-${ENG}.png` });
        chk(`r14-12 change @${w}: ${step}`, ok, lineSeen(m) + `; drag [${d}]`);
      };
      try {
        const card = '/clients/' + ids.clients[leads[w]];
        await go(p, card, 2500);
        await judge('lead «Новый»', 'lead');
        await p.getByRole('button', { name: 'Записать результат разговора' }).click();
        await p.getByRole('button', { name: /^Отказ/ }).filter({ hasText: 'С причиной' }).click();
        await p.getByRole('button', { name: 'Дорого', exact: true }).click();
        await p.getByRole('button', { name: 'Сохранить', exact: true }).last().click(); await p.waitForTimeout(1500);
        await judge('refused while open', 'refused');
        await p.locator('button:has([data-step-label])').filter({ hasText: /^Новый$/ }).click();
        await judge('back to «Новый»', 'lead');
        await p.getByRole('button', { name: /^(Новый заказ|Оформить заказ|Заказ)$/ }).first().click();
        await p.waitForURL((u) => u.pathname === '/orders/create', { timeout: 20_000 });
        const s = p.getByPlaceholder('Найти услугу или комплекс');
        await p.waitForTimeout(1500);
        for (let i = 0; i < 2 && !(await vis(s)); i++) await next(p);
        await s.click(); await s.fill('Супергидрофоб'); await p.waitForTimeout(600);
        await p.getByRole('button').filter({ hasText: 'Супергидрофоб' }).filter({ hasText: '₽' }).first().click(); await p.waitForTimeout(700); await p.keyboard.press('Escape');
        for (let k = 0; k < 8 && !(await vis(p.getByRole('button', { name: /^Создать заказ$/ }).last())); k++) await next(p);
        await p.getByRole('button', { name: /^Создать заказ$/ }).last().click();
        await p.waitForURL((u) => /^\/orders\/[^/]+$/.test(u.pathname) && !u.pathname.endsWith('/create'), { timeout: 40_000 });
        await p.waitForTimeout(3000);
        await go(p, card, 3000);
        await judge('client after an order', 'client');
      } catch (e: any) { chk(`r14-12 change @${w}: flow stopped`, 'CNC', String(e?.message ?? e).slice(0, 400)); await p.screenshot({ path: `${SH}/change-stopped-${w}-${ENG}.png` }).catch(() => {}); }
    }
    out.builds.end = await buildOf(p);
    await close();
  }
  out.endedAt = new Date().toISOString(); save();
});
