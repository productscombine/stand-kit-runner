// Part 64 write pass (letter 1926), APK: the owner of the throwaway studio presses the chain by UI on the emulator. P72_PHASE=a (client, order, contract) | b (inspection photo, stages, handover, salary, payout)
import { type Page } from '@playwright/test';
import { test, isNative, leaveField, nativeOnlyStep, signIn, webFrame } from './kit';
import fs from 'node:fs';
import { standAccount, evidence, sharedState, setSharedState } from './standPass';
import { p77Verdict } from './p77Verdict';
// the client flow of phase a walks the create wizard through clientAnchors.ts (stand-walks-client-card-1912): the page order
// and the button of the last page are the ones standWalkAnchors.test.tsx finds on the real CreateClient
import { WIZARD_CREATE_ORDER, WIZARD_FIELDS, WIZARD_NEXT, WIZARD_ROUTE, WIZARD_STEPS, type WizardStep } from './clientAnchors';
import { pickService } from './pickService';
const dismissNotices=async(p:Page)=>{for(const n of ['Позже','Понятно','Не сейчас']){const b=p.getByRole('button',{name:n}).first();if(await b.isVisible().catch(()=>false))await b.click().catch(()=>{});}};
const PHASE = process.env.P72_PHASE || 'a';
const OUT = evidence(`p77-web-${PHASE}.json`);
const J = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD7LooooA//2Q==', 'base64');
const raw: any = { phase: PHASE, startedAt: new Date().toISOString(), flows: [] };
const save = () => fs.writeFileSync(OUT, JSON.stringify(raw, null, 1));
// The order this walk makes is shared with p77v (standPass.ts WALK_ORDER): one reader and writer for both.
const st = sharedState;
const setSt = setSharedState;
const txt = async (p: Page) => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const btns = (p: Page) => p.getByRole('button').evaluateAll((e) => e.map((x) => (x.getAttribute('aria-label') || x.textContent || '').trim().slice(0, 40)).filter(Boolean)).catch(() => []);

test('p77 web ' + PHASE, async ({ app: p }) => {
  const OW = standAccount('ntowner2'); // read in the test, so listing the kit needs no account file
  test.setTimeout(900_000); await webFrame(p);
  p.on('pageerror', (e) => (raw.pageErrors ??= []).push(String(e).slice(0, 160)));
  const snap = (n: string) => p.screenshot({ path: evidence(`w-p77-web-${PHASE}-${n}.png`) }).catch(() => {});
  const flow = async (name: string, fn: () => Promise<string>) => {
    const f: any = { flow: name, at: new Date().toISOString() };
    try { f.result = 'PASS'; f.note = await fn(); } catch (e: any) {
      // a native-only step on android (kit.ts): named, not a FAIL of the flow
      if (e?.name === 'NativeOnlyStop' || /^native-only on android/.test(String(e?.message))) { f.result = 'NOT EXERCISED'; f.note = String(e.message); raw.flows.push(f); save(); console.log('FLOW', name, f.result, f.note); return; } f.result = 'FAIL'; f.note = String(e?.message ?? e).slice(0, 800); f.text = (await txt(p)).slice(0, 500); f.saw = `${new URL(p.url()).pathname}: ${f.text}`.slice(0, 200); f.btns = (await btns(p)).slice(0, 90); await snap('fail-' + name); }
    raw.flows.push(f); save(); console.log('FLOW', name, f.result, f.note);
  };
  const go = async (path: string) => { await p.evaluate((u) => { window.history.pushState({}, '', u); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, path); await p.waitForTimeout(2500); await dismissNotices(p); };
  await signIn(p, OW.email, OW.password); const si:any = { ok: true, native: isNative(p) }; raw.signin = si; save(); if (!si.ok) throw new Error('sign-in failed ' + JSON.stringify(si));
  await p.waitForTimeout(8000); await dismissNotices(p);

  if (PHASE === 'a' || PHASE === 'a2') {
    const sfx = String(Date.now()).slice(-6);
    if (PHASE === 'a') await flow('client', async () => {
      await go(WIZARD_ROUTE);
      const page = (s: WizardStep) => (s.placeholder ? p.getByPlaceholder(s.placeholder, { exact: true }) : s.label ? p.getByLabel(s.label, { exact: true }) : p.getByText(s.text!, { exact: true })).first();
      const [first, ...rest] = WIZARD_STEPS;
      await page(first).waitFor({ timeout: 30000 });
      await p.getByPlaceholder(WIZARD_FIELDS.phone).fill('+7900' + sfx.padStart(7, '1'));
      await p.getByPlaceholder(WIZARD_FIELDS.surname, { exact: true }).fill('Апк' + sfx);
      for (const s of rest) {
        await leaveField(p);
        await p.getByRole('button', { name: WIZARD_NEXT }).click();
        await page(s).waitFor({ timeout: 15000 }).catch((e) => { throw new Error(`wizard page «${s.page}» did not come after «Далее»: ${String(e?.message ?? e).slice(0, 120)}`); });
        if (s.page === 'car') {
          await p.getByPlaceholder(WIZARD_FIELDS.plate).fill('А' + sfx.slice(0, 3) + 'ВВ77'); await p.getByPlaceholder(WIZARD_FIELDS.year).fill('2020');
          await p.getByPlaceholder(WIZARD_FIELDS.brand).fill('Toyota'); await p.getByPlaceholder(WIZARD_FIELDS.model).fill('Camry');
        }
      }
      await p.getByRole('button', { name: WIZARD_CREATE_ORDER, exact: true }).click({ timeout: 20000 });
      await p.getByPlaceholder('Найти услугу или комплекс').waitFor({ timeout: 30000 });
      setSt({ client: 'Апк' + sfx }); await snap('client');
      return 'client Апк' + sfx + ' created, wizard opened';
    });
    if (PHASE === 'a') await flow('order', async () => {
      const s = p.getByPlaceholder('Найти услугу или комплекс'); await s.click(); await s.fill('Мойка'); await leaveField(p);
      await pickService(p);
      await p.getByRole('button', { name: 'Далее' }).click();
      await p.getByText('Стадии и исполнители').waitFor({ timeout: 15000 });
      // the row of the stage: the innermost box that holds the text of the service and the button «Исполнитель», no class of it
      const ROW = 'contains(normalize-space(.), "Мойка") and .//button[contains(normalize-space(.), "Исполнитель")]';
      const row = p.locator(`xpath=//*[${ROW}][not(.//*[${ROW}])]`).first();
      await row.getByRole('button', { name: /Исполнитель/ }).click();
      await row.getByRole('button', { name: '+ Подрядчик' }).first().click({ timeout: 10000 }); await p.waitForTimeout(1500);
      await p.getByPlaceholder('Имя подрядчика').fill('Подр' + sfx); await p.getByPlaceholder('Телефон').first().fill('+7901' + sfx.padStart(7, '2')); await p.getByPlaceholder('Договорная сумма, ₽').fill('1500'); await leaveField(p);
      await p.getByRole('button', { name: 'Добавить и назначить' }).click(); await p.waitForTimeout(1500); setSt({ contractor: 'Подр' + sfx });
      await snap('stages');
      for (let i = 0; i < 9; i++) { const c = p.getByRole('button', { name: 'Создать заказ' }); if (await c.isVisible().catch(() => false)) break; await p.getByRole('button', { name: 'Далее' }).click(); await p.waitForTimeout(1200); }
      await p.getByRole('button', { name: 'Создать заказ' }).click();
      await p.waitForURL((u) => /^\/orders\/[^/]+$/.test(u.pathname) && !u.pathname.endsWith('/create'), { timeout: 40000 });
      const oid = new URL(p.url()).pathname.split('/orders/')[1]; setSt({ oid, closedBy: null, closedOid: null }); await snap('order');
      return 'order ' + oid;
    });
    await flow('contract', async () => {
      const oid = st().oid; if (PHASE === 'a2') { await go('/orders/' + oid); await p.waitForTimeout(4000); }
      const sw = p.getByRole('switch').first(); if (await sw.waitFor({ timeout: 20000 }).then(() => true, () => false)) { await sw.click(); await p.waitForTimeout(3000); }
      await p.getByRole('button', { name: 'Подписать договор' }).first().click({ timeout: 60000 }).catch(async (e) => { await snap('nosign'); raw.nosign = { text: (await txt(p)).slice(0, 1500), btns: await btns(p) }; throw e; });
      const na = p.getByRole('radio', { name: 'Без аванса' }); await na.waitFor({ timeout: 30000 }); await na.check();
      const post = p.getByLabel('Должность'); if (await post.isEditable().catch(() => false)) { await post.fill('Управляющий'); await post.blur(); }
      const ph = p.getByLabel('Телефон клиента'); if (await ph.isVisible().catch(() => false)) { await ph.fill('+79001234567'); await ph.blur(); }
      const nv = p.getByLabel('VIN нет'); if (await nv.isVisible().catch(() => false)) { await leaveField(p); await nv.check(); const b = p.getByLabel('Номер кузова (рамы)'); await b.fill('KUZOV-12345'); await b.blur(); }
      const dl = p.getByLabel('Срок по договору'); if (await dl.isVisible().catch(() => false)) { await dl.fill(new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)); await dl.blur(); }
      await leaveField(p);
      const nw = p.getByLabel(/^Без гарантии:/); for (let i = 0, n = await nw.count(); i < n; i++) { await nw.nth(i).check(); await nw.nth(i).blur(); }
      await p.evaluate(() => { window.open = () => null; });
      const pr = p.getByRole('button', { name: 'Печать', exact: true }); await pr.waitFor({ timeout: 30000 }); await leaveField(p); await pr.click();
      await p.getByText('Сфотографируйте свой экземпляр').waitFor({ timeout: 60000 });
      nativeOnlyStep(p, 'file-pick', 'the photo of the signed contract');
      // after the step: a stop there would leave this wait behind, and its refusal two minutes later goes to the walk that plays then
      const signed = p.waitForResponse((r) => r.url().includes('/api/v1/order-docs/sign') && r.ok(), { timeout: 120000 });
      await p.getByLabel('Файл подписанного договора').setInputFiles({ name: 'signed.jpg', mimeType: 'image/jpeg', buffer: J });
      await p.waitForURL((u) => u.pathname === '/orders/' + oid, { timeout: 30000 }); await signed; await snap('signed');
      return 'sign response ok on ' + oid;
    });
    raw.after = { text: (await txt(p)).slice(0, 700), btns: await btns(p) }; save();
  }
  if (PHASE === 'b0') {
    await flow('inspection', async () => {
      const oid = st().oid; await go('/orders/' + oid); await p.waitForTimeout(5000);
      await p.getByRole('button', { name: /Перейти к осмотру/ }).first().click({ timeout: 20000 }).catch(() => {}); await p.waitForTimeout(4000);
      raw.explore = { url: p.url(), text: (await txt(p)).slice(0, 1200), btns: (await btns(p)).slice(0, 60), inputs: await p.locator('input,textarea').evaluateAll((e) => e.map((x) => (x as HTMLInputElement).type + '|' + (x as HTMLInputElement).placeholder + '|' + (x.getAttribute('aria-label') || ''))) }; save(); await snap('insp0');
      const at = new URL(p.url()).pathname; if (!at.startsWith(`/orders/${oid}/inspection`)) throw new Error('the inspection did not open, at ' + at);
      return 'the inspection opened at ' + at;
    });
  }
  if (PHASE === 'b1') {
    await flow('camera', async () => {
      const oid = st().oid; await go('/orders/' + oid); await p.waitForTimeout(4000);
      await p.getByRole('button', { name: /Перейти к осмотру/ }).first().click({ timeout: 20000 }); await p.waitForTimeout(4000);
      await p.getByRole('button', { name: 'Сделать фото' }).click({ timeout: 20000 }); await p.waitForTimeout(9000);
      raw.explore = { url: p.url(), text: (await txt(p)).slice(0, 600), btns: (await btns(p)).slice(0, 30), video: await p.locator('video').count() }; save(); await snap('cam');
      if (!raw.explore.video) throw new Error('no camera picture after «Сделать фото»');
      return 'the camera picture is on the screen';
    });
  }
  if (PHASE === 'b2') {
    await flow('photo', async () => {
      const oid = st().oid; await go('/orders/' + oid); await p.waitForTimeout(4000);
      await p.getByRole('button', { name: /Перейти к осмотру/ }).first().click({ timeout: 20000 }); await p.waitForTimeout(4000);
      const shoot = p.getByRole('button', { name: 'Сделать фото' }); await shoot.waitFor({ timeout: 20000 });
      const before = await p.getByRole('button', { name: 'Удалить фото' }).count();
      await shoot.click({ timeout: 20000 }); await p.waitForTimeout(20000);
      const vp = await p.evaluate(() => [window.innerWidth, window.innerHeight]);
      await p.mouse.click(vp[0] * 0.5, vp[1] * 0.9); await p.waitForTimeout(7000);
      raw.explore = { vp, url: p.url(), text: (await txt(p)).slice(0, 600), btns: (await btns(p)).slice(0, 30), del: await p.getByRole('button', { name: 'Удалить фото' }).count() }; save(); await snap('shot');
      if (raw.explore.del <= before) throw new Error(`the shot left no photo on the checkpoint: ${raw.explore.del} after, ${before} before`);
      return `photos on the checkpoint: ${before} before the shot, ${raw.explore.del} after`;
    });
  }
  if (PHASE === 'b3') {
    const oid = st().oid; const ctr = st().contractor;
    await flow('stages', async () => {
      await go('/orders/' + oid); await p.waitForTimeout(5000);
      await p.getByRole('button', { name: 'Проверка', exact: true }).click({ timeout: 30000 });
      const line = p.getByTestId('jump-confirm-line'); const asked = await line.waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false);
      if (asked) { await p.getByRole('dialog').getByRole('button', { name: /^(Закрыть и начать|Начать)$/ }).click(); await line.waitFor({ state: 'hidden', timeout: 10000 }); }
      await p.getByRole('button', { name: 'Принять работу' }).waitFor({ timeout: 40000 }); await snap('qc');
      return 'jump to Проверка (dialog asked ' + asked + '), «Принять работу» shown';
    });
    await flow('handover', async () => {
      await p.getByRole('button', { name: 'Принять работу' }).click(); await p.getByRole('button', { name: 'Принять работу' }).waitFor({ state: 'hidden', timeout: 15000 });
      const hb = p.getByTestId('handover-block'); await hb.waitFor({ timeout: 20000 }); await snap('handover');
      const reasons = p.getByTestId('handover-reasons'); if (!(await reasons.isVisible().catch(() => false))) await p.getByTestId('handover-without').click();
      await reasons.getByRole('button', { name: 'Клиент спешит' }).click();
      await p.waitForURL((u) => u.pathname === '/orders', { timeout: 30000 });
      return 'qc accepted, handover without act (reason Клиент спешит), back on /orders';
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
      const pay = p.getByRole('button', { name: /Выплатить сотруднику/ }); await pay.waitFor({ timeout: 15000 }); await pay.click();
      await pay.waitFor({ state: 'hidden', timeout: 25000 }); await p.waitForTimeout(4000); const t = await txt(p); await snap('paid');
      return 'payNow pressed for ' + ctr + '; screen after: ' + t.slice(0, 200);
    });
    setSt({ closedBy: 'p77 b3' });
  }
  raw.endedAt = new Date().toISOString(); save();
  // every phase: a flow that failed ends the walk red here, after the flows behind it ran and the evidence is saved
  p77Verdict(raw.flows.map((f: any) => ({ name: f.flow, result: f.result, note: f.note, saw: f.saw })), 'p77 ' + PHASE);
});
