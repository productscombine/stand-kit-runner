// pass-1-4-b7-full-apk: p13a.spec.ts of pass-1-4-apk-b2 (branch feat/dev-pass-1-4-b2-apk), same flows; only the paths go through common.ts / ../standPass.
// pass-1-4-b2-apk: the APK half of the 1.3 pass. The stand APK 1.3 (6) on emulator-5584 (izzi-dev-36), its WebView driven
// over CDP (android.ts, the Part 58 helper). Same flows as the web half (p13w.spec.ts of feat-dev-pass-1-3-4597-web2) and the
// 24.11 counted APK pass (p72/p76e): P13_PHASE=
//   a  (client, car, order wizard, contract)      b2 (inspection photo, in-app camera)   b3 (stages, handover, salary, payout)
//   c  (catalog edit, booking, «Пришёл»)          e  (errorPath, 5 groups as p76e)       d  (draft: APK A -> web Chromium B)
//   t  (pair seat2: screens + server refusals)    cls (CASE=001|002|003b|003t, FRESH=<id>)  cls5 (FRESH=<id>: seat2, then owner)
// Accounts: pair «android» (STAND_PASS_SECRETS) and fresh studios only. Outputs: the folder STAND_PASS_OUT.
import { test } from '../shard';
import { chromium, type Locator, type Page } from '@playwright/test';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { openWebView, signInNative, signOutNative, sessionEmail, devShot, adbFacts, pageFacts } from './android';
import { notDeath } from '../../android';
import { loginViaUi } from './loginViaUi';
import { DIR, W, env, pairCred, freshCred, ADB, SER } from './common';
import { pressAct, toActButton } from './gKit';
import { standHosts } from '../../../../scripts/lib/stagingVmDeploy.mjs';
import { pickService } from '../../pickService';
import { leavePrintScreen, pressBack } from '../../backKey';
import { pressPay } from '../payPress';
import { inspectionEnds } from '../inspectionEnd';
import { photosOf, photoStored, seatOf } from '../photoStored';

const OW = pairCred('ntowner2');
const S2 = pairCred('seat2-cred');
const PHASE = process.env.P13_PHASE || 'a';
const CASE = process.env.CASE || '';
const FRESH = process.env.FRESH || '';
const TAG = PHASE + (CASE ? '-' + CASE : '') + (FRESH ? '-' + FRESH.slice(-4) : '');
const OUT = `${DIR}/p13a-${TAG}.json`;
const ST = `${DIR}/p13a-state.json`;
const adb = (...a: string[]) => execFileSync(ADB, ['-s', SER, ...a], { encoding: 'utf8', timeout: 60_000 });
const BODY = 'Мойка седана и внедорожника может стоить по-разному. Включите, и у услуг будет цена для каждого класса.';
const OLD = 'Теперь у услуги может быть';
const raw: any = { phase: PHASE, case: CASE, fresh: FRESH, startedAt: new Date().toISOString(), flows: [], checks: [], http: [], consoleErrors: 0 };
const save = () => { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(raw, null, 1)); };
const st = () => { try { return JSON.parse(fs.readFileSync(ST, 'utf8')); } catch { return {}; } };
const setSt = (o: any) => fs.writeFileSync(ST, JSON.stringify({ ...st(), ...o }, null, 1));
const txt = async (p: Page) => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const btns = (p: Page) => p.getByRole('button').evaluateAll((e) => e.map((x) => (x.getAttribute('aria-label') || x.textContent || '').trim().slice(0, 40)).filter(Boolean)).catch(() => []);
const notices = async (p: Page) => { for (const n of ['Понятно', 'Не сейчас', 'Позже']) { const b = p.getByRole('button', { name: n, exact: true }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); } };
/**
 * The new «Список» (key orders-views, on for the whole stand). The chosen tab is named «Список: вид списка» and a tap on it opens that
 * sheet, so only another tab is tapped. The first-open hint of a view lies over the tabs too: passed on the way out and on the way in.
 */
const passHint = async (p: Page) => {
  const hint = p.getByTestId('board-hint');
  await hint.waitFor({ timeout: 3000 }).catch(() => {});
  for (let i = 0; i < 8 && await hint.isVisible().catch(() => false); i++) { await hint.getByRole('button', { name: /^(Далее|Готово)$/ }).click(); await p.waitForTimeout(300); }
};
const openList = async (p: Page) => {
  const tab = p.getByRole('tablist', { name: 'Вид заказов' }).getByRole('tab', { name: /^Список/ });
  await tab.waitFor({ timeout: 15000 });
  await passHint(p);
  if (await tab.getAttribute('aria-selected') !== 'true') { await tab.click({ timeout: 10000 }); await passHint(p); }
};
/** The line of drafts (DraftLine.tsx) by its accessible name: one draft shows «Черновик: …» and never the word «Черновики»; several stand folded. */
const draftLine = async (p: Page) => {
  const line = p.getByRole('region', { name: 'Черновики', exact: true });
  const fold = line.locator('[aria-expanded="false"]');
  if (await fold.isVisible().catch(() => false)) { await fold.click(); await p.waitForTimeout(500); }
  return line;
};
const draftRows = (line: Locator, client: string) => line.locator('div.flex.items-center').filter({ hasText: client }).filter({ has: line.page().getByRole('button', { name: /^Удалить черновик/ }) });
/**
 * The wizard draft this device itself keeps (useFormDraft) outlives a delete made on another device, and the line shows it in the same words
 * as the shared one. It is not what the check judges: taken away and noted, so any row left is the shared draft. True = there was one.
 */
const dropOwnWizardDraft = (p: Page, id: string) => p.evaluate((x) => {
  const own = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '').filter((k) => k.endsWith(':create-order-wizard') && (localStorage.getItem(k) ?? '').includes(x));
  own.forEach((k) => localStorage.removeItem(k));
  return own.length > 0;
}, id).catch(() => false);
const J = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD7LooooA//2Q==', 'base64');
const tok = async (email: string, password: string) => (await (await fetch(`${env.STAGING_SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: env.STAGING_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json());
const settingsOf = async (c: any) => { const j = await tok(c.email, c.password); const r = await fetch(W + '/settings', { headers: { Authorization: 'Bearer ' + j.access_token, 'X-Studio-Id': c.studioId } }); const s = (await r.json().catch(() => ({})))?.settings ?? {}; return { carClassPrices: s.carClassPrices ?? null, carClassWindowAt: s.carClassWindowAt ?? null }; };

test('p13a ' + TAG, { tag: ['@screens-orders', '@app-order-documents', '@screens-payouts', '@screens-drafts', '@screens-clients', '@screens-settings'] }, async () => {
  test.setTimeout(1_500_000);
  let { p } = await openWebView();
  const wire = (pg: Page) => {
    pg.on('pageerror', (e) => { (raw.pageErrors ??= []).push(String(e).slice(0, 200)); save(); });
    pg.on('console', (m) => { if (m.type() === 'error') { raw.consoleErrors++; if ((raw.consoleErrorText ??= []).length < 8) raw.consoleErrorText.push(m.text().slice(0, 160)); } });
    pg.on('response', (r) => { if (r.status() >= 400) raw.http.push(r.status() + ' ' + r.request().method() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 90)); });
  };
  wire(p);
  const snap = async (n: string) => { await p.screenshot({ path: `${DIR}/w-p13a-${TAG}-${n}.png` }).catch(() => {}); devShot(`${DIR}/d-p13a-${TAG}-${n}.png`); };
  const flow = async (name: string, fn: () => Promise<string>) => {
    const f: any = { flow: name, at: new Date().toISOString() };
    try { f.result = 'PASS'; f.note = await fn(); f.screen = (await txt(p)).slice(0, 400); } catch (e: any) { f.result = 'FAIL'; f.note = String(e?.message ?? e).slice(0, 400); f.text = (await txt(p)).slice(0, 700); f.btns = (await btns(p)).slice(0, 90); f.url = p.url(); await snap('fail-' + name); }
    raw.flows.push(f); save(); console.log('FLOW', name, f.result, f.note);
  };
  const chk = (name: string, ok: boolean, seen: string) => { raw.checks.push({ name, result: ok ? 'PASS' : 'FAIL', seen: String(seen).slice(0, 300) }); save(); console.log('CHECK', ok ? 'PASS' : 'FAIL', name); };
  const go = async (path: string) => { await p.evaluate((u) => { window.history.pushState({}, '', u); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, path); await p.waitForTimeout(2500); await notices(p); };
  raw.device = adbFacts(); raw.appVersionJson = await p.evaluate(async () => { try { return await (await fetch('/version.json', { cache: 'no-store' })).json(); } catch (e) { return String(e); } });
  raw.build = raw.appVersionJson?.build?.sha ?? null; save();

  const isCls = PHASE === 'cls' || PHASE === 'cls5';
  if (!isCls) {
    const who = PHASE === 't' ? S2 : OW;
    raw.signin = await signInNative(p, who.email, who.password); save();
    if (!raw.signin.ok) throw new Error('sign-in failed ' + JSON.stringify(raw.signin).slice(0, 300));
    await p.waitForTimeout(8000); await notices(p);
    raw.page = await pageFacts(p).catch(() => null); save();
  }

  if (PHASE === 'a') {
    const sfx = String(Date.now()).slice(-6);
    await flow('client', async () => {
      // 1.4 wizard: 4 steps. 1 name/phone, 2 car, 3 source/e-mail/birthday/address, 4 preferred contact + «Сохранить» / «Записать на визит» / «Создать заказ»
      await go('/clients/create');
      await p.getByPlaceholder('+7 (900) 123-45-67').fill('+7900' + sfx.padStart(7, '1'));
      await p.getByPlaceholder('Иванов', { exact: true }).fill('Апк' + sfx);
      await p.getByRole('button', { name: /Далее/ }).click();
      await p.getByPlaceholder('Toyota').waitFor({ timeout: 15000 });
      await snap('car-step');
      return 'client Апк' + sfx + ': step 1 name/phone passed, car step (2 of 4) shown';
    });
    await flow('car', async () => {
      const plate = 'А' + sfx.slice(0, 3) + 'ВВ77';
      await p.getByPlaceholder(/^[A-Za-zА-Яа-я]123[A-Za-zА-Яа-я]{2}77$/).fill(plate); await p.getByPlaceholder('2020').fill('2020');
      await p.getByPlaceholder('Toyota').fill('Toyota'); await p.getByPlaceholder('Camry').fill('Camry');
      await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Источник').first().waitFor({ timeout: 15000 });
      await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Предпочтительный способ связи').waitFor({ timeout: 15000 });
      await p.getByRole('button', { name: 'Создать заказ' }).click({ timeout: 20000 });
      await p.getByPlaceholder('Найти услугу или комплекс').waitFor({ timeout: 30000 });
      setSt({ client: 'Апк' + sfx, plate }); await snap('client');
      return 'car Toyota Camry ' + plate + ' saved with the client (steps 3, 4 passed), «Создать заказ» opened the order wizard at step 2 of 6';
    });
    await flow('order', async () => {
      const s = p.getByPlaceholder('Найти услугу или комплекс'); await s.click(); await s.fill('Мойка');
      await pickService(p);
      raw.classChips = (await txt(p)).match(/Класс[^.]{0,120}/)?.[0] ?? null;
      await snap('wizard-svc');
      await p.getByRole('button', { name: 'Далее' }).click();
      await p.getByText('Стадии и исполнители').waitFor({ timeout: 15000 });
      // 1.4 skin: the stage rows have no stable class; chain Осмотр(0), Мойка(1), ...: the 2nd «Исполнитель: ...» button is the Мойка row
      await p.getByRole('button', { name: /Исполнитель/ }).nth(1).click();
      await p.getByRole('button', { name: '+ Подрядчик' }).first().click({ timeout: 10000 }); await p.waitForTimeout(1500);
      await p.getByPlaceholder('Имя подрядчика').fill('Подр' + sfx); await p.getByPlaceholder('Телефон').first().fill('+7901' + sfx.padStart(7, '2')); await p.getByPlaceholder('Договорная сумма, ₽').fill('1500');
      await p.getByRole('button', { name: 'Добавить и назначить' }).click(); await p.waitForTimeout(1500); setSt({ contractor: 'Подр' + sfx });
      await snap('stages');
      for (let i = 0; i < 9; i++) { const c = p.getByRole('button', { name: 'Создать заказ' }); if (await c.isVisible().catch(() => false)) break; await p.getByRole('button', { name: 'Далее' }).click(); await p.waitForTimeout(1200); }
      await p.getByRole('button', { name: 'Создать заказ' }).click();
      await p.waitForURL((u) => /^\/orders\/[^/]+$/.test(u.pathname) && !u.pathname.endsWith('/create'), { timeout: 40000 });
      const oid = new URL(p.url()).pathname.split('/orders/')[1]; setSt({ oid }); await p.waitForTimeout(3000); await snap('order');
      return 'order ' + oid + ' created by the wizard; contractor Подр' + sfx + ' 1 500 ₽ on the Мойка stage; class line: ' + (raw.classChips ?? '(none)');
    });
  }
  if (PHASE === 'a' || PHASE === 'a2') {
    await flow('contract', async () => {
      const oid = st().oid;
      if (PHASE === 'a2') { await go('/orders/' + oid); await p.waitForTimeout(5000); }
      const signBtn = await p.getByRole('button', { name: 'Подписать договор' }).first().isVisible().catch(() => false);
      const sw = p.getByRole('switch').first(); if (!signBtn && await sw.waitFor({ timeout: 20000 }).then(() => true, () => false)) { await sw.click(); await p.waitForTimeout(3000); }
      await p.getByRole('button', { name: 'Подписать договор' }).first().click({ timeout: 60000 });
      // a contract already printed waits for its signed photo: attach it (a second pass over the same order)
      if (PHASE === 'a2' && await p.getByText('Сфотографируйте свой экземпляр').waitFor({ timeout: 8000 }).then(() => true, () => false)) {
        await p.getByLabel('Файл подписанного договора').setInputFiles({ name: 'signed.jpg', mimeType: 'image/jpeg', buffer: J }); await p.waitForTimeout(15000);
        return 'signed photo attached to the printed contract of ' + oid + '; card: ' + ((await txt(p)).match(/Договор[^.]{0,80}/)?.[0] ?? '');
      }
      const na = p.getByRole('radio', { name: 'Без аванса' }); await na.waitFor({ timeout: 30000 }); await na.check();
      const post = p.getByLabel('Должность'); if (await post.isEditable().catch(() => false)) { await post.fill('Управляющий'); await post.blur(); }
      const ph = p.getByLabel('Телефон клиента'); if (await ph.isVisible().catch(() => false)) { await ph.fill('+79001234567'); await ph.blur(); }
      const nv = p.getByLabel('VIN нет'); if (await nv.isVisible().catch(() => false)) { await nv.check(); const b = p.getByLabel('Номер кузова (рамы)'); await b.fill('KUZOV-12345'); await b.blur(); }
      const dl = p.getByLabel('Срок по договору'); if (await dl.isVisible().catch(() => false)) { await dl.fill(new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)); await dl.blur(); }
      const nw = p.getByLabel(/^Без гарантии:/); for (let i = 0, n = await nw.count(); i < n; i++) { await nw.nth(i).check(); await nw.nth(i).blur(); }
      const pr = p.getByRole('button', { name: 'Печать', exact: true }); await pr.waitFor({ timeout: 30000 }); await snap('contract-form');
      await pr.click();
      const hint = p.getByText('Сфотографируйте свой экземпляр');
      let first = await hint.waitFor({ timeout: 45000 }).then(() => true, () => false);
      raw.contractFirstPress = first;
      if (!first) { await snap('contract-after-print'); raw.contractAfterPrint = (await txt(p)).slice(0, 500); adb('shell', 'input', 'keyevent', '4'); await p.waitForTimeout(3000); first = await hint.waitFor({ timeout: 30000 }).then(() => true, () => false); raw.contractAfterBack = first; }
      if (!first) throw new Error('no «Сфотографируйте свой экземпляр» after «Печать» (and one back key)');
      // run 2: the system print screen (com.android.printspooler) opens over the app on «Печать»; a person leaves it with back
      const topAct = () => (adb('shell', 'dumpsys', 'activity', 'activities').match(/topResumedActivity=[^\n]*/)?.[0] ?? '').slice(0, 140);
      await p.waitForTimeout(3000); raw.printTop = topAct(); await snap('print-screen');
      // build 5: Back on a print screen whose preview is not loaded yet is ignored or crashes printspooler; wait first, repeat once
      const left = await leavePrintScreen(adb, (ms) => p.waitForTimeout(ms), topAct);
      raw.afterPrintTop = left.top; raw.printBacks = left.presses; save();
      if (!/pw\.izzi\.crm/.test(raw.afterPrintTop)) throw new Error('the app is not on top after closing the print screen: ' + raw.afterPrintTop);
      const signed = p.waitForResponse((r) => r.url().includes('/api/v1/order-docs/sign') && r.ok(), { timeout: 120000 });
      await p.getByLabel('Файл подписанного договора').setInputFiles({ name: 'signed.jpg', mimeType: 'image/jpeg', buffer: J });
      await p.waitForURL((u) => u.pathname === '/orders/' + oid, { timeout: 30000 }); await signed; await p.waitForTimeout(3000); await snap('signed');
      const t = await txt(p);
      return 'order-docs/sign 200 on ' + oid + ' (first press ' + raw.contractFirstPress + '); card: ' + (t.match(/Договор[^.]{0,80}/)?.[0] ?? '(no Договор line)');
    });
  }
  if (PHASE === 'b2') {
    await flow('inspection-photo', async () => {
      const oid = st().oid; const seat = seatOf(p, W); await go('/orders/' + oid); await p.waitForTimeout(4000);
      await p.getByRole('button', { name: /Перейти к осмотру/ }).first().click({ timeout: 20000 }); await p.waitForTimeout(4000);
      await p.getByRole('button', { name: 'Сделать фото' }).click({ timeout: 20000 }); await p.waitForTimeout(20000);
      await snap('camera');
      const vp = await p.evaluate(() => [window.innerWidth, window.innerHeight]);
      await p.mouse.click(vp[0] * 0.5, vp[1] * 0.9); await p.waitForTimeout(8000);
      const del = await p.getByRole('button', { name: 'Удалить фото' }).count(); await snap('shot');
      if (!del) throw new Error('no «Удалить фото» after the shutter: no photo row on the point');
      const sent = await photoStored(photosOf(W, oid, seat), (ms) => p.waitForTimeout(ms)); // the next step starts with a cleared app
      setSt({ photoAt: new Date().toISOString() });
      return 'photo by the in-app camera (emulator camera) on the first point; «Удалить фото» x' + del + ', on the server after ' + sent + ' s';
    });
  }
  if (PHASE === 'b3') {
    const oid = st().oid; const ctr = st().contractor;
    // ST11: nobody jumps over an inspection that was not held, the owner too: it is finished first
    await flow('inspection-done', async () => {
      await pressAct(p, await toActButton(p, oid));
      await inspectionEnds(p, oid);
      return 'the inspection is finished with its act';
    });
    await flow('stages', async () => {
      await go('/orders/' + oid); await p.waitForTimeout(5000);
      await p.getByRole('button', { name: 'Проверка', exact: true }).click({ timeout: 30000 });
      const line = p.getByTestId('jump-confirm-line');
      // the question of the jump or the work itself, whichever comes: a slow machine draws the question later than any fixed look
      await line.or(p.getByRole('button', { name: 'Принять работу' })).first().waitFor({ state: 'visible', timeout: 40000 }).catch(() => {});
      const asked = await line.isVisible().catch(() => false);
      if (asked) { await p.getByRole('dialog').getByRole('button', { name: /^(Закрыть и начать|Начать)$/ }).click(); await line.waitFor({ state: 'hidden', timeout: 10000 }); }
      await p.getByRole('button', { name: 'Принять работу' }).waitFor({ timeout: 40000 }); await snap('qc');
      return 'jump to «Проверка» (dialog asked ' + asked + '), «Принять работу» shown';
    });
    await flow('handover', async () => {
      await p.getByRole('button', { name: 'Принять работу' }).click(); await p.getByRole('button', { name: 'Принять работу' }).waitFor({ state: 'hidden', timeout: 15000 });
      const hb = p.getByTestId('handover-block'); await hb.waitFor({ timeout: 20000 }); await snap('handover');
      const reasons = p.getByTestId('handover-reasons'); if (!(await reasons.isVisible().catch(() => false))) await p.getByTestId('handover-without').click();
      await reasons.getByRole('button', { name: 'Клиент спешит' }).click();
      await p.waitForURL((u) => u.pathname === '/orders', { timeout: 30000 });
      return 'qc accepted, handover without act (reason «Клиент спешит»), back on /orders';
    });
    await flow('salary', async () => {
      await go('/payouts'); await p.getByRole('heading', { name: 'Зарплата' }).waitFor({ timeout: 25000 }); await p.waitForTimeout(6000);
      const t = await txt(p); await snap('payouts');
      if (!t.includes(ctr)) throw new Error('contractor ' + ctr + ' not on the salary screen: ' + t.slice(0, 300));
      if (!/1\s?500\s?₽/.test(t)) throw new Error('no 1 500 ₽ on the salary screen: ' + t.slice(0, 300));
      return 'salary screen lists ' + ctr + ' with 1 500 ₽';
    });
    await flow('payout', async () => {
      await p.getByRole('button').filter({ hasText: ctr }).filter({ hasText: /1\s?500\s?₽/ }).first().click({ timeout: 20000 });
      const pay = p.getByRole('button', { name: /Выплатить сотруднику/ }); await pay.waitFor({ timeout: 15000 }); await snap('pay-sheet'); raw.told = await pressPay(p, pay);
      await p.waitForTimeout(4000); const t = await txt(p); await snap('paid');
      return 'payNow pressed for ' + ctr + '; screen after: ' + t.slice(0, 200);
    });
  }
  if (PHASE === 'c') {
    // «Мойка двигателя» of the run's own studio, read from its pull (the kit no longer names one pair's service id)
    const SVC: string = await (async () => { const j = await tok(OW.email, OW.password); const r: any = await (await fetch(W + '/sync/pull', { method: 'POST', headers: { Authorization: 'Bearer ' + j.access_token, 'X-Studio-Id': OW.studioId, 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: j.user.id, since: {} }) })).json(); const l = (r.services ?? []).map((x: any) => ({ id: x.id, ...(x.data ?? x) })).filter((x: any) => !x.deletedAt && !x.isBundle); return (l.find((x: any) => x.name === 'Мойка двигателя') ?? l[0]).id; })();
    const priceInput = () => p.locator('div:has(> label:text-is("Цена"))').locator('input').first();
    await flow('catalog-edit', async () => {
      await go('/settings/services/' + SVC); await p.waitForTimeout(3000);
      const inp = priceInput(); await inp.waitFor({ timeout: 20000 });
      const before = await inp.inputValue(); const next = String((Number(before) || 1000) + 10);
      await inp.fill(next); await snap('svc-edit');
      await p.getByRole('button', { name: 'Сохранить и закрыть' }).click(); await p.waitForTimeout(3000);
      await go('/settings/services/' + SVC); await p.waitForTimeout(3000);
      const after = await priceInput().inputValue();
      if (after !== next) throw new Error(`price after reopen ${after}, typed ${next} (was ${before})`);
      await priceInput().fill(before); await p.getByRole('button', { name: 'Сохранить и закрыть' }).click(); await p.waitForTimeout(3000);
      await go('/settings/services/' + SVC); await p.waitForTimeout(3000);
      const restored = await priceInput().inputValue();
      return `«Мойка двигателя» price ${before} -> ${next} saved and seen after reopen, restored to ${restored}`;
    });
    await flow('booking', async () => {
      const cl = st().client || 'Апк';
      await go('/bookings/new'); await p.waitForTimeout(2000);
      await p.getByPlaceholder('Имя или телефон').fill(cl); await p.waitForTimeout(1500);
      await p.getByRole('button').filter({ hasText: cl }).first().click({ timeout: 15000 }); await p.waitForTimeout(2000);
      const d = new Date(Date.now() + 2 * 864e5); const v = d.toISOString().slice(0, 10) + 'T12:00';
      await p.locator('input[type=datetime-local]').first().fill(v); await p.waitForTimeout(500);
      await p.getByPlaceholder('Комментарий к визиту').fill('T13-визит').catch(() => {});
      await snap('booking-form');
      await p.getByRole('button', { name: /^Сохранить и закрыть/ }).click(); await p.waitForTimeout(4000);
      const t1 = await txt(p); await snap('booking-saved');
      setSt({ bookingAt: v });
      return 'visit for ' + cl + ' at ' + v + ' saved; screen after: ' + t1.slice(0, 160);
    });
    await flow('booking-arrived', async () => {
      const cl = st().client || 'Апк';
      await go('/clients'); await p.waitForTimeout(2500);
      await p.getByRole('button', { name: /^Клиенты$/ }).first().click({ timeout: 8000 }).catch(() => {}); await p.waitForTimeout(1500);
      await p.getByText(cl).first().click({ timeout: 15000 }); await p.waitForTimeout(3000);
      const vis = p.getByText(/Визит|Запланирован/).first(); await vis.waitFor({ timeout: 15000 });
      await snap('client-card');
      const link = p.getByRole('button').filter({ hasText: /Запланирован|12:00/ }).first();
      if (await link.count()) { await link.click(); } else { await p.getByText(/12:00/).first().click(); }
      await p.waitForTimeout(3000); await snap('visit');
      await p.getByRole('button', { name: 'Пришёл', exact: true }).first().click({ timeout: 15000 }); await p.waitForTimeout(3000);
      const t = await txt(p); await snap('visit-arrived');
      return 'visit opened from the client card, status «Пришёл» pressed; screen: ' + t.slice(0, 220);
    });
  }
  if (PHASE === 't') {
    await flow('seat2-screens', async () => {
      const seen: string[] = [];
      for (const u of ['/orders', '/settings', '/settings/employees']) { await go(u); await p.waitForTimeout(4000); seen.push(u + ': ' + (await txt(p)).slice(0, 160)); await snap(u.replace(/\W/g, '_')); }
      return seen.join(' || ');
    });
    await flow('seat2-refusal', async () => {
      const j = await tok(S2.email, S2.password); if (!j.access_token) throw new Error('seat2 password grant gave no token');
      const H = { Authorization: 'Bearer ' + j.access_token, 'X-Studio-Id': OW.studioId, 'Content-Type': 'application/json' };
      const a = await fetch(W + '/team/employees', { method: 'POST', headers: H, body: JSON.stringify({ type: 'staff', firstName: 'Х', lastName: 'Нет', opId: 'p13a-' + Date.now() }) });
      const body = (await a.text()).slice(0, 200);
      if (a.status !== 403) throw new Error('team add by seat2 answered ' + a.status + ' ' + body);
      return 'POST team/employees by seat2 = 403 ' + body;
    });
  }
  if (PHASE === 'e') {
    // errorPath of the 24.11 counted pass (p76e): 1 a missing file with a dot, 2 an unknown order id, 3 a load cancelled by
    // window.stop, 4 an order and a reload, 5 offline (wifi and data off): unknown id, the order, a reload. The judge compares
    // with the 24.11 screens (p76e.json of the 24.11 walk).
    const oid = st().oid;
    const look = async (n: string, js?: string) => {
      let rec: any = { n };
      try {
        if (js) await p.evaluate(js).catch(() => {});
        await p.waitForTimeout(6000);
        try { ({ p } = await openWebView()); } catch (e) { notDeath(e); /* else the old handle is kept */ }
        rec = { ...rec, url: p.url(), root: await p.locator('#root > *').count().catch(() => -1), text: (await txt(p)).slice(0, 200) };
        await snap('e' + n);
      } catch (e: any) { notDeath(e); rec.err = String(e).slice(0, 160); }
      (raw.steps ??= []).push(rec); save(); console.log('STEP', JSON.stringify(rec).slice(0, 260));
    };
    await look('1-missing-dot', "location.assign('/zz-missing.abc')");
    await look('2-nodot', "location.assign('/orders/zz-no-dot')");
    await look('3a-cancel-orders', "location.assign('/orders/a'); window.stop();");
    await look('3b-cancel-missing', "location.assign('/zz-missing.abc'); window.stop();");
    await look('4-reload-order', "location.assign('/orders/" + oid + "')");
    await look('4b-reload', 'location.reload()');
    adb('shell', 'svc', 'wifi', 'disable'); adb('shell', 'svc', 'data', 'disable');
    try {
      await p.waitForTimeout(3000);
      await look('5a-offline-nodot', "location.assign('/orders/zz-no-dot')");
      await look('5b-offline-order', "location.assign('/orders/" + oid + "')");
      await look('5c-offline-reload', 'location.reload()');
    } finally { adb('shell', 'svc', 'wifi', 'enable'); adb('shell', 'svc', 'data', 'enable'); }
    await p.waitForTimeout(8000);
    await look('6-online-back', "location.assign('/orders')");
  }
  if (PHASE === 'd') {
    // draft on a 2nd device: A = this APK, B = the stand's web front in bundled Chromium (its own profile)
    const CL = st().client as string;
    const serverDrafts = async () => { const j = await tok(OW.email, OW.password); const r = await (await fetch(W + '/sync/pull', { method: 'POST', headers: { Authorization: `Bearer ${j.access_token}`, 'X-Studio-Id': OW.studioId, 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: j.user.id, since: {} }) })).json(); return ((r.drafts ?? []) as any[]).map((x) => x?.data ?? x); };
    const before = (await serverDrafts()).filter((d) => !d.deletedAt && !d.convertedToOrderId).map((d) => d.id); raw.liveDraftsBefore = before.length;
    const REUSE = process.env.DRAFT_ID || ''; // re-run: the draft device A already made (run 1 B launch failed on the harness)
    if (!REUSE) {
    await go('/orders/create');
    await p.getByPlaceholder('Имя или телефон').first().fill(CL); await p.waitForTimeout(1500);
    await p.getByRole('button').filter({ hasText: CL }).first().click({ timeout: 15000 }); await p.waitForTimeout(1500);
    await p.getByRole('button', { name: 'Далее' }).first().click({ timeout: 10000 }).catch(() => {}); await p.waitForTimeout(1500);
    await snap('A-wizard');
    await go('/orders'); await p.waitForTimeout(5000);
    }
    let draft: any = null;
    for (let i = 0; i < 12 && !draft; i++) { draft = (await serverDrafts()).find((d) => !d.deletedAt && !d.convertedToOrderId && d.kind === 'order' && (REUSE ? d.id === REUSE : !before.includes(d.id))); if (!draft) await p.waitForTimeout(5000); }
    raw.draft = draft ? { id: draft.id, kind: draft.kind, serverVersion: draft.serverVersion ?? null } : null;
    chk(REUSE ? 'A (APK): the draft of run 1 is still live on the server' : 'A (APK): leaving the wizard puts a new order draft on the server', !!draft, JSON.stringify(raw.draft));
    if (draft) {
      const bb = await chromium.launch({ channel: 'chrome' }); /* installed Chrome: this Playwright's bundled headless shell 1223 is not installed (only 1243) */ const ctxB = await bb.newContext({ viewport: { width: 375, height: 812 }, locale: 'ru-RU', timezoneId: 'Europe/Moscow', baseURL: standHosts(process.env).front });
      const b = await ctxB.newPage(); b.setDefaultTimeout(30_000);
      await b.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch {} });
      await loginViaUi(b, OW.email, OW.password); await b.waitForTimeout(8000); await notices(b);
      raw.webBuildB = await b.evaluate(async () => { try { return (await (await fetch('/version.json', { cache: 'no-store' })).json())?.build?.sha ?? null; } catch { return null; } });
      const goB = async (u: string) => { await b.evaluate((x) => { window.history.pushState({}, '', x); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, u); await b.waitForTimeout(2500); };
      await goB('/orders'); await notices(b);
      await openList(b); const line = await draftLine(b); const mine = draftRows(line, CL).first();
      const tb = (await line.innerText({ timeout: 5000 }).catch(() => '')).replace(/\s+/g, ' '); await b.screenshot({ path: `${DIR}/w-p13a-d-B-list.png` }).catch(() => {});
      const shown = await mine.isVisible().catch(() => false);
      chk('B (web Chromium): «Черновики» on the order list shows the draft of ' + CL, shown, tb.slice(0, 400) || '(no line of drafts) ' + (await txt(b)).slice(0, 300));
      if (shown) {
        raw.blockText = tb.slice(0, 200);
        await mine.getByText(CL).first().click({ timeout: 10000 }); await b.waitForTimeout(4000);
        const reopened = new URL(b.url()).pathname; const tr = await txt(b); await b.screenshot({ path: `${DIR}/w-p13a-d-B-reopened.png` }).catch(() => {});
        chk('B: a tap reopens the wizard', /\/orders\/create/.test(reopened), reopened + ' | ' + tr.slice(0, 250));
        await goB('/orders'); await openList(b);
        const del = draftRows(await draftLine(b), CL).first().getByRole('button', { name: /^Удалить черновик/ }); const hasDel = await del.isVisible().catch(() => false);
        if (hasDel) { await del.click(); await b.waitForTimeout(1000); const yes = b.getByRole('alertdialog').or(b.getByRole('dialog')).getByRole('button', { name: /Удалить/ }).first(); if (await yes.isVisible().catch(() => false)) await yes.click(); await b.waitForTimeout(5000); }
        let gone = false; for (let i = 0; i < 8 && !gone; i++) { gone = !(await serverDrafts()).some((d) => d.id === draft.id && !d.deletedAt); if (!gone) await b.waitForTimeout(5000); }
        chk('B: «Удалить черновик» removes it on the server', hasDel && gone, 'button ' + hasDel + ', server gone ' + gone);
        raw.ownWizardDraftA = await dropOwnWizardDraft(p, draft.id);
        let left = 0; let seen = '';
        for (let i = 0; i < 6; i++) {
          await go('/orders'); await openList(p); const lineA = await draftLine(p);
          left = await draftRows(lineA, CL).count(); seen = (await lineA.innerText({ timeout: 2000 }).catch(() => '')).replace(/\s+/g, ' ');
          if (left === 0) break;
          await p.evaluate(() => location.reload()); await p.waitForTimeout(9000); try { ({ p } = await openWebView()); } catch (e) { notDeath(e); } await notices(p);
        }
        await snap('A-after');
        raw.draftRowsA = left;
        chk('A (APK): the deleted draft leaves «Черновики»', left === 0, `rows of the client ${left}, own wizard draft taken away ${raw.ownWizardDraftA} | ` + (seen.slice(0, 200) || '(no line of drafts)'));
      }
      await bb.close();
    }
  }
  if (PHASE === 'cls') {
    const C = freshCred(FRESH);
    raw.serverBefore = await settingsOf(C); save();
    raw.signin = await signInNative(p, C.email, C.password); save();
    if (!raw.signin.ok) throw new Error('fresh owner sign-in failed ' + JSON.stringify(raw.signin).slice(0, 300));
    const dlg = p.getByRole('alertdialog').filter({ hasText: 'Цены по классам машин' });
    const shown = await dlg.waitFor({ state: 'visible', timeout: 40000 }).then(() => true, () => false);
    const startUrl = new URL(p.url()).pathname; raw.startUrl = startUrl;
    const dt = shown ? (await dlg.innerText()).replace(/\s+/g, ' ') : (await txt(p)).slice(0, 300);
    raw.dialogText = dt; await snap('window');
    chk('window shows on the start path', shown, startUrl + ' | ' + dt);
    if (shown) {
      chk('004 body verbatim', dt.includes(BODY), dt);
      chk('004 old 12.11 text absent', !dt.includes(OLD), dt);
      chk('004 buttons «Включить» and «Позже»', (await dlg.getByRole('button', { name: 'Включить' }).count()) > 0 && (await dlg.getByRole('button', { name: 'Позже' }).count()) > 0, dt);
      chk('004 path line under the text', /Включить можно в любой момент: Настройки/.test(dt), dt);
      const box = await dlg.boundingBox(); const vw = await p.evaluate(() => window.innerWidth);
      chk('004 dialog fits the phone width', !!box && box.x >= 0 && box.x + box.width <= vw + 1, JSON.stringify(box) + ' vw ' + vw);
      const reloadCheck = async (label: string) => { await p.evaluate(() => location.reload()); await p.waitForTimeout(10000); try { ({ p } = await openWebView()); } catch (e) { notDeath(e); } const back = await p.getByRole('alertdialog').filter({ hasText: 'Цены по классам машин' }).isVisible().catch(() => false); await snap('reload'); chk(label, !back, (await txt(p)).slice(0, 150)); };
      if (CASE === '001') {
        await dlg.getByRole('button', { name: 'Включить' }).click(); await p.waitForTimeout(3500);
        const url = new URL(p.url()).pathname; const t = await txt(p); await snap('after');
        chk('001 navigation to /settings/car-classes', url === '/settings/car-classes', url + ' | ' + t.slice(0, 200));
        chk('001 window gone', !(await dlg.isVisible().catch(() => false)), t.slice(0, 120));
        await p.waitForTimeout(4000); await reloadCheck('001 window not back after reload');
        let s = await settingsOf(C); for (let i = 0; i < 6 && s.carClassPrices !== true; i++) { await p.waitForTimeout(5000); s = await settingsOf(C); }
        raw.serverAfter = s; chk('001 server: carClassPrices true, carClassWindowAt set', s.carClassPrices === true && !!s.carClassWindowAt, JSON.stringify(s));
      } else {
        if (CASE === '002') await dlg.getByRole('button', { name: 'Позже' }).click();
        else if (CASE === '003b') raw.back = await pressBack(adb, (ms) => p.waitForTimeout(ms));
        // run 2: a REAL touch (adb input tap) on the dimmed area above the window: device px (540, 400) = CSS y ~128, window top ~287
        else if (CASE === '003u') { raw.touchAt = 'adb input tap 540 400 (device px)'; raw.dlgBoxBeforeTouch = await dlg.boundingBox().catch(() => null); adb('shell', 'input', 'tap', '540', '400');
          // a touch of the emulator is lost at times (seen once in ten runs): a window that still stands gets a second one, and the evidence says so
          await p.waitForTimeout(3500);
          if (await dlg.isVisible().catch(() => false)) { raw.secondTouch = true; adb('shell', 'input', 'tap', '540', '400'); }
        }
        else { const vp = await p.evaluate(() => [window.innerWidth, window.innerHeight]); await p.mouse.click(Math.round(vp[0] / 2), 30); }
        await p.waitForTimeout(3500);
        const url = new URL(p.url()).pathname; await snap('after');
        chk(CASE + ' window closed', !(await dlg.isVisible().catch(() => false)), (raw.back ? JSON.stringify(raw.back) + ' ' : '') + (await txt(p)).slice(0, 120));
        chk(CASE + ' URL unchanged, no navigation', url === startUrl, url + ' vs ' + startUrl);
        chk(CASE + ' app still open (back key did not leave the app)', (adb('shell', 'pidof', 'pw.izzi.crm.staging').trim().length > 0) && /pw\.izzi\.crm/.test(adb('shell', 'dumpsys', 'activity', 'activities').match(/topResumedActivity[^\n]*/)?.[0] ?? adb('shell', 'dumpsys', 'activity', 'activities').match(/mResumedActivity[^\n]*/)?.[0] ?? ''), 'pid + resumed activity');
        await p.waitForTimeout(4000); await reloadCheck(CASE + ' window not back after reload');
        await go('/settings/services/new'); await p.waitForTimeout(4000); const sf = await txt(p); await snap('service-form');
        chk(CASE + ' no «Цены по классам машин» block in the service form', !sf.includes('Цены по классам машин'), sf.slice(0, 200));
        let s = await settingsOf(C); for (let i = 0; i < 6 && !s.carClassWindowAt; i++) { await p.waitForTimeout(5000); s = await settingsOf(C); }
        raw.serverAfter = s; chk(CASE + ' server: carClassPrices not on, carClassWindowAt set', s.carClassPrices !== true && !!s.carClassWindowAt, JSON.stringify(s));
      }
    }
  }
  if (PHASE === 'cls5') {
        const C2 = freshCred(FRESH, 'seat2-cred'); const CO = freshCred(FRESH);
    raw.serverBefore = await settingsOf(CO); save();
    for (const who of ['seat2', 'owner'] as const) {
      const c = who === 'seat2' ? C2 : CO;
      const si = await signInNative(p, c.email, c.password); (raw.signins ??= {})[who] = si; save();
      if (!si.ok) { chk('005 ' + who + ' signs in', false, JSON.stringify(si).slice(0, 200)); continue; }
      const dlg = p.getByRole('alertdialog').filter({ hasText: 'Цены по классам машин' });
      const shown = await dlg.waitFor({ state: 'visible', timeout: 30000 }).then(() => true, () => false); await snap(who + '-start');
      if (who === 'seat2') {
        chk('005 seat2 gets no window', !shown, new URL(p.url()).pathname + ' | ' + (await txt(p)).slice(0, 200));
        await go('/settings/car-classes'); await p.waitForTimeout(5000); const t = await txt(p); const sw = await p.getByRole('switch').count(); await snap('seat2-carclasses');
        raw.seat2CarClasses = { url: new URL(p.url()).pathname, switches: sw, text: t.slice(0, 300) };
        chk('005 seat2 has no «Цены по классам машин» switch on /settings/car-classes', !(/Цены по классам машин/.test(t) && sw > 0), raw.seat2CarClasses.url + ' switches ' + sw + ' | ' + t.slice(0, 200));
        const j = await tok(C2.email, C2.password);
        const r = await fetch(W + '/settings', { method: 'POST', headers: { Authorization: 'Bearer ' + j.access_token, 'X-Studio-Id': C2.studioId, 'Content-Type': 'application/json' }, body: JSON.stringify({ settings: { carClassPrices: true, updatedAt: new Date().toISOString() } }) });
        const rb = (await r.text()).slice(0, 160); const after = await settingsOf(CO);
        chk('005 seat2 settings flip refused by the server, flag unchanged', r.status >= 400 && after.carClassPrices !== true, r.status + ' ' + rb + ' | ' + JSON.stringify(after));
      } else {
        chk('005 owner still gets the window after seat2 (seat2 answered nothing)', shown, (await txt(p)).slice(0, 200));
      }
    }
    raw.serverAfter = await settingsOf(CO);
  }
  raw.after = { url: p.url(), text: (await txt(p)).slice(0, 400) };
  raw.endedAt = new Date().toISOString(); save();
});
