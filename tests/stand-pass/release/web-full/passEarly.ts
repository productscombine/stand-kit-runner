// pass-1-4 build 3, r14-3 (#4939): a signed photo attached AT ONCE, while the paper is still «Ждёт отправки».
// The file upload (presigned PUT) is HELD by the test, so the window is certain and not a matter of network speed.
// P14_CASES = comma list of: full (one order: contract, annex, handover, each early) | refusal | prep (contract + inspection,
// writes passDocs-race-state.json for the build 2 spec p14new handover P14_HO=wait).
// P14_ENGINE=chrome|webkit. Output out/p14early-<engine>-<tag>.json, every check {name,result,seen}.
import { onPageError } from '../airOff';
import { fileURLToPath } from 'node:url';
import { chromium, webkit, devices, type Page } from '@playwright/test';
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
const envFile = () => process.env.STAND_PASS_ENV || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../.env.local');
const DIR = outDir().replace(/\\/g, '/');
const CRED: any = account(PAIR_OWNER);
const ENG = process.env.P14_ENGINE || 'chrome';
const CASES = (process.env.P14_CASES || 'full').split(',');
const TAG = process.env.P14_TAG || CASES.join('-');
const W = `${HOSTS.api}/api/v1`;
const BAD = /document_exists|код:|Напишите в поддержку|undefined|NaN|Не удалось|Фото не принято|Новое фото не принято/;
const out: any = { engine: ENG, cases: CASES, startedAt: new Date().toISOString(), checks: [], orders: [], http: [], pageErrors: [] };
const save = () => { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(`${DIR}/passEarly-${ENG}-${TAG}.json`, JSON.stringify(out, null, 1)); };
const chk = (name: string, ok: boolean | 'CNC', seen: string) => { out.checks.push({ name, result: ok === 'CNC' ? 'COULD-NOT-CHECK' : ok ? 'PASS' : 'FAIL', seen: String(seen).slice(0, 500) }); save(); console.log('CHK', ok === 'CNC' ? 'CNC' : ok ? 'PASS' : 'FAIL', name, '|', String(seen).slice(0, 220)); };
const txt = async (p: Page) => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const dismissNotices = async (p: Page) => { for (const n of ['Позже', 'Понятно', 'Не сейчас']) { const b = p.getByRole('button', { name: n, exact: true }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); } };
const go = async (p: Page, u: string, ms = 2500) => { await p.evaluate((x) => { window.history.pushState({}, '', x); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, u); await p.waitForTimeout(ms); await dismissNotices(p); };
const J = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD7LooooA//2Q==', 'base64');
const env = () => Object.fromEntries(fs.readFileSync(envFile(), 'utf8').split(/\r?\n/).filter((l) => /^STAGING_SUPABASE_(URL|ANON_KEY)=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
let H: Record<string, string> = {};
async function auth() {
  const e: any = env();
  const tj: any = await (await fetch(`${e.STAGING_SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: e.STAGING_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: CRED.email, password: CRED.password }) })).json();
  H = { Authorization: 'Bearer ' + tj.access_token, 'X-Studio-Id': CRED.studioId };
}
const serverDocs = async (oid: string, type: string): Promise<any[]> => { const b: any = await (await fetch(`${W}/order/${oid}/documents`, { headers: H })).json().catch(() => ({})); return (b.documents ?? b.docs ?? []).filter((d: any) => d.type === type && d.status !== 'void'); };
async function waitSigned(p: Page, oid: string, type: string) {
  let d: any[] = [];
  for (let i = 0; i < 36; i++) { d = await serverDocs(oid, type); if (d.some((x) => x.status === 'signed')) break; await p.waitForTimeout(5000); }
  return d;
}

// ---- the held upload: while `held` is set, every presigned PUT waits for release() ----
const T0 = Date.now(); const tl: string[] = (out.timeline = []);
const mark = (s: string) => { tl.push(((Date.now() - T0) / 1000).toFixed(1) + ' ' + s.slice(0, 260)); };
/** the screen's own story: a line every time what it says about the paper changes (100 ms sampling, in the page). */
const WATCH = () => { let last = ''; setInterval(() => { const t = (document.body?.innerText || '').replace(/\s+/g, ' '); const f = [/Ждёт отправки/, /Посмотреть акт/, /Акт составлен(?!ие)/, /Напечатан/, /Оформлен/, /Подписан/, /Фото не[^.]*\./, /Новое фото не принято/, /Загружаем/].map((r) => t.match(r)?.[0] ?? '').filter(Boolean).join(' · '); const s = location.pathname.replace(/[0-9a-z]{9,}/, 'ID') + ' [' + f + ']'; if (s !== last) { last = s; console.log('SCREEN ' + s); } }, 100); };
let held: Promise<void> | null = null; let release = () => {}; let heldPuts = 0;
// atOnce: the draft request (order-docs/create) is held too, so the attach lands before the server knows the paper.
let holdCreate = false; let created = 0;
const hold = (create = false) => { holdCreate = create; heldPuts = 0; created = 0; held = new Promise<void>((res) => { release = () => { held = null; res(); }; }); };

/** A person's tap: «Выбрать файл» and the picker. false = the screen offers no such button. */
async function pickFile(p: Page): Promise<boolean> {
  const b = p.getByRole('button', { name: 'Выбрать файл' }).first();
  if (!(await b.isVisible().catch(() => false))) return false;
  const chooser = p.waitForEvent('filechooser', { timeout: 10000 });
  await b.click(); await (await chooser).setFiles({ name: 'signed.jpg', mimeType: 'image/jpeg', buffer: J });
  return true;
}
/** The early attach on a screen that reads «Ждёт отправки», then the upload is released and the server is read. */
async function earlyAttach(p: Page, o: { oid: string; type: 'contract' | 'annex' | 'handover' | 'refusal'; input: string; label: string; screenDone: RegExp; path: string }) {
  // after the draft landed (unless it is held): 6 samples in a row (the short fall-back to the compose form after order-docs/create is case `gap`)
  const serverBefore = (await serverDocs(o.oid, o.type)).map((d) => d.status);
  if (!holdCreate) for (let k = 0; k < 120 && !created; k++) await p.waitForTimeout(250);
  const want = holdCreate ? /Отправляем файлы|Ждёт отправки/ : /Ждёт отправки/;
  for (let k = 0, run = 0; k < 80 && run < 6; k++) { run = want.test(await txt(p)) ? run + 1 : 0; await p.waitForTimeout(250); }
  const before = await txt(p); const inWindow = want.test(before);
  const sending = before.match(/Отправляем файлы[^А-Я]{0,12}/)?.[0]?.trim() ?? '';
  const file = p.getByLabel(o.input);
  mark('attach ' + o.type + ' | screen: ' + before.slice(0, 160));
  if (!(await file.count())) { release(); chk(`${o.label}: early signed photo`, false, 'no file input «' + o.input + '» | ' + before.slice(0, 250)); return; }
  const byButton = await pickFile(p);
  if (!byButton) { release(); chk(`${o.label}: a photo button while the paper is being sent`, false, 'no «Выбрать файл» on the screen | ' + before.slice(0, 250)); return; }
  await p.waitForTimeout(2500);
  const afterAttach = await txt(p); await p.screenshot({ path: `${DIR}/w-early-${ENG}-${o.type}-${o.oid.slice(0, 8)}-attached.png` }).catch(() => {});
  const putsHeld = heldPuts; release();
  const d = await waitSigned(p, o.oid, o.type);
  await p.waitForTimeout(3000); await go(p, `/orders/${o.oid}`, 1200); await go(p, o.path, 4500);
  const after = await txt(p); await p.screenshot({ path: `${DIR}/w-early-${ENG}-${o.type}-${o.oid.slice(0, 8)}-done.png` }).catch(() => {});
  const signed = d.length === 1 && d[0].status === 'signed';
  const shows = o.screenDone.test(after);
  const refused = afterAttach.match(/(Фото не[^.]*\.|[^.]*Новое фото не принято\.)/)?.[0] ?? '';
  chk(`${o.label}: photo attached at once while «Ждёт отправки» -> signed on screen and server`, !inWindow || serverBefore.includes('printed') || serverBefore.includes('signed') ? (signed && shows ? 'CNC' : false) : signed && shows && !BAD.test(after),
    `order ${o.oid} | ${holdCreate ? 'draft held' : 'draft landed'} | window ${inWindow} «${sending}» held PUTs ${putsHeld} server before [${serverBefore}] after [${d.map((x) => x.status + ' ' + x.number)}] screenDone ${shows} ${refused} | ${after.slice(0, 160)}`);
}

async function makeOrder(p: Page, i: number) {
  const sfx = String(Date.now()).slice(-6);
  await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('form-draft:')).forEach((k) => localStorage.removeItem(k)));
  await go(p, '/clients', 800); await go(p, '/clients/create', 2500);
  await p.getByPlaceholder('+7 (900) 123-45-67').fill('+7900' + sfx.padStart(7, String(3 + (i % 6))));
  await p.getByPlaceholder('Иванов', { exact: true }).fill('Ранний' + sfx);
  await p.getByPlaceholder('Иван', { exact: true }).fill('Иван');
  await p.getByRole('button', { name: /Далее/ }).click();
  await p.getByPlaceholder('А123ВВ77').waitFor({ timeout: 15000 });
  await p.getByPlaceholder('А123ВВ77').fill('Р' + sfx.slice(0, 3) + 'РР' + (ENG === 'webkit' ? '78' : '77')); await p.getByPlaceholder('2020').fill('2020'); await p.getByPlaceholder('Toyota').fill('Toyota'); await p.getByPlaceholder('Camry').fill('Camry');
  await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Шаг 3 из 4').waitFor({ timeout: 20000 });
  await p.getByRole('button', { name: /Далее/ }).click();
  await p.getByRole('button', { name: 'Создать заказ' }).click({ timeout: 20000 });
  const s = p.getByPlaceholder('Найти услугу или комплекс'); await s.waitFor({ timeout: 30000 }); await s.click(); await s.fill('Мойка');
  await pickService(p);
  for (let k = 0; k < 9; k++) { const c = p.getByRole('button', { name: 'Создать заказ' }); if (await c.isVisible().catch(() => false)) break; await p.getByRole('button', { name: 'Далее' }).click(); await p.waitForTimeout(1200); }
  await p.getByRole('button', { name: 'Создать заказ' }).click();
  await p.waitForURL((u) => /^\/orders\/[^/]+$/.test(u.pathname) && !u.pathname.endsWith('/create'), { timeout: 40000 });
  const oid = new URL(p.url()).pathname.split('/orders/')[1]; await p.waitForTimeout(3000);
  out.orders.push({ oid, client: 'Ранний' + sfx }); save(); console.log('ORDER', oid);
  return oid;
}

/** Contract: compose, «Печать». early=true: leave at once for the contract screen («Ждёт отправки») and attach there. */
async function contract(p: Page, oid: string, early: false | 'step' | 'compose', label: string) {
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
  if (early) hold(early === 'step');
  await pr.click();
  const hint = p.getByText('Сфотографируйте свой экземпляр');
  if (!(await hint.waitFor({ timeout: 60000 }).then(() => true, () => false))) { await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.()); await p.waitForTimeout(2000); await pr.click(); await hint.waitFor({ timeout: 60000 }); }
  const cPath = `/orders/${oid}/documents/contract`;
  if (early === 'compose') {
    const before = await txt(p); const inWindow = /Отправляем файлы/.test(before); mark('attach contract on compose | ' + before.slice(0, 160));
    await p.getByLabel('Файл подписанного договора').setInputFiles({ name: 'signed.jpg', mimeType: 'image/jpeg', buffer: J });
    await p.waitForTimeout(2000); const puts = heldPuts; release();
    const d = await waitSigned(p, oid, 'contract'); await p.waitForTimeout(3000); await go(p, `/orders/${oid}`, 1500); await go(p, cPath, 4500); const after = await txt(p);
    chk(`${label} contract: photo attached at once on the compose screen after «Печать» -> signed on screen and server`, d.length === 1 && d[0].status === 'signed' && /Подписан|Фото подписи: [1-9]/.test(after) && !BAD.test(after),
      `order ${oid} | window ${inWindow} held PUTs ${puts} server after [${d.map((x) => x.status + ' ' + x.number)}] | ${after.slice(0, 160)}`);
  } else if (early) {
    await go(p, cPath, 1500);
    await earlyAttach(p, { oid, type: 'contract', input: 'Файл подписанного договора', label: label + ' contract', screenDone: /Подписан|Фото подписи: [1-9]/, path: cPath });
  } else {
    await p.getByLabel('Файл подписанного договора').setInputFiles({ name: 'signed.jpg', mimeType: 'image/jpeg', buffer: J });
    const d = await waitSigned(p, oid, 'contract');
    if (!d.some((x) => x.status === 'signed')) throw new Error('contract not signed on the server');
    await p.waitForTimeout(3000);
  }
}

/** Inspection finished with «Сформировать акт» (the annex). */
async function inspection(p: Page, oid: string, early: boolean, label: string, atOnce = false) {
  await go(p, '/orders/' + oid, 4000);
  await p.getByRole('button', { name: /Перейти к осмотру/ }).first().click({ timeout: 20000 }); await p.waitForTimeout(4000);
  if (ENG === 'chrome') {
    await p.getByRole('button', { name: 'Сделать фото' }).click({ timeout: 20000 }); await p.waitForTimeout(12000);
    const vp = await p.evaluate(() => [window.innerWidth, window.innerHeight]); await p.mouse.click(vp[0] * 0.5, vp[1] * 0.9); await p.waitForTimeout(7000);
  }
  await go(p, `/orders/${oid}/inspection/checklist`, 5000);
  const m = p.getByPlaceholder('Например 59703'); if (await m.count()) { await m.fill('45120'); await m.blur(); }
  await p.waitForTimeout(1500);
  const act = p.getByRole('button', { name: /Сформировать акт/ }).first();
  if (early) hold(atOnce);
  await act.click({ timeout: 20000 }); await p.waitForTimeout(2500);
  for (const nm of [/Всё равно завершить/, /Продолжить|Всё равно|Завершить/]) { const x = p.getByRole('button', { name: nm }).first(); if (await x.isVisible().catch(() => false)) { await x.click().catch(() => {}); break; } }
  await p.getByText(/Осмотр успешно завершен/).first().waitFor({ timeout: 45000 }).catch(() => {});
  mark('completion screen: ' + (await txt(p)).slice(0, 200));
  await p.waitForTimeout(1500);
  const aPath = `/orders/${oid}/documents/annex`;
  if (early) {
    // the annex screen gives no photo button until the act is printed: note what it says while sending, then attach by the button
    await go(p, aPath, 2500);
    const sendingScreen = await txt(p); const early0 = await p.getByRole('button', { name: 'Выбрать файл' }).count(); release();
    chk(`${label} annex: photo button on the act screen while the act is being sent`, early0 ? true : 'CNC', (early0 ? 'button shown' : 'no photo button, a person cannot attach yet') + ' | ' + sendingScreen.slice(0, 200));
    await p.getByRole('button', { name: 'Выбрать файл' }).waitFor({ timeout: 120000 });
    await pickFile(p); const d = await waitSigned(p, oid, 'annex'); await p.waitForTimeout(3000); await go(p, `/orders/${oid}`, 1500); await go(p, aPath, 4500); const after = await txt(p);
    chk(`${label} annex: signed photo attached as soon as the button appears -> signed on screen and server`, d.length === 1 && d[0].status === 'signed' && /· Подписан|Фото подписи: [1-9]/.test(after) && !BAD.test(after), `order ${oid} | server [${d.map((x) => x.status + ' ' + x.number)}] | ${after.slice(0, 160)}`);
  } else {
    let d: any[] = []; for (let k = 0; k < 20 && !d.some((x) => x.status === 'printed'); k++) { d = await serverDocs(oid, 'annex'); await p.waitForTimeout(3000); }
    if (!d.length) throw new Error('no annex on the server after «Сформировать акт»');
  }
}

async function composeAct(p: Page, previewId: string, atOnce = false) {
  const fill = p.getByRole('button', { name: 'Сохранить', exact: true }).first(); if (await fill.isVisible().catch(() => false)) { await fill.click().catch(() => {}); await p.waitForTimeout(2500); }
  await p.getByRole('button', { name: /Посмотреть акт/ }).first().click({ timeout: 20000 });
  await p.getByTestId(previewId).waitFor({ timeout: 20000 });
  hold(atOnce);
  await p.getByRole('button', { name: 'Составить акт' }).click({ timeout: 15000 });
  await p.getByRole('button', { name: 'Готово', exact: true }).first().click({ timeout: 30000 });
}

async function handover(p: Page, oid: string, label: string, atOnce = false) {
  const hPath = `/orders/${oid}/documents/handover`;
  await go(p, hPath, 5000);
  await composeAct(p, 'handover-preview', atOnce);
  await earlyAttach(p, { oid, type: 'handover', input: 'Файл акта выдачи', label: label + ' handover', screenDone: /Оформлен/, path: hPath });
}

/** The gap: the draft has reached the server, the document list has not been read again yet (slowed here). */
async function gap(p: Page, oid: string) {
  const hPath = `/orders/${oid}/documents/handover`;
  await go(p, hPath, 5000);
  let slow = false;
  await p.route(/\/order\/[^/]+\/documents$/, async (route) => { if (slow) await new Promise((r) => setTimeout(r, 12000)); await route.continue().catch(() => {}); });
  const fill = p.getByRole('button', { name: 'Сохранить', exact: true }).first(); if (await fill.isVisible().catch(() => false)) { await fill.click().catch(() => {}); await p.waitForTimeout(2500); }
  await p.getByRole('button', { name: /Посмотреть акт/ }).first().click({ timeout: 20000 });
  await p.getByTestId('handover-preview').waitFor({ timeout: 20000 });
  hold();
  await p.getByRole('button', { name: 'Составить акт' }).click({ timeout: 15000 });
  await p.getByRole('button', { name: 'Готово', exact: true }).first().waitFor({ timeout: 30000 });
  slow = true;
  await p.getByRole('button', { name: 'Готово', exact: true }).first().click();
  await p.waitForTimeout(4000);
  const screen = await txt(p); await p.screenshot({ path: `${DIR}/w-early-${ENG}-gap-${oid.slice(0, 8)}-screen.png` }).catch(() => {});
  await p.getByLabel('Файл акта выдачи').setInputFiles({ name: 'signed.jpg', mimeType: 'image/jpeg', buffer: J });
  await p.waitForTimeout(1500);
  const after = await txt(p); await p.screenshot({ path: `${DIR}/w-early-${ENG}-gap-${oid.slice(0, 8)}-attached.png` }).catch(() => {});
  slow = false; release();
  const d = await waitSigned(p, oid, 'handover');
  await go(p, `/orders/${oid}`, 1200); await go(p, hPath, 5000); const end = await txt(p);
  chk('gap: photo attached after the draft reached the server, before the document list is read again -> signed', d.some((x) => x.status === 'signed') && /Оформлен/.test(end),
    `order ${oid} | screen in the gap «${screen.slice(0, 150)}» | said «${after.match(/Фото не[^.]*\.[^.]*\./)?.[0] ?? '(nothing)'}» | server after [${d.map((x) => x.status)}] | end «${end.slice(0, 120)}»`);
}

/** Build 2 flow: compose, «Готово», wait for «Напечатан», then attach. */
async function printed(p: Page, oid: string) {
  const hPath = `/orders/${oid}/documents/handover`;
  await go(p, hPath, 5000); await composeAct(p, 'handover-preview'); release();
  await p.getByText(/Напечатан/).first().waitFor({ timeout: 120000 }); await p.waitForTimeout(3000);
  const picked = await pickFile(p); const d = await waitSigned(p, oid, 'handover'); await p.waitForTimeout(3000); await go(p, `/orders/${oid}`, 1500); await go(p, hPath, 4500); const after = await txt(p);
  chk('handover attached after «Напечатан» -> «Оформлен» on screen, signed on the server', picked && d.length === 1 && d[0].status === 'signed' && /Оформлен/.test(after) && !BAD.test(after), `order ${oid} | server [${d.map((x) => x.status + ' ' + x.number)}] | ${after.slice(0, 160)}`);
}

async function refusal(p: Page, oid: string) {
  await go(p, '/orders/' + oid, 4000);
  await p.locator('button[aria-haspopup="menu"]').first().click({ timeout: 20000 }); // the ⋮ menu of the order card
  await p.getByRole('menuitem', { name: 'Отменить заказ' }).click({ timeout: 20000 });
  const dlg = p.getByRole('alertdialog');
  await dlg.getByRole('button', { name: 'Клиент отменил' }).click({ timeout: 20000 });
  await dlg.getByRole('button', { name: 'Отменить заказ' }).click();
  const rPath = `/orders/${oid}/documents/refusal`;
  await p.waitForURL((u) => u.pathname === rPath, { timeout: 30000 }).catch(() => {});
  await go(p, rPath, 5000);
  const done = p.getByLabel('Что сделано'); if (await done.isVisible().catch(() => false)) { await done.fill('Осмотр автомобиля'); await done.blur(); }
  const costs = p.getByLabel('Фактические расходы'); if (await costs.isVisible().catch(() => false)) { await costs.fill('100'); await costs.blur(); }
  await composeAct(p, 'refusal-preview');
  await earlyAttach(p, { oid, type: 'refusal', input: 'Файл акта об отказе', label: 'refusal path', screenDone: /Оформлен|Подписан|Фото подписи: [1-9]/, path: rPath });
}

test('p14early ' + ENG + ' ' + TAG, { tag: ['@screens-orders', '@app-order-documents'] }, async ({ baseURL }) => {
  test.setTimeout(2_400_000);
  await auth();
  const udir = fs.mkdtempSync(path.join(os.tmpdir(), 'p14e-'));
  const base = { baseURL, locale: 'ru-RU', timezoneId: 'Europe/Moscow', serviceWorkers: 'block' as const };
  const c = ENG === 'webkit' ? await webkit.launchPersistentContext(udir, { ...devices['iPhone 15'], ...base })
    : await chromium.launchPersistentContext(udir, { ...base, viewport: { width: 375, height: 812 }, permissions: ['camera'], args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const p = c.pages()[0] ?? await c.newPage(); p.setDefaultTimeout(30_000); p.setDefaultNavigationTimeout(60_000);
  await p.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch {} });
  await p.addInitScript(WATCH);
  p.on('console', (m) => { if (m.text().startsWith('SCREEN ')) mark(m.text()); });
  p.on('request', (r) => { const u = r.url(); if (r.method() === 'PUT' || /order-docs|\/documents|\/commands?\b/.test(u)) mark('req ' + r.method() + ' ' + u.replace(/\?.*$/, '').replace(/^https?:\/\//, '').slice(0, 110)); });
  p.on('requestfinished', async (r) => { const u = r.url(); if (r.method() === 'PUT' || /order-docs/.test(u)) mark('done ' + r.method() + ' ' + ((await r.response())?.status() ?? '?') + ' ' + u.replace(/\?.*$/, '').split('/').slice(-2).join('/')); });
  onPageError(p, (e) => { out.pageErrors.push(String(e).slice(0, 200)); save(); });
  p.on('response', (r) => { if (r.status() >= 400) out.http.push(r.status() + ' ' + r.request().method() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 90)); });
  await c.route(/\/api\/v1\/order-docs\/create$/, async (route) => { if (holdCreate && held) await held; await route.continue().catch(() => {}); });
  p.on('requestfinished', (r) => { if (/order-docs\/create$/.test(r.url())) created++; });
  await c.route((u) => /storage\.yandexcloud\.net|r2\.cloudflarestorage\.com/i.test(u.hostname), async (route) => {
    if (route.request().method() === 'PUT' && held) { heldPuts++; await held; }
    await route.continue().catch(() => {});
  });
  await loginViaUi(p, CRED.email, CRED.password); await p.waitForTimeout(8000); await dismissNotices(p);
  out.build = await p.evaluate(async () => { try { return (await (await fetch('/version.json', { cache: 'no-store' })).json())?.build?.sha ?? null; } catch { return null; } });
  let i = 0;
  for (const kind of CASES) {
    i++;
    const label = `try ${i}`;
    try {
      const oid = await makeOrder(p, i);
      if (kind === 'full') {
        const first = i === 1;
        await contract(p, oid, 'compose', label);
        await inspection(p, oid, true, label, first).catch((e) => { release(); chk(`${label} annex: the walk itself`, 'CNC', String(e?.message ?? e).slice(0, 300)); });
        await handover(p, oid, label, first);
      }
      if (kind === 'printed') { await contract(p, oid, false, label); await printed(p, oid); }
      if (kind === 'annexui') { await contract(p, oid, false, label); chk(`${label} contract: photo attached right after «Печать» on the compose screen -> signed on the server`, true, 'order ' + oid); await inspection(p, oid, true, label); }
      if (kind === 'ho') { await contract(p, oid, false, label); await handover(p, oid, label); }
      if (kind === 'gap') { await contract(p, oid, false, label); await gap(p, oid); }
      if (kind === 'annex') { await contract(p, oid, false, label); await inspection(p, oid, true, label); }
      if (kind === 'refusal') { await contract(p, oid, false, label); await refusal(p, oid); }
      if (kind === 'prep') { await contract(p, oid, false, label); await inspection(p, oid, false, label); fs.writeFileSync(`${DIR}/p14w-race-state.json`, JSON.stringify({ oid })); chk('prep order for the «Напечатан» handover', true, oid); }
    } catch (e: any) {
      release();
      await p.screenshot({ path: `${DIR}/w-early-${ENG}-${kind}-${i}-error.png` }).catch(() => {});
      chk(`${label} (${kind}): the walk itself`, 'CNC', String(e?.message ?? e).slice(0, 250) + ' | ' + p.url() + ' | ' + (await txt(p)).slice(0, 300));
    }
  }
  out.endedAt = new Date().toISOString(); save();
  await c.close();
});
