// The walk of the new «Заказы» (orders-views-1312, lead review 2): «Доска», «Календарь», «Список» with the key `orders-views` on.
// No studio has the key yet, so the walk adds it to the answer of GET /settings on its way to the page
// (ordersViewsKeyOn): the product code asks the same question as in life, and nothing is written to the studio. When the stand
// names the key itself, the stub changes nothing. The Expected is the agreed TZ (screens-orders, 13.12): a FAIL is a defect.
// The walk moves no order: each drop it makes is one the board must refuse. It leaves no row: the draft it makes is deleted.
export const BASIS_VIEWS = 'TZ screens-orders «Три вида», agreed 13.12: a FAIL is a defect of the screen';
export const ORDERS_VIEWS_KEY = 'orders-views';
import { type Page } from '@playwright/test';
import { CARD_ORDER } from './clientAnchors';
import { isNative } from './kit';
import { go, openClientCard, RAW_TEXT, type Walk } from './ordersWalk';

/** Adds the key to what the server answers; every other field, and every write, goes through as it is. The next full load has it. */
export async function ordersViewsKeyOn(p: Page): Promise<void> {
  // Page JavaScript as text: the kit's scan of Playwright members must not read the page's own Request and Response as Playwright's.
  const put = `(() => {
    if (window.__ordersViewsKey) return;
    window.__ordersViewsKey = true;
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const asked = input instanceof Request ? input : null;
      const method = ((init && init.method) || (asked && asked.method) || 'GET').toUpperCase();
      const res = await real(input, init);
      if (method !== 'GET' || !/\\/api\\/v1\\/settings(\\?|$)/.test(asked ? asked.url : String(input)) || !res.ok) return res;
      const body = await res.clone().json().catch(() => null);
      if (!body || typeof body !== 'object') return res;
      const named = Array.isArray(body.featureFlags) ? body.featureFlags : [];
      return new Response(JSON.stringify({ ...body, featureFlags: [...new Set([...named, '${ORDERS_VIEWS_KEY}'])] }), { status: res.status, headers: res.headers });
    };
  })()`;
  await p.addInitScript(put);
  await p.evaluate(put).catch(() => {}); // the app WebView is already on a page
}

const visible = (l: ReturnType<Page['locator']>): Promise<boolean> => l.first().isVisible().catch(() => false);
const shows = (l: ReturnType<Page['locator']>, ms = 8000): Promise<boolean> => l.first().waitFor({ timeout: ms }).then(() => true, () => false);
/** The box of an element on the screen; null = it is not there. */
const boxOf = (l: ReturnType<Page['locator']>) => l.first().evaluate((el) => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; }).catch(() => null);
const button = (p: Page, name: string | RegExp) => p.getByRole('button', { name }).first();

/** The tab of a view: the chosen one is named «Доска: как показывать», the others by their word. */
const tab = (p: Page, word: string) => p.getByRole('tablist', { name: 'Вид заказов' }).getByRole('tab', { name: new RegExp(`^${word}`) });

/** The first-open hint, step by step to «Готово». A fresh walk context has seen none. Returns how many steps stood. */
async function passHint(p: Page): Promise<number> {
  const hint = p.getByTestId('board-hint');
  await hint.waitFor({ timeout: 4000 }).catch(() => {});
  let n = 0;
  while (n < 8 && await visible(hint)) {
    await hint.getByRole('button', { name: /^(Далее|Готово)$/ }).click();
    n += 1;
    await p.waitForTimeout(300);
  }
  return n;
}

async function openView(w: Walk, word: 'Доска' | 'Календарь' | 'Список'): Promise<void> {
  const t = tab(w.p, word);
  if (await t.getAttribute('aria-selected') !== 'true') { await t.click(); await w.p.waitForTimeout(1200); }
  const steps = await passHint(w.p);
  w.note(`${word}: steps of the first-open hint`, String(steps));
  await w.ok(`${word}: the tab is chosen`, await t.getAttribute('aria-selected') === 'true');
  await w.ok(`${word}: the hint is gone after «Готово»`, !(await visible(w.p.getByTestId('board-hint'))));
}

/** A sheet by its title: the first-open hint is a dialog too, so «the first dialog» may be the hint. */
const sheetOf = (p: Page, title: string) => p.getByRole('dialog', { name: title, exact: true });
const LOOK_SHEET = { 'Доска': 'Как показывать', 'Календарь': 'Как показывать', 'Список': 'Вид списка' } as const;

/** The sheet behind the chosen tab: pick, then «Сохранить». */
async function look(w: Walk, word: keyof typeof LOOK_SHEET, picks: readonly { role: 'radio' | 'menuitemradio'; name: string }[]): Promise<void> {
  const p = w.p;
  await tab(p, word).click();
  const sheet = sheetOf(p, LOOK_SHEET[word]);
  await sheet.waitFor({ timeout: 10_000 });
  for (const { role, name } of picks) await sheet.getByRole(role, { name, exact: true }).click();
  await sheet.getByRole('button', { name: 'Сохранить' }).click();
  await sheet.waitFor({ state: 'hidden', timeout: 10_000 });
  await p.waitForTimeout(500);
}

async function closeSheet(p: Page, title: string): Promise<void> {
  const sheet = sheetOf(p, title);
  await sheet.getByRole('button', { name: 'Закрыть' }).click();
  await sheet.waitFor({ state: 'hidden', timeout: 10_000 });
  await p.waitForTimeout(400);
}

/** The edge arrow and the folded menu of a phone (OrdersEdgeFab, MenuFold), the same on the board and the calendar. */
async function edgeButtons(w: Walk, word: string): Promise<void> {
  const p = w.p;
  await button(p, 'Показать кнопки').click();
  await w.ok(`${word}: the arrow opens «Визит» and «+»`, await shows(button(p, 'Создать заказ')) && await shows(button(p, 'Добавить визит')));
  await button(p, 'Спрятать кнопки').click();
  await w.ok(`${word}: the arrow hides them again`, !(await visible(button(p, 'Создать заказ'))));
  const fold = () => p.evaluate(() => document.documentElement.dataset.navFold);
  await w.ok(`${word}: the menu is folded on entry`, await fold() === 'hidden', String(await fold()));
  await button(p, 'Показать меню').click(); await p.waitForTimeout(500);
  await w.ok(`${word}: its button opens the menu`, await fold() === 'open', String(await fold()));
  const bar = await boxOf(p.locator('.app-tabbar').first());
  if (!bar) { await w.ok(`${word}: the open menu is on the screen`, false); return; }
  const x = bar.x + bar.width / 2;
  await p.mouse.move(x, bar.y + 12); await p.mouse.down(); await p.mouse.move(x, bar.y + 90, { steps: 8 }); await p.mouse.up();
  await p.waitForTimeout(500);
  await w.ok(`${word}: a swipe down on the menu folds it`, await fold() === 'hidden', String(await fold()));
}

async function wholeScreen(w: Walk, name: string): Promise<void> {
  const t = await w.text();
  await w.ok(`${name}: no raw text`, !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
  const wide = await w.p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await w.ok(`${name}: the page does not scroll sideways`, wide <= 1, `${wide} px`);
  await w.shot(name);
}

/**
 * «Доска»: a held card names the stages it may not go to, and a drop on one puts it back with the reason. `card` = an order whose
 * inspection is not done: nobody passes it, so the drop sends nothing.
 */
async function board(w: Walk, card: string): Promise<void> {
  const p = w.p;
  await openView(w, 'Доска');
  await p.getByRole('status').filter({ hasText: 'Нет связи' }).waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
  const stages = p.locator('section[aria-label]:has(h2)');
  await w.ok('Доска: the stages are drawn', await stages.count() > 1, String(await stages.count()));
  const c = p.locator(`[data-board-card="${card}"]`);
  await w.ok('Доска: the card of the order stands on it', await visible(c));
  await wholeScreen(w, 'board-rows');
  await edgeButtons(w, 'Доска');

  const stageOfCard = () => c.first().evaluate((el) => el.closest('section')?.getAttribute('aria-label') ?? '').catch(() => '');
  const home = await stageOfCard();
  const names = await stages.evaluateAll((all) => all.map((s) => s.getAttribute('aria-label') ?? ''));
  await c.first().evaluate((el) => el.scrollIntoView({ block: 'nearest' }));
  const from = await boxOf(c.first());
  if (!from) { await w.ok('Доска: the card can be held', false); return; }
  await p.mouse.move(from.x + 60, from.y + 30); await p.mouse.down(); await p.mouse.move(from.x + 70, from.y + 44, { steps: 6 });
  await p.waitForTimeout(400);
  const closed = p.locator('[data-board-closed]');
  const reasons = (await closed.allInnerTexts()).map((x) => x.trim()).filter(Boolean);
  await w.ok('Доска: a held card shows why a stage is closed to it', reasons.length > 0, reasons.join(' | '));
  if (await p.locator('[data-drop-place]').count()) await w.ok('Доска: a stage the card may go to is lit, and it is not a closed one', await p.locator('section:has([data-drop-place]):has([data-board-closed])').count() === 0);
  else w.skipped('the lit place of an allowed stage (DropPlace)', 'this order stands at its inspection: no other stage is open to it; BoardScreen.test.tsx holds it');
  await w.shot('board-held');
  const target = p.locator('section[aria-label]:has([data-board-closed])');
  let box = null;
  for (let i = 0; i < await target.count() && !box; i++) {
    const b = await boxOf(target.nth(i));
    if (b && b.y > 130 && b.y + b.height < 800) box = b;
  }
  if (box) await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 });
  await p.waitForTimeout(300); await p.mouse.up();
  const said = p.getByRole('status').filter({ hasText: reasons[0] ?? /^$/ });
  await w.ok('Доска: a drop on a closed stage says the reason', !!box && await shows(said), (await said.allInnerTexts().catch(() => [])).join(' | '));
  await w.shot('board-refused');
  await p.waitForTimeout(700);
  await w.ok('Доска: the refused card is back on its stage', await stageOfCard() === home, `${home} -> ${await stageOfCard()} of ${names.join(', ')}`);

  await look(w, 'Доска', [{ role: 'menuitemradio', name: 'Этапы столбцами' }]);
  const xs = await stages.evaluateAll((all) => all.map((s) => Math.round(s.getBoundingClientRect().left)));
  await w.ok('Доска: «Этапы столбцами» puts the stages side by side', new Set(xs).size === xs.length, xs.join(','));
  await wholeScreen(w, 'board-columns');
  await look(w, 'Доска', [{ role: 'menuitemradio', name: 'Этапы строками' }]);

  await p.context().setOffline(true);
  await w.ok('Доска: without a network the strip says so', await p.getByText('Нет связи. Изменения отправятся, когда появится интернет').first().waitFor({ timeout: 10_000 }).then(() => true, () => false));
  await w.shot('board-offline');
  await p.context().setOffline(false);
  await w.ok('Доска: the strip leaves with the network back', await p.getByText('Нет связи. Изменения отправятся').first().waitFor({ state: 'hidden', timeout: 10_000 }).then(() => true, () => false));
}

type Pick = { role: 'radio'; name: string };
const radio = (...names: string[]): Pick[] => names.map((name) => ({ role: 'radio', name }));
/** Every grid of the calendar once: RowsGrid, ColumnsGrid, StackGrid, MonthGrid (both looks), the day with its strip. */
const LOOKS: readonly { name: string; picks: Pick[]; has: string }[] = [
  { name: 'week-rows', picks: radio('Неделя', 'Дни строками', 'С часами'), has: '[data-track]' },
  { name: 'week-columns', picks: radio('Неделя', 'Дни столбцами', 'С часами'), has: '[data-track]' },
  { name: 'week-no-hours', picks: radio('Неделя', 'Дни строками', 'Без часов'), has: '[data-track]' },
  { name: 'month-dots', picks: radio('Месяц', 'Точки'), has: '[aria-label$="открыть день"]' },
  { name: 'month-bars', picks: radio('Месяц', 'Полосы'), has: '[aria-label$="открыть день"]' },
  { name: 'day-columns', picks: radio('День', 'Боксы столбцами', 'С часами'), has: '[data-testid="calendar-day-strip"]' },
];

async function calendar(w: Walk): Promise<void> {
  const p = w.p;
  await openView(w, 'Календарь');
  await edgeButtons(w, 'Календарь');
  for (const l of LOOKS) {
    await look(w, 'Календарь', l.picks);
    await w.ok(`Календарь: ${l.name} is drawn`, await visible(p.locator(l.has)));
    await wholeScreen(w, `calendar-${l.name}`);
  }
  // «Неделя»: a step on and back, then a free hour opens «Новая запись» (a tap in the empty part of a day)
  await look(w, 'Календарь', radio('Неделя', 'Дни строками', 'С часами'));
  w.skipped('the time of the studio in another zone (StudioTimeChip)', 'the walk keeps the zone of its device; CalendarScreen.test.tsx holds it');
  const entries = await p.locator('[data-cal-item]').count();
  w.note('Календарь: entries of this week', String(entries));
  if (!entries) w.skipped('an entry of the calendar (CalendarBlocks)', 'the studio has none in this week');
  await button(p, 'Вперёд').click(); await p.waitForTimeout(500);
  await w.ok('Календарь: another week offers the way back', await visible(button(p, /^(Эта неделя|Ближайшая)$/)));
  const free = await p.evaluate(() => {
    for (const t of document.querySelectorAll('[data-track]')) {
      const b = t.getBoundingClientRect();
      for (let x = 120; x < window.innerWidth - 70; x += 30) {
        const y = b.top + b.height / 2;
        const hit = y > 150 && y < window.innerHeight - 160 ? document.elementFromPoint(x, y) : null;
        if (hit && t.contains(hit) && !hit.closest('button, [data-cal-item], [data-cal-foreign]')) return { x, y };
      }
    }
    return null;
  });
  if (free) {
    await p.mouse.click(free.x, free.y); await p.waitForTimeout(400);
    const bar = p.getByRole('region', { name: 'Новая запись' });
    await w.ok('Календарь: a free hour offers «Визит» and «Новый заказ»', await visible(bar.getByRole('button', { name: 'Визит' })) && await visible(bar.getByRole('button', { name: 'Новый заказ' })));
    await w.shot('calendar-slot');
  } else w.skipped('«Новая запись» on a free hour (CalendarSheets)', 'no free hour in sight');
}

/** «Список»: groups, search, the long-press menu, its two sheets, and a stage the order may not go to. */
async function list(w: Walk, search: string): Promise<void> {
  const p = w.p;
  await openView(w, 'Список');
  const rows = p.getByTestId('order-row');
  await w.ok('Список: the orders are drawn', await visible(rows), `${await rows.count()} rows`);
  await wholeScreen(w, 'list');
  await look(w, 'Список', [{ role: 'menuitemradio', name: 'По этапу' }]);
  await w.ok('Список: «По этапу» is kept', await visible(rows));
  await w.shot('list-by-stage');
  const field = p.getByLabel('Поиск заказа');
  await field.fill(search); await p.waitForTimeout(700);
  await w.ok(`Список: the search finds the order («${search}»)`, await visible(rows), (await w.text()).slice(0, 200));

  const menu = p.getByRole('menu').first();
  const hold = async () => {
    const b = await boxOf(rows.first());
    if (!b) return false;
    await p.mouse.move(b.x + 60, b.y + 20); await p.mouse.down(); await p.waitForTimeout(350); await p.mouse.up();
    return visible(menu);
  };
  await w.ok('Список: a long press opens the menu of the row', await hold());
  await w.shot('list-menu');
  await menu.getByRole('menuitem', { name: 'Перенести выдачу' }).click();
  await w.ok('Список: «Перенести выдачу» opens its sheet', await p.getByRole('dialog', { name: 'Перенести выдачу' }).waitFor({ timeout: 8000 }).then(() => true, () => false));
  await w.shot('list-handover');
  await closeSheet(p, 'Перенести выдачу');
  await hold();
  await menu.getByRole('menuitem', { name: 'Сменить этап' }).click();
  const pick = p.getByRole('dialog', { name: 'Сменить этап' });
  await pick.waitFor({ timeout: 8000 });
  const targets = pick.getByRole('menuitemradio');
  await w.ok('Список: «Сменить этап» names the stages of the order', await targets.count() > 1, (await targets.allInnerTexts()).join(' | '));
  await w.shot('list-stages');
  await targets.last().click();
  await w.ok('Список: a stage past the undone inspection is refused with the reason', await shows(p.getByText('Осмотр ещё не проведён')));
  await w.shot('list-refused');
  await p.getByRole('button', { name: 'Очистить' }).first().click();
}

/**
 * The line of drafts over the views (DraftLine, useDrafts). A draft of somebody else on the stand is looked at and left alone; with none
 * the walk opens a new order of `client`, leaves it, and deletes the draft that made.
 */
async function drafts(w: Walk, client: string): Promise<void> {
  const p = w.p;
  const line = p.getByRole('region', { name: 'Черновики' });
  if (await visible(line)) { await w.ok('Черновики: the line stands over the view', true, 'a draft of the stand, left alone'); await w.shot('drafts'); return; }
  await openClientCard(w, client);
  await p.getByRole('button', { name: CARD_ORDER, exact: true }).first().click({ timeout: 20_000 });
  await w.need('the order wizard opens', await p.getByPlaceholder('Найти услугу или комплекс').waitFor({ timeout: 30_000 }).then(() => true, () => false), (await w.text()).slice(0, 300));
  await p.waitForTimeout(2500);
  await go(p, '/orders?view=board', 2500);
  await w.ok('Черновики: the line stands over the board', await line.waitFor({ timeout: 15_000 }).then(() => true, () => false));
  await w.shot('drafts');
  await line.getByRole('button', { name: 'Удалить черновик' }).first().click();
  await w.ok('Черновики: the deleted draft takes the line with it', await line.waitFor({ state: 'hidden', timeout: 10_000 }).then(() => true, () => false));
}

export interface ViewsWalkInput {
  /** An open order whose inspection is not done: it is never moved, the screens must refuse. */
  orderId: string;
  /** The last name of its client: the search of «Список» and the draft go by it. */
  client: string;
}

/** The whole walk on a phone, then the three views on a computer. The page is signed in and the key is on. */
export async function walkOrdersViews(w: Walk, input: ViewsWalkInput): Promise<void> {
  const p = w.p;
  await go(p, '/orders?view=board', 3000);
  await w.need('the server’s answer turns the new screens on', await p.getByRole('tablist', { name: 'Вид заказов' }).waitFor({ timeout: 30_000 }).then(() => true, () => false), (await w.text()).slice(0, 300));
  await board(w, input.orderId);
  await calendar(w);
  await list(w, input.client);
  await drafts(w, input.client);
  if (isNative(p)) { w.skipped('the three views on a computer', 'the app WebView keeps the size of its device'); return; }
  await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(800);
  for (const [word, name] of [['Доска', 'board'], ['Календарь', 'calendar'], ['Список', 'list']] as const) {
    await openView(w, word);
    await w.ok(`${word}, computer: the menu of the phone is not folded here`, !(await visible(button(p, 'Показать меню'))));
    await wholeScreen(w, `computer-${name}`);
  }
}
