// release 1.5 build 3 on the APK, fixes f2..f7 at 320, 360, 390 and 412 (ported from the web walk): the hint of an empty work name (#5576), the search field of
// «Список» (#5534), client rows, steps and a long surname (#5524), the filling line of a light car (#5506), the signs of the
// tabs (#5488), «Календарь» on a small phone (#5500). STAND_PASS_SECRETS = a folder whose ntowner2.json is the `stress` studio
// of seed.ts (it writes clients, orders and visits there); P14_STUDIO = the folder seed.ts printed. P16_ONLY = one or more ids.
import fs from 'node:fs';
import type { Page } from '@playwright/test';
import { test } from '../shard';
import { walkWidths } from '../widths';
import { api, device, go, path_, report, seedClient, shot, uniq, ENG, OW } from './newRowsKit';
import { fields, layout, setSize, resetSize, HEIGHT } from './buildThreeKit';
import { buildOrder, pullLib, pushOrder } from '../../../../scripts/stand-fill/orders.mjs';

const WIDTHS = walkWidths([320, 360, 390, 412]);
const ONLY = (process.env.P16_ONLY || 'f2,f3,f4,f5,f6,f7').split(',');

test(`build3 narrow ${ENG}`, { tag: ['@screens-orders', '@screens-clients', '@screens-settings'] }, async () => {
  test.setTimeout(2_700_000);
  const r = report('b3-narrow'); const { chk, flow, note } = r;
  const a = await api();
  const ids = JSON.parse(fs.readFileSync(`${process.env.P14_STUDIO}/ids.json`, 'utf8'));
  const sfx = uniq();
  const light = await seedClient(a, 'Легковой' + sfx, (c) => { delete c.cars[0].year; c.cars[0].licensePlate = ''; c.cars[0].brand = 'Kia'; c.cars[0].model = 'Rio'; c.cars[0].gapsSavedAt = new Date().toISOString(); c.contactMethod = 'telegram'; });
  await seedClient(a, 'Безымян' + sfx, (c) => { c.lastName = ''; c.firstName = ''; c.patronymic = ''; c.cars = []; });
  // three orders and three visits at one time today: a card of the calendar that stands for several («Ещё N»)
  const day = new Date(); day.setUTCHours(8, 0, 0, 0);
  if (ONLY.includes('f7')) {
    const shim = { call: async (_t: string, _s: string, method: string, route: string, body?: unknown) => a.call(method, route.replace(/^\/api\/v1/, ''), body) };
    const lib = await pullLib(shim, '', OW.studioId!);
    const settings = (await a.call('GET', '/settings')).settings;
    const clients = await a.live('clients');
    const owner = clients.find((c) => c.id === ids.clients['+79001110001']);
    const next = new Date(day); do next.setUTCDate(next.getUTCDate() + 1); while (next.getUTCDay() !== 1);
    for (const [i, at] of [day, day, day, next, next, next].entries()) {
      const b = await buildOrder(lib, OW.studioId!, { client: owner, car: owner.cars[0], services: [lib.services[0]], createdByEmployeeId: a.me.employeeId, orderNumber: `B3-${sfx}-${i}`, startAt: at.toISOString(), endAt: new Date(at.getTime() + 36e5).toISOString(), createdAt: new Date().toISOString(), settings, priority: 'normal' });
      await pushOrder(shim, '', OW.studioId!, b);
    }
  }
  const d = await device(r.out); const p: Page = d.p;
  p.setDefaultTimeout(12_000);
  const size = async (w: number) => { await setSize(p, w); };
  /** «Заказы», with the first-visit hint of the board walked off (it takes every press). */
  const hints = async () => { await p.waitForTimeout(600); for (let i = 0; i < 8 && await p.getByTestId('board-hint').isVisible().catch(() => false); i++) { await p.getByTestId('board-hint').getByRole('button', { name: /^(Далее|Готово)$/ }).click(); await p.waitForTimeout(500); } };
  const orders = async () => { await go(p, '/orders'); await hints(); };
  try {
  const whole = async (id: string, w: number, what: string) => {
    await p.waitForTimeout(1200);
    const l = await layout(p);
    ((r.out as any).layouts ??= {})[`${id}-${w}`] = l; r.save();
    await shot(p, `b3-${id}-${w}`);
    chk(`${id} ${w} ${what}: whole, no break inside a word, no sideways drag`, !l.drag && !l.audit.length && !l.list.length, JSON.stringify(l));
  };
  /** The things #5524 names: a fixed title on one line, a sum with its «₽», a day after « · », steps 4 px apart, «Нет имени и машины». */
  const named = async (id: string, w: number) => {
    const m = await p.evaluate(() => {
      const lines = (n: Node, from = 0, to = n.textContent!.length) => { const g = document.createRange(); g.setStart(n, from); g.setEnd(n, to); return [...g.getClientRects()].filter((x) => x.width > 0.5); };
      const rows = (rs: DOMRect[]) => new Set(rs.map((x) => Math.round(x.top / 6))).size;
      const bad: string[] = []; const seen = { titles: 0, sums: 0, days: 0, nameless: 0, steps: 0 };
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const t = n.textContent!; const el = n.parentElement!; if (!t.trim() || !el.getClientRects().length) continue;
        const cut = el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible';
        if (/^(Дозвонились|Не дозвонились|Запланирован звонок)$/.test(t.trim())) { seen.titles++; if (rows(lines(n)) > t.trim().split(' ').length || (t.trim() === 'Дозвонились' && rows(lines(n)) > 1) || cut) bad.push('title ' + t); }
        for (const m of t.matchAll(/\d[\d\s]*\s₽/g)) { seen.sums++; if (rows(lines(n, m.index!, m.index! + m[0].length)) > 1) bad.push('sum split ' + m[0]); }
        for (const m of t.matchAll(/· (\d{1,2} (янв|фев|мар|апр|мая|июн|июл|авг|сен|окт|ноя|дек)[а-я.]*)/g)) { seen.days++; const rs = lines(n, m.index!, m.index! + m[0].length); const box = el.getBoundingClientRect(); if (!rs.length || rs.some((x) => x.right > box.right + 1 || x.bottom > box.bottom + 2)) bad.push('day cut ' + t.slice(0, 50)); }
        if (/Нет имени и маши/.test(t)) { seen.nameless++; if (cut) bad.push('cut ' + t); }
      }
      const STEPS = ['Новый', 'Связались', 'Думает', 'Визит назначен', 'Приехал', 'Заказ'];
      const labels = [...document.querySelectorAll<HTMLElement>('body *')].filter((e) => !e.children.length && !e.closest('nav') && STEPS.includes((e.textContent || '').trim()) && e.getClientRects().length).map((e) => { const g = document.createRange(); g.selectNodeContents(e); const rs = [...g.getClientRects()]; return { t: e.textContent!.trim(), l: Math.min(...rs.map((x) => x.left)), r: Math.max(...rs.map((x) => x.right)), y: Math.round(rs[0].top) }; }).sort((a, b) => a.l - b.l);
      if (labels.length > 3) for (let i = 1; i < labels.length; i++) { if (Math.abs(labels[i].y - labels[i - 1].y) > 4) continue; seen.steps++; const gap = labels[i].l - labels[i - 1].r; if (gap < 3.9) bad.push(`steps ${labels[i - 1].t}/${labels[i].t} ${Math.round(gap * 10) / 10}px`); }
      return { seen, bad: [...new Set(bad)].slice(0, 8) };
    });
    chk(`${id} ${w}: fixed titles, sums, days, steps and «Нет имени и машины» read whole`, !m.bad.length, JSON.stringify(m));
  };
  const field = async (id: string, w: number, needle: string) => {
    const f = await fields(p, needle);
    await shot(p, `b3-${id}-${w}`);
    chk(`${id} ${w} the words «${needle}…» read whole in their field`, f.length ? f.every((x) => x.need <= x.room + 1) : 'CNC', JSON.stringify(f));
  };

  if (ONLY.includes('f2')) for (const w of WIDTHS) {
    await flow(`f2 ${w}`, p, async () => {
      await size(w); await go(p, '/studio'); await go(p, '/settings/categories/new');
      const hint = p.getByPlaceholder('По умолчанию имя услуги').first();
      if (!(await hint.isVisible().catch(() => false))) await p.getByText('Работа', { exact: true }).first().click();
      await hint.scrollIntoViewIfNeeded(); await p.waitForTimeout(500);
      await field('f2-constructor', w, 'По умолчанию');
    });
  }

  if (ONLY.includes('f3')) for (const w of WIDTHS) {
    await flow(`f3 ${w}`, p, async () => {
      await size(w); await go(p, '/studio'); await orders();
      const tab = p.getByRole('tablist', { name: 'Вид заказов' }).getByRole('tab', { name: /^Список/ });
      if (await tab.getAttribute('aria-selected') !== 'true') { await tab.click(); await p.waitForTimeout(1500); }
      await field('f3-list-search', w, 'Номер');
    });
  }

  if (ONLY.includes('f4') || ONLY.includes('f5')) for (const w of WIDTHS) {
    await size(w);
    for (const [tab, label] of [['Клиенты', 'clients'], ['Лиды', 'leads'], ['Задачи', 'tasks']] as const) {
      await flow(`f4 ${label} ${w}`, p, async () => {
        await go(p, '/studio'); await go(p, '/clients');
        await p.getByRole('tab', { name: new RegExp(`^${tab}`) }).or(p.getByRole('button', { name: new RegExp(`^${tab}`) })).first().click();
        await p.waitForTimeout(1500);
        if (ONLY.includes('f4')) await whole(`f4-${label}`, w, `rows of «${tab}»`);
        if (ONLY.includes('f4')) { await named('f4-named-' + label, w); }
        // f5: the filling line of the light car, in the row of «Задачи» and on the task card above the other two
        const line = p.getByText(/Kia Rio: нет года/);
        if (tab === 'Задачи') { await line.last().scrollIntoViewIfNeeded().catch(() => {}); await p.waitForTimeout(500); }
        const seen = await line.evaluateAll((els) => els.filter((e) => e.getClientRects().length).map((e) => ({ text: e.textContent!.trim(), cut: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2, ellipsis: getComputedStyle(e).textOverflow === 'ellipsis' })));
        if (ONLY.includes('f5') && (tab === 'Задачи' || seen.length)) { await shot(p, `b3-f5-${label}-${w}`); chk(`f5 ${w} «${tab}»: «Kia Rio: нет года и госномера» reads whole`, seen.length ? seen.every((x) => !x.cut && /госномера$/.test(x.text)) : 'CNC', JSON.stringify(seen)); }
      });
    }
    if (!ONLY.includes('f4')) continue;
    for (const [kind, phoneNo] of [['long-surname', '+79001110001'], ['lead-contacted', '+79001110011'], ['lead-thinking', '+79001110012'], ['lead-visit', '+79001110013'], ['lead-arrived', '+79001110014']] as const) {
      await flow(`f4 card ${kind} ${w}`, p, async () => {
        await go(p, '/clients'); await go(p, '/clients/' + ids.clients[phoneNo]); await p.waitForTimeout(1200);
        await whole(`f4-card-${kind}`, w, `card «${kind}»`);
        await named(`f4-named-${kind}`, w);
        if (kind === 'long-surname') {
          const t = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
          chk(`f4 ${w} the long surname and the first name stand on the card`, /Константинопольский-\s?Преображенский/.test(t) && /Александр/.test(t), t.slice(0, 160));
          await p.getByText('Дозвонились', { exact: true }).last().scrollIntoViewIfNeeded().catch(() => {});
          await whole('f4-history', w, 'history rows «Дозвонились»');
          await named('f4-named-history', w);
        }
      });
    }
    await flow(`f4 wizard ${w}`, p, async () => {
      await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('form-draft')).forEach((k) => localStorage.removeItem(k)));
      await go(p, '/studio'); await go(p, '/clients'); await go(p, '/clients/create');
      await p.getByPlaceholder('+7 (900) 123-45-67').fill('+79' + uniq().padStart(9, '6').slice(-9));
      await p.getByPlaceholder('Иванов', { exact: true }).fill('Константинопольский-Преображенский-Воскресенский');
      await p.getByPlaceholder('Иван', { exact: true }).fill('Александр');
      await whole('f4-wizard1', w, 'wizard step 1');
      await p.getByRole('button', { name: /Далее/ }).click(); await p.getByPlaceholder('Toyota').waitFor();
      await p.getByPlaceholder('Toyota').fill('Mercedes-Benz'); await p.getByPlaceholder('Camry').fill('AMG GLE 63 S 4MATIC+ Coupé');
      await p.getByPlaceholder('А123ВВ77').fill('А111АА77'); await p.getByPlaceholder('2020').fill('2021');
      await whole('f4-wizard2', w, 'wizard step 2');
      await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Источник').first().waitFor();
      await whole('f4-wizard3', w, 'wizard step 3');
      await p.getByRole('button', { name: /Далее/ }).click(); await p.getByRole('button', { name: 'Создать заказ' }).waitFor();
      await whole('f4-wizard4', w, 'wizard step 4');
    });
    await flow(`f4 service search ${w}`, p, async () => {
      await go(p, '/orders/' + ids.orders.fresh); await p.waitForTimeout(1500);
      const s = p.getByPlaceholder('Найти услугу или комплекс').first();
      if (!(await s.isVisible().catch(() => false))) await p.getByRole('button', { name: /Услуги/ }).first().click();
      await s.scrollIntoViewIfNeeded(); await p.waitForTimeout(500);
      await field('f4-service-search', w, 'Найти услугу');
    });
  }

  if (ONLY.includes('f6')) for (const w of walkWidths([320, 340, 360, 390, 412])) {
    await flow(`f6 ${w}`, p, async () => {
      await setSize(p, w, 800);
      await go(p, '/studio'); await orders();
      const signs = () => p.evaluate(() => [...document.querySelectorAll('[role=tablist] svg, [role=tab] svg')].filter((e) => e.getClientRects().length).map((e) => { const b = e.getBoundingClientRect(); return [Math.round(b.width * 10) / 10, Math.round(b.height * 10) / 10]; }));
      for (const word of ['Календарь', 'Список', 'Доска']) {
        const t = p.getByRole('tablist', { name: 'Вид заказов' }).getByRole('tab', { name: new RegExp(`^${word}`) });
        // a press on the tab already picked opens the sheet of looks, which takes the next press
        if (await t.getAttribute('aria-selected') !== 'true') { await t.click(); await p.waitForTimeout(900); }
        await hints();
        const s = await signs(); await shot(p, `b3-f6-orders-${word === 'Календарь' ? 'cal' : word === 'Список' ? 'list' : 'board'}-${w}`);
        chk(`f6 ${w} «Заказы», «${word}» picked: its arrow is drawn whole`, s.length > 0 && s.every(([x, y]) => Math.abs(x - y) <= 0.6), JSON.stringify(s));
      }
      await go(p, '/clients');
      const c = await p.evaluate(() => {
        const bar = [...document.querySelectorAll('button,[role=tab]')].filter((e) => /^(Клиенты|Лиды|Задачи)\s*\d*$/.test((e.textContent || '').trim()) && e.getClientRects().length && e.getBoundingClientRect().top < 160);
        return bar.map((e) => ({ t: e.textContent!.trim(), svg: [...e.querySelectorAll('svg')].filter((s) => s.getClientRects().length).map((s) => { const b = s.getBoundingClientRect(); return [Math.round(b.width * 10) / 10, Math.round(b.height * 10) / 10]; }), over: e.scrollWidth > e.clientWidth + 1 }));
      });
      await shot(p, `b3-f6-clients-${w}`);
      chk(`f6 ${w} «Клиенты · Лиды · Задачи»: each sign is whole or not drawn (below 360)`, c.length >= 3 && c.every((x) => !x.over && x.svg.every(([sx, sy]) => Math.abs(sx - sy) <= 0.6) && (w < 360 || x.svg.length > 0)), JSON.stringify(c));
    });
  }

  if (ONLY.includes('f7')) {
    const option = (sheet: ReturnType<Page['locator']>, name: string) => sheet.locator('[role=radio],[role=menuitemradio]').filter({ hasText: new RegExp(`^${name}$`) }).first();
    const calendar = async (picks: string[]) => {
      await go(p, '/studio'); await orders();
      const tab = p.getByRole('tablist', { name: 'Вид заказов' }).getByRole('tab', { name: /^Календарь/ });
      if (await tab.getAttribute('aria-selected') !== 'true') { await tab.click(); await p.waitForTimeout(1200); }
      await hints(); await tab.click(); const sheet = p.getByRole('dialog').first(); await sheet.waitFor(); await p.waitForTimeout(600);
      for (const name of picks) { await option(sheet, name).click(); await p.waitForTimeout(200); }
      await sheet.getByRole('button', { name: 'Сохранить' }).click(); await sheet.waitFor({ state: 'hidden' }); await p.waitForTimeout(1500);
    };
    for (const w of WIDTHS) {
      for (const picks of [['Неделя', 'Дни строками', 'С часами'], ['5 дней', 'Дни столбцами', 'С часами'], ['День', 'Боксы столбцами', 'С часами']].filter((x) => !process.env.P16_LOOKS || process.env.P16_LOOKS.split(',').includes(x[0]))) {
        const look = picks[0] === 'Неделя' ? 'week-rows' : picks[0] === 'День' ? 'day' : '5days-cols';
        await flow(`f7 ${look} ${w}`, p, async () => {
          await size(w); await calendar(picks);
          const pill = p.getByText(/^ещё \d+/i).first();
          await pill.scrollIntoViewIfNeeded().catch(() => {}); await p.waitForTimeout(700);
          await shot(p, `b3-f7-${look}-${w}`);
          // the pill against every other text of its own card
          const m = await p.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => /^ещё \d+/i.test((e.textContent || '').trim()) && ![...e.children].some((k) => /^ещё \d+/i.test((k.textContent || '').trim())) && e.getClientRects().length).map((pill) => {
            const q = pill.getBoundingClientRect(); const over: string[] = [];
            let card: Element = pill; while (card.parentElement && card.getBoundingClientRect().height < 40) card = card.parentElement;
            const walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
            for (let n = walk.nextNode(); n; n = walk.nextNode()) {
              if (!n.textContent!.trim() || pill.contains(n)) continue;
              const rg = document.createRange(); rg.selectNodeContents(n); const box = n.parentElement!.getBoundingClientRect();
              for (const t of rg.getClientRects()) { const x = Math.min(t.right, box.right, q.right) - Math.max(t.left, box.left, q.left), y = Math.min(t.bottom, box.bottom, q.bottom) - Math.max(t.top, box.top, q.top); if (x > 1.5 && y > 3) over.push(`${n.textContent!.trim().slice(0, 30)} ${Math.round(x)}x${Math.round(y)}`); }
            }
            return { pill: (pill.textContent || '').trim().slice(0, 30), card: Math.round(card.getBoundingClientRect().height), over };
          }));
          chk(`f7 ${w}x${HEIGHT[w]} ${look}: the name and «Ещё N» of a card stand apart`, m.length ? m.every((x) => !x.over.length) : 'CNC', JSON.stringify(m.slice(0, 4)));
        });
      }
      for (const marks of process.env.P16_LOOKS ? [] : ['Точки', 'Полосы']) {
        await flow(`f7 month ${marks} ${w}`, p, async () => {
          await size(w); await calendar(['Месяц', marks]);
          const cdp = await p.context().newCDPSession(p); await cdp.send('Input.synthesizeScrollGesture', { x: Math.round(w / 2), y: Math.round(HEIGHT[w] * 0.7), yDistance: -2000, speed: 2500, gestureSourceType: 'touch' }); await cdp.detach().catch(() => {}); await p.waitForTimeout(1500);
          await shot(p, `b3-f7-month-${marks === 'Точки' ? 'dots' : 'bars'}-${w}`);
          const m = await p.evaluate(() => {
            const fab = document.querySelector('[aria-label="Показать кнопки"]')?.getBoundingClientRect();
            const last = [...document.querySelectorAll('body *')].filter((e) => /^\d{1,2}$/.test((e.textContent || '').trim()) && !e.children.length && e.getClientRects().length).map((e) => e.getBoundingClientRect().bottom);
            return { buttonsTop: fab ? Math.round(fab.top) : null, lastDayBottom: last.length ? Math.round(Math.max(...last)) : null };
          });
          chk(`f7 ${w} month «${marks}»: the last week scrolls clear of the round buttons`, m.buttonsTop && m.lastDayBottom ? m.lastDayBottom <= m.buttonsTop + 1 : 'CNC', JSON.stringify(m));
        });
      }
    }
  }
  } finally { resetSize(); }
  note(`screen at the end ${path_(p)}; light car client ${light.id}`);
  await d.close();
  chk('b3-narrow: no page error', !r.out.pageErrors.length, r.out.pageErrors.slice(0, 4).join(' | '));
  r.out.endedAt = new Date().toISOString(); r.save();
});
