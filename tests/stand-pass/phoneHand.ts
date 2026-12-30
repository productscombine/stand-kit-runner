// What the iPhone rows of release 1.5 share (kit-iphone-rows-1-5-2612): a client of the walk's own, two real presses with a
// measured pause, the app cut off from its server, and the app killed and opened again. The same walk goes on the three
// targets of kit.ts; what a target cannot do as a phone does is said in a NOTE of the walk, never passed over.
import type { Locator, Page } from '@playwright/test';
import { isIos, isNative } from './kit';
import { killAndOpen, session } from './ios/appium';
import type { IosPage } from './ios/page';
import type { StandAccount } from './standPass';
import { loadConfig, makeApi } from '../../scripts/stand-fill/api.mjs';
import { buildClients } from '../../scripts/stand-fill/catalog.mjs';
import { contractNotNeeded } from '../../scripts/stand-fill/flow.mjs';
import { buildOrder, draftInspection, pullLib, pushOrder } from '../../scripts/stand-fill/orders.mjs';

/** The stand's server as the walk's own account: a read of the live rows of a kind, and the push of a client. */
export async function serverOf(account: StandAccount) {
  const api = makeApi(loadConfig(process.env));
  const token = await api.signIn(account.email, account.password);
  const call = (method: string, route: string, body?: unknown): Promise<any> => api.call(token, account.studioId, method, `/api/v1${route}`, body);
  const me = await call('GET', '/studio/me');
  const live = async (key: string): Promise<any[]> =>
    ((await call('POST', '/sync/pull', { userId: account.userId, since: {} }))[key] ?? []).map((x: any) => x?.data ?? x).filter((x: any) => !x.deletedAt);
  return { live, call, me, api, token };
}

type OwnClient = { id: string; lastName: string; client: any; server: Awaited<ReturnType<typeof serverOf>> };

/** A client nobody but this walk touches, made through the server before the walk signs in. `edit` changes it before the push. */
export async function ownClient(account: StandAccount, name: string, edit: (c: any) => void = () => {}): Promise<OwnClient> {
  const server = await serverOf(account);
  const n = String(Date.now()).slice(-7);
  const [c] = buildClients([{ 'ФИО': `${name}${n} Пётр Константинович`, 'Телефон': `+7937${n}`, 'Марка': 'Toyota', 'Модель': 'Camry', 'Госномер': `А${n.slice(-3)}ВВ77`, 'Год': '2022', 'Источник': 'Рекомендация', 'Email': '' }],
    account.studioId, new Date().toISOString(), server.me.employeeId) as any[];
  edit(c);
  const r = await server.call('POST', '/sync/push-batch', { items: [{ opId: crypto.randomUUID(), baseVersion: -1, entityType: 'client', entity: c }] });
  const bad = (r.results ?? []).find((v: any) => v.status !== 'applied');
  if (bad) throw new Error(`stand-pass: the server refused the walk's own client: ${JSON.stringify(bad).slice(0, 250)}`);
  return { id: c.id, lastName: c.lastName, client: c, server };
}

async function orderOf(account: StandAccount, own: OwnClient): Promise<any> {
  const { api, token, me, call } = own.server;
  const lib = await pullLib(api, token, account.studioId);
  const now = new Date().toISOString();
  return buildOrder(lib, account.studioId, {
    client: own.client, car: own.client.cars[0], services: [lib.services[0]], createdByEmployeeId: me.employeeId, orderNumber: `T${now.slice(11, 19).replace(/:/g, '')}`,
    startAt: now, endAt: new Date(Date.now() + 864e5).toISOString(), createdAt: now, settings: (await call('GET', '/settings')).settings, priority: 'normal',
  });
}

/** An order of that client whose first stage of work has a checklist of one item: what the walk ticks. */
export async function ownChecklist(account: StandAccount, own: OwnClient): Promise<{ orderId: string; stageId: string; itemId: string }> {
  const { api, token } = own.server;
  const b = await orderOf(account, own);
  const stage = b.stages.find((s: any) => !['inspection', 'qc', 'handover'].includes(s.systemKind));
  if (!stage) throw new Error('stand-pass: the first service of the studio has no stage of work');
  const itemId = crypto.randomUUID();
  stage.checklist = [{ id: itemId, text: 'Пункт прохода', isMandatory: true }];
  await pushOrder(api, token, account.studioId, b);
  return { orderId: b.order.id, stageId: stage.id, itemId };
}

/** An order of that client with an inspection not carried out yet, of one point that asks for a photo; it needs no contract, or the app keeps its inspection shut. */
export async function ownInspection(account: StandAccount, own: OwnClient): Promise<{ orderId: string; checkpointId: string }> {
  const { api, token } = own.server;
  const b = await orderOf(account, own);
  b.order.inspection = draftInspection();
  await pushOrder(api, token, account.studioId, b);
  await contractNotNeeded(api, token, account.studioId, b.order.id);
  return { orderId: b.order.id, checkpointId: b.order.inspection.checkpoints[0].id };
}

/** The bubbles a screen shows a person for the first time lie over it: they are read to their end. */
export async function readHints(p: Page): Promise<void> {
  for (let i = 0; i < 8; i++) {
    const b = p.getByRole('dialog').getByRole('button', { name: /^(Далее|Готово)$/ }).first();
    if (!await b.isVisible().catch(() => false)) return;
    await b.click(); await p.waitForTimeout(900);
  }
}

/** The middle of an element in the view, after it was scrolled there and stands still. */
async function middle(p: Page, el: Locator): Promise<{ x: number; y: number }> {
  await el.evaluate((e) => { e.scrollIntoView({ block: 'center', inline: 'center' }); });
  await p.waitForTimeout(700);
  return el.evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
}

const touch = async (p: Page, actions: Record<string, unknown>[]): Promise<void> => {
  const { driver } = p as unknown as IosPage;
  const shift = await fingerShift(p);
  const placed = actions.map((a) => (a.type === 'pointerMove' ? { ...a, x: Math.round(Number(a.x) - shift.x), y: Math.round(Number(a.y) - shift.y) } : a));
  await driver.performActions([{ type: 'pointer', id: 'finger', parameters: { pointerType: 'touch' }, actions: placed }]);
  await driver.releaseActions();
};

/**
 * The driver counts a finger's place from the corner of the screen, the page counts from its own corner. One press on a pane
 * laid over the page (the app feels nothing of it) says how far apart the two are. It is asked before every press: a keyboard
 * that came or went may leave the page moved, and a place found before it is another place after.
 */
export async function fingerShift(p: Page): Promise<{ x: number; y: number }> {
  if (!isIos(p)) return { x: 0, y: 0 };
  await p.evaluate(() => {
    const d = document.createElement('div');
    d.id = 'walk-finger'; d.style.cssText = 'position:fixed;left:0;top:-2000px;width:100%;height:6000px;z-index:2147483647;pointer-events:auto;touch-action:none';
    for (const kind of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click']) {
      d.addEventListener(kind, (e: any) => { e.stopPropagation(); e.preventDefault(); if (kind === 'pointerdown') d.dataset.at = `${e.clientX},${e.clientY}`; });
    }
    document.body.append(d);
  });
  const { driver } = p as unknown as IosPage;
  await driver.performActions([{ type: 'pointer', id: 'finger', parameters: { pointerType: 'touch' }, actions: [at(200, 250), down, wait(60), up] }]);
  await driver.releaseActions();
  await p.waitForTimeout(800);
  const felt = await p.evaluate(() => { const d = document.getElementById('walk-finger'); const v = d?.dataset.at ?? ''; d?.remove(); return v; });
  const [x, y] = felt.split(',').map(Number);
  if (!felt || !Number.isFinite(x) || !Number.isFinite(y)) throw new Error('stand-pass: a press at 200, 250 of the screen did not reach the page: no finger of this walk can be placed');
  return { x: x - 200, y: y - 250 };
}
const at = (x: number, y: number, duration = 0) => ({ type: 'pointerMove', duration, origin: 'viewport', x: Math.round(x), y: Math.round(y) });
const down = { type: 'pointerDown', button: 0 }, up = { type: 'pointerUp', button: 0 };
const wait = (duration: number) => ({ type: 'pause', duration });

/** One real press at a place: a finger on the iPhone, the mouse of the page elsewhere. */
export async function pressAt(p: Page, x: number, y: number): Promise<void> {
  if (isIos(p)) await touch(p, [at(x, y), down, wait(50), up]); else await p.mouse.click(x, y);
}
export async function press(p: Page, el: Locator): Promise<void> { const m = await middle(p, el); await pressAt(p, m.x, m.y); }

/** The app takes two presses for one up to 350 ms apart (ui/justOpened.ts). A second press the page felt later than this is another press: a slow machine sent it, and nobody judges it. */
export const latePress = (two: { gap: number | null }): boolean => (two.gap ?? 0) > 345;

/**
 * Two real presses on the middle of a button, `pause` ms from the first to the second. Says what the page felt: where the presses
 * fell and which became clicks (the press that measures the finger is not one of them). On the iPhone two drawn presses that became no
 * click at all changed nothing: the driver's own double tap is then asked, the one a person's finger makes, and `way` says so. */
export async function pressTwice(p: Page, el: Locator, pause: number): Promise<{ felt: number; gap: number | null; hit: string[]; clicks: string[]; way: string }> {
  const { x, y } = await middle(p, el);
  await p.evaluate(() => {
    const w = window as any;
    const said = (e: Event) => { const b = (e.target as Element)?.closest?.('button,a,[role]') ?? (e.target as Element); return `${b?.tagName} ${(b?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 24)}`; };
    const own = (e: Event) => (e.target as Element)?.id !== 'walk-finger';
    if (!w.__presses) {
      document.addEventListener('pointerdown', (e) => { if (own(e)) { w.__presses.push(Math.round(e.timeStamp)); w.__hit.push(said(e)); } }, true);
      document.addEventListener('click', (e) => { if (own(e)) w.__clicks.push(said(e)); }, true);
    }
    w.__presses = []; w.__hit = []; w.__clicks = [];
  });
  if (isIos(p)) await touch(p, [at(x, y), down, wait(50), up, wait(Math.max(20, pause - 50)), at(x, y), down, wait(50), up]);
  // the second press does not wait for the answer to the first: on a slow phone that answer alone took longer than a person's double press
  else await Promise.all([p.mouse.click(x, y), new Promise((r) => setTimeout(r, pause)).then(() => p.mouse.click(x, y))]);
  await p.waitForTimeout(2500);
  const read = () => p.evaluate(() => { const w = window as any; return { felt: w.__presses as number[], hit: w.__hit as string[], clicks: w.__clicks as string[] }; });
  let got = await read(); let way = 'drawn';
  if (isIos(p) && !got.clicks.length) {
    const shift = await fingerShift(p); way = `the driver's double tap (drawn: ${got.felt.length} felt, no click)`;
    await p.evaluate(() => { const w = window as any; w.__presses = []; w.__hit = []; w.__clicks = []; });
    await (p as unknown as IosPage).driver.executeScript('mobile: doubleTap', [{ x: Math.round(x - shift.x), y: Math.round(y - shift.y) }]);
    await p.waitForTimeout(2500); got = await read();
  }
  const { felt, hit, clicks } = got;
  return { clicks, way, felt: felt.length, gap: felt.length > 1 ? felt[1] - felt[0] : null, hit };
}

/** A finger drawn from one place to another (the iPhone alone: a mouse scrolls nothing). */
export async function draw(p: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
  await touch(p, [at(from.x, from.y), down, wait(60), at(to.x, to.y, 350), wait(60), up]);
  await p.waitForTimeout(1200);
}

/**
 * The app is cut off from its server: every request of the page to another address fails as with no network. Held by the page
 * alone, so a new start of the app has its network back. (No target has a switch of the network a walk may press.)
 */
export async function cutOff(p: Page): Promise<void> {
  await p.evaluate(() => {
    const real = window.fetch.bind(window);
    const away = (u: string) => new URL(u, location.href).origin !== location.origin;
    const addressOf = (input: any): string => (typeof input === 'object' && 'url' in input ? input['url'] : String(input));
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => (away(addressOf(input)) ? Promise.reject(new TypeError('Load failed')) : real(input, init));
    const open = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: any[]) {
      return (open as any).call(this, method, away(String(url)) ? 'https://localhost:1/' : url, ...rest);
    } as typeof open;
  });
}

/** The app is killed and opened again: the process of the iPhone app; elsewhere the page is loaded anew. Says which. */
export async function killed(p: Page): Promise<string> {
  if (!isIos(p)) { await p.reload(); return isNative(p) ? 'the page of the app was loaded anew, the process stayed' : 'the page was loaded anew'; }
  const { driver } = await session();
  await killAndOpen(p as unknown as IosPage, driver);
  return 'the app was stopped and started';
}
