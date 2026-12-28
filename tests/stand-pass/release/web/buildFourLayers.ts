// release 1.5 build 4, row g1 (#5582): a double tap with a pause of 20 to 340 ms on every door that opens a bottom sheet, a
// window or a question: the layer stays; then ONE tap outside closes it, and a hold and a swipe inside work as before.
// P16_PART = doors (default) | inside, P16_WIDTHS, P16_DOORS (names). The account is a FRESH pair (STAND_PASS_SECRETS).
// Output new15-b4-<part>-<engine>.json + shots15/.
import type { Locator, Page } from '@playwright/test';
import { test } from '../shard';
import { walkWidths } from '../widths';
import { api, go, path_, report, seedClient, shot, txt, uniq, ENG, OW } from './newRowsKit';
import { doubleTap, phone, HEIGHT } from './buildThreeKit';
import { buildOrder, pullLib, pushOrder } from '../../../../scripts/stand-fill/orders.mjs';

const PART = process.env.P16_PART || 'doors';
const WIDTHS = process.env.P16_WIDTHS ? process.env.P16_WIDTHS.split(',').map(Number) : walkWidths([320, 360, 390, 412]);
const ONLY = (process.env.P16_DOORS || '').split(',').filter(Boolean);
const LAYER = '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]';

test(`build4 layers ${PART} ${ENG}`, { tag: ['@screens-clients', '@screens-orders', '@screens-settings'] }, async ({ baseURL }) => {
  test.setTimeout(3_600_000);
  const r = report(`b4-${PART}`); const { chk, flow, note } = r;
  const a = await api();
  const due = await seedClient(a, 'Дверев' + uniq(), (c) => { c.nextContactAt = new Date(Date.now() - 864e5).toISOString(); c.nextContactKind = 'callback'; });
  const plain = await seedClient(a, 'Планов' + uniq());
  const lead = await seedClient(a, 'Лидов' + uniq(), (c) => { c.leadStatus = 'lost'; c.lostReasons = ['Дорого']; c.leadStatusHistory = [{ code: 'lost', at: new Date().toISOString() }]; });
  const shim = { call: async (_t: string, _s: string, method: string, route: string, body?: unknown) => a.call(method, route.replace(/^\/api\/v1/, ''), body) };
  const lib = await pullLib(shim, '', OW.studioId!);
  const settings = (await a.call('GET', '/settings')).settings;
  const owner = await seedClient(a, 'Заказчиков' + uniq());
  const day = new Date(); day.setUTCHours(9, 0, 0, 0);
  const built = await buildOrder(lib, OW.studioId!, { client: owner, car: owner.cars[0], services: [lib.services[0]], createdByEmployeeId: a.me.employeeId, orderNumber: `B4-${uniq().slice(-6)}`, startAt: day.toISOString(), endAt: new Date(day.getTime() + 36e5).toISOString(), createdAt: new Date().toISOString(), settings, priority: 'normal' });
  await pushOrder(shim, '', OW.studioId!, built);
  const oid = built.order.id as string;
  const stages = async () => ((await a.pull()).orderStageInstances ?? []).map((x: any) => x.data ?? x).filter((x: any) => x.orderId === oid).map((x: any) => `${x.id}:${x.status}`).sort().join();

  const d = await phone(baseURL!, r.out); const p: Page = d.p;
  const layer = () => p.locator(LAYER);
  const open = async () => (await layer().count()) > 0;
  const fresh = async (w: number) => {
    await p.setViewportSize({ width: w, height: HEIGHT[w] });
    await p.evaluate(() => { Object.keys(localStorage).filter((k) => /^form-draft|pending/.test(k)).forEach((k) => localStorage.removeItem(k)); sessionStorage.clear(); });
    await p.goto('/studio'); await p.waitForTimeout(1200);
  };
  const tab = async (name: RegExp) => {
    await go(p, '/orders');
    const tabs = p.getByRole('tablist', { name: 'Вид заказов' });
    const t = tabs.getByRole('tab', { name });
    const hints = async () => { for (let i = 0; i < 8 && await p.getByTestId('board-hint').isVisible().catch(() => false); i++) { await p.getByTestId('board-hint').getByRole('button', { name: /^(Далее|Готово)$/ }).click(); await p.waitForTimeout(300); } };
    await hints();
    if (await t.getAttribute('aria-selected') !== 'true') { await t.click(); await p.waitForTimeout(1200); await hints(); }
    return t;
  };
  const orderMenu = async () => { await go(p, '/orders/' + oid); await p.locator('button:has(svg.lucide-ellipsis-vertical), button:has(svg.lucide-more-vertical)').first().click(); await p.waitForTimeout(600); };
  const rowMenu = async () => {
    await tab(/^Список/);
    const row = p.getByRole('button').filter({ hasText: owner.lastName }).first();
    await row.scrollIntoViewIfNeeded(); await p.waitForTimeout(500);
    const b = (await row.boundingBox())!;
    await p.mouse.move(b.x + b.width / 2, b.y + 20); await p.mouse.down(); await p.waitForTimeout(800); await p.mouse.up();
    await p.waitForTimeout(600);
  };

  // name, open the screen and give the button, a text that stands in the layer, the kind, is there a side effect
  type Door = { name: string; pauses: number[]; kind: 'sheet' | 'window' | 'question'; says: string; to: () => Promise<Locator> };
  const ALL = [20, 90, 170, 240, 280];
  const THREE = [20, 170, 280];
  const DOORS: Door[] = [
    { name: 'view-board', pauses: ALL, kind: 'sheet', says: '', to: () => tab(/^Доска/) },
    { name: 'view-calendar', pauses: THREE, kind: 'sheet', says: '', to: () => tab(/^Календарь/) },
    { name: 'view-list-filter', pauses: THREE, kind: 'sheet', says: 'Группировка', to: () => tab(/^Список/) },
    { name: 'reached', pauses: ALL, kind: 'sheet', says: 'Как прошёл разговор|Дозвонились', to: async () => { await go(p, '/clients/' + due.id); return p.getByRole('button', { name: 'Дозвонились', exact: true }).first(); } },
    { name: 'plan-call', pauses: ALL, kind: 'sheet', says: 'Запланировать звонок', to: async () => { await go(p, '/clients/' + plain.id); return p.getByRole('button', { name: 'Запланировать звонок' }).first(); } },
    { name: 'status-refusal', pauses: THREE, kind: 'sheet', says: 'Почему клиент отказался', to: async () => { await go(p, '/clients/' + lead.id); return p.getByRole('button', { name: 'Причина отказа', exact: true }).first(); } },
    { name: 'stage-manage', pauses: THREE, kind: 'sheet', says: 'Этапы заказа', to: async () => { await go(p, '/orders/' + oid); return p.getByRole('button', { name: /Настроить этапы/ }).first(); } },
    { name: 'stage-pick', pauses: THREE, kind: 'sheet', says: 'Сменить этап', to: async () => { await rowMenu(); return p.getByRole('menu').getByRole('button', { name: 'Сменить этап' }).or(p.getByRole('menuitem', { name: 'Сменить этап' })).first(); } },
    { name: 'window-add-studio', pauses: THREE, kind: 'window', says: 'точк', to: async () => { await go(p, '/settings/studios'); return p.getByRole('button', { name: /Добавить точку/ }).first(); } },
    { name: 'ask-delete-client', pauses: THREE, kind: 'question', says: 'Удалить', to: async () => { await go(p, '/clients/' + plain.id); await p.getByRole('button', { name: 'Меню', exact: true }).click(); await p.waitForTimeout(600); return p.getByRole('menuitem', { name: 'Удалить клиента' }); } },
    { name: 'ask-delete-order', pauses: THREE, kind: 'question', says: 'Удалить', to: async () => { await orderMenu(); return p.getByRole('menuitem', { name: 'Удалить заказ' }); } },
  ].filter((x) => !ONLY.length || ONLY.includes(x.name)) as Door[];

  /** A tap outside the layer, above a sheet or beside a window; returns whether there is room. */
  const tapOutside = async () => {
    const b = (await layer().first().boundingBox())!;
    const y = b.y > 24 ? b.y / 2 : null;
    if (y === null) return false;
    await p.mouse.click(8, y); await p.waitForTimeout(1200);
    return true;
  };
  const inside = async (x: number, y: number) => { const b = await layer().first().boundingBox(); return !!b && x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height; };

  if (PART === 'doors') {
    for (const w of WIDTHS) for (const door of DOORS) for (const pause of door.pauses) {
      const id = `g1 ${door.name} ${w} pause ${pause}`;
      await flow(id, p, async () => {
        await fresh(w);
        const button = await door.to(); await p.waitForTimeout(700);
        const before = path_(p); const was = door.name === 'stage-pick' ? await stages() : '';
        // in the middle of the window: a bar pinned at the bottom must not stand over the button
        await button.evaluate((e) => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(500);
        const bb = (await button.boundingBox())!; const at = { x: bb.x + bb.width / 2, y: bb.y + bb.height / 2 };
        const t = await doubleTap(p, button, pause);
        const stood = await open();
        const says = stood && (!door.says || new RegExp(door.says, 'i').test(await layer().first().innerText().catch(() => '') + await layer().locator('input,textarea').first().getAttribute('placeholder', { timeout: 500 }).catch(() => '')));
        await shot(p, `b4-${door.name}-${w}-${pause}`);
        const late = (t.gap ?? 0) > 345;
        chk(`${id}: the layer stays open, no other screen`, late ? 'CNC' : stood && says && path_(p) === before, JSON.stringify({ gap: t.gap, pressed: t.on, path: path_(p), before, open: stood, says, seen: stood ? '' : (await txt(p)).slice(0, 150) }));
        if (door.name === 'stage-pick') { await p.waitForTimeout(1500); chk(`${id}: the second tap moved no stage`, (await stages()) === was, ''); }
        if (!stood) return;
        const under = await inside(at.x, at.y);
        if (!(await tapOutside())) { chk(`${id}: one tap outside`, 'CNC', 'no room outside the layer'); return; }
        let still = await open();
        if (door.kind === 'question') {
          // a question has never closed by a tap outside: it stays, and ONE tap on «Отмена» closes it
          chk(`${id}: the question still stands after a tap outside (as before)`, still, '');
          await p.getByRole('alertdialog').getByRole('button', { name: /^(Отмена|Нет|Закрыть)$/ }).first().click(); await p.waitForTimeout(1200);
          chk(`${id}: one tap on «Отмена» closes it`, !(await open()) && path_(p) === before, path_(p));
          return;
        }
        if (still && under) {
          await tapOutside(); still = await open();
          chk(`${id}: the second tap outside closes it (the second press landed inside: known, 1.6)`, !still, 'first tap outside did nothing');
          return;
        }
        chk(`${id}: one tap outside closes it`, !still && path_(p) === before, JSON.stringify({ path: path_(p), open: still, secondPressInside: under }));
      });
    }
    const left = await a.live('clients');
    chk('g1: the client of the delete question is still there', left.some((c) => c.id === plain.id), '');
    chk('g1: the order of the delete question is still there', (await a.live('orders')).some((o) => o.id === oid), '');
  }

  if (PART === 'inside') {
    for (const w of WIDTHS) {
      // a swipe down closes a sheet; a short swipe leaves it
      for (const door of DOORS.filter((x) => x.kind === 'sheet')) {
        await flow(`g1 swipe ${door.name} ${w}`, p, async () => {
          await fresh(w);
          const button = await door.to(); await p.waitForTimeout(700);
          await button.evaluate((e) => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(500);
          await doubleTap(p, button, 170);
          if (!(await open()) || (door.says && !new RegExp(door.says, 'i').test(await layer().first().innerText()))) { chk(`g1 swipe ${door.name} ${w}: the sheet is open`, 'CNC', ''); return; }
          // measured before each swipe, and only once it stands still: on a slow machine a sheet is still rising when it is first seen
          const still = async () => { let a = await layer().first().boundingBox(); for (let k = 0; k < 20; k++) { await p.waitForTimeout(150); const n = await layer().first().boundingBox(); if (a && n && a.y === n.y && a.height === n.height) return n; a = n; } return a!; };
          let b = await still(); const seen = [b.y];
          const drag = async (dy: number, step: number) => {
            await p.mouse.move(b.x + b.width / 2, b.y + 8); await p.mouse.down();
            for (let i = 1; i <= 12; i++) { await p.mouse.move(b.x + b.width / 2, b.y + 8 + (dy * i) / 12); await p.waitForTimeout(step); }
            await p.mouse.up(); await p.waitForTimeout(1400);
          };
          await drag(16, 60);
          chk(`g1 swipe ${door.name} ${w}: a short slow swipe leaves it open`, await open(), '');
          if (!(await open())) return;
          b = await still(); seen.push(b.y);
          await p.evaluate((sel) => { const w = window as any; w.__swipe = []; const t0 = performance.now(); const top = () => Math.round(document.querySelector(sel)?.getBoundingClientRect().top ?? -1); w.__swipe.push(['before', 0, top(), String(getSelection()).length, getComputedStyle(document.querySelector(sel) ?? document.body).userSelect]);
            for (const n of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'pointerout', 'lostpointercapture', 'dragstart', 'selectstart', 'contextmenu', 'mouseup']) window.addEventListener(n, (e) => { const g = e.target as Element; w.__swipe.push([n, Math.round(performance.now() - t0), top(), String(getSelection()).length, (g.tagName ?? '') + '.' + (g.getAttribute?.('data-slot') ?? ''), Math.round((e as PointerEvent).pageY ?? -1)]); }, { capture: true }); }, LAYER);
          await drag(Math.min(b.height - 20, 420), 16);
          chk(`g1 swipe ${door.name} ${w}: a swipe down closes it`, !(await open()), JSON.stringify({ topBefore: seen, height: b.height}));
          if (await open()) {
            chk(`now ${path_(p)} n=${await layer().count()} ${(await layer().first().innerText()).replace(/\s+/g, ' ').slice(0, 130)}`, false, '');
            const raw = await p.evaluate(() => (window as any).__swipe as [string, number, number, number, string, number][]);
            const short: Record<string, string> = { pointerdown: 'PD', pointermove: 'm', pointerup: 'PU', pointercancel: 'PC', pointerout: 'PO', lostpointercapture: 'LC', dragstart: 'DS', selectstart: 'SS', contextmenu: 'CM', mouseup: 'MU', before: 'B' };
            const line = raw.filter((x, n) => x[0] !== 'pointermove' || n < 6 || n % 5 === 0).map((x) => `${short[x[0]]}${x[1]}t${x[2]}s${x[3]}${x[0] === 'pointermove' ? '' : x[4]}y${x[5] ?? ''}`).join(' ');
            for (let k = 0; k < 4 && line.slice(k * 170); k++) chk(`trace${k} ${line.slice(k * 170, k * 170 + 170)}`, false, '');
          }
          await shot(p, `b4-swipe-${door.name}-${w}`);
        });
      }
      // a hold inside: the choice of the list look is taken on release
      await flow(`g1 hold view-list ${w}`, p, async () => {
        await fresh(w);
        const button = await tab(/^Список/); await doubleTap(p, button, 170);
        const choice = layer().getByRole('menuitemradio', { checked: false }).first();
        const name = (await choice.innerText()).trim();
        const b = (await choice.boundingBox())!;
        await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); await p.waitForTimeout(800); await p.mouse.up(); await p.waitForTimeout(800);
        const on = await layer().getByRole('menuitemradio', { name, exact: true }).getAttribute('aria-checked');
        await shot(p, `b4-hold-${w}`);
        chk(`g1 hold ${w}: a held press on «${name}» takes it, the sheet stays`, on === 'true' && await open(), `checked=${on}`);
        await layer().getByRole('button', { name: 'Закрыть', exact: true }).click(); await p.waitForTimeout(1200);
        chk(`g1 hold ${w}: «Закрыть» closes with one tap`, !(await open()), '');
      });
      // a hold on «Отмена» of a question closes it
      await flow(`g1 hold question ${w}`, p, async () => {
        await fresh(w);
        await go(p, '/clients/' + plain.id); await p.getByRole('button', { name: 'Меню', exact: true }).click(); await p.waitForTimeout(600);
        await doubleTap(p, p.getByRole('menuitem', { name: 'Удалить клиента' }), 170);
        const c = p.getByRole('alertdialog').getByRole('button', { name: 'Отмена' });
        const b = (await c.boundingBox())!;
        await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); await p.waitForTimeout(800); await p.mouse.up(); await p.waitForTimeout(1200);
        chk(`g1 hold ${w}: a held press on «Отмена» of «Удалить?» closes it`, !(await open()), '');
      });
    }
    chk('g1 inside: the client is still there', (await a.live('clients')).some((c) => c.id === plain.id), '');
  }

  await d.close();
  note(`errors ${r.out.pageErrors.length}, http ${r.out.http.slice(0, 6).join(' ; ')}`);
  chk(`b4-${PART}: no page error`, !r.out.pageErrors.length, r.out.pageErrors.slice(0, 4).join(' | '));
  r.out.endedAt = new Date().toISOString(); r.save();
});
