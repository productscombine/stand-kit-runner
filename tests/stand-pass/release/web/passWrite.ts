// pass-1-4-web: WRITE flows on the web pair studio «Стенд Сайт» (stand-web.owner), the p77 chain of the 24.11 counted pass
// plus catalog edit and booking. P14_PHASE=a (client+car, order wizard, contract) | b2 (inspection photo, fake camera) |
// b3 (stages, handover, salary, payout) | c (catalog edit, booking) | t (seat2: screens + server refusal of team add).
// ENGINE tag goes into the output names (chrome | webkit). Outputs: tests/stand-pass/out/.
import { onPageError } from '../airOff';
import { phoneUA } from './standEnv.ts';
import { webkit, devices, type Page } from '@playwright/test';
import { test } from '../shard';
import { account, studioAccount, PAIR_OWNER, PAIR_SEAT2 } from '../accounts';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { loginViaUi } from './loginViaUi';
import { dropOwnOrder } from '../../shellWalk';
import { fileURLToPath } from 'node:url';
import { outDir } from '../../standPass.ts';
import { standHosts } from '../../../../scripts/lib/stagingVmDeploy.mjs';
import { pickService } from '../../pickService.ts';
import { pressPay } from '../payPress';
import { inspectionEnds } from '../inspectionEnd';
import { photosOf, photoStored, seatOf } from '../photoStored';


const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOSTS = standHosts(process.env);
// STAGING_SUPABASE_URL / ANON_KEY: the .env.local of the repo root, or STAND_PASS_ENV
const envFile = (): Record<string, string> => Object.fromEntries(fs.readFileSync(process.env.STAND_PASS_ENV || path.resolve(HERE, '../../../../.env.local'), 'utf8').split(/\r?\n/).filter((l) => /^STAGING_SUPABASE_(URL|ANON_KEY)=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
const DIR = outDir();
// P14_ACCOUNT: another studio's account file (a seed.ts «stress» studio carries long names); P14_SERVICE and P14_CONTRACTOR: the work searched in the wizard and the executor's name.
const OW: any = process.env.P14_ACCOUNT ? studioAccount(path.dirname(process.env.P14_ACCOUNT), path.basename(process.env.P14_ACCOUNT, '.json')) : account(PAIR_OWNER);
const SERVICE = process.env.P14_SERVICE || 'Мойка';
const CONTRACTOR = process.env.P14_CONTRACTOR || 'Подр';
const S2: any = account(PAIR_SEAT2);
const PHASE = process.env.P14_PHASE || 'a';
const ENG = process.env.P14_ENGINE || 'chrome';
const OUT = `${DIR}/p14w-${ENG}-${PHASE}.json`;
const ST = `${DIR}/p14w-${ENG}-state.json`;
const W = `${HOSTS.api}/api/v1`;
const dismissNotices = async (p: Page) => { for (const n of ['Позже', 'Понятно', 'Не сейчас']) { const b = p.getByRole('button', { name: n, exact: true }).first(); /* run 2: exact, the substring «Позже» pressed «Подписать позже» in run 1 */ if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); } };
const raw: any = { phase: PHASE, engine: ENG, startedAt: new Date().toISOString(), flows: [], http: [], consoleErrors: 0 };
const save = () => { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(raw, null, 1)); };
const st = () => { try { return JSON.parse(fs.readFileSync(ST, 'utf8')); } catch { return {}; } };
const setSt = (o: any) => fs.writeFileSync(ST, JSON.stringify({ ...st(), ...o }, null, 1));
const txt = async (p: Page) => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const btns = (p: Page) => p.getByRole('button').evaluateAll((e) => e.map((x) => (x.getAttribute('aria-label') || x.textContent || '').trim().slice(0, 40)).filter(Boolean)).catch(() => []);
const J = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD7LooooA//2Q==', 'base64');

// run 2: P14_PERSIST=1 walks in a PERSISTENT WebKit profile (an ephemeral Playwright WebKit context refuses Blobs in IndexedDB: out/p14-idbprobe.json).
const PERSIST = process.env.P14_PERSIST === '1';
test('p14w ' + ENG + ' ' + PHASE + (PERSIST ? ' persist' : ''), { tag: ['@screens-clients', '@screens-orders', '@screens-payouts', '@screens-settings', '@screens-bookings'] }, async ({ page: fixturePage, baseURL }) => {
  const pctx = PERSIST ? await webkit.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'p14wk-')), { ...devices['iPhone 15'], ...phoneUA('webkit'), baseURL, locale: 'ru-RU', timezoneId: 'Europe/Moscow' }) : null;
  const p = pctx ? (pctx.pages()[0] ?? await pctx.newPage()) : fixturePage;
  if (pctx) { p.setDefaultTimeout(30_000); p.setDefaultNavigationTimeout(60_000); raw.persistentProfile = true; }
  test.setTimeout(900_000);
  await p.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch {} });
  onPageError(p, (e) => { (raw.pageErrors ??= []).push(String(e).slice(0, 200)); save(); });
  p.on('console', (m) => { if (m.type() === 'error') raw.consoleErrors++; if (/contract|print|печат/i.test(m.text())) (raw.consoleNotes ??= []).push(m.type() + ' ' + m.text().slice(0, 200)); });
  p.on('response', (r) => { if (r.status() >= 400) raw.http.push(r.status() + ' ' + r.request().method() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 90)); });
  const snap = (n: string) => p.screenshot({ path: `${DIR}/w-p14w-${ENG}-${PHASE}-${n}.png` }).catch(() => {});
  const flow = async (name: string, fn: () => Promise<string>) => {
    if (process.env.P14_ONLY && process.env.P14_ONLY !== name) return;
    const f: any = { flow: name, at: new Date().toISOString() };
    try { f.result = 'PASS'; f.note = await fn(); f.screen = (await txt(p)).slice(0, 400); } catch (e: any) { f.result = 'FAIL'; f.note = String(e?.message ?? e).slice(0, 400); f.text = (await txt(p)).slice(0, 700); f.btns = (await btns(p)).slice(0, 90); f.url = p.url(); await snap('fail-' + name); }
    raw.flows.push(f); save(); console.log('FLOW', name, f.result, f.note);
  };
  const go = async (path: string) => { await p.evaluate((u) => { window.history.pushState({}, '', u); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, path); await p.waitForTimeout(2500); await dismissNotices(p); };
  const who = PHASE === 't' ? S2 : OW;
  await loginViaUi(p, who.email, who.password); raw.signin = { ok: true, as: PHASE === 't' ? 'seat2' : 'owner' }; save();
  await p.waitForTimeout(8000); await dismissNotices(p);
  raw.build = await p.evaluate(async () => { try { return (await (await fetch('/version.json', { cache: 'no-store' })).json())?.build?.sha ?? null; } catch { return null; } });

  if (PHASE === 'a') {
    const sfx = String(Date.now()).slice(-6);
    await flow('client', async () => {
      // 1.4 wizard: step 1 name/phone (blacklist check on Далее), step 2 vehicle, step 3 contact source, step 4 extras; last step Сохранить / Записать на визит / Создать заказ.
      await go('/clients/create');
      await p.getByPlaceholder('+7 (900) 123-45-67').fill('+7900' + sfx.padStart(7, '1'));
      await p.getByPlaceholder('Иванов', { exact: true }).fill('Тринад' + sfx);
      await p.getByRole('button', { name: /Далее/ }).click();
      await p.getByPlaceholder('А123ВВ77').waitFor({ timeout: 15000 });
      raw.step2 = (await txt(p)).slice(0, 300);
      await snap('car-step');
      return 'client Тринад' + sfx + ': step 1 (name/phone, blacklist check) passed, vehicle step shown';
    });
    await flow('car', async () => {
      const plate = 'А' + sfx.slice(0, 3) + 'ВВ77';
      await p.getByPlaceholder('А123ВВ77').fill(plate); await p.getByPlaceholder('2020').fill('2020');
      await p.getByPlaceholder('Toyota').fill('Toyota'); await p.getByPlaceholder('Camry').fill('Camry');
      await p.getByRole('button', { name: /Далее/ }).click();
      await p.getByText('Источник').first().waitFor({ timeout: 15000 });
      await p.getByRole('button', { name: /Далее/ }).click();
      await p.getByRole('button', { name: 'Создать заказ' }).click({ timeout: 20000 });
      await p.getByPlaceholder('Найти услугу или комплекс').waitFor({ timeout: 30000 });
      setSt({ client: 'Тринад' + sfx, plate }); await snap('client');
      return 'car Toyota Camry ' + plate + ' saved with the client (steps 2-4), «Создать заказ» opened the order wizard';
    });
    await flow('order', async () => {
      const s = p.getByPlaceholder('Найти услугу или комплекс'); await s.click(); await s.fill(SERVICE);
      await pickService(p, new RegExp(SERVICE + '.*₽'));
      raw.classChips = (await txt(p)).match(/Класс[^.]{0,120}/)?.[0] ?? null;
      await snap('wizard-svc');
      await p.getByRole('button', { name: 'Далее' }).click();
      await p.getByText('Стадии и исполнители').waitFor({ timeout: 15000 });
      // 1.4 skin: the stage row is a button «Исполнитель: не назначен»; the 2nd one is «Мойка» (1st = Осмотр)
      await p.getByRole('button', { name: /Исполнитель/ }).nth(1).click(); await p.waitForTimeout(1500); await snap('stage-assign');
      await p.getByRole('button', { name: '+ Подрядчик' }).first().click({ timeout: 10000 }); await p.waitForTimeout(1500);
      await p.getByPlaceholder('Имя подрядчика').fill(CONTRACTOR + sfx); await p.getByPlaceholder('Телефон').first().fill('+7901' + sfx.padStart(7, '2')); await p.getByPlaceholder('Договорная сумма, ₽').fill('1500');
      await p.getByRole('button', { name: 'Добавить и назначить' }).click(); await p.waitForTimeout(1500); setSt({ contractor: CONTRACTOR + sfx });
      await snap('stages');
      for (let i = 0; i < 9; i++) { const c = p.getByRole('button', { name: 'Создать заказ' }); if (await c.isVisible().catch(() => false)) break; await p.getByRole('button', { name: 'Далее' }).click(); await p.waitForTimeout(1200); }
      await p.getByRole('button', { name: 'Создать заказ' }).click();
      await p.waitForURL((u) => /^\/orders\/[^/]+$/.test(u.pathname) && !u.pathname.endsWith('/create'), { timeout: 40000 });
      const oid = new URL(p.url()).pathname.split('/orders/')[1]; setSt({ oid }); await p.waitForTimeout(3000); await snap('order');
      return 'order ' + oid + ' created by the wizard; contractor ' + CONTRACTOR + sfx + ' 1 500 ₽ on the second stage of «' + SERVICE + '»';
    });
  }
  if (PHASE === 'a' || PHASE === 'a2') {
    await flow('contract', async () => {
      const oid = st().oid;
      if (PHASE === 'a2') { await go('/orders/' + oid); await p.waitForTimeout(5000); }
      const signBtn = await p.getByRole('button', { name: 'Подписать договор' }).first().isVisible().catch(() => false);
      const sw = p.getByRole('switch').first(); if (!signBtn && await sw.waitFor({ timeout: 20000 }).then(() => true, () => false)) { await sw.click(); await p.waitForTimeout(3000); }
      await p.getByRole('button', { name: 'Подписать договор' }).first().click({ timeout: 60000 });
      const na = p.getByRole('radio', { name: 'Без аванса' }); await na.waitFor({ timeout: 30000 }); await na.check();
      const post = p.getByLabel('Должность'); if (await post.isEditable().catch(() => false)) { await post.fill('Управляющий'); await post.blur(); }
      const ph = p.getByLabel('Телефон клиента'); if (await ph.isVisible().catch(() => false)) { await ph.fill('+79001234567'); await ph.blur(); }
      const nv = p.getByLabel('VIN нет'); if (await nv.isVisible().catch(() => false)) { await nv.check(); const b = p.getByLabel('Номер кузова (рамы)'); await b.fill('KUZOV-12345'); await b.blur(); }
      const dl = p.getByLabel('Срок по договору'); if (await dl.isVisible().catch(() => false)) { await dl.fill(new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)); await dl.blur(); }
      const nw = p.getByLabel(/^Без гарантии:/); for (let i = 0, n = await nw.count(); i < n; i++) { await nw.nth(i).check(); await nw.nth(i).blur(); }
      await p.evaluate(() => { window.open = () => null; });
      const pr = p.getByRole('button', { name: 'Печать', exact: true }); await pr.waitFor({ timeout: 30000 });
      // run 2 diagnostics (WebKit FAIL of run 1): the gate state before and after «Печать», then one second press after a blur.
      const gate = async () => ({ ariaDisabled: await pr.getAttribute('aria-disabled').catch(() => null), marks: await p.locator('[data-gap-mark="on"]').count(),
        gapsWindow: await p.getByTestId('gaps-window').innerText().catch(() => null), needSection: await p.getByText('Не хватает для договора').count(),
        frame: await p.getByLabel('Номер кузова (рамы)').inputValue().catch(() => null), tail: (await txt(p)).slice(-700) });
      const diag: any = (raw.contractDiag = { before: await gate() }); save();
      await pr.click();
      const hint = p.getByText('Сфотографируйте свой экземпляр');
      const first = await hint.waitFor({ timeout: 60000 }).then(() => true, () => false);
      diag.firstPress = first; if (!first) { diag.afterFirst = await gate(); await snap('contract-after-first'); save(); }
      if (!first) {
        await p.keyboard.press('Escape').catch(() => {}); await p.getByRole('heading', { name: 'Договор' }).first().click().catch(() => {});
        await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.()); await p.waitForTimeout(2000);
        diag.beforeSecond = await gate(); await pr.click();
        diag.secondPress = await hint.waitFor({ timeout: 60000 }).then(() => true, () => false); if (!diag.secondPress) diag.afterSecond = await gate(); save();
        if (!diag.secondPress) throw new Error('no «Сфотографируйте свой экземпляр» after two presses of «Печать»');
      }
      const signed = p.waitForResponse((r) => r.url().includes('/api/v1/order-docs/sign') && r.ok(), { timeout: 120000 });
      await p.getByLabel('Файл подписанного договора').setInputFiles({ name: 'signed.jpg', mimeType: 'image/jpeg', buffer: J });
      await p.waitForURL((u) => u.pathname === '/orders/' + oid, { timeout: 30000 }); await signed; await p.waitForTimeout(3000); await snap('signed');
      const t = await txt(p);
      return 'first press ' + diag.firstPress + (diag.firstPress ? '' : ', second press ' + diag.secondPress) + '; order-docs/sign 200 on ' + oid + '; card: ' + (t.match(/Договор[^.]{0,80}/)?.[0] ?? '(no Договор line)');
    });
  }
  if (PHASE === 'b2') {
    await flow('inspection-photo', async () => {
      const oid = st().oid; const seat = seatOf(p, W); await go('/orders/' + oid); await p.waitForTimeout(4000);
      await p.getByRole('button', { name: /Перейти к осмотру/ }).first().click({ timeout: 20000 }); await p.waitForTimeout(4000);
      await p.getByRole('button', { name: 'Сделать фото' }).click({ timeout: 20000 }); await p.waitForTimeout(20000);
      const vp = await p.evaluate(() => [window.innerWidth, window.innerHeight]);
      await p.mouse.click(vp[0] * 0.5, vp[1] * 0.9); await p.waitForTimeout(7000);
      const del = await p.getByRole('button', { name: 'Удалить фото' }).count(); await snap('shot');
      if (!del) throw new Error('no «Удалить фото» after the shutter: no photo row on the point');
      const sent = await photoStored(photosOf(W, oid, seat), (ms) => p.waitForTimeout(ms)); // the next step is another browser
      return 'photo by the in-app camera (fake device feed) on the first point; «Удалить фото» x' + del + ', on the server after ' + sent + ' s';
    });
  }
  if (PHASE === 'b3') {
    const oid = st().oid; const ctr = st().contractor;
    await flow('stages', async () => {
      // 1.5 (jump-undone-inspection-2212): no role jumps an undone inspection; the tap says so and sends nothing. Then the
      // inspection is completed by its own screen, and the jump goes on.
      await go('/orders/' + oid); await p.waitForTimeout(5000);
      await p.getByRole('button', { name: 'Проверка', exact: true }).click({ timeout: 30000 });
      const refused = await p.getByText('Сначала проведите осмотр').first().waitFor({ timeout: 8000 }).then(() => true, () => false); await snap('jump-refused');
      raw.jumpRefused = refused; if (!refused) throw new Error('a jump over an undone inspection said no «Сначала проведите осмотр»');
      await go('/orders/' + oid + '/inspection/checklist'); await p.waitForTimeout(3000);
      const km = p.locator('input[inputmode=numeric]').first(); await km.fill('12345'); await km.blur();
      await p.getByRole('button', { name: 'Сформировать акт' }).click({ timeout: 20000 }); await p.waitForTimeout(3000); await snap('inspection-finish');
      for (let i = 0; i < 4; i++) { const more = p.getByRole('button', { name: /^(Всё равно завершить|Завершить всё равно|Завершить без фото|Завершить без договора|Продолжить без договора|Без договора|Позже|Подписать позже|Завершить осмотр)$/ }).first(); if (!(await more.isVisible().catch(() => false))) break; await more.click(); await p.waitForTimeout(3000); }
      await inspectionEnds(p, oid); await p.waitForTimeout(3000); await snap('inspection-done'); raw.inspectionAfter = p.url().replace(/^https?:\/\/[^/]+/, '');
      await go('/orders/' + oid); await p.waitForTimeout(5000);
      await p.getByRole('button', { name: 'Проверка', exact: true }).click({ timeout: 30000 });
      const line = p.getByTestId('jump-confirm-line'); const asked = await line.waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false);
      // the window takes no press in its first moment (justOpened.ts of the app): a person reads it first, so does the walk
      if (asked) { await p.waitForTimeout(1200); await p.getByRole('dialog').getByRole('button', { name: /^(Закрыть и начать|Начать)$/ }).click(); await line.waitFor({ state: 'hidden', timeout: 10000 }); }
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
      const pay = p.getByRole('button', { name: /Выплатить сотруднику/ }); await pay.waitFor({ timeout: 15000 }); raw.told = await pressPay(p, pay);
      await p.waitForTimeout(4000); const t = await txt(p); await snap('paid');
      return 'payNow pressed for ' + ctr + '; screen after: ' + t.slice(0, 200);
    });
  }
  if (PHASE === 'c') try {
    const SVC = process.env.P14_SVC; // «Мойка двигателя» of the pair: what web-full/seedPair.ts prints
    const priceInput = () => p.locator('div:has(> label:text-is("Цена"))').locator('input').first();
    if (!SVC) { raw.flows.push({ flow: 'catalog-edit', result: 'COULD-NOT-CHECK', note: 'no P14_SVC' }); save(); console.log('FLOW catalog-edit COULD-NOT-CHECK no P14_SVC'); }
    else await flow('catalog-edit', async () => {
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
      const cl = st().client || 'Тринад';
      await go('/bookings/new'); await p.waitForTimeout(2000);
      await p.getByPlaceholder('Имя или телефон').fill(cl); await p.waitForTimeout(1500);
      await p.getByRole('button').filter({ hasText: cl }).first().click({ timeout: 15000 }); await p.waitForTimeout(2000);
      const d = new Date(Date.now() + 2 * 864e5); const v = d.toISOString().slice(0, 10) + 'T11:00';
      await p.locator('input[type=datetime-local]').first().fill(v); await p.waitForTimeout(500);
      await p.getByPlaceholder('Комментарий к визиту').fill('T13-визит').catch(() => {});
      await snap('booking-form');
      await p.getByRole('button', { name: /^Сохранить и закрыть/ }).click(); await p.waitForTimeout(4000);
      const t1 = await txt(p); await snap('booking-saved');
      setSt({ bookingAt: v });
      return 'visit for ' + cl + ' at ' + v + ' saved; screen after: ' + t1.slice(0, 160);
    });
    await flow('booking-arrived', async () => {
      const cl = st().client || 'Тринад';
      await go('/orders/' + st().oid); await p.waitForTimeout(3000);
      await p.getByText(cl).first().click({ timeout: 15000 }); await p.waitForTimeout(3000);
      const vis = p.getByText(/Визит|Запланирован/).first(); await vis.waitFor({ timeout: 15000 });
      await snap('client-card');
      const link = p.getByRole('button').filter({ hasText: /Запланирован|11:00/ }).first();
      if (await link.count()) { await link.click(); } else { await p.getByText(/11:00/).first().click(); }
      await p.waitForTimeout(3000); await snap('visit');
      await p.getByRole('button', { name: 'Пришёл', exact: true }).first().click({ timeout: 15000 }); await p.waitForTimeout(3000);
      const t = await txt(p); await snap('visit-arrived');
      return 'visit opened from the client card, status «Пришёл» pressed; screen: ' + t.slice(0, 220);
    });
  } finally {
    // the order of the chain a -> b2 -> b3 -> c is dropped here. A handed-over order has no «Удалить заказ» (dropped false): it stays on the throwaway studio.
    const oid = st().oid; if (oid) { raw.dropped = { oid, gone: await dropOwnOrder({ p } as any, oid).catch(() => false) }; save(); console.log('DROPPED', JSON.stringify(raw.dropped)); }
  }
  if (PHASE === 't') {
    await flow('seat2-screens', async () => {
      const seen: string[] = [];
      for (const u of ['/orders', '/settings', '/settings/employees']) { await go(u); await p.waitForTimeout(4000); seen.push(u + ': ' + (await txt(p)).slice(0, 160)); await snap(u.replace(/\W/g, '_')); }
      return seen.join(' || ');
    });
    await flow('seat2-refusal', async () => {
      // run 2: the app keeps its session in IndexedDB, not localStorage (run 1 harness miss); seat2 signs in by password grant.
      const env: any = envFile();
      const tr = await fetch(`${env.STAGING_SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: env.STAGING_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: S2.email, password: S2.password }) });
      const tok = (await tr.json().catch(() => ({})))?.access_token;
      if (!tok) throw new Error('seat2 password grant gave no token: ' + tr.status);
      const addBtn = await p.getByRole('button', { name: /Добавить|Пригласить/ }).count();
      raw.seat2AddButtonsOnTeam = addBtn;
      const H = { Authorization: 'Bearer ' + tok, 'X-Studio-Id': OW.studioId, 'Content-Type': 'application/json' };
      const a = await fetch(W + '/team/employees', { method: 'POST', headers: H, body: JSON.stringify({ type: 'staff', firstName: 'Х', lastName: 'Нет', opId: 'p14t-' + Date.now() }) });
      const body = (await a.text()).slice(0, 200);
      if (a.status !== 403) throw new Error('team add by seat2 answered ' + a.status + ' ' + body);
      return 'POST team/employees by seat2 = 403 ' + body;
    });
  }
  raw.after = { url: p.url(), text: (await txt(p)).slice(0, 500) };
  raw.endedAt = new Date().toISOString(); save();
  if (pctx) await pctx.close();
});
