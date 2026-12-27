// pass-1-4 BUILD 7 = build 5 + the r14-7 fix (#5000). P14_B7 = r147 (landed own act reopened) | r146 | failed (own act
// refused) | stale | ready | docs; P14_ENGINE = chrome | webkit. Faults are made by the test (held upload PUT, slowed list
// read, slowed PUT/print, 500 on order-docs/print, 400 on print/create); service workers are blocked so the routes see
// every request. Output out/p14b7-<what>-<engine>[-<tag>].json.
import { onPageError } from '../airOff';
import { phoneUA } from './standEnv.ts';
import { chromium, webkit, devices, type Page, type BrowserContext } from '@playwright/test';
import { test } from '../shard';
import { account, PAIR_OWNER } from '../accounts';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { listAnswered } from '../listAnswered';
import { loginViaUi } from './loginViaUi';
import { outDir } from '../../standPass.ts';
import { standHosts } from '../../../../scripts/lib/stagingVmDeploy.mjs';
import { pickService } from '../../pickService.ts';

const HOSTS = standHosts(process.env);
const envFile = () => process.env.STAND_PASS_ENV || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../.env.local');
const DIR = outDir().replace(/\\/g, '/');
const CRED: any = account(PAIR_OWNER);
const ENG = process.env.P14_ENGINE || 'chrome';
const WHAT = process.env.P14_B7 || 'r146';
const PARTS = (process.env.P14_PARTS || '').split(',').filter(Boolean);
// P14_ONE=1: one row of the state only (the second engine of a pass): r147 at once over the slowed list, r1410 the printed contract.
const ONE = process.env.P14_ONE === '1';
const TAG = process.env.P14_TAG ? '-' + process.env.P14_TAG : '';
const W = `${HOSTS.api}/api/v1`;
const BAD = /document_exists|код:|Напишите в поддержку|undefined|NaN|Не удалось|Фото не принято|Новое фото не принято|Что-то пошло не так/;
const out: any = { what: WHAT, engine: ENG, startedAt: new Date().toISOString(), checks: [], orders: [], http: [], pageErrors: [], timeline: [] };
const save = () => { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(`${DIR}/p14b7-${WHAT}-${ENG}${TAG}.json`, JSON.stringify(out, null, 1)); };
const chk = (name: string, ok: boolean | 'CNC', seen: string) => { out.checks.push({ name, result: ok === 'CNC' ? 'COULD-NOT-CHECK' : ok ? 'PASS' : 'FAIL', seen: String(seen).slice(0, 600) }); save(); console.log('CHK', ok === 'CNC' ? 'CNC' : ok ? 'PASS' : 'FAIL', name, '|', String(seen).slice(0, 260)); };
const txt = async (p: Page) => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const dismiss = async (p: Page) => { for (const n of ['Позже', 'Понятно', 'Не сейчас']) { const b = p.getByRole('button', { name: n, exact: true }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); } };
const push = (p: Page, u: string) => p.evaluate((x) => { window.history.pushState({}, '', x); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, u);
const go = async (p: Page, u: string, ms = 2500) => { await push(p, u); await p.waitForTimeout(ms); await dismiss(p); };
const shot = (p: Page, n: string) => p.screenshot({ path: `${DIR}/w-b7-${WHAT}-${ENG}${TAG}-${n}.png` }).catch(() => {});
const J = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD7LooooA//2Q==', 'base64');
const env = () => Object.fromEntries(fs.readFileSync(envFile(), 'utf8').split(/\r?\n/).filter((l) => /^STAGING_SUPABASE_(URL|ANON_KEY)=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));

let H: Record<string, string> = {}; let userId = '';
async function auth() {
  const e: any = env();
  const tj: any = await (await fetch(`${e.STAGING_SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: e.STAGING_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: CRED.email, password: CRED.password }) })).json();
  H = { Authorization: 'Bearer ' + tj.access_token, 'X-Studio-Id': CRED.studioId, 'Content-Type': 'application/json' }; userId = tj.user.id;
}
const allDocs = async (oid: string): Promise<any[]> => { const b: any = await (await fetch(`${W}/order/${oid}/documents`, { headers: H })).json().catch(() => ({})); return (b.documents ?? b.docs ?? []); };
const liveDocs = async (oid: string, type: string) => (await allDocs(oid)).filter((d: any) => d.type === type && d.status !== 'void');
async function waitDoc(p: Page, oid: string, type: string, status: string, secs = 150) {
  let d: any[] = [];
  for (let t = 0; t < secs; t += 3) { d = await liveDocs(oid, type); if (d.some((x) => x.status === status)) break; await p.waitForTimeout(3000); }
  return d;
}
const brief = (d: any[]) => JSON.stringify(d.map((x) => `${x.type}:${x.status}:${x.number}`));

// ---- faults made by the test ----
// the app gives a request 15 s (syncService FETCH_TIMEOUT_MS), and a stand under twenty machines prints for up to ten of them itself
const SLOW_PRINT_MS = 5000;
const F = { listReads: 0, listDone: 0, slowList: 0, failList: 0, failPrint: 0, failedPrints: 0, slowPrint: 0, slowPut: 0, held: null as Promise<void> | null, heldPuts: 0 };
let release = () => {};
const holdPut = () => { F.heldPuts = 0; F.held = new Promise<void>((res) => { release = () => { F.held = null; res(); }; }); };
const healAll = () => { F.slowList = 0; F.failList = 0; F.failPrint = 0; F.slowPrint = 0; F.slowPut = 0; release(); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function faults(c: BrowserContext) {
  await c.route(/\/api\/v1\/order\/[^/?]+\/documents(\?.*)?$/, async (route) => { F.listReads++; if (F.failList && route.request().method() === 'GET') { F.listDone++; await route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"error":"internal_error"}' }); return; }
    if (F.slowList && route.request().method() === 'GET') await sleep(F.slowList); await route.continue().catch(() => {}); F.listDone++; });
  await c.route(/\/api\/v1\/order-docs\/print$/, async (route) => {
    if (route.request().method() === 'POST' && F.failPrint > 0) { F.failPrint--; F.failedPrints++; await route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"error":"internal_error"}' }); return; }
    if (route.request().method() === 'POST' && F.slowPrint) await sleep(F.slowPrint);
    await route.continue().catch(() => {});
  });
  await c.route((u) => /storage\.yandexcloud\.net|r2\.cloudflarestorage\.com/i.test(u.hostname), async (route) => {
    if (route.request().method() === 'PUT') { if (F.held) { F.heldPuts++; await F.held; } if (F.slowPut) await sleep(F.slowPut); }
    await route.continue().catch(() => {});
  });
}

// ---- the screen's own story, sampled in the page every 100 ms ----
const WATCH = () => {
  let last = '';
  const oldAct = (t: string) => /Акт осмотра \(с подписью\)/.test(t) || (/\/documents$/.test(location.pathname) && /Акт осмотра/.test(t.replace(/Акт осмотра (\(приложение\)|ждёт отправки|ещё не составлен)/g, '')));
  setInterval(() => {
    const t = (document.body?.innerText || '').replace(/\s+/g, ' ');
    const f = ([['compose', /Посмотреть акт|Посмотреть соглашение/], ['wait', /Ждёт отправки/], ['ready', /Документы готовы!/], ['other', /на другом устройстве/], ['own', /Акт осмотра ждёт отправки/], ['cant', /Договор сейчас составить нельзя/], ['printed', /Напечатан/], ['done', /Оформлен|Подписан/], ['refused', /Фото не принято|Новое фото не принято/], ['load', /Загружаем документы/]] as [string, RegExp][]).filter(([, r]) => r.test(t)).map(([k]) => k).concat(oldAct(t) ? ['old'] : []).join(',');
    const s = location.pathname + ' [' + f + ']';
    if (s !== last) { last = s; console.log('SCREEN ' + s); }
  }, 100);
};
type Seen = { at: number; path: string; flags: string[] };
const seen: Seen[] = [];
const T0 = Date.now();
const since = (i: number) => seen.slice(i);
const has = (l: Seen[], f: string) => l.some((s) => s.flags.includes(f));
const story = (l: Seen[]) => l.map((s) => `${(s.at / 1000).toFixed(1)} ${s.path.replace(/^\/orders\/[^/]+/, '') || '/'} [${s.flags.join(',')}]`).join(' > ').slice(0, 330);

async function open() {
  const udir = fs.mkdtempSync(path.join(os.tmpdir(), 'passDocs-'));
  const base = { baseURL: process.env.PLAYWRIGHT_BASE_URL ?? HOSTS.front, locale: 'ru-RU', timezoneId: 'Europe/Moscow', serviceWorkers: 'block' as const };
  const c = ENG === 'webkit' ? await webkit.launchPersistentContext(udir, { ...devices['iPhone 15'], ...phoneUA('webkit'), ...base })
    : await chromium.launchPersistentContext(udir, { ...base, viewport: { width: 375, height: 812 }, permissions: ['camera', 'clipboard-read', 'clipboard-write'], args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const p = c.pages()[0] ?? await c.newPage(); p.setDefaultTimeout(30_000); p.setDefaultNavigationTimeout(60_000);
  await p.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch {} });
  await p.addInitScript(WATCH);
  p.on('console', (m) => { const t = m.text(); if (!t.startsWith('SCREEN ')) return; const g = t.slice(7).match(/^(.*) \[(.*)\]$/); if (g) seen.push({ at: Date.now() - T0, path: g[1], flags: g[2] ? g[2].split(',') : [] }); });
  onPageError(p, (e) => { out.pageErrors.push(String(e).slice(0, 200)); save(); });
  p.on('response', (r) => { if (r.status() >= 400) out.http.push(r.status() + ' ' + r.request().method() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 90)); });
  return { c, p };
}
async function signIn(p: Page) { await loginViaUi(p, CRED.email, CRED.password); await p.waitForTimeout(8000); await dismiss(p); }

// ---- order and papers ----
async function makeOrder(p: Page, i: number) {
  const sfx = String(Date.now()).slice(-6);
  await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('form-draft:')).forEach((k) => localStorage.removeItem(k)));
  await go(p, '/clients', 800); await go(p, '/clients/create', 2500);
  await p.getByPlaceholder('+7 (900) 123-45-67').fill('+7900' + sfx.padStart(7, String(3 + (i % 6))));
  await p.getByPlaceholder('Иванов', { exact: true }).fill('Пятый' + sfx);
  await p.getByPlaceholder('Иван', { exact: true }).fill('Иван');
  await p.getByRole('button', { name: /Далее/ }).click();
  await p.getByPlaceholder('А123ВВ77').waitFor({ timeout: 15000 });
  await p.getByPlaceholder('А123ВВ77').fill('Е' + sfx.slice(3, 6) + 'ЕЕ' + (ENG === 'webkit' ? '78' : '77')); await p.getByPlaceholder('2020').fill('2020'); await p.getByPlaceholder('Toyota').fill('Toyota'); await p.getByPlaceholder('Camry').fill('Camry');
  await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Шаг 3 из 4').waitFor({ timeout: 20000 });
  await p.getByRole('button', { name: /Далее/ }).click();
  await p.getByRole('button', { name: 'Создать заказ' }).click({ timeout: 20000 });
  const s = p.getByPlaceholder('Найти услугу или комплекс'); await s.waitFor({ timeout: 30000 }); await s.click(); await s.fill('Мойка');
  await pickService(p);
  for (let k = 0; k < 9; k++) { const c = p.getByRole('button', { name: 'Создать заказ' }); if (await c.isVisible().catch(() => false)) break; await p.getByRole('button', { name: 'Далее' }).click(); await p.waitForTimeout(1200); }
  await p.getByRole('button', { name: 'Создать заказ' }).click();
  await p.waitForURL((u) => /^\/orders\/[^/]+$/.test(u.pathname) && !u.pathname.endsWith('/create'), { timeout: 40000 });
  const oid = new URL(p.url()).pathname.split('/orders/')[1]; await p.waitForTimeout(3000);
  out.orders.push({ oid, client: 'Пятый' + sfx }); save(); console.log('ORDER', oid);
  return oid;
}

/** The compose screen filled up to the «Печать» button; returns the button. */
async function fillContract(p: Page) {
  const signBtn = await p.getByRole('button', { name: 'Подписать договор' }).first().isVisible().catch(() => false);
  const sw = p.getByRole('switch').first(); if (!signBtn && await sw.waitFor({ timeout: 20000 }).then(() => true, () => false)) { await sw.click(); await p.waitForTimeout(3000); }
  await p.getByRole('button', { name: 'Подписать договор' }).first().click({ timeout: 60000 });
  const na = p.getByRole('radio', { name: 'Без аванса' }); await na.waitFor({ timeout: 30000 }); await na.check();
  const post = p.getByLabel('Должность'); if (await post.isEditable().catch(() => false)) { await post.fill('Управляющий'); await post.blur(); }
  const ph = p.getByLabel('Телефон клиента'); if (await ph.isVisible().catch(() => false)) { await ph.fill('+79001234567'); await ph.blur(); }
  const nv = p.getByLabel('VIN нет'); if (await nv.isVisible().catch(() => false)) { await nv.check(); const b = p.getByLabel('Номер кузова (рамы)'); await b.fill('KUZOV-12345'); await b.blur(); }
  const dl = p.getByLabel('Срок по договору'); if (await dl.isVisible().catch(() => false)) { await dl.fill(new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)); await dl.blur(); }
  const nw = p.getByLabel(/^Без гарантии:/); for (let k = 0, n = await nw.count(); k < n; k++) { await nw.nth(k).check(); await nw.nth(k).blur(); }
  await p.evaluate(() => { window.open = () => null; });
  const pr = p.getByRole('button', { name: 'Печать', exact: true }); await pr.waitFor({ timeout: 30000 });
  return pr;
}
async function pressPrint(p: Page, pr: ReturnType<Page['getByRole']>) {
  await pr.click();
  const hint = p.getByText('Сфотографируйте свой экземпляр');
  if (!(await hint.waitFor({ timeout: 60000 }).then(() => true, () => false))) { await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.()); await p.waitForTimeout(2000); await pr.click(); await hint.waitFor({ timeout: 60000 }); }
}
/** «Выбрать файл» + the picker, a person's way. false = the screen offers no such button. */
async function pickFile(p: Page, wait = 0): Promise<boolean> {
  const b = p.getByRole('button', { name: 'Выбрать файл' }).first();
  if (wait) await b.waitFor({ timeout: wait }).catch(() => {});
  if (!(await b.isVisible().catch(() => false))) return false;
  const chooser = p.waitForEvent('filechooser', { timeout: 10000 });
  await b.click(); await (await chooser).setFiles({ name: 'signed.jpg', mimeType: 'image/jpeg', buffer: J });
  return true;
}
async function contractSigned(p: Page, oid: string) {
  await go(p, '/orders/' + oid, 2500);
  const pr = await fillContract(p); await pressPrint(p, pr);
  await pickFile(p, 15000);
  const d = await waitDoc(p, oid, 'contract', 'signed');
  if (!d.some((x) => x.status === 'signed')) throw new Error('contract not signed on the server: ' + brief(d));
  await p.waitForTimeout(2500);
}
/** Inspection up to the press of «Сформировать акт»; the caller arms the fault and presses. */
async function toActButton(p: Page, oid: string) {
  await go(p, '/orders/' + oid, 4000);
  await p.getByRole('button', { name: /Перейти к осмотру/ }).first().click({ timeout: 20000 }); await p.waitForTimeout(4000);
  if (ENG === 'chrome') {
    await p.getByRole('button', { name: 'Сделать фото' }).click({ timeout: 20000 }); await p.waitForTimeout(12000);
    const vp = await p.evaluate(() => [window.innerWidth, window.innerHeight]); await p.mouse.click(vp[0] * 0.5, vp[1] * 0.9); await p.waitForTimeout(7000);
  }
  await go(p, `/orders/${oid}/inspection/checklist`, 5000);
  const m = p.getByPlaceholder('Например 59703'); if (await m.count()) { await m.fill('45120'); await m.blur(); }
  await p.waitForTimeout(1500);
  return p.getByRole('button', { name: /Сформировать акт/ }).first();
}
async function pressAct(p: Page, act: ReturnType<Page['getByRole']>) {
  await act.click({ timeout: 20000 }); await p.waitForTimeout(2000);
  for (const nm of [/Всё равно завершить/, /Продолжить|Всё равно|Завершить/]) { const x = p.getByRole('button', { name: nm }).first(); if (await x.isVisible().catch(() => false)) { await x.click().catch(() => {}); break; } }
  await p.getByText(/Осмотр успешно завершен|Осмотр сохран/).first().waitFor({ timeout: 45000 }).catch(() => {});
  console.log('after the act button:', new URL(p.url()).pathname);
}
/** handover | refusal | addendum: up to the preview. */
async function toPreview(p: Page, kind: 'handover' | 'refusal' | 'addendum') {
  const fill = p.getByRole('button', { name: 'Сохранить', exact: true }).first(); if (await fill.isVisible().catch(() => false)) { await fill.click().catch(() => {}); await p.waitForTimeout(2500); }
  await p.getByRole('button', { name: kind === 'addendum' ? 'Посмотреть соглашение' : /Посмотреть акт/ }).first().click({ timeout: 20000 });
  await p.getByTestId(`${kind}-preview`).waitFor({ timeout: 20000 });
}
const ready = (p: Page) => p.getByRole('button', { name: 'Готово', exact: true }).first();

async function cancelOrder(p: Page, oid: string) {
  await go(p, '/orders/' + oid, 4000);
  await p.locator('button[aria-haspopup="menu"]').first().click({ timeout: 20000 });
  await p.getByRole('menuitem', { name: 'Отменить заказ' }).click({ timeout: 20000 });
  const dlg = p.getByRole('alertdialog');
  await dlg.getByRole('button', { name: 'Клиент отменил' }).click({ timeout: 20000 });
  await dlg.getByRole('button', { name: 'Отменить заказ' }).click();
  await p.waitForURL((u) => u.pathname === `/orders/${oid}/documents/refusal`, { timeout: 30000 }).catch(() => {});
}
async function fillRefusal(p: Page) {
  const done = p.getByLabel('Что сделано'); if (await done.isVisible().catch(() => false)) { await done.fill('Осмотр автомобиля'); await done.blur(); }
  const costs = p.getByLabel('Фактические расходы'); if (await costs.isVisible().catch(() => false)) { await costs.fill('100'); await costs.blur(); }
}

const part = async (p: Page, name: string, fn: () => Promise<void>) => {
  if (PARTS.length && !PARTS.includes(name.split(':')[0]) && !PARTS.includes(name)) return;
  try { await fn(); } catch (e: any) {
    await shot(p, `${name.replace(/\W+/g, '_')}-error`);
    chk(`${name}: the walk itself`, 'CNC', String(e?.message ?? e).split('\n').slice(0, 3).join(' ') + ' | ' + p.url() + ' | ' + (await txt(p)).slice(0, 300));
  } finally { healAll(); }
};

// ================= r14-4 =================
async function stale(p: Page) {
  let i = 0;
  for (const variant of ['upload held', 'natural']) {
    await part(p, `handover:${variant}`, async () => {
      const oid = await makeOrder(p, i++); await contractSigned(p, oid);
      await go(p, `/orders/${oid}/documents/handover`, 5000); await toPreview(p, 'handover');
      if (variant === 'upload held') holdPut();
      await p.getByRole('button', { name: 'Составить акт' }).click();
      await ready(p).waitFor({ timeout: 30000 });
      F.slowList = 12000;
      const from = seen.length; await ready(p).click();
      await p.waitForTimeout(3000); await shot(p, `ho-${variant === 'natural' ? 'n' : 'h'}-3s`);
      const t3 = await txt(p);
      const picked = await pickFile(p);
      await p.waitForTimeout(11000); const t14 = await txt(p); await shot(p, `ho-${variant === 'natural' ? 'n' : 'h'}-14s`);
      release(); const d = await waitDoc(p, oid, 'handover', 'signed'); await p.waitForTimeout(16000);
      const l = since(from);
      chk(`neighbour handover (${variant}), list slowed 12 s: after «Готово» never the compose form`, !has(l, 'compose'), `order ${oid} | ${story(l)}`);
      chk(`neighbour handover (${variant}): the screen keeps «Ждёт отправки» while the list is read`, variant === 'upload held' ? /Ждёт отправки/.test(t3) && /Ждёт отправки/.test(t14) : /Ждёт отправки|Напечатан|Оформлен/.test(t3) && has(l, 'wait'), `at 3 s «${t3.slice(0, 100)}» | at 14 s «${t14.slice(0, 100)}»`);
      chk(`neighbour handover (early photo) (${variant}): photo given in the slow window is taken, act signed on server and «Оформлен»`, picked && !has(l, 'refused') && d.length === 1 && d[0].status === 'signed' && /Оформлен/.test(await txt(p)), `picked ${picked} | server ${brief(d)} | ${(await txt(p)).slice(0, 120)}`);
    });
  }
  for (const variant of ['upload held', 'natural']) {
    await part(p, `contract:${variant}`, async () => {
      const oid = await makeOrder(p, i++); await go(p, '/orders/' + oid, 2500);
      const pr = await fillContract(p);
      if (variant === 'upload held') holdPut();
      F.slowList = 12000; const from = seen.length;
      await pr.click();
      await p.getByText('Сфотографируйте свой экземпляр').waitFor({ timeout: 60000 });
      await go(p, `/orders/${oid}/documents/contract`, 2500);
      const t3 = await txt(p); await shot(p, `ct-${variant === 'natural' ? 'n' : 'h'}-3s`);
      await p.waitForTimeout(12000); const t15 = await txt(p); await shot(p, `ct-${variant === 'natural' ? 'n' : 'h'}-15s`);
      const onCompose = since(from).filter((s) => s.path.endsWith('/contract')).length;
      release(); const d = await waitDoc(p, oid, 'contract', 'printed'); await p.waitForTimeout(16000);
      const l = since(from);
      const idx = l.findIndex((s) => s.path === `/orders/${oid}/documents/contract`);
      const after = idx >= 0 ? l.slice(idx) : [];
      chk(`neighbour contract (${variant}), list slowed 12 s: the contract screen never jumps to compose, never «составить нельзя»`, onCompose > 0 && !after.some((s) => s.path.endsWith('/contract/compose')) && !has(l, 'cant'), `order ${oid} | ${story(after)}`);
      const end = await txt(p);
      chk(`neighbour contract (${variant}): waits, then shows the printed paper with its photo step`, /Ждёт отправки|Загружаем|Напечатан|Сфотографируйте/.test(t3) && (variant === 'natural' || /Ждёт отправки/.test(t15)) && d.some((x) => x.status === 'printed') && /Сфотографируйте|Напечатан/.test(end), `3 s «${t3.slice(0, 90)}» | 15 s «${t15.slice(0, 90)}» | server ${brief(d)} | end «${end.slice(0, 90)}»`);
    });
  }
}

// ================= documents, every case whole =================
async function docsOrder(p: Page, i: number) {
  const n = `docs order ${i}`;
  const slow = i === 2;
  let oid = '';
  await part(p, `contract:${n}`, async () => {
    oid = await makeOrder(p, i); const pr = await fillContract(p);
    const body = await txt(p);
    chk(`${n} contract compose: screen filled, no error text`, !BAD.test(body), body.slice(0, 200));
    if (slow) { F.slowPut = 10000; F.slowPrint = SLOW_PRINT_MS; } else F.failPrint = 2;
    const failedBefore = F.failedPrints;
    await pressPrint(p, pr); await shot(p, `${i}-ct-printed`);
    await go(p, `/orders/${oid}/documents/contract`, 2500);
    const w = await txt(p); await shot(p, `${i}-ct-wait`);
    const server0 = await liveDocs(oid, 'contract');
    chk(`${n} contract print ${slow ? 'on a slow network' : 'failing with 500'}: screen says «Ждёт отправки», no compose, no error`, /Ждёт отправки/.test(w) && !server0.some((x) => x.status === 'printed') && !BAD.test(w), `server ${brief(server0)} | ${w.slice(0, 200)}`);
    await go(p, '/settings/sync', 2500); const sy = await txt(p); await shot(p, `${i}-ct-sync`);
    chk(`${n} contract print: the sync screen shows the paper waiting, nothing lost`, /Документ|Договор|ждёт|Ожида|очеред/i.test(sy) && !/Что-то пошло не так/.test(sy), sy.slice(0, 300));
    const d = await waitDoc(p, oid, 'contract', 'printed');
    await go(p, `/orders/${oid}/documents/contract`, 4000); const t = await txt(p);
    chk(`${n} contract print ${slow ? 'slow' : 'retry after 500'}: goes through by itself, one printed contract, photo step`, d.length === 1 && d[0].status === 'printed' && /Напечатан/.test(t) && /Сфотографируйте/.test(t) && (slow || F.failedPrints - failedBefore === 2), `500s served ${F.failedPrints - failedBefore} | server ${brief(d)} | ${t.slice(0, 160)}`);
    healAll();
    const picked = await pickFile(p);
    const s = await waitDoc(p, oid, 'contract', 'signed'); await p.waitForTimeout(2500);
    await go(p, `/orders/${oid}`, 1500); await go(p, `/orders/${oid}/documents/contract`, 4000); const t2 = await txt(p); await shot(p, `${i}-ct-signed`);
    chk(`${n} contract sign: photo taken, «Подписан», server signed`, picked && s.length === 1 && s[0].status === 'signed' && /Подписан/.test(t2) && /Фото подписи: [1-9]/.test(t2) && !BAD.test(t2), `server ${brief(s)} | ${t2.slice(0, 220)}`);
  });
  if (!oid) return;
  await part(p, `addendum:${n}`, async () => {
    const path_ = `/orders/${oid}/documents/addendum`;
    await go(p, path_, 5000); await shot(p, `${i}-ad-open`);
    await p.getByRole('radio', { name: 'Аванс суммой' }).first().check();
    const am = p.getByRole('textbox', { name: 'Сумма аванса' }).first(); await am.fill('500'); await am.blur(); await p.waitForTimeout(1000);
    const where = p.getByRole('radiogroup', { name: 'Где клиент' }).getByRole('radio').first(); if (await where.isVisible().catch(() => false)) await where.check();
    await toPreview(p, 'addendum');
    chk(`${n} addendum compose: preview «Проверьте соглашение» with the advance 500`, /Проверьте соглашение/.test(await txt(p)) && /500/.test(await p.getByTestId('addendum-preview').innerText()), (await txt(p)).slice(0, 160));
    if (slow) { F.slowPut = 10000; F.slowList = 12000; } else F.failPrint = 1;
    const from = seen.length;
    await p.getByRole('button', { name: 'Составить соглашение' }).click();
    await p.waitForTimeout(1500); await shot(p, `${i}-ad-composed`); const c0 = await txt(p);
    const okReady = await ready(p).waitFor({ timeout: 40000 }).then(() => true, () => false);
    chk(`${n} addendum composed: «Соглашение составлено» with «Готово»`, okReady, `at 1.5 s «${c0.slice(0, 200)}» | ${story(since(from))}`);
    if (okReady) await ready(p).click();
    await p.waitForTimeout(3000);
    const w = await txt(p); await shot(p, `${i}-ad-step`);
    chk(`${n} addendum paper step: waits or printed, never the compose form${slow ? ' (list slowed 12 s)' : ' (print 500 once)'}`, /Ждёт отправки|Напечатан/.test(w) && !has(since(from), 'compose') && !BAD.test(w), `${story(since(from))} | ${w.slice(0, 160)}`);
    const picked = await pickFile(p, 30000);
    const s = await waitDoc(p, oid, 'addendum', 'signed'); healAll(); await p.waitForTimeout(3000);
    await go(p, `/orders/${oid}`, 1500); await go(p, path_, 5000); const t = await txt(p); await shot(p, `${i}-ad-signed`);
    chk(`${n} addendum sign: photo taken, server signed, screen says signed`, picked && s.length === 1 && s[0].status === 'signed' && /Изменений после договора нет|Подписан|Фото подписи: [1-9]/.test(t) && !/Ждёт отправки|ждёт подписи/.test(t) && !has(since(from), 'refused'), `server ${brief(s)} | ${t.slice(0, 220)}`);
  });
  await part(p, `inspection:${n}`, async () => {
    const act = await toActButton(p, oid);
    if (slow) { F.slowPut = 10000; F.slowPrint = SLOW_PRINT_MS; } else F.failPrint = 2;
    const from = seen.length;
    await pressAct(p, act);
    const t0 = await txt(p); await shot(p, `${i}-insp-done0`);
    const s0 = await liveDocs(oid, 'annex');
    chk(`${n} inspection completion while the act is ${slow ? 'slow' : 'failing with 500'}: own act on its way, no «Документы готовы!», no «другое устройство»`, /Акт осмотра ждёт отправки/.test(t0) && !/Документы готовы|на другом устройстве/.test(t0) && !s0.some((x) => x.status === 'printed'), `order ${oid} | server ${brief(s0)} | ${t0.slice(0, 220)} | ${story(since(from))}`);
    await go(p, `/orders/${oid}/documents`, 2500); const dr = await txt(p); await shot(p, `${i}-drawer-pending`);
    const stillPending = !(await liveDocs(oid, 'annex')).some((x) => x.status === 'printed');
    chk(`${n} files drawer while the act waits: row «Акт осмотра ждёт отправки», never «другое устройство»`, !/на другом устройстве/.test(dr) && (stillPending ? /Акт осмотра ждёт отправки/.test(dr) : 'CNC') as any, dr.slice(0, 300));
    const d = await waitDoc(p, oid, 'annex', 'printed');
    await go(p, `/orders/${oid}/inspection/complete`, 9000); const t1 = await txt(p); await shot(p, `${i}-insp-done1`);
    chk(`${n} annex print ${slow ? 'slow' : 'retry after 500'}: act printed by itself, completion says «Документы готовы!»`, d.length === 1 && d[0].status === 'printed' && /Документы готовы/.test(t1) && !has(since(from), 'other'), `server ${brief(d)} | ${t1.slice(0, 200)}`);
    healAll();
    await go(p, `/orders/${oid}/documents/annex`, 4000);
    const picked = await pickFile(p, 30000);
    const s = await waitDoc(p, oid, 'annex', 'signed'); await p.waitForTimeout(3000);
    await go(p, `/orders/${oid}`, 1500); await go(p, `/orders/${oid}/documents/annex`, 4500); const t2 = await txt(p); await shot(p, `${i}-annex-signed`);
    chk(`${n} annex sign: photo taken, «Подписан», server signed`, picked && s.length === 1 && s[0].status === 'signed' && /Подписан/.test(t2) && !BAD.test(t2), `server ${brief(s)} | ${t2.slice(0, 200)}`);
  });
  await part(p, `handover:${n}`, async () => {
    const hPath = `/orders/${oid}/documents/handover`;
    await go(p, hPath, 5000); await toPreview(p, 'handover');
    if (slow) { F.slowPut = 10000; F.slowList = 12000; } else F.failPrint = 2;
    const from = seen.length;
    await p.getByRole('button', { name: 'Составить акт' }).click();
    await ready(p).click({ timeout: 40000 }); await p.waitForTimeout(3000);
    const w = await txt(p); await shot(p, `${i}-ho-wait`);
    chk(`${n} handover paper step ${slow ? '(slow network, list 12 s)' : '(print 500 twice)'}: «Ждёт отправки», never the compose form`, /Ждёт отправки/.test(w) && !has(since(from), 'compose') && !BAD.test(w), `${story(since(from))} | ${w.slice(0, 160)}`);
    const d = await waitDoc(p, oid, 'handover', 'printed'); healAll();
    await go(p, `/orders/${oid}`, 1500); await go(p, hPath, 4500); const t = await txt(p);
    chk(`${n} handover print ${slow ? 'slow' : 'retry after 500'}: printed by itself, one act`, d.length === 1 && d[0].status === 'printed' && /Напечатан/.test(t), `server ${brief(d)} | ${t.slice(0, 160)}`);
    const picked = await pickFile(p, 15000);
    const s = await waitDoc(p, oid, 'handover', 'signed'); await p.waitForTimeout(3000);
    await go(p, `/orders/${oid}`, 1500); await go(p, hPath, 4500); const t2 = await txt(p); await shot(p, `${i}-ho-signed`);
    chk(`${n} handover sign: photo taken, «Оформлен», server signed`, picked && s.length === 1 && s[0].status === 'signed' && /Оформлен/.test(t2) && !BAD.test(t2), `server ${brief(s)} | ${t2.slice(0, 200)}`);
  });
  await part(p, `drawer:${n}`, async () => {
    await go(p, `/orders/${oid}/documents`, 6000); const t = await txt(p); await shot(p, `${i}-drawer`);
    const d = (await allDocs(oid)).filter((x) => x.status !== 'void');
    const names: Record<string, RegExp> = { contract: /Договор/, addendum: /соглашение/i, annex: /Акт осмотра/, handover: /Акт выдачи/ };
    const missing = Object.entries(names).filter(([, r]) => !r.test(t)).map(([k]) => k);
    chk(`${n} files drawer: rows of contract, addendum, inspection act, handover act; no pending or error line`, !missing.length && d.length === 4 && d.every((x) => x.status === 'signed') && !/ждёт отправки|на другом устройстве/i.test(t) && !BAD.test(t), `server ${brief(d)} | missing ${missing} | ${t.slice(0, 350)}`);
  });
}
async function docsRefusal(p: Page, i: number) {
  const n = `docs order ${i} (refusal)`;
  const slow = i % 2 === 0;
  await part(p, `refusal:${n}`, async () => {
    const oid = await makeOrder(p, i); await contractSigned(p, oid);
    await cancelOrder(p, oid); const rPath = `/orders/${oid}/documents/refusal`;
    await go(p, rPath, 5000); await fillRefusal(p); await toPreview(p, 'refusal');
    chk(`${n} compose: preview of the refusal act`, !BAD.test(await txt(p)), (await txt(p)).slice(0, 160));
    if (slow) { F.slowPut = 10000; F.slowList = 12000; } else F.failPrint = 2;
    const from = seen.length;
    await p.getByRole('button', { name: 'Составить акт' }).click();
    await ready(p).click({ timeout: 40000 }); await p.waitForTimeout(3000);
    const w = await txt(p); await shot(p, `${i}-rf-wait`);
    chk(`${n} paper step ${slow ? '(slow network, list 12 s)' : '(print 500 twice)'}: «Ждёт отправки», never the compose form`, /Ждёт отправки/.test(w) && !has(since(from), 'compose') && !BAD.test(w), `${story(since(from))} | ${w.slice(0, 160)}`);
    const d = await waitDoc(p, oid, 'refusal', 'printed'); healAll();
    await go(p, `/orders/${oid}`, 1500); await go(p, rPath, 4500);
    chk(`${n} print ${slow ? 'slow' : 'retry after 500'}: printed by itself`, d.length === 1 && d[0].status === 'printed', `server ${brief(d)} | ${(await txt(p)).slice(0, 160)}`);
    const picked = await pickFile(p, 15000);
    const s = await waitDoc(p, oid, 'refusal', 'signed'); await p.waitForTimeout(3000);
    await go(p, `/orders/${oid}`, 1500); await go(p, rPath, 4500); const t = await txt(p); await shot(p, `${i}-rf-signed`);
    chk(`${n} sign: photo taken, server signed, screen says so`, picked && s.length === 1 && s[0].status === 'signed' && /Оформлен|Подписан|Фото подписи: [1-9]/.test(t) && !BAD.test(t), `server ${brief(s)} | ${t.slice(0, 220)}`);
    await go(p, `/orders/${oid}/documents`, 5000); const dr = await txt(p); await shot(p, `${i}-rf-drawer`);
    chk(`${n} files drawer: the refusal act row, no pending line`, /об отказе/i.test(dr) && !/ждёт отправки|на другом устройстве/i.test(dr), dr.slice(0, 250));
  });
}
// ================= r14-6 =================
/** The old device act offered beside the own one: the completion button, or a plain «Акт осмотра» row in the drawer. */
const oldActIn = (path: string, t: string) => /Акт осмотра \(с подписью\)/.test(t) || (/\/documents$/.test(path) && /Акт осмотра/.test(t.replace(/Акт осмотра (\(приложение\)|ждёт отправки|ещё не составлен)/g, '')));
const VARIANTS: Record<string, () => void> = {
  'list-held': () => { holdPut(); F.slowList = 12000; },
  'list': () => { F.slowList = 12000; },
  'held': () => { holdPut(); },
  'slownet': () => { F.slowPut = 12000; F.slowPrint = 12000; },
  'print500': () => { F.failPrint = 1000; },
};
async function r146(p: Page) {
  let i = 0;
  for (const [variant, arm] of Object.entries(VARIANTS)) {
    i++;
    await part(p, `insp:${variant}`, async () => {
      if (process.env.P14_VARIANTS && !process.env.P14_VARIANTS.split(',').includes(variant)) return;
      const n = `r14-6 (${variant})`;
      const oid = await makeOrder(p, i); await contractSigned(p, oid);
      const act = await toActButton(p, oid);
      arm();
      // the server's own story of the act: the last moment it was seen NOT printed bounds «before the own act lands»
      let lastNot = 0, landedAt = 0, polling = true;
      const poll = (async () => { while (polling && !landedAt) { const at = Date.now() - T0; const d = await liveDocs(oid, 'annex').catch(() => null); if (d) { if (d.some((x) => x.status === 'printed' || x.status === 'signed')) landedAt = Date.now() - T0; else lastNot = at; } await sleep(500); } })();
      const from = seen.length;
      await pressAct(p, act);
      // the first look is of the completion screen, not of the checklist it replaces
      await p.getByText('Завершение осмотра').first().waitFor({ timeout: 60000 });
      type Look = { where: string; path: string; t: string; pending: boolean };
      const looks: Look[] = [];
      const look = async (where: string) => {
        const t = await txt(p); const path = new URL(p.url()).pathname;
        const now = await liveDocs(oid, 'annex');
        const l = { where, path, t, pending: !now.some((x) => x.status === 'printed' || x.status === 'signed') };
        looks.push(l); await shot(p, `${variant}-${where}`);
        out.timeline.push({ variant, engine: ENG, where, pending: l.pending, server: brief(now), text: t.slice(0, 260) }); save();
        return l;
      };
      await p.waitForTimeout(500); await look('done-0s');
      await p.waitForTimeout(5000); await look('done-6s');
      await go(p, `/orders/${oid}/documents`, 2500); await look('drawer-3s');
      await p.waitForTimeout(12000); await look('drawer-15s');
      await go(p, `/orders/${oid}/inspection/complete`, 1500); await look('reopen-2s');
      await p.waitForTimeout(13000); await look('reopen-15s');
      const heldPutsSeen = F.heldPuts, failedSeen = F.failedPrints;
      // released while the person stays on the completion screen: it has to turn to «ready» by itself
      healAll();
      const d = await waitDoc(p, oid, 'annex', 'printed');
      const turned = await p.getByText('Документы готовы!').first().waitFor({ timeout: 45000 }).then(() => true, () => false);
      polling = false; await poll;
      const end = await txt(p); await shot(p, `${variant}-landed`);
      const l = since(from);
      const before = l.filter((s) => s.at < lastNot);
      const at = (w: string) => looks.find((x) => x.where === w)!;
      const done = looks.filter((x) => x.where.startsWith('done') || x.where.startsWith('reopen'));
      const dr = looks.filter((x) => x.where.startsWith('drawer'));
      const info = `order ${oid} | held PUTs ${heldPutsSeen}, 500s ${failedSeen} | printed after ${((landedAt - (l[0]?.at ?? landedAt)) / 1000).toFixed(1)} s`;
      const show = (ls: Look[]) => ls.map((x) => `${x.where}${x.pending ? '' : ' (landed)'} «${x.t.replace(/^.*?(Завершение осмотра|Документы Скачать всё)/, '').slice(0, 90)}»`).join(' | ');
      chk(`${n} completion: never «Документы готовы!» before the own act lands`, !has(before, 'ready') && !done.some((x) => x.pending && /Документы готовы/.test(x.t)), `${info} | ${story(l)}`);
      const pend = done.filter((x) => x.pending);
      chk(`${n} completion: shows «Акт осмотра ждёт отправки» while the act waits (also reopened)`, pend.length ? pend.every((x) => /Акт осмотра ждёт отправки/.test(x.t) && !/на другом устройстве/.test(x.t)) : 'CNC', `${info} | pending looks ${pend.length}/4 | ${show(done)}`);
      chk(`${n} completion: never offers the old act beside the waiting one`, !before.some((s) => s.path.endsWith('/inspection/complete') && s.flags.includes('old')) && !pend.some((x) => oldActIn(x.path, x.t)), `${info} | ${show(done)}`);
      chk(`${n} completion: says «Документы готовы!» by itself after the act lands`, turned && d.length === 1 && d[0].status === 'printed' && !oldActIn('/inspection/complete', end), `server ${brief(d)} | ${end.slice(0, 200)}`);
      const drPend = dr.filter((x) => x.pending);
      const drRead = drPend.filter((x) => !/Загружаем/.test(x.t) && (variant.startsWith('list') ? x.where === 'drawer-15s' : true));
      chk(`${n} files drawer: row «Акт осмотра ждёт отправки» while the act waits`, drRead.length ? drRead.every((x) => /Акт осмотра ждёт отправки/.test(x.t) && !/на другом устройстве/.test(x.t)) : 'CNC', `${info} | ${show(dr)}`);
      chk(`${n} files drawer: no old act row beside the waiting one (list read or not)`, drPend.length ? !drPend.some((x) => oldActIn(x.path, x.t)) && !before.some((s) => s.path.endsWith('/documents') && s.flags.includes('old')) : 'CNC', `${info} | ${show(dr)}`);
      await go(p, `/orders/${oid}/documents`, variant.startsWith('list') ? 6000 : 4000); const fin = await txt(p); await shot(p, `${variant}-drawer-landed`);
      chk(`${n} files drawer after landing: the act row is there, no waiting line, no old act`, /Акт осмотра \(приложение\)/.test(fin) && !/Акт осмотра ждёт отправки|на другом устройстве/.test(fin) && !oldActIn('/documents', fin), fin.slice(0, 300));
    });
  }
}

// ================= r14-7 =================
/** The own act already landed; completion and drawer reopened INSIDE the page (no reload: the server's answer lives in memory
 * for 5 min) at once, after 1 min and after 6 min, the list slowed 12 s and not. Never «ждёт отправки» for a landed act. */
async function r147(p: Page) {
  const status = process.env.P14_STATUS === 'signed' ? 'signed' : 'printed';
  await part(p, `r147:${status}`, async () => {
    const oid = await makeOrder(p, status === 'signed' ? 3 : 1); await contractSigned(p, oid);
    await pressAct(p, await toActButton(p, oid));
    let d = await waitDoc(p, oid, 'annex', 'printed');
    if (status === 'signed') { await go(p, `/orders/${oid}/documents/annex`, 4000); await pickFile(p, 30000); d = await waitDoc(p, oid, 'annex', 'signed'); }
    if (!d.some((x) => x.status === status)) throw new Error(`annex not ${status}: ${brief(d)}`);
    await p.waitForTimeout(1500);
    const landed = Date.now();
    const listUrl = new RegExp(`/api/v1/order/${oid}/documents(\\?.*)?$`);
    let answeredAt: number[] = [];
    p.on('response', (r) => { if (listUrl.test(r.url()) && r.request().method() === 'GET') answeredAt.push(Date.now()); });
    for (const [when, delay] of ([['at once', 0], ['after 1 min', 60_000], ['after 6 min', 360_000]] as [string, number][]).slice(0, ONE ? 1 : 3)) {
      const wait = landed + delay - Date.now(); if (wait > 0) await p.waitForTimeout(wait);
      for (const slow of ONE ? [true] : [true, false]) {
        for (const screen of ONE ? ['completion'] : ['completion', 'drawer']) {
          F.slowList = 0; await go(p, `/orders/${oid}`, 2000);
          F.slowList = slow ? 12000 : 0;
          answeredAt = [];
          const from = seen.length; const t0 = Date.now(); const age = Math.round((t0 - landed) / 1000);
          await push(p, screen === 'completion' ? `/orders/${oid}/inspection/complete` : `/orders/${oid}/documents`);
          const looks: { at: number; unread: boolean; t: string }[] = [];
          const name = `${status}-${when.replace(/\W+/g, '')}-${slow ? 'slow' : 'plain'}-${screen}`;
          for (const [ms, tag] of (slow ? [[1000, 'a'], [6000, 'b'], [8000, 'c']] : [[1000, 'a'], [3000, 'c']]) as [number, string][]) {
            await p.waitForTimeout(ms); await dismiss(p);
            looks.push({ at: Date.now() - t0, unread: !answeredAt.length, t: await txt(p) }); await shot(p, `${name}-${tag}`);
          }
          const l = since(from).filter((s) => s.path.startsWith(`/orders/${oid}/`));
          const all = looks.map((x) => x.t).join(' ¦ ');
          const end = looks[looks.length - 1].t;
          const firstList = answeredAt.length ? ((answeredAt[0] - t0) / 1000).toFixed(1) : 'none';
          const show = looks.map((x) => `${(x.at / 1000).toFixed(0)}s${x.unread ? ' (list unread)' : ''} «${x.t.replace(/^.*?(Завершение осмотра|Документы Скачать всё)/, '').slice(0, 80)}»`).join(' | ');
          const info = `order ${oid} | reopened ${age} s after landing | list answered ${firstList} s | ${story(l)} | ${show}`;
          out.timeline.push({ status, when, slow, screen, age, firstList, looks }); save();
          const n = `r14-7 act ${status}, ${screen} reopened ${when}, list ${slow ? 'slowed 12 s' : 'not slowed'}`;
          if (slow && !looks[0].unread) { chk(`${n}: the list was still unread at the first look`, 'CNC', info); }
          const ok = screen === 'completion' ? /Документы готовы!/.test(end) : /Акт осмотра \(приложение\)/.test(end);
          chk(`${n}: never «ждёт отправки», no other-device or not-composed line, ${screen === 'completion' ? 'ends «Документы готовы!»' : 'ends with the act row'}`,
            !/ждёт отправки/i.test(all) && !has(l, 'own') && !has(l, 'wait') && !/на другом устройстве|ещё не составлен|Акт не отправлен/.test(all) && !has(l, 'compose') && ok, info);
          const old = has(l, 'old') || looks.some((x) => oldActIn(screen === 'completion' ? '/inspection/complete' : '/documents', x.t));
          if (delay < 300_000) chk(`${n}: no old act beside the landed one`, !old, info);
          else { out.notes = out.notes ?? []; out.notes.push({ n, oldActOffered: old, info }); save(); console.log('NOTE old act', old, n); }
        }
      }
    }
    F.slowList = 0;
  });
}

// ================= r14-6, the act failed =================
/** The server refuses the print (or the create) of the own act with a 400: never «Документы готовы!», the failed line. */
async function failedAct(p: Page) {
  for (const [kind, i] of [['print', 1], ['create', 2]] as [string, number][]) {
    if (process.env.P14_KINDS && !process.env.P14_KINDS.split(',').includes(kind)) continue;
    await part(p, `failed:${kind}`, async () => {
      const oid = await makeOrder(p, i); await contractSigned(p, oid);
      const act = await toActButton(p, oid);
      let refused = 0;
      const url = new RegExp(`/api/v1/order-docs/${kind}$`);
      const refuse = async (route: any) => {
        if (route.request().method() !== 'POST') return route.fallback();
        refused++; await route.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"error":"act_refused"}' });
      };
      await p.context().route(url, refuse);
      const from = seen.length;
      const looks: [string, string][] = [];
      const look = async (w: string) => { const t = await txt(p); looks.push([w, t]); await shot(p, `failed-${kind}-${w}`); };
      if (kind === 'print') await pressAct(p, act);
      else {
        // a refused create keeps the person on the checklist with a toast; the completion screen is opened after it
        await act.click({ timeout: 20000 }); await p.waitForTimeout(2000);
        for (const nm of [/Всё равно завершить/, /Продолжить|Всё равно|Завершить/]) { const x = p.getByRole('button', { name: nm }).first(); if (await x.isVisible().catch(() => false)) { await x.click().catch(() => {}); break; } }
        await p.waitForTimeout(2500); await shot(p, 'failed-create-press');
        out.timeline.push({ failed: 'create', press: { path: new URL(p.url()).pathname, toast: await p.locator('[data-sonner-toast]').allInnerTexts().catch(() => []) } }); save();
        await go(p, `/orders/${oid}/inspection/complete`, 1000);
      }
      await p.getByText('Завершение осмотра').first().waitFor({ timeout: 60000 });
      await p.waitForTimeout(1000); await look('done-1s'); await p.waitForTimeout(12000); await look('done-13s');
      for (const slow of [false, true]) {
        const s = slow ? 'slow' : 'plain';
        for (const [screen, u] of [['done', `/orders/${oid}/inspection/complete`], ['drawer', `/orders/${oid}/documents`]]) {
          F.slowList = 0; await go(p, `/orders/${oid}`, 2000);
          F.slowList = slow ? 12000 : 0;
          const reads = F.listReads; await push(p, u);
          await p.waitForTimeout(2500); await look(`${screen}-${s}-2s`);
          await listAnswered(F, reads, (ms) => p.waitForTimeout(ms)); await look(`${screen}-${s}-end`);
        }
      }
      F.slowList = 0;
      const d = await liveDocs(oid, 'annex');
      const l = since(from);
      const cut = (t: string) => t.replace(/^.*?(Завершение осмотра|Документы Скачать всё)/, '').slice(0, 100);
      const info = `order ${oid} | 400s ${refused} | server ${brief(d)} | ${looks.map(([w, t]) => `${w} «${cut(t)}»`).join(' | ')}`;
      out.timeline.push({ failed: kind, looks }); save();
      const n = `r14-6 (act ${kind} refused)`;
      if (!refused || d.some((x) => x.status === 'printed')) { chk(`${n}: the fault took`, 'CNC', info); return; }
      const line = kind === 'print' ? /Акт не отправлен/ : /Акт осмотра ещё не составлен|Акт не отправлен/;
      const get = (w: string) => looks.find(([x]) => x === w)![1];
      chk(`${n} completion, list read: the failed line, never «Документы готовы!»`, ['done-13s', 'done-plain-2s', 'done-plain-end', 'done-slow-end'].every((w) => line.test(get(w)) && !/Документы готовы/.test(get(w))), info);
      chk(`${n} completion reopened, list slowed 12 s, while unread: never «Документы готовы!», no old act`, !/Документы готовы/.test(get('done-slow-2s')) && !/Акт осмотра \(с подписью\)/.test(get('done-slow-2s')), `order ${oid} | «${cut(get('done-slow-2s'))}»`);
      // build 7 (r14-11): over the unread list the finish screen already says the act was not sent
      chk(`${n} completion reopened, list slowed 12 s, while unread: says «Акт не отправлен. Повторите отправку в настройках синхронизации.»`, /Акт не отправлен\. Повторите отправку в настройках синхронизации\./.test(get('done-slow-2s')) && !/Документы готовы/.test(get('done-slow-2s')), `order ${oid} | «${cut(get('done-slow-2s'))}»`);
      chk(`${n} files drawer, list read: the failed line, no old act`, ['drawer-plain-end', 'drawer-slow-end'].every((w) => line.test(get(w)) && !oldActIn('/documents', get(w))), info);
      chk(`${n} files drawer, list slowed 12 s, while unread: no old act`, !oldActIn('/documents', get('drawer-slow-2s')), `order ${oid} | «${cut(get('drawer-slow-2s'))}» | ${story(l)}`);
      await p.context().unroute(url, refuse);
    });
  }
}


// ================= r14-10: a landed paper never reads «Ждёт отправки» =================
/** One look at a screen under a list fault (slowed 12 s / failing 500), in-page or fresh load; the paper of the order is landed. */
async function sweep(p: Page, oid: string, label: string, screens: [string, string][]) {
  const conds: [string, () => void, number[]][] = [['list slowed 12 s', () => { F.slowList = 12000; }, [1500, 6000, 14000]], ['list failing', () => { F.failList = 1; }, [1500, 5000]]];
  for (const [cname, arm, times] of conds) {
    for (const mode of ['in-page', 'fresh']) {
      for (const [sname, path] of screens) {
        healAll();
        if (mode === 'in-page') await go(p, '/orders/' + oid, 1500);
        arm(); const from = seen.length;
        if (mode === 'in-page') await push(p, path); else await p.goto(path, { waitUntil: 'domcontentloaded' });
        const looks: string[] = []; let at = 0;
        for (const ms of times) { await p.waitForTimeout(ms - at); at = ms; await dismiss(p); looks.push(await txt(p)); }
        await shot(p, `${label}-${cname.replace(/\W+/g, '')}-${mode}-${sname.replace(/\W+/g, '')}`);
        const l = since(from).filter((s) => s.path.startsWith(`/orders/${oid}`));
        const all = looks.join(' ¦ ');
        chk(`r14-10 ${label}, ${sname}, ${cname}, ${mode}: never «Ждёт отправки», never «Акт осмотра ждёт отправки»`, !/ждёт отправки/i.test(all) && !has(l, 'wait') && !has(l, 'own') && !/на другом устройстве/.test(all), `order ${oid} | ${story(l)} | ${looks.map((t) => '«' + t.replace(/^.*?(Завершение осмотра|Документы Скачать всё)/, '').slice(0, 90) + '»').join(' | ')}`);
        healAll();
      }
    }
  }
}
async function r1410(p: Page) {
  await part(p, 'r1410:contract printed', async () => {
    const oid = await makeOrder(p, 1); await go(p, '/orders/' + oid, 2500);
    const pr = await fillContract(p); await pressPrint(p, pr);
    const d = await waitDoc(p, oid, 'contract', 'printed'); if (!d.some((x) => x.status === 'printed')) throw new Error('contract not printed: ' + brief(d));
    await p.waitForTimeout(4000);
    await sweep(p, oid, 'contract printed', [['order card', '/orders/' + oid], ['files drawer', `/orders/${oid}/documents`], ['contract step', `/orders/${oid}/documents/contract`]]);
  });
  if (!ONE) await part(p, 'r1410:act+handover', async () => {
    const oid = await makeOrder(p, 2); await contractSigned(p, oid);
    await pressAct(p, await toActButton(p, oid));
    let a = await waitDoc(p, oid, 'annex', 'printed'); if (!a.some((x) => x.status === 'printed')) throw new Error('annex not printed: ' + brief(a));
    const hPath = `/orders/${oid}/documents/handover`;
    await go(p, hPath, 5000); await toPreview(p, 'handover');
    await p.getByRole('button', { name: 'Составить акт' }).click(); await ready(p).click({ timeout: 40000 });
    const h = await waitDoc(p, oid, 'handover', 'printed'); if (!h.some((x) => x.status === 'printed')) throw new Error('handover not printed: ' + brief(h));
    await p.waitForTimeout(6000);
    const screens: [string, string][] = [['order card', '/orders/' + oid], ['files drawer', `/orders/${oid}/documents`], ['contract step', `/orders/${oid}/documents/contract`], ['act step', `/orders/${oid}/documents/annex`], ['handover step', hPath], ['finish screen', `/orders/${oid}/inspection/complete`]];
    await sweep(p, oid, 'contract signed, act and handover printed', screens);
    await go(p, `/orders/${oid}/documents/annex`, 4000); await pickFile(p, 30000); a = await waitDoc(p, oid, 'annex', 'signed');
    await go(p, hPath, 4000); await pickFile(p, 30000); const hs = await waitDoc(p, oid, 'handover', 'signed');
    if (!a.some((x) => x.status === 'signed') || !hs.some((x) => x.status === 'signed')) throw new Error(`not signed: ${brief(a)} ${brief(hs)}`);
    await p.waitForTimeout(6000);
    await sweep(p, oid, 'contract, act and handover signed', screens);
  });
}

// ================= nothing queued / already signed still say ready =================
async function readyStill(p: Page) {
  const reopen = async (oid: string, name: string, slow: boolean) => {
    // a fresh page load, so the list is really unread when it is slowed
    F.slowList = slow ? 12000 : 0; const reads = F.listReads;
    await p.goto(`/orders/${oid}/inspection/complete`); await p.getByText('Завершение осмотра').first().waitFor({ timeout: 45000 }); await p.waitForTimeout(1500); await dismiss(p);
    const t1 = await txt(p); await shot(p, `${name}-${slow ? 'slow' : 'plain'}-2s`);
    await listAnswered(F, reads, (ms) => p.waitForTimeout(ms), 3000); const t2 = await txt(p); await shot(p, `${name}-${slow ? 'slow' : 'plain'}-15s`);
    chk(`${name}${slow ? ', list slowed 12 s' : ''}: completion says «Документы готовы!», no waiting line`, /Документы готовы/.test(t1) && /Документы готовы/.test(t2) && !/ждёт отправки|на другом устройстве/.test(t1 + t2), `order ${oid} | 2 s «${t1.slice(0, 200)}» | 15 s «${t2.slice(0, 160)}»`);
    F.slowList = 0;
  };
  await part(p, 'signed:act already signed', async () => {
    const oid = await makeOrder(p, 1); await contractSigned(p, oid);
    await pressAct(p, await toActButton(p, oid));
    await waitDoc(p, oid, 'annex', 'printed');
    await go(p, `/orders/${oid}/documents/annex`, 4000); await pickFile(p, 30000);
    const s = await waitDoc(p, oid, 'annex', 'signed'); await p.waitForTimeout(5000);
    if (!s.some((x) => x.status === 'signed')) throw new Error('annex not signed: ' + brief(s));
    await reopen(oid, 'order whose act is signed', false);
    await reopen(oid, 'order whose act is signed', true);
  });
  // nothing queued, the act printed and not signed. An order with no contract required is not this case: it reads «Документы
  // для этого заказа не нужны» instead of the ready title (front piece 17), in every build.
  await part(p, 'none:nothing queued', async () => {
    const oid = await makeOrder(p, 2); await contractSigned(p, oid);
    await pressAct(p, await toActButton(p, oid));
    const d = await waitDoc(p, oid, 'annex', 'printed'); await p.waitForTimeout(8000);
    if (!d.some((x) => x.status === 'printed')) throw new Error('annex not printed: ' + brief(d));
    await reopen(oid, 'order with nothing queued (act printed, not signed)', false);
    await reopen(oid, 'order with nothing queued (act printed, not signed)', true);
  });
}

test('p14b7 ' + WHAT + ' ' + ENG, { tag: ['@screens-orders', '@app-order-documents'] }, async () => {
  test.setTimeout(2_400_000);
  await auth();
  const { c, p } = await open();
  await faults(c);
  await signIn(p);
  out.build = await p.evaluate(async () => { try { return (await (await fetch('/version.json', { cache: 'no-store' })).json())?.build?.sha ?? null; } catch { return null; } });
  chk('the page runs the build under test', out.build === process.env.P14_SHA, `page sha ${out.build}`);
  if (WHAT === 'r146') await r146(p);
  if (WHAT === 'stale') await stale(p);
  if (WHAT === 'ready') await readyStill(p);
  if (WHAT === 'r147') await r147(p);
  if (WHAT === 'failed') await failedAct(p);
  if (WHAT === 'r1410') await r1410(p);
  // every documents case whole on ONE order (slow network and slowed list), and the refusal on a cancelled order
  if (WHAT === 'docs') { const only = (process.env.P14_WALKS || '2,4').split(','); if (only.includes('2')) await docsOrder(p, 2); if (only.includes('4')) await docsRefusal(p, 4); }
  out.endedAt = new Date().toISOString(); save();
  await c.close();
});
