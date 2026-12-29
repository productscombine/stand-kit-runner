// r14-doc-state-table, browser half: the red and doubtful cells of docStateTable.test.tsx in a real browser. Helpers are cut from
// pass-1-4-web-b5/passDocs.ts (branch feat/dev-pass-1-4-b5-web). Run: see RUN.md. Faults are made by the test.
import { onPageError } from '../airOff';
import { chromium, type Page, type BrowserContext } from '@playwright/test';
import { test } from '../shard';
import { account, PAIR_OWNER } from '../accounts';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { loginViaUi } from './loginViaUi';
import { outDir } from '../../standPass';
import { standHosts } from '../../../../scripts/lib/stagingVmDeploy.mjs';
import { pickService } from '../../pickService';

const HOSTS = standHosts(process.env);
const envFile = () => process.env.STAND_PASS_ENV as string;
const DIR = outDir().replace(/\\/g, '/');
const CRED: any = account(PAIR_OWNER);
const ENG = 'chrome';
const W = `${HOSTS.api}/api/v1`;
const out: any = { startedAt: new Date().toISOString(), looks: [], orders: [], errors: [] };
const save = () => { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(`${DIR}/browser-${(process.env.R14_PARTS || "all").replace(/,/g, "")}.json`, JSON.stringify(out, null, 1)); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const txt = async (p: Page) => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const dismiss = async (p: Page) => { for (const n of ['Позже', 'Понятно', 'Не сейчас']) { const b = p.getByRole('button', { name: n, exact: true }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); } };
const push = (p: Page, u: string) => p.evaluate((x) => { window.history.pushState({}, '', x); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, u);
const go = async (p: Page, u: string, ms = 2500) => { await push(p, u); await p.waitForTimeout(ms); await dismiss(p); };
const shot = (p: Page, n: string) => p.screenshot({ path: `${DIR}/w-${n}.png` }).catch(() => {});
const J = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD7LooooA//2Q==', 'base64');
const env = () => Object.fromEntries(fs.readFileSync(envFile(), 'utf8').split(/\r?\n/).filter((l) => /^STAGING_SUPABASE_(URL|ANON_KEY)=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));

let H: Record<string, string> = {};
async function auth() {
  const e: any = env();
  const tj: any = await (await fetch(`${e.STAGING_SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: e.STAGING_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: CRED.email, password: CRED.password }) })).json();
  H = { Authorization: 'Bearer ' + tj.access_token, 'X-Studio-Id': CRED.studioId, 'Content-Type': 'application/json' };
}
const allDocs = async (oid: string): Promise<any[]> => { const b: any = await (await fetch(`${W}/order/${oid}/documents`, { headers: H })).json().catch(() => ({})); return (b.documents ?? b.docs ?? []); };
const liveDocs = async (oid: string, type: string) => (await allDocs(oid)).filter((d: any) => d.type === type && d.status !== 'void');
async function waitDoc(p: Page, oid: string, type: string, status: string, secs = 150) {
  let d: any[] = [];
  for (let t = 0; t < secs; t += 3) { d = await liveDocs(oid, type); if (d.some((x) => x.status === status)) break; await p.waitForTimeout(3000); }
  return d;
}
const brief = (d: any[]) => JSON.stringify(d.map((x) => `${x.type}:${x.status}:${x.number}`));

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
  await pickFile(p, 90_000); // the button comes with the printed paper: a slow stand prints for up to a minute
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
  // the checklist may draw after the first paint: wait for the field, then keep what it holds after the blur
  const m = p.getByPlaceholder('Например 59703'); if (await m.waitFor({ timeout: 20_000 }).then(() => true, () => false)) { await m.fill('45120'); await m.blur(); }
  await p.waitForTimeout(1500);
  if (await m.count()) (out.mileage ??= []).push({ oid, value: await m.inputValue() });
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
const toPreviewHandover = async (p: Page) => { await toPreview(p, 'handover'); };

// ---- faults ----
// lost = the server applies the print, the device never hears it (the answer is cut to a 503): round 2, cell R1.
const F = { list: '' as '' | 'slow' | 'fail', print: 0, create: 0, lost: false };
const CORS = { 'access-control-allow-origin': '*' };
async function faults(c: BrowserContext) {
  await c.route(/\/api\/v1\/order\/[^/?]+\/documents(\?.*)?$/, async (route) => {
    if (route.request().method() === 'GET' && F.list === 'fail') { await route.fulfill({ status: 503, headers: CORS, contentType: 'application/json', body: '{"error":"unavailable"}' }); return; }
    if (route.request().method() === 'GET' && F.list === 'slow') await sleep(12_000);
    await route.continue().catch(() => {});
  });
  for (const what of ['create', 'print'] as const) {
    await c.route(new RegExp(`/api/v1/order-docs/${what}$`), async (route) => {
      if (what === 'print' && F.lost && route.request().method() === 'POST') {
        await route.fetch().catch(() => null);
        await route.fulfill({ status: 503, headers: CORS, contentType: 'application/json', body: '{"error":"unavailable"}' }); return;
      }
      const status = route.request().method() === 'POST' ? F[what] : 0;
      if (status) { await route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify({ error: status >= 500 ? 'internal_error' : 'bad_request' }) }); return; }
      await route.continue().catch(() => {});
    });
  }
}

// ---- one look at one screen ----
async function look(p: Page, id: string, oid: string, url: string, how: 'first' | 'again' | 'restart', ms: number) {
  const full = `/orders/${oid}${url}`;
  if (how === 'restart') { await p.goto(full); await p.waitForTimeout(ms); await dismiss(p); }
  else if (how === 'again') { await push(p, '/clients'); await p.waitForTimeout(600); await go(p, full, ms); }
  const t = (await txt(p)).slice(0, 700);
  const buttons = await p.locator('button:visible').evaluateAll((l) => l.map((b) => ((b as HTMLElement).innerText || b.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim() + ((b as HTMLButtonElement).disabled ? ' (off)' : '')).filter((x) => x && x !== ' (off)')).catch(() => []);
  const server = brief((await allDocs(oid).catch(() => [])).filter((d: any) => d.status !== 'void'));
  await shot(p, id);
  out.looks.push({ id, oid, url, how, ms, list: F.list || 'read', server, text: t, buttons }); save();
  console.log('LOOK', id, F.list || 'read', how, server, '|', t.slice(0, 200), '||', buttons.join(' / ').slice(0, 200));
}

const PARTS = (process.env.R14_PARTS || 'A,B,C,D').split(',');
const part = async (p: Page, name: string, fn: () => Promise<void>) => {
  if (!PARTS.includes(name)) return;
  try { await fn(); } catch (e: any) {
    await shot(p, `${name}-error`);
    out.errors.push({ name, error: String(e?.message ?? e).split('\n').slice(0, 3).join(' '), url: p.url(), text: (await txt(p)).slice(0, 400) }); save();
    console.log('ERR', name, String(e?.message ?? e).split('\n')[0]);
  } finally { F.list = ''; F.print = 0; F.create = 0; F.lost = false; }
};

/** «Сформировать акт» with its late dialog. A refused act leaves the checklist (its toast is the message): the completion screen is then opened by address. */
async function finish(p: Page, oid: string, arm: () => void = () => {}) {
  const b = await toActButton(p, oid); arm(); await b.click({ timeout: 20_000 });
  const done = p.getByText('Завершение осмотра').first();
  const seenToasts: string[] = []; const said: string[] = [];
  for (let i = 0; i < 20 && !(await done.isVisible().catch(() => false)); i++) {
    for (const t of await p.locator('[data-sonner-toast], [role="alertdialog"], [role="dialog"]').allInnerTexts().catch(() => [] as string[])) if (!seenToasts.includes(t)) seenToasts.push(t);
    for (const t of await p.locator('[data-sonner-toast]').allInnerTexts().catch(() => [] as string[])) if (t.trim() && !said.includes(t)) said.push(t);
    const x = p.getByRole('button', { name: /Всё равно|Продолжить|Завершить без фото/ }).first();
    if (await x.isVisible().catch(() => false)) await x.click().catch(() => {});
    await p.waitForTimeout(1500);
  }
  // a refusal said aloud is the app's right answer to the fault this walk makes; only a silent stop is an error
  if (!(await done.isVisible().catch(() => false))) { (said.length ? (out.refused ??= []) : out.errors).push({ name: 'finish', ...(said.length ? { said } : { error: 'no completion screen by itself, and no word why' }), oid, toasts: seenToasts.slice(), text: (await txt(p)).slice(0, 300) }); await shot(p, 'finish-stuck'); await go(p, `/orders/${oid}/inspection/complete`, 3000); }
  await p.waitForTimeout(3000);
}

test('r14 doc state walk', { tag: ['@screens-orders', '@app-order-documents'] }, async () => {
  test.setTimeout(1_800_000);
  await auth();
  const c = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'r14doc-')), { baseURL: process.env.PLAYWRIGHT_BASE_URL, locale: 'ru-RU', timezoneId: 'Europe/Moscow', serviceWorkers: 'block', viewport: { width: 375, height: 812 }, permissions: ['camera'], args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const p = c.pages()[0] ?? await c.newPage(); p.setDefaultTimeout(30_000); p.setDefaultNavigationTimeout(60_000);
  await p.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch {} });
  onPageError(p, (e) => { out.errors.push({ name: 'pageerror', error: String(e).slice(0, 200) }); save(); });
  await faults(c);
  await loginViaUi(p, CRED.email, CRED.password); await p.waitForTimeout(8000); await dismiss(p);

  // A: contract signed, the annex print cannot go (500): the own act waits.
  await part(p, 'A', async () => {
    const oid = await makeOrder(p, 1); await contractSigned(p, oid);
    const b = await toActButton(p, oid); F.print = 500; await pressAct(p, b);
    await p.getByText('Завершение осмотра').first().waitFor({ timeout: 60_000 }); await p.waitForTimeout(3000);
    await look(p, 'A01-completion-first', oid, '/inspection/complete', 'first', 0);
    F.list = 'slow';
    await look(p, 'A02-completion-again-slow', oid, '/inspection/complete', 'again', 2500);
    await look(p, 'A03-completion-restart-slow-3s', oid, '/inspection/complete', 'restart', 3500);
    await p.waitForTimeout(12_000); await look(p, 'A04-completion-restart-slow-15s', oid, '/inspection/complete', 'first', 0);
    await look(p, 'A05-drawer-restart-slow', oid, '/documents', 'restart', 3500);
    await look(p, 'A06-order-restart-slow', oid, '', 'restart', 4000);
    F.list = 'fail';
    await look(p, 'A07-completion-restart-fail', oid, '/inspection/complete', 'restart', 5000);
    await look(p, 'A08-drawer-restart-fail', oid, '/documents', 'restart', 5000);
    await look(p, 'A09-order-restart-fail', oid, '', 'restart', 5000);
    await look(p, 'A10-annexstep-restart-fail', oid, '/documents/annex', 'restart', 5000);
    F.list = '';
    await look(p, 'A11-completion-restart-read', oid, '/inspection/complete', 'restart', 6000);
    await look(p, 'A12-drawer-restart-read', oid, '/documents', 'restart', 6000);
    await look(p, 'A13-annexstep-restart-read', oid, '/documents/annex', 'restart', 6000);
    F.print = 0;
    await p.reload(); await waitDoc(p, oid, 'annex', 'printed', 240); await p.waitForTimeout(8000);
    await look(p, 'A14-completion-empty-printed-read', oid, '/inspection/complete', 'restart', 6000);
    F.list = 'fail';
    await look(p, 'A15-completion-empty-printed-fail', oid, '/inspection/complete', 'restart', 5000);
    await look(p, 'A16-order-empty-printed-fail', oid, '', 'restart', 5000);
    F.list = '';
    // the handover act of the same order, its print cannot go
    await go(p, `/orders/${oid}/documents/handover`, 6000); await toPreviewHandover(p);
    F.print = 500;
    await p.getByRole('button', { name: 'Составить акт' }).click();
    await p.getByRole('button', { name: 'Готово', exact: true }).first().click({ timeout: 40_000 }); await p.waitForTimeout(3000);
    await look(p, 'H01-handoverstep-first', oid, '/documents/handover', 'first', 0);
    await look(p, 'H02-drawer-read', oid, '/documents', 'again', 4000);
    await look(p, 'H03-handoverstep-restart-read', oid, '/documents/handover', 'restart', 6000);
    F.list = 'fail';
    await look(p, 'H04-handoverstep-restart-fail', oid, '/documents/handover', 'restart', 5000);
    await look(p, 'H05-drawer-restart-fail', oid, '/documents', 'restart', 5000);
  });
  // B: the contract print cannot go (500), then is refused (400).
  await part(p, 'B', async () => {
    const oid = await makeOrder(p, 2); await go(p, `/orders/${oid}`, 2500);
    const pr = await fillContract(p); F.print = 500; await pressPrint(p, pr);
    await pickFile(p, 90_000); await p.waitForTimeout(2500);
    await look(p, 'B00-order-contract-photo-queued', oid, '', 'again', 4000);
    await look(p, 'B01-contractstep-first', oid, '/documents/contract', 'again', 4000);
    await look(p, 'B02-drawer-read', oid, '/documents', 'again', 4000);
    await finish(p, oid);
    await look(p, 'B03-completion-contract-waiting', oid, '/inspection/complete', 'first', 0);
    await look(p, 'B04-completion-contract-restart', oid, '/inspection/complete', 'restart', 6000);
    F.print = 400; await p.reload(); await p.waitForTimeout(12_000);
    await look(p, 'B05-completion-contract-refused', oid, '/inspection/complete', 'restart', 6000);
    await look(p, 'B06-contractstep-refused', oid, '/documents/contract', 'restart', 6000);
    await look(p, 'B07-drawer-refused', oid, '/documents', 'restart', 6000);
  });
  // C: the annex draft is made, its print is refused for good.
  await part(p, 'C', async () => {
    const oid = await makeOrder(p, 3); await contractSigned(p, oid);
    const b = await toActButton(p, oid); F.print = 400; await pressAct(p, b);
    await p.getByText('Завершение осмотра').first().waitFor({ timeout: 60_000 }); await p.waitForTimeout(8000);
    await look(p, 'C01-completion-refused-first', oid, '/inspection/complete', 'first', 0);
    await look(p, 'C02-completion-refused-restart', oid, '/inspection/complete', 'restart', 6000);
    await look(p, 'C03-drawer-refused', oid, '/documents', 'restart', 6000);
    await look(p, 'C04-order-refused', oid, '', 'restart', 6000);
    await look(p, 'C05-annexstep-refused', oid, '/documents/annex', 'restart', 6000);
  });
  // D: the server refuses the annex draft itself: no act anywhere.
  await part(p, 'D', async () => {
    const oid = await makeOrder(p, 4); await contractSigned(p, oid);
    await finish(p, oid, () => { F.create = 400; F.print = 400; });
    await look(p, 'D01-completion-noact-first', oid, '/inspection/complete', 'first', 0);
    await look(p, 'D02-completion-noact-restart', oid, '/inspection/complete', 'restart', 6000);
    await look(p, 'D03-drawer-noact', oid, '/documents', 'restart', 6000);
  });
  // G (round 2): the annex print reaches the server, its answer is lost: the list read says printed, the queue still holds it.
  await part(p, 'G', async () => {
    const oid = await makeOrder(p, 5); await contractSigned(p, oid);
    const b = await toActButton(p, oid); F.lost = true; await pressAct(p, b);
    await p.getByText('Завершение осмотра').first().waitFor({ timeout: 60_000 }); await waitDoc(p, oid, 'annex', 'printed', 240);
    await p.waitForTimeout(4000);
    await look(p, 'G01-completion-lost-first', oid, '/inspection/complete', 'again', 6000);
    await look(p, 'G02-drawer-lost-read', oid, '/documents', 'again', 6000);
    await look(p, 'G03-annexstep-lost-read', oid, '/documents/annex', 'again', 6000);
    await look(p, 'G04-annexstep-lost-restart', oid, '/documents/annex', 'restart', 6000);
    // the handover waits for the inspection act that is still in the queue: looked at, then the answer is let through and the act goes
    await look(p, 'G04b-handover-while-annex-waits', oid, '/documents/handover', 'again', 6000);
    F.lost = false; await p.reload();
    for (let k = 0; k < 40; k++) { await go(p, `/orders/${oid}/documents/annex`, 3000); if (!/Ждёт отправки/.test(await txt(p))) break; }
    await go(p, `/orders/${oid}/documents/handover`, 6000); await toPreviewHandover(p); F.lost = true;
    await p.getByRole('button', { name: 'Составить акт' }).click();
    await p.getByRole('button', { name: 'Готово', exact: true }).first().click({ timeout: 40_000 }); await waitDoc(p, oid, 'handover', 'printed', 240);
    await look(p, 'G05-handoverstep-lost-read', oid, '/documents/handover', 'again', 6000);
    await look(p, 'G06-drawer-handover-lost-restart', oid, '/documents', 'restart', 6000);
  });
  out.endedAt = new Date().toISOString(); save();
  await c.close();
});

// E: the annex draft of ANOTHER device: the order of part D (signed contract, no act), the draft made by the API, looked at
// from a fresh profile. Run after D: R14_PARTS=E.
test('r14 doc state walk: other device draft', { tag: ['@screens-orders', '@app-order-documents'] }, async () => {
  if (!(process.env.R14_PARTS || '').split(',').includes('E')) return;
  test.setTimeout(600_000);
  await auth();
  const prior = JSON.parse(fs.readFileSync(`${DIR}/browser-BD.json`, 'utf8'));
  const oid = prior.looks.find((l: any) => l.id.startsWith('D'))?.oid as string;
  const made = await fetch(`${W}/order-docs/create`, { method: 'POST', headers: H, body: JSON.stringify({ orderId: oid, type: 'annex', opId: `r14e${Date.now()}` }) });
  out.otherDevice = { oid, status: made.status, server: brief(await allDocs(oid)) };
  const c = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'r14docE-')), { baseURL: process.env.PLAYWRIGHT_BASE_URL, locale: 'ru-RU', timezoneId: 'Europe/Moscow', serviceWorkers: 'block', viewport: { width: 375, height: 812 } });
  const p = c.pages()[0] ?? await c.newPage(); p.setDefaultTimeout(30_000); p.setDefaultNavigationTimeout(60_000);
  await p.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch {} });
  await faults(c);
  await loginViaUi(p, CRED.email, CRED.password); await p.waitForTimeout(8000); await dismiss(p);
  await look(p, 'E01-completion-foreign-read', oid, '/inspection/complete', 'restart', 6000);
  await look(p, 'E02-drawer-foreign-read', oid, '/documents', 'restart', 6000);
  await look(p, 'E03-order-foreign-read', oid, '', 'restart', 6000);
  await look(p, 'E04-annexstep-foreign-read', oid, '/documents/annex', 'restart', 6000);
  F.list = 'fail';
  await look(p, 'E05-completion-foreign-fail', oid, '/inspection/complete', 'restart', 5000);
  await look(p, 'E06-drawer-foreign-fail', oid, '/documents', 'restart', 5000);
  F.list = '';
  out.endedAt = new Date().toISOString(); save();
  await c.close();
});
