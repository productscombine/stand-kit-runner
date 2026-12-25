// pass-1-4-b7-full-apk (B+): «act on two devices at once». Builds 1 and 2 could not check it (the order was not walked to the
// act). Here the order, the signed contract and the checklist are made with the helpers of the build 5 kit
// (pass-1-4-apk-b5/common.ts), then A = the APK and B = web Chromium press «Сформировать акт» together (checks of the build 1
// race: no server code, one live annex, the act in the APK's document list).
import { test } from '../shard';
import { chromium, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { openWebView, signInNative, dismissNotices, adb } from './android';
import { loginViaUi } from './loginViaUi';
import { DIR, W, env, HOSTS, pairCred } from './common';

const CRED = pairCred('ntowner2');
const out: any = { startedAt: new Date().toISOString(), checks: [], notes: [], http: [], pageErrors: [] };
const save = () => fs.writeFileSync(path.join(DIR, 'race.json'), JSON.stringify(out, null, 1));
const chk = (name: string, ok: boolean | 'CNC', seen: string) => { out.checks.push({ name, result: ok === 'CNC' ? 'COULD-NOT-CHECK' : ok ? 'PASS' : 'FAIL', seen: String(seen).slice(0, 600) }); save(); console.log('CHK', ok === 'CNC' ? 'CNC' : ok ? 'PASS' : 'FAIL', name, '|', String(seen).slice(0, 260)); };
const note = (s: string) => { out.notes.push(s); save(); console.log('NOTE', s.slice(0, 300)); };
const txt = async (p: Page) => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const go = async (p: Page, u: string, ms = 2500) => { await p.evaluate((x) => { window.history.pushState({}, '', x); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, u); await p.waitForTimeout(ms); await dismissNotices(p); };
const shot = (p: Page, n: string) => p.screenshot({ path: path.join(DIR, `w-race-${n}.png`) }).catch(() => {});
const J = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64');
let H: Record<string, string> = {};
const auth = async () => { const t: any = await (await fetch(`${env.STAGING_SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: env.STAGING_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: CRED.email, password: CRED.password }) })).json(); H = { Authorization: 'Bearer ' + t.access_token, 'X-Studio-Id': CRED.studioId, 'Content-Type': 'application/json' }; };
const allDocs = async (oid: string): Promise<any[]> => { const b: any = await (await fetch(`${W}/order/${oid}/documents`, { headers: H })).json().catch(() => ({})); return (b.documents ?? b.docs ?? []); };
const live = async (oid: string, type: string) => (await allDocs(oid)).filter((d: any) => d.type === type && d.status !== 'void');

async function leaveSystem(p: Page, secs = 6): Promise<string> {
  for (let i = 0; i < secs; i++) {
    await p.waitForTimeout(1000);
    const t = adb('shell', 'dumpsys', 'activity', 'activities').match(/topResumedActivity=[^\n]*/)?.[0] ?? '';
    if (/printspooler|ChooserActivity|intentresolver|documentsui|photopicker/.test(t)) {
      if (/printspooler/.test(t)) await p.waitForTimeout(6000);
      adb('shell', 'input', 'keyevent', '4'); await p.waitForTimeout(2000); return t.slice(0, 140);
    }
  }
  return 'none';
}
async function makeOrder(p: Page) {
  const sfx = String(Date.now()).slice(-6);
  await go(p, '/clients', 800); await go(p, '/clients/create', 2500);
  await p.getByPlaceholder('+7 (900) 123-45-67').fill('+7900' + sfx.padStart(7, '4'));
  await p.getByPlaceholder('Иванов', { exact: true }).fill('Гонка' + sfx);
  await p.getByPlaceholder('Иван', { exact: true }).fill('Иван');
  await p.getByRole('button', { name: /Далее/ }).click();
  await p.getByPlaceholder('2020').waitFor({ timeout: 15000 });
  await p.getByPlaceholder(/^[A-Za-zА-Яа-я]123[A-Za-zА-Яа-я]{2}77$/).fill('Е' + sfx.slice(3, 6) + 'ЕЕ77'); await p.getByPlaceholder('2020').fill('2020'); await p.getByPlaceholder('Toyota').fill('Toyota'); await p.getByPlaceholder('Camry').fill('Camry');
  await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Шаг 3 из 4').waitFor({ timeout: 20000 });
  await p.getByRole('button', { name: /Далее/ }).click();
  await p.getByRole('button', { name: 'Создать заказ' }).click({ timeout: 20000 });
  const s = p.getByPlaceholder('Найти услугу или комплекс'); await s.waitFor({ timeout: 30000 }); await s.click(); await s.fill('Мойка');
  await p.getByRole('button', { name: /Мойка.*₽/ }).first().click();
  await p.getByText('Услуги в заказе').waitFor({ timeout: 10000 });
  for (let k = 0; k < 9; k++) {
    if (await p.getByRole('button', { name: 'Создать заказ' }).isVisible().catch(() => false)) break;
    await p.getByRole('button', { name: 'Далее' }).click(); await p.waitForTimeout(1200);
  }
  await p.getByRole('button', { name: 'Создать заказ' }).click();
  await p.waitForURL((u) => /^\/orders\/[^/]+$/.test(u.pathname) && !u.pathname.endsWith('/create'), { timeout: 40000 });
  const oid = new URL(p.url()).pathname.split('/orders/')[1]; await p.waitForTimeout(3000); await dismissNotices(p);
  return oid;
}
async function contractSigned(p: Page, oid: string) {
  await go(p, '/orders/' + oid, 2500);
  const sign = p.getByRole('button', { name: 'Подписать договор' }).first();
  if (!(await sign.isVisible().catch(() => false))) { const sw = p.getByRole('switch').first(); if (await sw.waitFor({ timeout: 10000 }).then(() => true, () => false)) { await sw.click(); await p.waitForTimeout(2500); } }
  if (await sign.isVisible().catch(() => false)) await sign.click(); else await go(p, `/orders/${oid}/documents/contract/compose`, 3000);
  const na = p.getByRole('radio', { name: 'Без аванса' }); await na.waitFor({ timeout: 30000 }); await na.check();
  const post = p.getByLabel('Должность'); if (await post.isEditable().catch(() => false)) { await post.fill('Управляющий'); await post.blur(); }
  const ph = p.getByLabel('Телефон клиента'); if (await ph.isVisible().catch(() => false)) { await ph.fill('+79001234567'); await ph.blur(); }
  const nv = p.getByLabel('VIN нет'); if (await nv.isVisible().catch(() => false)) { await nv.check(); const b = p.getByLabel('Номер кузова (рамы)'); await b.fill('KUZOV-12345'); await b.blur(); }
  const dl = p.getByLabel('Срок по договору'); if (await dl.isVisible().catch(() => false)) { await dl.fill(new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)); await dl.blur(); }
  const nw = p.getByLabel(/^Без гарантии:/); for (let k = 0, n = await nw.count(); k < n; k++) { await nw.nth(k).check(); await nw.nth(k).blur(); }
  const pr = p.getByRole('button', { name: 'Печать', exact: true }); await pr.waitFor({ timeout: 30000 }); await p.waitForTimeout(1500);
  await pr.click();
  const hint = p.getByText('Сфотографируйте свой экземпляр');
  const sys = await leaveSystem(p, 8);
  if (!(await hint.waitFor({ timeout: 60000 }).then(() => true, () => false))) { note('second press of «Печать»; system screen ' + sys); await pr.click(); await leaveSystem(p, 8); await hint.waitFor({ timeout: 60000 }); }
  await p.getByLabel(/Файл подписанного договора/).first().setInputFiles({ name: 'contract.jpg', mimeType: 'image/jpeg', buffer: J });
  for (let t = 0; t < 150; t += 3) { if ((await live(oid, 'contract')).some((d) => d.status === 'signed')) return; await p.waitForTimeout(3000); }
  throw new Error('contract not signed on the server');
}
/** up to «Сформировать акт» with the mileage filled */
async function toActButton(p: Page, oid: string) {
  await go(p, `/orders/${oid}/inspection/checklist`, 4000);
  const act = p.getByRole('button', { name: /Сформировать акт/ }).first(); await act.waitFor({ timeout: 45000 });
  const m = p.getByLabel(/Пробег/).first(); if (await m.isVisible().catch(() => false)) await m.fill('45120'); else await p.locator('input[inputmode="numeric"]').first().fill('45120');
  await p.waitForTimeout(1500);
  return act;
}
async function pressAct(p: Page, act: ReturnType<Page['getByRole']>) {
  await act.click({ timeout: 20000 }).catch((e) => note('press: ' + String(e).slice(0, 160))); await p.waitForTimeout(1200);
  const noPhoto = p.getByRole('button', { name: /Завершить без фото|Всё равно завершить/ }).first(); if (await noPhoto.isVisible().catch(() => false)) { await noPhoto.click(); await p.waitForTimeout(1500); }
}

test('race', { tag: ['@screens-orders', '@app-order-documents'] }, async () => {
  test.setTimeout(900_000);
  await auth();
  const { p } = await openWebView();
  p.setDefaultTimeout(30_000);
  const hook = (q: Page, who: string) => { q.on('pageerror', (e) => { out.pageErrors.push(who + ' ' + String(e).slice(0, 200)); save(); }); q.on('response', (r) => { if (r.status() >= 400) out.http.push(who + ' ' + r.status() + ' ' + r.request().method() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 90)); }); };
  hook(p, 'A');
  out.signin = await signInNative(p, CRED.email, CRED.password); if (!out.signin.ok) throw new Error('sign-in failed');
  await p.waitForTimeout(8000); await dismissNotices(p);
  const oid = await makeOrder(p); out.oid = oid; save();
  await contractSigned(p, oid);
  const br = await chromium.launch({ channel: 'chrome' }); const ctx = await br.newContext({ baseURL: HOSTS.front, viewport: { width: 375, height: 812 }, locale: 'ru-RU' }); const pb = await ctx.newPage(); pb.setDefaultTimeout(30_000);
  await pb.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch {} }); hook(pb, 'B');
  await loginViaUi(pb, CRED.email, CRED.password); await pb.waitForTimeout(7000); await dismissNotices(pb);
  const actA = await toActButton(p, oid); const actB = await toActButton(pb, oid);
  chk('both devices stand on the checklist with «Сформировать акт»', await actA.isVisible() && await actB.isVisible(), 'order ' + oid);
  out.pressedAt = new Date().toISOString();
  await Promise.all([pressAct(p, actA), pressAct(pb, actB)]);
  out.system = await leaveSystem(p, 10);
  await p.waitForTimeout(30000);
  const ra = await txt(p); const rb = await txt(pb); await shot(p, 'A-after'); await shot(pb, 'B-after'); out.afterA = ra.slice(0, 500); out.afterB = rb.slice(0, 500);
  const BAD = /document_exists|код:|Напишите в поддержку|Нет контрольной суммы|ещё загружаются|зависло/;
  chk('after the race neither device shows a server code or «Напишите в поддержку»', !BAD.test(ra) && !BAD.test(rb), 'A(APK): ' + ra.slice(0, 220) + ' | B(web): ' + rb.slice(0, 220));
  chk('both devices reach «Осмотр успешно завершен»', /Осмотр успешно завершен/.test(ra) && /Осмотр успешно завершен/.test(rb), 'A: ' + ra.slice(0, 160) + ' | B: ' + rb.slice(0, 160));
  await auth();
  const docs = await allDocs(oid); out.docs = docs.map((d: any) => ({ type: d.type, status: d.status, number: d.number }));
  chk('server holds exactly ONE live act (annex) for the order', docs.filter((d: any) => d.type === 'annex' && d.status !== 'void').length === 1, JSON.stringify(out.docs));
  await go(p, '/orders/' + oid + '/documents', 6000); const td = await txt(p); await shot(p, 'A-docs');
  chk('APK document list shows the act and no error', /Акт осмотра/.test(td) && !BAD.test(td), td.slice(0, 300));
  await br.close();
  out.endedAt = new Date().toISOString(); save();
});
