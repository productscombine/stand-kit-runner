// release/apk: the narrow-width walk of the APK (r14-12 the client card stage line, r14-13 N-01..N-19). Widths are the
// device's own (`adb shell wm size` at density 480, so 1 CSS px = 3 device px); a width change keeps the screen, so each
// screen is opened once and measured at every width. The client card is opened anew per width («on open»).
// P14_STUDIO = the folder narrow/seed.ts printed; P14_TAG names the evidence (the build under test); P14_W = widths;
// P14_PARTS = a slice. Evidence: apk-narrow-<tag>.json (checks, audit findings, text geometry per screen) + shots.
import { type Page } from '@playwright/test';
import { deviceSizes } from '../deviceSize';
import { test } from '../shard';
import { walkWidths } from '../widths';
import { studioAccount } from '../accounts';
import fs from 'node:fs';
import path from 'node:path';
import { openWebView, signInNative, dismissNotices, adb } from './android';
import { auditScreen } from './narrow/audit';
import { out, setRun, save, chk, note, txt, shot, go, DIR, sleep } from './common';

const SD = process.env.P14_STUDIO!;
const TAG = process.env.P14_TAG || 'build';
const WIDTHS = process.env.P14_W ? process.env.P14_W.split(',').map(Number) : walkWidths([320, 360, 375, 412]);
const SIZE: Record<number, string> = { 320: '960x2000', 360: '1080x2220', 375: '1125x2436', 412: '1236x2745' };
const PARTS = (process.env.P14_PARTS || '').split(',').filter(Boolean);
const readJson = (f: string) => JSON.parse(fs.readFileSync(path.join(SD, f), 'utf8'));

async function width(p: Page, w: number) {
  await deviceSizes(); adb('shell', 'wm', 'density', '480'); adb('shell', 'wm', 'size', SIZE[w]);
  for (let i = 0; i < 20; i++) { await p.waitForTimeout(500); if (await p.evaluate(() => innerWidth) === w) break; }
  await p.waitForTimeout(700);
  const got = await p.evaluate(() => innerWidth); if (got !== w) throw new Error(`viewport is ${got}, asked ${w}`);
}

/** Every visible text with its box, at the top of the screen: the 412 px comparison between two builds. */
const geometry = (p: Page) => p.evaluate(() => {
  const r: string[] = []; const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const t = (n.textContent || '').trim(); const el = n.parentElement; if (!t || !el || el.closest('[data-sonner-toaster],script,style')) continue;
    const g = document.createRange(); g.selectNodeContents(n); const b = g.getBoundingClientRect(); if (b.width < 2 || b.bottom < 0 || b.top > innerHeight) continue;
    r.push(`${t.slice(0, 50)}|${Math.round(b.left)}|${Math.round(b.top)}|${Math.round(b.width)}|${Math.round(b.height)}`);
  }
  return r;
});

type Res = { ok: boolean; seen: string };
type Judge = (p: Page, f: any[], w: number) => Promise<Res>;
const drag = (f: any[]) => f.filter((x) => x.kind === 'page-hscroll' || x.kind === 'screen-hscroll').map((x) => `${x.kind} ${x.px}px`);
const brief = (f: any[]) => f.filter((x) => x.kind !== 'button-low' && x.kind !== 'placeholder-cut').map((x) => `${x.kind}:«${x.a.slice(0, 30)}»${x.b ? ` x «${x.b.slice(0, 25)}»` : ''} ${x.px}`);
const CUT = ['clipped-x', 'clipped-y', 'offscreen', 'control-offscreen'];

/** One screen at every width: audit, shot, geometry, then the rows of the state table judged on it. */
async function screen(p: Page, item: string, name: string, judge: Judge) {
  for (const w of WIDTHS) {
    try {
      await width(p, w);
      const key = `${item}-${name.replace(/[^\wа-яё]+/gi, '_').slice(0, 30)}-${w}-${TAG}`;
      const f = await auditScreen(p, async (s) => { const file = path.join(DIR, `n-${key}${s}.png`); await p.screenshot({ path: file }).catch(() => {}); return file; });
      (out.screens ??= []).push({ item, name, w, findings: f.filter((x) => x.kind !== 'button-low'), geo: w === 412 ? await geometry(p) : undefined });
      const r = await judge(p, f, w);
      chk(`${item} ${name} @${w}`, r.ok, `${r.seen} | audit ${JSON.stringify(brief(f)).slice(0, 600)}`);
    } catch (e: any) { chk(`${item} ${name} @${w}`, 'CNC', String(e?.message ?? e).split('\n')[0]); }
  }
  await width(p, 412);
}

const part = async (p: Page, name: string, fn: () => Promise<void>) => {
  if (PARTS.length && !PARTS.includes(name)) return;
  try { await width(p, 412); await fn(); } catch (e: any) {
    await shot(p, `narrow-${name}-error-${TAG}`);
    chk(`${name}: the walk itself`, 'CNC', String(e?.message ?? e).split('\n').slice(0, 3).join(' ') + ' | ' + p.url() + ' | ' + (await txt(p)).slice(0, 300));
  }
};

// ---------------- r14-12: the stage line of the client card ----------------
const line = (p: Page, end: boolean) => p.evaluate(async (toEnd) => {
  const h = [...document.querySelectorAll('h2')].find((e) => e.textContent?.trim() === 'Работа с клиентом')!;
  h.scrollIntoView({ block: 'start' });
  const card = h.nextElementSibling as HTMLElement; const sc = card.querySelector('.overflow-x-auto') as HTMLElement;
  if (toEnd) { sc.scrollLeft = 100000; await new Promise((r) => setTimeout(r, 400)); }
  const exit = sc.nextElementSibling as HTMLElement | null;
  const R = (e: Element) => e.getBoundingClientRect(); const s = R(sc), c = R(card);
  const words: { t: string; l: number; r: number; t0: number; b: number }[] = [];
  for (const e of card.querySelectorAll('[data-step-label]')) {
    const g = document.createRange(); g.selectNodeContents(e); const inSc = sc.contains(e);
    for (const b of g.getClientRects()) {
      const l = inSc ? Math.max(b.left, s.left) : b.left, r = inSc ? Math.min(b.right, s.right) : b.right;
      if (r - l > 1) words.push({ t: e.textContent!.trim(), l, r, t0: b.top, b: b.bottom });
    }
  }
  const over: string[] = [];
  words.forEach((a, i) => words.slice(i + 1).forEach((b) => { if (a.t !== b.t && Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0.5 && Math.min(a.b, b.b) - Math.max(a.t0, b.t0) > 4) over.push(a.t + ' x ' + b.t); }));
  const now = sc.querySelector('.izz-now')?.closest('.w-14'); const last = [...sc.querySelectorAll('[data-step-label]')].at(-1)!.closest('.w-14')!;
  const whole = (e: Element | null | undefined) => !e ? null : R(e.querySelector('[data-step-label]')!).left >= s.left - 0.5 && R(e.querySelector('[data-step-label]')!).right <= s.right + 0.5;
  const drags = [...document.querySelectorAll('body *')].filter((e) => !sc.contains(e) && e !== sc && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.clientWidth > innerWidth * 0.7 && e.scrollWidth > e.clientWidth + 1).map((e) => e.scrollWidth - e.clientWidth);
  if (document.documentElement.scrollWidth > innerWidth + 1) drags.push(document.documentElement.scrollWidth - innerWidth);
  return {
    scrolls: sc.scrollWidth > sc.clientWidth + 1, over, pastCard: words.filter((x) => x.r > c.right + 0.5 || x.l < c.left - 0.5).map((x) => x.t),
    clip: [Math.round(s.left - c.left), Math.round(c.right - s.right)], exitGap: exit ? Math.round((R(exit).left - s.right) * 10) / 10 : null,
    currentWhole: whole(now), lastWhole: whole(last), drags, words: [...new Set(words.map((x) => x.t))],
  };
}, end);

const openCard = async (p: Page, id: string, ms = 2200) => {
  await go(p, '/clients', 500); await go(p, `/clients/${id}`, ms);
  await p.getByRole('heading', { name: 'Работа с клиентом' }).waitFor({ timeout: 20000 });
};
type Who = 'lead' | 'refused' | 'client';
async function judgeLine(p: Page, who: Who, label: string, w: number, end: boolean, key: string) {
  const m = await line(p, end); await shot(p, key);
  const inEdge = m.clip[0] >= -0.5 && m.clip[1] >= -0.5;
  let ok = m.over.length === 0 && m.pastCard.length === 0 && inEdge && m.drags.length === 0;
  if (who === 'lead') ok = ok && (w < 412 ? m.scrolls && (end ? m.lastWhole === true : m.currentWhole === true) : !m.scrolls);
  if (who === 'refused') ok = ok && m.scrolls && m.exitGap !== null && m.exitGap >= 5.5;
  if (who === 'client') ok = ok && !m.scrolls;
  chk(`r14-12 ${label} @${w} ${end ? 'scrolled to the end' : 'on open'}`, ok, JSON.stringify(m));
}

async function funnel(p: Page, ID: any) {
  const cards: [string, Who, string][] = [
    ['lead «Новый»', 'lead', '+79001110010'], ['lead «Связались»', 'lead', '+79001110011'], ['lead «Думает»', 'lead', '+79001110012'],
    ['lead «Визит назначен»', 'lead', '+79001110013'], ['lead «Приехал»', 'lead', '+79001110014'], ['refused lead', 'refused', '+79001110015'],
    ['client with orders', 'client', '+79001110001'], ['client with one done order', 'client', '+79001110018'],
  ];
  for (const w of WIDTHS) {
    await width(p, w);
    for (const [label, who, phone] of cards) {
      const key = `n-r1412-${phone.slice(-3)}-${w}-${TAG}`;
      try {
        await openCard(p, ID.clients[phone]);
        await judgeLine(p, who, label, w, false, key);
        if (w === 412) (out.screens ??= []).push({ item: 'r14-12', name: label, w, geo: await geometry(p) });
        await judgeLine(p, who, label, w, true, key + '-end');
      } catch (e: any) { chk(`r14-12 ${label} @${w}`, 'CNC', String(e?.message ?? e).split('\n')[0]); }
    }
  }
  await width(p, 412);
}

/** The line re-measured while the card stays open: refuse, back to «Новый», tap the steps, an order makes a client. */
async function change(p: Page, ID: any) {
  for (const [w, phone] of [[320, '+79001110010'], [360, '+79001110011'], [412, '+79001110012']] as [number, string][]) {
    await width(p, w); await openCard(p, ID.clients[phone]);
    const judge = async (who: Who, label: string) => { await p.waitForTimeout(1800); await judgeLine(p, who, `steps change while open: ${label}`, w, false, `n-r1412-change-${w}-${label.replace(/[^\wа-яё]+/gi, '_')}-${TAG}`); };
    try {
      await p.getByRole('button', { name: 'Записать результат разговора' }).click();
      await p.getByRole('button', { name: /Отказ/ }).last().click(); await p.waitForTimeout(1000);
      await p.getByRole('dialog').getByRole('button', { name: /Дорого/ }).first().click();
      await p.getByRole('dialog').getByRole('button', { name: 'Сохранить', exact: true }).click();
      await judge('refused', 'lead -> refused');
      await p.getByRole('button', { name: /«Новый»|Вернуть/ }).first().click();
      await judge('lead', 'refused -> back to «Новый»');
      await p.locator('button:has([data-step-label])').filter({ hasText: 'Приехал' }).first().click();
      await judge('lead', 'tap «Приехал»');
      if (w === 360) {
        // to a client: an order made from the card's own client; the card is reached again inside the running app
        await makeOrderFor(p, ID.clients[phone]);
        await go(p, `/clients/${ID.clients[phone]}`, 3000);
        await judge('client', 'lead -> client');
      }
    } catch (e: any) { await shot(p, `n-r1412-change-${w}-error-${TAG}`); chk(`r14-12 steps change while open @${w}`, 'CNC', String(e?.message ?? e).split('\n')[0] + ' | ' + (await txt(p)).slice(0, 300)); }
  }
  await width(p, 412);
}

// ---------------- the order wizard (N-01, N-02, N-03) ----------------
const clearDrafts = (p: Page) => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('form-draft:')).forEach((k) => localStorage.removeItem(k)));
const nextStep = async (p: Page) => { await p.getByRole('button', { name: /^(Далее|Продолжить)/ }).last().click(); await p.waitForTimeout(1400); };
const LONG1 = 'Восстановительная полировка кузова';
async function toStages(p: Page, clientId: string) {
  await clearDrafts(p); await go(p, '/notifications', 400); await go(p, `/orders/create?clientId=${clientId}`, 2500);
  const search = p.getByPlaceholder('Найти услугу или комплекс');
  for (let i = 0; i < 3 && !(await search.isVisible().catch(() => false)); i++) {
    const pick = p.getByRole('button').filter({ hasText: 'Заказов' }).first();
    const field = p.getByPlaceholder(/Имя|телефон|клиент/i).first();
    if (await field.isVisible().catch(() => false)) { await field.fill('Заказов'); await p.waitForTimeout(900); await pick.click(); await p.waitForTimeout(1200); }
    if (!(await search.isVisible().catch(() => false))) await nextStep(p);
  }
  await search.click(); await search.fill('Восстановительная');
  await p.getByRole('button').filter({ hasText: LONG1 }).filter({ hasText: '₽' }).first().click(); await p.waitForTimeout(800);
  await nextStep(p);
  await p.getByText('Стадии и исполнители').first().waitFor({ timeout: 15000 });
}
/** An order made from the card's own «Заказ» button (a create URL may resume the wizard's earlier draft, of another client). */
async function makeOrderFor(p: Page, clientId: string) {
  await clearDrafts(p); await openCard(p, clientId);
  const surname = (await p.locator('h1:visible').first().innerText()).trim().split(/\s+/)[0];
  await p.getByRole('button', { name: 'Заказ', exact: true }).first().click(); await p.waitForTimeout(2500);
  const search = p.getByPlaceholder('Найти услугу или комплекс');
  if (!(await search.isVisible().catch(() => false))) await nextStep(p);
  await search.click(); await search.fill('Восстановительная');
  await p.getByRole('button').filter({ hasText: LONG1 }).filter({ hasText: '₽' }).first().click(); await p.waitForTimeout(800);
  for (let k = 0; k < 8 && !(await p.getByRole('button', { name: 'Создать заказ' }).isVisible().catch(() => false)); k++) await nextStep(p);
  await p.getByRole('button', { name: 'Создать заказ' }).click();
  await p.waitForURL((u) => /^\/orders\/[^/]+$/.test(u.pathname) && !u.pathname.endsWith('/create'), { timeout: 40000 }); await p.waitForTimeout(2500); await dismissNotices(p);
  if (!(await txt(p)).includes(surname)) throw new Error(`the order made is not of «${surname}»`);
}

const noCut = (f: any[], re: RegExp, alsoEllipsis = false) => f.filter((x) => (CUT.includes(x.kind) || (alsoEllipsis && x.kind === 'ellipsis')) && re.test(x.a));
const ell = (p: Page, needle: string) => p.evaluate((n) => {
  const els = [...document.querySelectorAll('body *')].filter((e) => [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent!.includes(n)) && (e as HTMLElement).offsetParent);
  return els.map((e) => { const b = e.getBoundingClientRect(); const s = getComputedStyle(e); return { right: Math.round(b.right), cut: e.scrollWidth > e.clientWidth + 1, ellipsis: s.textOverflow === 'ellipsis' || (s as any).webkitLineClamp !== 'none', vw: innerWidth }; });
}, needle);

async function wizard(p: Page, ID: any) {
  await toStages(p, ID.clients['+79001110018']);
  await screen(p, 'N-01', 'wizard step Стадии и исполнители', async (pg, f) => {
    const names = await ell(pg, LONG1);
    const bad = names.filter((n) => n.right > n.vw + 1 || (n.cut && !n.ellipsis));
    return { ok: drag(f).length === 0 && bad.length === 0 && names.length > 0, seen: `drag ${drag(f)} | long name ${JSON.stringify(names)}` };
  });
  await p.getByRole('button', { name: /Исполнитель/ }).first().click(); await p.waitForTimeout(1200);
  await screen(p, 'N-03', 'executor picker in the wizard', async (pg, f) => {
    const t = await txt(pg); const bad = [...noCut(f, /./), ...noCut(f, /без (ставки|навыка)/, true)];
    return { ok: /без (ставки|навыка)/.test(t) && bad.length === 0 && drag(f).length === 0, seen: `tags present ${JSON.stringify(t.match(/без (ставки|навыка)/g))} | bad ${JSON.stringify(brief(bad))}` };
  });
  await p.keyboard.press('Escape'); await p.waitForTimeout(700);
  await nextStep(p);
  await screen(p, 'N-02', 'wizard step Планирование', async (pg, f) => {
    const t = await txt(pg); const dates = t.match(/\d{1,2} (декабря|января) 20\d\d[^А-Я]{0,14}/g);
    const bad = noCut(f, /дек|янв/i, true);
    return { ok: !!dates && bad.length === 0 && drag(f).length === 0 && !/(дека|янва)…/.test(t), seen: `dates ${JSON.stringify(dates)} | cut ${JSON.stringify(brief(bad))} | drag ${drag(f)}` };
  });
}

// ---------------- the other screens ----------------
/** boxes of two things on the screen and whether they cross */
const crossing = (p: Page, a: string, b: string) => p.evaluate(([a, b]) => {
  const find = (s: string): DOMRect[] => {
    if (s.startsWith('css:')) return [...document.querySelectorAll(s.slice(4))].map((e) => e.getBoundingClientRect());
    const r: DOMRect[] = []; const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) if (new RegExp(s).test(n.textContent || '')) { const g = document.createRange(); g.selectNodeContents(n); r.push(...g.getClientRects()); }
    return r;
  };
  const A = find(a).filter((r) => r.width > 1), B = find(b).filter((r) => r.width > 1); let px = 0;
  for (const x of A) for (const y of B) { const w = Math.min(x.right, y.right) - Math.max(x.left, y.left), h = Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top); if (w > 1 && h > 1) px = Math.max(px, Math.round(w)); }
  return { a: A.length, b: B.length, px, offA: A.filter((r) => r.right > innerWidth + 1 || r.left < -1).length };
}, [a, b]);

async function clients(p: Page, ID: any) {
  for (const k of ['+79001110001', '+79001110002', '+79001110014', '+79001110015', '+79001110017', '+79001110003']) {
    await openCard(p, ID.clients[k], 2500);
    await screen(p, 'N-08', `client card title ${k.slice(-3)}`, async (pg, f) => {
      const h = (await pg.locator('h1:visible').first().innerText().catch(() => '')).replace(/\s+/g, ' ');
      // a word longer than the line has no boundary to wrap at (it hyphenates); the row fails a word that would fit a line
      const words = await pg.evaluate((list) => { const t = [...document.querySelectorAll('h1')].find((e) => (e as HTMLElement).offsetParent)!; const s = getComputedStyle(t); const g = document.createElement('canvas').getContext('2d')!; g.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; (g as any).letterSpacing = s.letterSpacing; return list.map((w) => ({ w, need: Math.round(g.measureText(w).width), line: t.clientWidth })); }, f.filter((x) => x.kind === 'word-broken' && h.includes(x.a)).map((x) => x.a as string));
      const broken = words.filter((x) => x.need <= x.line);
      return { ok: !!h && broken.length === 0 && drag(f).length === 0, seen: `title «${h}» | broken though it fits ${JSON.stringify(broken)} | hyphenated, longer than the line ${JSON.stringify(words.filter((x) => x.need > x.line))} | drag ${drag(f)}` };
    });
  }
  for (const [name, u] of [['card 001', ''], ['card 001 history', '/history'], ['card 013 visit', ''], ['card 015 refused', '']] as [string, string][]) {
    const k = name.includes('001') ? '+79001110001' : name.includes('013') ? '+79001110013' : '+79001110015';
    await go(p, '/clients', 500); await go(p, `/clients/${ID.clients[k]}${u}`, 3000);
    await screen(p, 'N-10', `client history rows, ${name}`, async (_pg, f) => {
      // the screen header (y < 60) is not a history row
      const bad = f.filter((x) => x.y >= 60 && (x.kind === 'clipped-x' || x.kind === 'clipped-y' || x.kind === 'offscreen' || x.kind === 'overlap-text'));
      return { ok: bad.length === 0, seen: `clipped mid-letter or overlapped ${JSON.stringify(brief(bad))}` };
    });
  }
  await go(p, '/clients', 500); await go(p, `/clients/${ID.clients['+79001110001']}?edit=1`, 3000);
  await screen(p, 'N-15', 'client edit, long car names', async (pg, f) => {
    const a = await crossing(pg, 'AMG GLE|Wingle', 'css:[aria-label="Удалить автомобиль"]');
    return { ok: a.a > 0 && a.b > 0 && a.px === 0 && drag(f).length === 0, seen: `car name vs «Удалить автомобиль» ${JSON.stringify(a)} | drag ${drag(f)}` };
  });
}

async function money(p: Page) {
  await go(p, '/studio?tab=payouts', 4000);
  await p.getByText('По людям', { exact: true }).first().click().catch(() => {}); await p.waitForTimeout(1500);
  await screen(p, 'N-06', 'payouts По людям', async (pg, f) => {
    const t = await txt(pg); const bad = [...f.filter((x) => x.kind === 'overlap-text' && /₽/.test(x.a + x.b)), ...noCut(f, /Потенциально|₽/, true)];
    return { ok: /₽/.test(t) && bad.length === 0 && drag(f).length === 0, seen: `overlap/cut ${JSON.stringify(brief(bad))} | «Потенциально» ${/Потенциально/.test(t)} | drag ${drag(f)}` };
  });
  await p.getByText('Даты', { exact: true }).first().click(); await p.waitForTimeout(1800);
  await screen(p, 'N-07', 'payouts Даты', async (_pg, f) => {
    const bad = [...noCut(f, /./), ...f.filter((x) => x.kind === 'overlap-text')];
    return { ok: drag(f).length === 0 && bad.length === 0, seen: `drag ${drag(f)} | cut ${JSON.stringify(brief(bad))}` };
  });
}

async function settings(p: Page, ID: any) {
  await go(p, `/settings/roles/${ID.role}`, 3000);
  await p.getByRole('button', { name: /^Заказы/ }).first().click(); await p.waitForTimeout(1200);
  await p.getByText(/Какие заказы сотрудник видит/).first().scrollIntoViewIfNeeded().catch(() => {});
  await screen(p, 'N-12', 'role edit Заказы visibility', async (pg, f) => {
    const box = await pg.getByText(/Какие заказы сотрудник видит/).first().boundingBox();
    const over = f.filter((x) => /overlap/.test(x.kind) && /Какие заказы|Не видит|своя задача/.test(x.a + x.b));
    return { ok: !!box && box.width >= 140 && over.length === 0 && drag(f).length === 0, seen: `description box ${box && Math.round(box.width)}x${box && Math.round(box.height)} | overlap ${JSON.stringify(brief(over))} | drag ${drag(f)}` };
  });
  await go(p, '/settings/studio', 3000);
  await screen(p, 'N-18', 'studio profile help line', async (pg, f) => {
    await pg.getByText(/Используются для авто-расчёта/).first().scrollIntoViewIfNeeded(); await shot(pg, `n-N-18-line-${await pg.evaluate(() => innerWidth)}-${TAG}`);
    const h = await ell(pg, 'Используются для авто-расчёта'); const bad = noCut(f, /авто-расчёта/, true);
    return { ok: h.length > 0 && h.every((x) => !x.cut && x.right <= x.vw + 1) && bad.length === 0, seen: `help ${JSON.stringify(h)} | cut ${JSON.stringify(brief(bad))}` };
  });
  await go(p, `/settings/services/${ID.services[0]}`, 3000);
  const combo = p.locator('button[role=combobox]:visible, select:visible').filter({ hasText: 'Восстановительная' }).first();
  await screen(p, 'N-19', 'service form category value', async (pg, f) => {
    const b = await combo.boundingBox(); const vw = await pg.evaluate(() => innerWidth); const bad = noCut(f, /Восстановительная|Антигравийная/);
    return { ok: !!b && b.x >= 0 && b.x + b.width <= vw + 1 && bad.length === 0 && drag(f).length === 0, seen: `select ${b && `${Math.round(b.x)}+${Math.round(b.width)}`} of ${vw} | cut ${JSON.stringify(brief(bad))} | drag ${drag(f)}` };
  });
  await combo.click(); await p.waitForTimeout(900);
  // the list is opened anew at each width: a resize closes it
  for (const w of WIDTHS) {
    await p.keyboard.press('Escape'); await width(p, w); await combo.click().catch(() => {}); await p.waitForTimeout(900);
    const box = await p.getByRole('listbox').boundingBox().catch(() => null); await shot(p, `n-N-19-open-${w}-${TAG}`);
    chk(`N-19 service form category dropdown open @${w}`, box ? box.x >= -0.5 && box.x + box.width <= w + 0.5 : 'CNC', `listbox ${box && `${Math.round(box.x)}+${Math.round(box.width)}`} of ${w}`);
  }
  await p.keyboard.press('Escape'); await width(p, 412);
}

async function planning(p: Page, ID: any) {
  await go(p, `/orders/${ID.orders.ready}`, 3500);
  await p.getByRole('button', { name: /^Планирование/ }).first().click(); await p.waitForTimeout(1200);
  await p.getByText('Бокс', { exact: true }).first().scrollIntoViewIfNeeded().catch(() => {});
  await screen(p, 'N-04', 'order card Планирование, Бокс', async (pg, f) => {
    const boxes = await pg.locator('button[role=combobox]:visible, select:visible').evaluateAll((els) => els.map((e) => { const b = e.getBoundingClientRect(); return { t: (e.textContent || '').slice(0, 30), l: Math.round(b.left), r: Math.round(b.right), vw: innerWidth }; }));
    const bad = noCut(f, /Бокс|Маляр|Не выбран/);
    return { ok: boxes.length > 0 && boxes.every((b) => b.l >= 0 && b.r <= b.vw + 1) && bad.length === 0 && drag(f).length === 0, seen: `selects ${JSON.stringify(boxes)} | cut ${JSON.stringify(brief(bad))} | drag ${drag(f)}` };
  });
  const sel = p.locator('select:visible, button[role=combobox]:visible').filter({ hasText: /Не выбран|Бокс/ }).first();
  const tag = await sel.evaluate((e) => e.tagName).catch(() => '');
  if (tag === 'SELECT') await sel.selectOption({ label: 'Бокс полировки и керамики номер один с вытяжкой' }).catch(() => {});
  else if (tag) { await sel.click(); await p.getByRole('option', { name: /Бокс полировки/ }).click().catch(() => {}); }
  await p.waitForTimeout(1200);
  await screen(p, 'N-04', 'order card Планирование, long Бокс chosen', async (pg, f) => {
    const boxes = await pg.locator('button[role=combobox]:visible, select:visible').evaluateAll((els) => els.map((e) => { const b = e.getBoundingClientRect(); return { t: (e.textContent || '').slice(0, 30), v: (e as HTMLSelectElement).value, l: Math.round(b.left), r: Math.round(b.right), vw: innerWidth }; }));
    const bad = noCut(f, /Бокс|Маляр/);
    return { ok: boxes.length > 0 && boxes.every((b) => b.l >= 0 && b.r <= b.vw + 1) && bad.length === 0 && drag(f).length === 0, seen: `selects ${JSON.stringify(boxes)} | cut ${JSON.stringify(brief(bad))} | drag ${drag(f)}` };
  });
}

/** N-03 on the order card and N-14: the executor picker and the «Начать «…»?» dialog of a long stage (never confirmed). */
async function card(p: Page, ID: any) {
  await go(p, `/orders/${ID.orders.pending}`, 3500);
  const who = p.getByRole('button', { name: /Не назначен/ }).first();
  await who.evaluate((e) => e.scrollIntoView({ block: 'center' })); await who.click(); await p.waitForTimeout(1500);
  await screen(p, 'N-03', 'executor picker on the order card', async (pg, f) => {
    const t = await txt(pg); const bad = [...noCut(f, /./), ...noCut(f, /без (ставки|навыка)/, true)];
    return { ok: /без (ставки|навыка)/.test(t) && bad.length === 0, seen: `tags ${JSON.stringify(t.match(/без (ставки|навыка)/g))} | bad ${JSON.stringify(brief(bad))}` };
  });
  await p.keyboard.press('Escape'); await p.waitForTimeout(700);
  const dlg = p.getByRole('dialog').filter({ hasText: /Начать «/ }).or(p.getByRole('alertdialog').filter({ hasText: /Начать «/ })).first();
  for (const oid of [ID.orders.pending, ID.orders.progress, ID.orders.nocontract, ID.orders.done2]) {
    await go(p, `/orders/${oid}`, 3000);
    const stages = p.getByRole('button', { name: /Антигравийная плёнка на весь кузов/ });
    for (let i = 0; i < await stages.count() && !(await dlg.isVisible().catch(() => false)); i++) { await stages.nth(i).click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(1200); if (!(await dlg.isVisible().catch(() => false))) await p.keyboard.press('Escape'); }
    if (await dlg.isVisible().catch(() => false)) break;
  }
  if (!(await dlg.isVisible().catch(() => false))) throw new Error('no «Начать «…»?» dialog opened on any seeded order');
  await screen(p, 'N-14', 'dialog Начать', async (pg, f) => {
    const r = await pg.evaluate(() => {
      const d = [...document.querySelectorAll('[role=dialog],[role=alertdialog]')].at(-1)!; const title = d.querySelector('h2') ?? d.firstElementChild!;
      const close = [...d.querySelectorAll('button')].find((b) => /close|закрыть/i.test((b.getAttribute('aria-label') || '') + b.textContent) && b.getBoundingClientRect().width < 60);
      const g = document.createRange(); g.selectNodeContents(title); const c = close?.getBoundingClientRect();
      const px = c ? Math.max(0, ...[...g.getClientRects()].map((x) => Math.min(x.right, c.right) - Math.max(x.left, c.left) > 0 && Math.min(x.bottom, c.bottom) - Math.max(x.top, c.top) > 0 ? Math.min(x.right, c.right) - Math.max(x.left, c.left) : 0)) : 0;
      return { title: title.textContent!.slice(0, 90), close: !!close, px: Math.round(px * 10) / 10 };
    });
    return { ok: r.px < 1 && drag(f).length === 0, seen: JSON.stringify(r) };
  });
  await p.keyboard.press('Escape');
}

test('release narrow', { tag: ['@screens-clients', '@screens-orders', '@screens-settings', '@screens-notifications', '@screens-studio'] }, async () => {
  setRun(`narrow-${TAG}${process.env.P14_PARTS ? '-' + PARTS.join('_') : ''}`);
  const acc = studioAccount(SD, 'stress'), ID = readJson('ids.json');
  const { p } = await openWebView(); p.setDefaultTimeout(20_000);
  p.on('pageerror', (e) => { out.pageErrors.push(String(e).slice(0, 200)); save(); });
  p.on('response', (r) => { if (r.status() >= 400) out.http.push(r.status() + ' ' + r.request().method() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 90)); });
  try {
    adb('shell', 'wm', 'size', 'reset'); adb('shell', 'wm', 'density', 'reset'); await sleep(2000);
    out.build = await p.evaluate(async () => (await (await fetch('/version.json', { cache: 'no-store' })).json())?.build?.sha);
    note(`APK bundle build ${out.build} | widths ${WIDTHS} | studio ${SD}`);
    const si = await signInNative(p, acc.email, acc.password); if (!si.ok) throw new Error('sign-in failed ' + JSON.stringify(si).slice(0, 300));
    await p.waitForTimeout(8000); await dismissNotices(p);
    await part(p, 'funnel', () => funnel(p, ID));
    await part(p, 'wizard', () => wizard(p, ID));
    await part(p, 'clients', () => clients(p, ID));
    await part(p, 'money', () => money(p));
    await part(p, 'settings', () => settings(p, ID));
    await part(p, 'planning', () => planning(p, ID));
    await part(p, 'card', () => card(p, ID));
    if (process.env.P14_CHANGE === '1') await part(p, 'change', () => change(p, ID));
  } finally { adb('shell', 'wm', 'size', 'reset'); adb('shell', 'wm', 'density', 'reset'); }
  out.endedAt = new Date().toISOString(); save();
});
