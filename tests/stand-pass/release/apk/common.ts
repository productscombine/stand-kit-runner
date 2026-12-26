// release/apk: what the walks of a release APK share (the one kit that only grows; from the build 7 specs, the build 5 kit plus a print answering 400, so a failed act can be made). Accounts and evidence through ../standPass (STAND_PASS_SECRETS =
// the «android» pair folder, STAND_PASS_OUT), hosts through standHosts, the anon key from .env.local (STAND_PASS_ENV).
// Faults are made by the test inside the WebView (held upload PUT, slowed list read, 5xx on order-docs/print). Every check
// is {name, result, seen}; summary.ts counts them.
import type { Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openWebView, signInNative, dismissNotices, adb } from './android';
import { outDir } from '../../standPass';
import { account } from '../accounts';
import { standHosts } from '../../../../scripts/lib/stagingVmDeploy.mjs';
import { pickService } from '../../pickService';
import { actLine } from '../inspectionEnd';

export const HOSTS = standHosts(process.env);
export const W = `${HOSTS.api}/api/v1`;
export const DIR = outDir();
export const cred = (): any => account(); // P14_ACCOUNT or the pair owner, by name (../accounts.ts)
export const BAD = /document_exists|код:|Напишите в поддержку|undefined|NaN|Не удалось|Фото не принято|Новое фото не принято|Что-то пошло не так/;
export const out: any = { startedAt: new Date().toISOString(), checks: [], orders: [], notes: [], http: [], pageErrors: [] };
let file = 'run';
export const setRun = (name: string) => { file = name; out.what = name; };
export const save = () => fs.writeFileSync(path.join(DIR, `apk-${file}.json`), JSON.stringify(out, null, 1));
export const chk = (name: string, ok: boolean | 'CNC', seen: string) => { out.checks.push({ name, result: ok === 'CNC' ? 'COULD-NOT-CHECK' : ok ? 'PASS' : 'FAIL', seen: String(seen).slice(0, 1400) }); save(); console.log('CHK', ok === 'CNC' ? 'CNC' : ok ? 'PASS' : 'FAIL', name, '|', String(seen).slice(0, 260)); };
export const note = (s: string) => { out.notes.push(s); save(); console.log('NOTE', s.slice(0, 300)); };
export const txt = async (p: Page) => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const push = (p: Page, u: string) => p.evaluate((x) => { window.history.pushState({}, '', x); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, u);
export const go = async (p: Page, u: string, ms = 2500) => { await push(p, u); await p.waitForTimeout(ms); await dismissNotices(p); };
export const shot = (p: Page, n: string) => p.screenshot({ path: path.join(DIR, `w-apk-${file}-${n}.png`) }).catch(() => {});
import { J } from '../samplePhoto';
export { J };

// ---- server reads (node side, never held by the faults of the page) ----
export const envOfStand = (): Record<string, string> => envFile();
const envFile = (): Record<string, string> => Object.fromEntries(fs.readFileSync(process.env.STAND_PASS_ENV || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../.env.local'), 'utf8').split(/\r?\n/).filter((l) => /^STAGING_SUPABASE_(URL|ANON_KEY)=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
export const api = { H: {} as Record<string, string>, userId: '' };
export async function auth() {
  const e = envFile(); const c = cred();
  const tj: any = await (await fetch(`${e.STAGING_SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: e.STAGING_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: c.email, password: c.password }) })).json();
  api.H = { Authorization: 'Bearer ' + tj.access_token, 'X-Studio-Id': c.studioId, 'Content-Type': 'application/json' }; api.userId = tj.user.id;
}
export const allDocs = async (oid: string): Promise<any[]> => { const b: any = await (await fetch(`${W}/order/${oid}/documents`, { headers: api.H })).json().catch(() => ({})); return (b.documents ?? b.docs ?? []); };
export const liveDocs = async (oid: string, type: string) => (await allDocs(oid)).filter((d: any) => d.type === type && d.status !== 'void');
export async function waitDoc(p: Page, oid: string, type: string, status: string, secs = 150) {
  let d: any[] = [];
  for (let t = 0; t < secs; t += 3) { d = await liveDocs(oid, type); if (d.some((x) => x.status === status)) break; await p.waitForTimeout(3000); }
  if (!d.some((x) => x.status === status)) unmet.set(d, ` after ${secs} s, uploads asked ${F.puts}, the app said [${said.slice(-5).join('; ') || 'nothing'}]`);
  return d;
}
/** What the app itself said of its papers (its document journal), and a wait that ended with no paper: told beside the paper it waited for. */
const said: string[] = []; const unmet = new WeakMap<any[], string>();
export const brief = (d: any[]) => JSON.stringify(d.map((x) => `${x.type}:${x.status}:${x.number}`)) + (unmet.get(d) ?? '');

// ---- faults made by the test ----
export const F = { failList: false, slowList: 0, refusePrint: false, refuseCreate: false, failPrint: 0, failedPrints: 0, slowPrint: 0, slowPut: 0, held: null as Promise<void> | null, heldPuts: 0, listReads: 0, listDone: 0, puts: 0 };
let releaseFn = () => {};
export const release = () => releaseFn();
export const holdPut = () => { F.heldPuts = 0; F.held = new Promise<void>((res) => { releaseFn = () => { F.held = null; res(); }; }); };
export const healAll = () => { F.slowList = 0; F.refusePrint = false; F.refuseCreate = false; F.failPrint = 0; F.slowPrint = 0; F.slowPut = 0; releaseFn(); F.failList = false; };
export async function faults(p: Page) {
  await p.route(/\/api\/v1\/order\/[^/?]+\/documents(\?.*)?$/, async (route) => { if (route.request().method() === 'GET') { F.listReads++; if (F.slowList) await sleep(F.slowList); if (F.failList) { await route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"error":"internal_error"}' }); F.listDone++; return; } await route.continue().catch(() => {}); F.listDone++; return; } await route.continue().catch(() => {}); });
  await p.route(/\/api\/v1\/order-docs\/create$/, async (route) => {
    if (route.request().method() === 'POST' && F.refuseCreate) { F.failedPrints++; await route.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"error":"bad_body"}' }); return; }
    await route.continue().catch(() => {});
  });
  await p.route(/\/api\/v1\/order-docs\/print$/, async (route) => {
    if (route.request().method() === 'POST' && F.refusePrint) { F.failedPrints++; await route.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"error":"bad_body"}' }); return; }
    if (route.request().method() === 'POST' && F.failPrint > 0) { F.failPrint--; F.failedPrints++; await route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"error":"internal_error"}' }); return; }
    if (route.request().method() === 'POST' && F.slowPrint) await sleep(F.slowPrint);
    await route.continue().catch(() => {});
  });
  await p.route((u) => /storage\.yandexcloud\.net|r2\.cloudflarestorage\.com/i.test(u.hostname), async (route) => {
    if (route.request().method() === 'PUT') { F.puts++; if (F.held) { F.heldPuts++; await F.held; } if (F.slowPut) await sleep(F.slowPut); }
    await route.continue().catch(() => {});
  });
}

// ---- the screen's own story, sampled in the page every 100 ms ----
type Seen = { at: number; path: string; flags: string[]; says?: string };
export const seen: Seen[] = [];
const T0 = Date.now();
/** the clock of `seen[].at`, for server reads taken beside the screen */
export const now = () => Date.now() - T0;
export const since = (i: number) => seen.slice(i);
export const has = (l: Seen[], f: string) => l.some((s) => s.flags.includes(f));
export const story = (l: Seen[]) => l.map((s) => `${(s.at / 1000).toFixed(1)} ${s.path.replace(/^\/orders\/[^/]+/, '') || '/'} [${s.flags.join(',')}]`).join(' > ').slice(0, 330);
async function watch(p: Page) {
  p.on('console', (m) => { const t = m.text(); if (!t.startsWith('SCREEN ')) return; const g = t.slice(7).match(/^(.*?) \[(.*?)\](?: ~ (.*))?$/); if (g) seen.push({ at: Date.now() - T0, path: g[1], flags: g[2] ? g[2].split(',') : [], says: g[3] }); });
  await p.evaluate(() => {
    const w = window as any; if (w.__b7watch) clearInterval(w.__b7watch);
    let last = '';
    w.__b7watch = setInterval(() => {
      const t = (document.body?.innerText || '').replace(/\s+/g, ' ');
      const f = ([['compose', /Посмотреть акт|Посмотреть соглашение/], ['wait', /Ждёт отправки/], ['ready', /Документы готовы!/], ['other', /на другом устройстве/], ['own', /Акт осмотра ждёт отправки/], ['cant', /Договор сейчас составить нельзя/], ['printed', /Напечатан/], ['done', /Оформлен|Подписан/], ['refused', /Фото не принято|Новое фото не принято/], ['load', /Загружаем документы/], ['oldact', /Акт осмотра \((с|без) подпис(ью|и)\) \(PDF\)/], ['failed', /Акт осмотра не отправ|не удалось отправить/i]] as [string, RegExp][]).filter(([, r]) => r.test(t)).map(([k]) => k).join(',');
      // where «ждёт отправки» was read: the top of the screen and the words around it (which screen really said it)
      const at = t.search(/ждёт отправки/i);
      const s = location.pathname + ' [' + f + ']' + (at >= 0 ? ' ~ top «' + t.slice(0, 60) + '» near «' + t.slice(Math.max(0, at - 90), at + 60) + '»' : '');
      if (s !== last) { last = s; console.log('SCREEN ' + s); }
    }, 50);
  });
}

/** The app's WebView, signed in as the pair owner, with listeners, the screen sampler and the fault routes. */
export async function openApp(o: { routes?: boolean } = {}) {
  await auth();
  const { p, ctx, browser } = await openWebView();
  p.setDefaultTimeout(30_000); p.setDefaultNavigationTimeout(60_000);
  p.on('pageerror', (e) => { out.pageErrors.push(String(e).slice(0, 200)); save(); });
  p.on('console', (m) => { const l = actLine(m.text()); if (l) said.push(`${Math.round(now() / 1000)} s ${l}`); });
  p.on('response', (r) => { if (r.status() >= 400) out.http.push(r.status() + ' ' + r.request().method() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 90)); });
  out.build = await p.evaluate(async () => { try { const v = await (await fetch('/version.json', { cache: 'no-store' })).json(); return { sha: v?.build?.sha ?? null, worker: v?.backend?.worker ?? null }; } catch { return null; } });
  const si = await signInNative(p, cred().email, cred().password); if (!si.ok) throw new Error('sign-in failed ' + JSON.stringify(si).slice(0, 300));
  await p.waitForTimeout(6000); await dismissNotices(p);
  if (o.routes !== false) await faults(p);
  await watch(p);
  save();
  return { p, ctx, browser };
}

/** «Печать» and the inspection finish open the system print screen over the app: a person leaves it with back. */
export async function leaveSystem(p: Page, secs = 6, over: () => boolean = () => false): Promise<string> {
  for (let i = 0; i < secs && !over(); i++) {
    await p.waitForTimeout(1000);
    const t = adb('shell', 'dumpsys', 'activity', 'activities').match(/topResumedActivity=[^\n]*/)?.[0] ?? '';
    if (/printspooler|ChooserActivity|intentresolver|documentsui|photopicker/.test(t)) {
      // back on a print screen whose document is not loaded yet crashes Android's printspooler and takes the app with it
      if (/printspooler/.test(t)) await p.waitForTimeout(6000);
      adb('shell', 'input', 'keyevent', '4'); await p.waitForTimeout(2000); return t.slice(0, 140);
    }
  }
  return 'none';
}

// ---- order and papers ----
const clearDrafts = (p: Page) => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('form-draft:')).forEach((k) => localStorage.removeItem(k)));
export async function newClientForm(p: Page) { await clearDrafts(p); await go(p, '/clients', 800); await go(p, '/clients/create', 2500); }
/** A new client with a car through the 4-step wizard, then an order for it («Мойка»). */
export async function makeOrder(p: Page, o: { noWait?: boolean } = {}) {
  const sfx = String(Date.now()).slice(-6);
  await newClientForm(p);
  await p.getByPlaceholder('+7 (900) 123-45-67').fill('+7900' + sfx.padStart(7, '4'));
  await p.getByPlaceholder('Иванов', { exact: true }).fill('Четыре' + sfx);
  await p.getByPlaceholder('Иван', { exact: true }).fill('Иван');
  await p.getByRole('button', { name: /Далее/ }).click();
  await p.getByPlaceholder('2020').waitFor({ timeout: 15000 });
  await p.getByPlaceholder(/^[A-Za-zА-Яа-я]123[A-Za-zА-Яа-я]{2}77$/).fill('Е' + sfx.slice(3, 6) + 'ЕЕ77'); await p.getByPlaceholder('2020').fill('2020'); await p.getByPlaceholder('Toyota').fill('Toyota'); await p.getByPlaceholder('Camry').fill('Camry');
  await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Шаг 3 из 4').waitFor({ timeout: 20000 });
  await p.getByRole('button', { name: /Далее/ }).click();
  await p.getByRole('button', { name: 'Создать заказ' }).click({ timeout: 20000 });
  const s = p.getByPlaceholder('Найти услугу или комплекс'); await s.waitFor({ timeout: 30000 }).catch(async () => { await p.getByRole('button', { name: 'Далее' }).click(); await s.waitFor({ timeout: 30000 }); }); await s.click(); await s.fill('Мойка');
  await pickService(p);
  let picked = false;
  for (let k = 0; k < 9; k++) {
    const nw = p.getByText('Не готов ждать', { exact: true }).first();
    if (o.noWait && !picked && await nw.isVisible().catch(() => false)) { await nw.click(); picked = true; }
    if (await p.getByRole('button', { name: 'Создать заказ' }).isVisible().catch(() => false)) break;
    await p.getByRole('button', { name: 'Далее' }).click(); await p.waitForTimeout(1200);
  }
  await p.getByRole('button', { name: 'Создать заказ' }).click();
  await p.waitForURL((u) => /^\/orders\/[^/]+$/.test(u.pathname) && !u.pathname.endsWith('/create'), { timeout: 40000 });
  const oid = new URL(p.url()).pathname.split('/orders/')[1]; await p.waitForTimeout(3000); await dismissNotices(p);
  out.orders.push({ oid, client: 'Четыре' + sfx, noWait: picked }); save(); console.log('ORDER', oid);
  return oid;
}

/** The contract compose screen filled up to the «Печать» button; returns the button. */
export async function fillContract(p: Page, oid: string) {
  const sign = p.getByRole('button', { name: 'Подписать договор' }).first();
  if (!(await sign.isVisible().catch(() => false))) { const sw = p.getByRole('switch').first(); if (await sw.waitFor({ timeout: 10000 }).then(() => true, () => false)) { await sw.click(); await p.waitForTimeout(2500); } }
  if (await sign.isVisible().catch(() => false)) await sign.click(); else await go(p, `/orders/${oid}/documents/contract/compose`, 3000);
  const na = p.getByRole('radio', { name: 'Без аванса' }); await na.waitFor({ timeout: 30000 }); await na.check();
  const post = p.getByLabel('Должность'); if (await post.isEditable().catch(() => false)) { await post.fill('Управляющий'); await post.blur(); }
  const ph = p.getByLabel('Телефон клиента'); if (await ph.isVisible().catch(() => false)) { await ph.fill('+79001234567'); await ph.blur(); }
  const nv = p.getByLabel('VIN нет'); if (await nv.isVisible().catch(() => false)) { await nv.check(); const b = p.getByLabel('Номер кузова (рамы)'); await b.fill('KUZOV-12345'); await b.blur(); }
  const dl = p.getByLabel('Срок по договору'); if (await dl.isVisible().catch(() => false)) { await dl.fill(new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)); await dl.blur(); }
  const nw = p.getByLabel(/^Без гарантии:/); for (let k = 0, n = await nw.count(); k < n; k++) { await nw.nth(k).check(); await nw.nth(k).blur(); }
  const pr = p.getByRole('button', { name: 'Печать', exact: true }); await pr.waitFor({ timeout: 30000 });
  await p.waitForTimeout(1500);
  return pr;
}
export async function pressPrint(p: Page, pr: ReturnType<Page['getByRole']>) {
  await pr.click();
  const hint = p.getByText('Сфотографируйте свой экземпляр');
  const system = await leaveSystem(p, 8);
  if (!(await hint.waitFor({ timeout: 60000 }).then(() => true, () => false))) { note('second press of «Печать» was needed; system screen: ' + system); await pr.click(); await leaveSystem(p, 8); await hint.waitFor({ timeout: 60000 }); }
}
export const PHOTO_INPUT: Record<string, RegExp> = { contract: /Файл подписанного договора/, handover: /Файл акта выдачи/, annex: /Файл подписанного акта/, addendum: /Файл подписанного соглашения/, refusal: /Файл акта об отказе/ };
/** The signed photo through the screen's own file input (the native picker and camera are not driven).
 *  button = the screen showed «Выбрать файл» to a person; given = the input took the file. */
export async function pickFile(p: Page, type: string, wait = 0): Promise<{ button: boolean; given: boolean }> {
  const b = p.getByRole('button', { name: 'Выбрать файл' }).first();
  if (wait) await b.waitFor({ timeout: wait }).catch(() => {});
  const button = await b.isVisible().catch(() => false);
  const input = p.getByLabel(PHOTO_INPUT[type]).first();
  if (!(await input.count())) return { button, given: false };
  await input.setInputFiles({ name: `${type}.jpg`, mimeType: 'image/jpeg', buffer: J });
  return { button, given: true };
}
export async function contractSigned(p: Page, oid: string) {
  await go(p, '/orders/' + oid, 2500);
  const pr = await fillContract(p, oid); await pressPrint(p, pr);
  await pickFile(p, 'contract', 15000);
  const d = await waitDoc(p, oid, 'contract', 'signed');
  if (!d.some((x) => x.status === 'signed')) throw new Error('contract not signed on the server: ' + brief(d));
  await p.waitForTimeout(2500);
}
/** Inspection up to «Сформировать акт» (no photo on the points); the caller arms the fault and presses. */
export async function toActButton(p: Page, oid: string) {
  await go(p, `/orders/${oid}/inspection/checklist`, 4000);
  const act = p.getByRole('button', { name: /Сформировать акт/ }).first(); await act.waitFor({ timeout: 30000 });
  const m = p.getByLabel(/Пробег/).first(); if (await m.isVisible().catch(() => false)) await m.fill('45120'); else await p.locator('input[inputmode="numeric"]').first().fill('45120');
  await p.waitForTimeout(1500);
  return act;
}
export async function pressAct(p: Page, act: ReturnType<Page['getByRole']>) {
  await act.click({ timeout: 20000 }); await p.waitForTimeout(1200);
  const noPhoto = p.getByRole('button', { name: /Завершить без фото|Всё равно завершить/ }).first(); if (await noPhoto.isVisible().catch(() => false)) { await noPhoto.click(); await p.waitForTimeout(1500); }
  // «Завершить и отправить» (a client who does not wait) opens the share sheet once the act is composed, and the app goes to
  // the completion screen only after the sheet closes (a slow stand composes the act for over a minute, so the sheet is waited for that long): a sheet left open navigates a later walk away (run 1, refusal).
  const confirm = p.getByRole('button', { name: 'Завершить и отправить' });
  if (await confirm.waitFor({ timeout: 10000 }).then(() => true, () => false)) { await confirm.click(); const sheet = await leaveSystem(p, 150, () => p.url().endsWith('/inspection/complete')); if (sheet === 'none') note('no share sheet after «Завершить и отправить»'); }
  await p.getByText(/Осмотр успешно завершен|Осмотр сохран/).first().waitFor({ timeout: 30000 }).catch(() => {});
}
/** handover | refusal | addendum: up to the preview. */
export async function toPreview(p: Page, kind: 'handover' | 'refusal' | 'addendum') {
  const nw = p.getByLabel(/^Без гарантии:/); for (let k = 0, n = await nw.count(); k < n; k++) await nw.nth(k).check().catch(() => {});
  const nv = p.getByLabel('VIN нет'); if (await nv.isVisible().catch(() => false)) { await nv.check(); await p.getByLabel('Номер кузова (рамы)').fill('KUZOV-12345'); }
  const fill = p.getByRole('button', { name: 'Сохранить', exact: true }).first(); if (await fill.isVisible().catch(() => false)) { await fill.click().catch(() => {}); await p.waitForTimeout(2500); }
  await p.getByRole('button', { name: kind === 'addendum' ? 'Посмотреть соглашение' : /Посмотреть акт/ }).first().click({ timeout: 30000 });
  await p.getByTestId(`${kind}-preview`).waitFor({ timeout: 20000 });
}
export const ready = (p: Page) => p.getByRole('button', { name: 'Готово', exact: true }).first();
export async function cancelOrder(p: Page, oid: string) {
  await go(p, '/orders/' + oid, 4000);
  await p.locator('button:has(svg.lucide-ellipsis-vertical), button:has(svg.lucide-more-vertical), button[aria-haspopup="menu"]').first().click({ timeout: 20000 });
  await p.getByRole('menuitem', { name: 'Отменить заказ' }).click({ timeout: 20000 });
  const dlg = p.getByRole('alertdialog'); await dlg.waitFor({ timeout: 10000 });
  const chip = dlg.getByTestId('cancel-kind').getByRole('button').first(); if (await chip.isVisible().catch(() => false)) await chip.click();
  await dlg.getByRole('button', { name: 'Отменить заказ' }).click();
  await p.waitForTimeout(4000); await leaveSystem(p, 2);
}
export async function fillRefusal(p: Page) {
  const done = p.getByLabel('Что сделано'); await done.waitFor({ timeout: 30000 }); await done.fill('Осмотр автомобиля'); await done.blur();
  const costs = p.getByLabel('Фактические расходы'); if (await costs.isVisible().catch(() => false)) { await costs.fill('100'); await costs.blur(); }
}

/** One part of a walk: an error of the harness is COULD-NOT-CHECK with the screen; the faults are healed after. */
export const part = async (p: Page, name: string, fn: () => Promise<void>) => {
  const only = (process.env.P14_PARTS || '').split(',').filter(Boolean);
  if (only.length && !only.includes(name)) return;
  try { await leaveSystem(p, 1); await fn(); } catch (e: any) {
    await shot(p, `${name.replace(/\W+/g, '_')}-error`);
    chk(`${name}: the walk itself`, 'CNC', String(e?.message ?? e).split('\n').slice(0, 3).join(' ') + ' | ' + p.url() + ' | ' + (await txt(p)).slice(0, 300));
  } finally { healAll(); }
};
