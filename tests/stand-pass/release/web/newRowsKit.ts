// release 1.5: what newRows.ts and newRowsMore.ts share: the stand API of the account they walk with, seeded clients, the page
// openers and the check list. STAND_PASS_SECRETS = a FRESH pair folder (web-full/mkFresh.ts, seatFresh.ts, seedPair.ts):
// the walks write clients, visits and orders into it. Output <STAND_PASS_OUT>/new15-<part>-<engine>.json + shots15/.
import { fetchAgain } from '../fetchAgain';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { chromium, webkit, devices, type BrowserContext, type Page } from '@playwright/test';
import { account } from '../accounts';
import { browserSaid } from '../airOff';
import { dropOwnOrder } from '../../shellWalk';
import { buildClients } from '../../../../scripts/stand-fill/catalog.mjs';
import { standHosts } from '../../../../scripts/lib/stagingVmDeploy.mjs';
import { buildOrder, pullLib, pushOrder } from '../../../../scripts/stand-fill/orders.mjs';
import * as F from '../../../../scripts/stand-fill/flow.mjs';
import { loginViaUi } from './loginViaUi';
import { outDir, phoneUA } from './standEnv';

export const ENG = process.env.P14_ENGINE || 'chrome';
const HOSTS = standHosts(process.env);
export const API = `${HOSTS.api}/api/v1`;
export const DIR = outDir().replace(/\\/g, '/');
const SH = `${DIR}/shots15`; fs.mkdirSync(SH, { recursive: true });
export const OW: any = account(); // the pair owner, or the studio P14_ACCOUNT names

export const report = (part: string) => {
  const out: any = { part, engine: ENG, startedAt: new Date().toISOString(), checks: [], pageErrors: [], http: [], notes: [] };
  const save = () => fs.writeFileSync(`${DIR}/new15-${part}-${ENG}.json`, JSON.stringify(out, null, 1));
  const chk = (name: string, ok: boolean | 'CNC', seen: unknown = '') => {
    const result = ok === 'CNC' ? 'CNC' : ok ? 'PASS' : 'FAIL';
    out.checks.push({ name, result, seen: String(seen).slice(0, 500) }); save();
    console.log('CHK', result, name, '|', String(seen).slice(0, 220));
  };
  /** One flow: a throw inside it is COULD-NOT-CHECK with the screen, and the next flow still runs. */
  const flow = async (name: string, p: Page, fn: () => Promise<void>) => {
    try { await fn(); } catch (e: any) {
      await p.screenshot({ path: `${SH}/x-${name.replace(/\W+/g, '_')}-${ENG}.png` }).catch(() => {});
      chk(`${name}: the walk stopped`, 'CNC', `${String(e?.message ?? e).slice(0, 250)} @ ${p.url().replace(/^https?:\/\/[^/]+/, '')} :: ${(await txt(p)).slice(0, 200)}`);
    }
  };
  const note = (s: string) => { out.notes.push(s); save(); console.log('NOTE', s.slice(0, 300)); };
  return { out, save, chk, flow, note };
};

export async function api() {
  const t: any = await (await fetch(`${process.env.STAGING_SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: process.env.STAGING_SUPABASE_ANON_KEY!, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: OW.email, password: OW.password }) })).json();
  const H = { Authorization: 'Bearer ' + t.access_token, 'X-Studio-Id': OW.studioId, 'Content-Type': 'application/json' };
  const call = async (method: string, r: string, body?: unknown) => {
    const x = await fetchAgain(API + r, { method, headers: H, body: body === undefined ? undefined : JSON.stringify(body) });
    const j: any = await x.json().catch(() => ({}));
    if (!x.ok) throw new Error(`${method} ${r} ${x.status} ${JSON.stringify(j).slice(0, 200)}`);
    return j;
  };
  const pull = async () => call('POST', '/sync/pull', { userId: t.user.id, since: {} });
  const live = async (key: string): Promise<any[]> => ((await pull())[key] ?? []).map((x: any) => x?.data ?? x).filter((x: any) => !x.deletedAt);
  const push = async (items: { entityType: string; entity: any }[]) => {
    const r = await call('POST', '/sync/push-batch', { items: items.map((x) => ({ opId: crypto.randomUUID(), baseVersion: -1, ...x })) });
    const bad = (r.results ?? []).find((v: any) => v.status !== 'applied');
    if (bad) throw new Error('push refused ' + JSON.stringify(bad).slice(0, 250));
  };
  const me = await call('GET', '/studio/me');
  return { call, pull, live, push, me, userId: t.user.id as string };
}
export type Api = Awaited<ReturnType<typeof api>>;

export const uniq = () => String(Date.now()).slice(-7) + Math.floor(Math.random() * 10);
/** A client made through the API, in the app's own shape; `edit` changes it before the push. */
export async function seedClient(a: Api, last: string, edit: (c: any) => void = () => {}, o: { phone?: string; car?: [string, string] } = {}) {
  const phone = o.phone ?? '+79' + uniq().padStart(9, '3').slice(-9);
  const [brand, model] = o.car ?? ['Toyota', 'Camry'];
  const [c] = buildClients([{ 'ФИО': `${last} Пётр Константинович`, 'Телефон': phone, 'Марка': brand, 'Модель': model, 'Госномер': 'А' + uniq().slice(-3) + 'ВВ77', 'Год': '2022', 'Источник': 'Рекомендация', 'Email': '' }], OW.studioId, new Date().toISOString(), a.me.employeeId);
  edit(c);
  await a.push([{ entityType: 'client', entity: c }]);
  return c as any;
}

export const txt = async (p: Page) => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
export const shot = (p: Page, name: string) => p.screenshot({ path: `${SH}/${name}-${ENG}.png` }).catch(() => {});
export const notices = async (p: Page) => { for (const n of ['Позже', 'Понятно', 'Не сейчас']) { const b = p.getByRole('button', { name: n, exact: true }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); } };
export const go = async (p: Page, url: string) => { await p.evaluate((u) => { // the router's own entry shape (usr, key, idx): a bare {} loses idx and every door return after it goes the old way
  const st = { usr: null, key: Math.random().toString(36).slice(2, 8), idx: ((window.history.state as any)?.idx ?? 0) + 1 }; window.history.pushState(st, '', u); window.dispatchEvent(new PopStateEvent('popstate', { state: st })); }, url); await p.waitForTimeout(2200); await notices(p); };
/** The first-open hint of «Заказы» walked to its end: it takes every press, and each view has its own, so it is called after a switch of the view too. */
export const hintsOff = async (p: Page) => {
  const hint = p.getByTestId('board-hint'); await p.waitForTimeout(600);
  for (let i = 0; i < 8 && await hint.isVisible().catch(() => false); i++) { await hint.getByRole('button', { name: /^(Далее|Готово)$/ }).click(); await p.waitForTimeout(500); }
};
export const path_ = (p: Page) => new URL(p.url()).pathname;
export const visible = (l: ReturnType<Page['locator']>, ms = 8000) => l.first().waitFor({ state: 'visible', timeout: ms }).then(() => true, () => false);
/** Sideways drag of the page and the texts that cross the right edge outside a sideways scroller. */
export const narrow = (p: Page) => p.evaluate(() => {
  const vw = window.innerWidth;
  const inScroll = (el: Element) => { for (let e = el.parentElement; e; e = e.parentElement) { const o = getComputedStyle(e).overflowX; if ((o === 'auto' || o === 'scroll') && e.scrollWidth > e.clientWidth + 1) return true; } return false; };
  const off = [...document.querySelectorAll('body *')].filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())).filter((el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 1 && r.height > 1 && cs.visibility !== 'hidden' && (r.right > vw + 1 || r.left < -1) && !inScroll(el); }).map((el) => el.textContent!.trim().slice(0, 40));
  // a short word broken over two lines (it would fit a line of its own)
  const split: string[] = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    // titles only (bold): body text hyphenates by design
    if (Number(getComputedStyle(n.parentElement as Element).fontWeight) < 600) continue;
    for (const m of n.textContent!.matchAll(/[A-Za-zА-Яа-яЁё]+/g)) {
      if (m[0].length < 4 || m[0].length > 14) continue;
      const range = document.createRange(); range.setStart(n, m.index!); range.setEnd(n, m.index! + m[0].length);
      const tops = [...range.getClientRects()].filter((r) => r.width > 0.5).map((r) => Math.round(r.top));
      if (tops.length > 1 && Math.max(...tops) - Math.min(...tops) > 6 && (n.parentElement as HTMLElement).offsetParent) split.push(m[0]);
    }
  }
  return { drag: Math.max(0, document.documentElement.scrollWidth - vw), off: [...new Set(off)].slice(0, 6), split: [...new Set(split)].slice(0, 6) };
});

export interface Device { ctx: BrowserContext; p: Page; close: () => Promise<void> }
/** A phone: a persistent profile (WebKit keeps Blobs only there, and an offline kill and reopen needs it), signed in. */
export async function device(baseURL: string, out: any, o: { dir?: string; width?: number; height?: number; login?: boolean; init?: (p: Page) => Promise<void> } = {}): Promise<Device & { dir: string }> {
  const dir = o.dir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'n15-'));
  const size = { width: o.width ?? 390, height: o.height ?? 844 };
  const ctx = ENG === 'webkit'
    ? await webkit.launchPersistentContext(dir, { ...devices['iPhone 15'], ...phoneUA('webkit'), baseURL, locale: 'ru-RU', timezoneId: 'Europe/Moscow' })
    : await chromium.launchPersistentContext(dir, { ...devices['Desktop Chrome'], baseURL, viewport: size, locale: 'ru-RU', timezoneId: 'Europe/Moscow' });
  const p = ctx.pages()[0] ?? await ctx.newPage();
  await p.setViewportSize(size);
  p.setDefaultTimeout(12_000); p.setDefaultNavigationTimeout(60_000);
  await p.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch { /* private mode */ } });
  let left = -Infinity; // when the page last began to leave (a reload, an address typed)
  p.on('request', (q) => { if (q.isNavigationRequest() && q.frame() === p.mainFrame()) left = Date.now(); });
  p.on('pageerror', (e) => {
    const said = String(e).slice(0, 250);
    if (browserSaid(said, Date.now() - left)) (out.browserSaid ??= []).push(said); else out.pageErrors.push(said);
  });
  p.on('response', (r) => { if (r.status() >= 400 && !/health/.test(r.url())) out.http.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
  const off = { now: false };
  const setOffline = ctx.setOffline.bind(ctx);
  ctx.setOffline = async (v: boolean) => { off.now = v; await setOffline(v); };
  p.on('requestfailed', (q) => { if (/\.js(\?|$)/.test(q.url())) (out.failedScripts ??= []).push(`${new URL(q.url()).pathname} ${q.failure()?.errorText ?? ''} offline=${off.now}`); });
  p.on('pageerror', (e) => { if (/module script/.test(String(e))) (out.moduleErrors ??= []).push(`offline=${off.now} at ${new URL(p.url()).pathname}`); });
  if (o.init) await o.init(p);
  if (o.login !== false) { await loginViaUi(p, OW.email, OW.password); await p.waitForTimeout(5000); await notices(p); }
  return { ctx, p, dir, close: () => ctx.close() };
}

/** Removes an order the walk made, by the app's own «Удалить заказ» (call it in a finally). Returns whether the server dropped it. */
export async function dropMade(baseURL: string, out: any, a: Api, oid: string | undefined) {
  if (!oid) return;
  const d = await device(baseURL, out);
  try {
    await go(d.p, '/orders');
    const clicked = await dropOwnOrder({ p: d.p } as any, oid).catch(() => false);
    await d.p.waitForTimeout(4000);
    const left = (await a.live('orders')).some((o) => o.id === oid);
    (out.dropped ??= []).push({ oid, clicked, left });
    console.log('NOTE drop own order', oid, clicked, 'still live', left);
  } finally { await d.close(); }
}

/** A completed order (handed over) of a seeded client, built by the stand-fill modules: the app's own shape and commands. */
export async function doneOrder(a: Api, client: any) {
  const shim = { call: async (_t: string, _s: string, method: string, r: string, body?: unknown) => a.call(method, r.replace(/^\/api\/v1/, ''), body) };
  const lib = await pullLib(shim, '', OW.studioId);
  const settings = (await a.call('GET', '/settings')).settings;
  const now = new Date().toISOString();
  const b = await buildOrder(lib, OW.studioId, { client, car: client.cars[0], services: [lib.services[0]], createdByEmployeeId: a.me.employeeId, orderNumber: `N15-${uniq().slice(-6)}`, startAt: now, endAt: new Date(Date.now() + 864e5).toISOString(), createdAt: now, settings, priority: 'normal' });
  await pushOrder(shim, '', OW.studioId, b);
  await F.contractNotNeeded(shim, '', OW.studioId, b.order.id);
  await F.runToHandover(shim, '', OW.studioId, b.order.id);
  // the handover plans a quality call in a few days and takes the card's due call: the walk puts its own due call back
  const cur = (await a.live('clients')).find((c) => c.id === client.id);
  await a.push([{ entityType: 'client', entity: { ...cur, nextContactAt: client.nextContactAt, nextContactKind: client.nextContactKind, nextContactNote: client.nextContactNote, updatedAt: new Date().toISOString() } }]);
  return b.order.id as string;
}
