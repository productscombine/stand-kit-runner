// pass-1-4-web build 2: the delta checks. P14_B2 = phone | body | draft. FRESH=<fresh id> (a studio made by mkfresh.mjs).
//  phone (C, #4932): create client and edit client, «+79056669150», «89056669150», «9056669150» filled / inserted / pasted after the +7 prefill
//  body  (E, #4889): empty body, `null`, `[]`, text, broken JSON to write routes -> 400, never 5xx
//  draft (F): 2 clients offline, network on, «create client» again must be empty
// Output out/p14b2-<what>-<engine>.json, every check {name,result,seen}.
import { chromium, webkit, devices, type Page } from '@playwright/test';
import { test } from '../shard';
import { freshAccount } from '../accounts';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { loginViaUi } from './loginViaUi';
import { outDir, ENV_FILE, API } from './standEnv';
import { onPageError, takeAirErrors } from '../airOff';

const DIR = outDir();
const WHAT = process.env.P14_B2 || 'phone';
const ENG = process.env.P14_ENGINE || 'chrome';
const FRESH = process.env.FRESH || '';
const CRED = freshAccount(FRESH);
const W = API;
const WANT = '+7 (905) 666-91-50';
const out: any = { what: WHAT, engine: ENG, fresh: FRESH, startedAt: new Date().toISOString(), checks: [], http: [], pageErrors: [] };
const save = () => { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(`${DIR}/p14b2-${WHAT}-${ENG}.json`, JSON.stringify(out, null, 1)); };
const chk = (name: string, ok: boolean | 'CNC', seen: string) => { out.checks.push({ name, result: ok === 'CNC' ? 'COULD-NOT-CHECK' : ok ? 'PASS' : 'FAIL', seen: String(seen).slice(0, 500) }); save(); console.log('CHK', ok === 'CNC' ? 'CNC' : ok ? 'PASS' : 'FAIL', name, '|', String(seen).slice(0, 200)); };
const txt = async (p: Page) => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const dismissNotices = async (p: Page) => { for (const n of ['Позже', 'Понятно', 'Не сейчас']) { const b = p.getByRole('button', { name: n, exact: true }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); } };
const go = async (p: Page, u: string, ms = 2800) => { await p.evaluate((x) => { window.history.pushState({}, '', x); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, u); await p.waitForTimeout(ms); await dismissNotices(p); };
const env = () => Object.fromEntries(fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/).filter((l) => /^STAGING_SUPABASE_(URL|ANON_KEY)=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
async function api() {
  const e: any = env();
  const tj: any = await (await fetch(`${e.STAGING_SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: e.STAGING_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: CRED.email, password: CRED.password }) })).json();
  const H = { Authorization: 'Bearer ' + tj.access_token, 'X-Studio-Id': CRED.studioId, 'Content-Type': 'application/json' };
  const un = (x: any) => x?.data ?? x;
  return { H, tok: tj.access_token, userId: tj.user.id, pull: async (): Promise<any> => { const r: any = await (await fetch(W + '/sync/pull', { method: 'POST', headers: H, body: JSON.stringify({ userId: tj.user.id, since: {} }) })).json(); const o: any = {}; for (const k of Object.keys(r)) if (Array.isArray(r[k])) o[k] = r[k].map(un); return o; } };
}
const hook = (p: Page) => {
  onPageError(p, (e) => { out.pageErrors.push(String(e).slice(0, 200)); save(); });
  p.on('response', (r) => { if (r.status() >= 400) out.http.push(r.status() + ' ' + r.request().method() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 90)); });
};
const initScript = (p: Page) => p.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch {} });
const shot = (p: Page, n: string) => p.screenshot({ path: `${DIR}/w-p14b2-${WHAT}-${ENG}-${n}.png` }).catch(() => {});
const digits = (s: string) => s.replace(/\D/g, '');

const NUMS = ['+79056669150', '89056669150', '9056669150'];
type Method = 'fill' | 'insert' | 'paste';
const BY_IN = '+375 29 123 45 67';
const BY_WANT = '+375 291 234 567';
/** reset the field, focus it (prefill «+7»), put the number in by `method`; returns {afterFocus, value}. */
async function putPhone(p: Page, loc: ReturnType<Page['locator']>, num: string, method: Method) {
  await loc.fill(''); await loc.blur(); await p.waitForTimeout(150);
  if (method === 'fill') { await loc.fill(num); await p.waitForTimeout(250); return { afterFocus: '(fill sets the whole value)', value: await loc.inputValue() }; }
  await loc.click(); await p.waitForTimeout(250);
  const afterFocus = await loc.inputValue();
  await p.keyboard.press('End');
  if (method === 'insert') await p.keyboard.insertText(num);
  else { await p.evaluate((t) => navigator.clipboard.writeText(t), num); await p.keyboard.press('Control+V'); }
  await p.waitForTimeout(300);
  return { afterFocus, value: await loc.inputValue() };
}
async function phoneMatrix(p: Page, loc: ReturnType<Page['locator']>, where: string) {
  const methods: Method[] = ENG === 'webkit' ? ['fill', 'insert'] : ['fill', 'insert', 'paste'];
  for (const num of NUMS) for (const m of methods) {
    const r = await putPhone(p, loc, num, m);
    chk(`${where}: «${num}» by ${m}${m === 'fill' ? '' : ' after the +7 prefill'}`, r.value === WANT && (m === 'fill' || r.afterFocus === '+7'), `focus gave «${r.afterFocus}», field «${r.value}»`);
  }
  for (const m of methods) { const r = await putPhone(p, loc, BY_IN, m); chk(`${where}: «${BY_IN}» by ${m} keeps its code`, r.value === BY_WANT, `focus gave «${r.afterFocus}», field «${r.value}»`); }
  if (ENG === 'webkit') chk(`${where}: real clipboard paste`, 'CNC', 'Playwright WebKit gives no clipboard permission; the insert method puts the same text at the caret after the prefill');
}
async function wizardTo(p: Page, o: { last: string; phoneSetter: (loc: ReturnType<Page['locator']>) => Promise<void>; plate?: string }, finish: 'save' | 'stop1') {
  await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('form-draft:')).forEach((k) => localStorage.removeItem(k)));
  await go(p, '/clients', 800); await go(p, '/clients/create', 2500);
  await o.phoneSetter(p.getByPlaceholder('+7 (900) 123-45-67'));
  await p.getByPlaceholder('Иванов', { exact: true }).fill(o.last);
  await p.getByPlaceholder('Иван', { exact: true }).fill('Иван');
  await p.getByRole('button', { name: /Далее/ }).click(); await p.waitForTimeout(2500);
  const sheet = await p.getByRole('heading', { name: /Клиент в чёрном списке|Клиент с этим номером уже есть/ }).first().innerText().catch(() => '');
  if (sheet || finish === 'stop1') return { sheet, text: await txt(p) };
  await p.getByPlaceholder('А123ВВ77').waitFor({ timeout: 15000 });
  if (o.plate) { await p.getByPlaceholder('А123ВВ77').fill(o.plate); await p.getByPlaceholder('2020').fill('2020'); await p.getByPlaceholder('Toyota').fill('Toyota'); await p.getByPlaceholder('Camry').fill('Camry'); }
  await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Шаг 3 из 4').waitFor({ timeout: 20000 });
  await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Шаг 4 из 4').waitFor({ timeout: 20000 });
  await p.getByRole('button', { name: 'Сохранить', exact: true }).click(); await p.getByText('Клиент сохранён').first().waitFor({ timeout: 20000 }).catch(() => {}); await p.waitForTimeout(1500);
  const text = await txt(p);
  await p.getByRole('button', { name: 'Открыть карточку клиента' }).click({ timeout: 5000 }).catch(() => {}); await p.waitForTimeout(2500);
  return { sheet: '', text };
}
const phoneInsert = (p: Page, num: string, m: Method) => async (loc: ReturnType<Page['locator']>) => { await putPhone(p, loc, num, m); };

test('p14b2 ' + WHAT + ' ' + ENG, { tag: ['@screens-clients', '@screens-drafts', '@worker-routes'] }, async ({ browser, baseURL }) => {
  test.setTimeout(1_500_000);
  const sfx = String(Date.now()).slice(-6);
  const mainMethod: Method = ENG === 'webkit' ? 'insert' : 'paste';

  if (WHAT === 'phone') {
    const ctx = await browser.newContext(ENG === 'webkit' ? {} : { permissions: ['clipboard-read', 'clipboard-write'] }); const p = await ctx.newPage(); await initScript(p); hook(p);
    await loginViaUi(p, CRED.email, CRED.password); await p.waitForTimeout(6000); await dismissNotices(p);
    // C1: the create-client form, step 1
    await go(p, '/clients/create', 2500);
    await phoneMatrix(p, p.getByPlaceholder('+7 (900) 123-45-67'), 'create client');
    await shot(p, 'create-matrix');
    // C2: store one: the number pasted after the prefill goes through the whole wizard and reaches the server
    const last = 'Паст' + sfx;
    const r1 = await wizardTo(p, { last, phoneSetter: phoneInsert(p, '+79056669150', mainMethod), plate: 'П' + sfx.slice(0, 3) + 'ПП77' }, 'save');
    chk('create client: saved after «+79056669150» pasted after the prefill', /Клиент сохранён/.test(r1.text), r1.text.slice(0, 120));
    const A = await api(); let cl: any = null;
    for (let i = 0; i < 12 && !cl; i++) { cl = ((await A.pull()).clients ?? []).find((c: any) => c.lastName === last); if (!cl) await p.waitForTimeout(3000); }
    chk('create client: the server stores the number as +7 (905) 666-91-50', !!cl && cl.phone === WANT, JSON.stringify({ phone: cl?.phone, id: cl?.id }));
    out.clientId = cl?.id; save();
    // C3: the other two spellings are the same number: step 1 names the existing client
    for (const num of ['89056669150', '9056669150']) {
      const r = await wizardTo(p, { last: 'Дубль' + sfx, phoneSetter: phoneInsert(p, num, mainMethod) }, 'stop1');
      chk(`create client: «${num}» after the prefill is the same number (sheet names the existing client)`, /Клиент с этим номером уже есть/.test(r.sheet), r.sheet + ' | ' + r.text.slice(0, 160));
      await shot(p, 'dup-' + num);
    }
    // C3b: a foreign number on create keeps its code on the server (its own number: the edit matrix types BY_IN)
    {
      const lastBy = 'Минск' + sfx;
      await wizardTo(p, { last: lastBy, phoneSetter: phoneInsert(p, '+375 29 765 43 21', mainMethod), plate: 'М' + sfx.slice(0, 3) + 'ММ77' }, 'save');
      let by: any = null; for (let i = 0; i < 12 && !by; i++) { by = ((await A.pull()).clients ?? []).find((c: any) => c.lastName === lastBy); if (!by) await p.waitForTimeout(3000); }
      chk('create client: «+375 29 765 43 21» is stored as +375 297 654 321', by?.phone === '+375 297 654 321', JSON.stringify({ phone: by?.phone }));
    }
    // C4: edit client
    if (cl?.id) {
      await go(p, '/clients/' + cl.id + '?edit=1', 3000); await shot(p, 'edit-open');
      const ph = p.locator('#phone');
      await phoneMatrix(p, ph, 'edit client');
      await shot(p, 'edit-matrix');
      await p.getByRole('button', { name: /Сохранить и закрыть/ }).click().catch(() => {}); await p.waitForTimeout(3000);
      for (const num of [...NUMS, BY_IN]) {
        const want = num === BY_IN ? BY_WANT : WANT;
        // detour to another valid number, then the format under test after the prefill, save, read the server
        await go(p, '/clients/' + cl.id + '?edit=1', 3000);
        await p.locator('#phone').fill('+79001112233'); await p.getByRole('button', { name: /Сохранить и закрыть/ }).click().catch(() => {}); await p.waitForTimeout(3500);
        let mid: any = null; for (let i = 0; i < 8; i++) { mid = ((await A.pull()).clients ?? []).find((c: any) => c.id === cl.id); if (mid?.phone === '+7 (900) 111-22-33') break; await p.waitForTimeout(2500); }
        await go(p, '/clients/' + cl.id + '?edit=1', 3000);
        await putPhone(p, p.locator('#phone'), num, mainMethod);
        await p.getByRole('button', { name: /Сохранить и закрыть/ }).click().catch(() => {}); await p.waitForTimeout(3500);
        let got: any = null; for (let i = 0; i < 10; i++) { got = ((await A.pull()).clients ?? []).find((c: any) => c.id === cl.id); if (got?.phone === want) break; await p.waitForTimeout(2500); }
        chk(`edit client: «${num}» after the prefill is stored as ${want} (from ${mid?.phone})`, got?.phone === want, JSON.stringify({ before: mid?.phone, after: got?.phone }));
      }
    } else chk('edit client part', 'CNC', 'no client id from the server');
    await ctx.close();
  }

  if (WHAT === 'body') {
    const A = await api();
    const send = async (route: string, body: string | undefined, ct = 'application/json') => { const r = await fetch(W + route, { method: 'POST', headers: { ...A.H, 'Content-Type': ct }, body }); const t = await r.text(); return { status: r.status, text: t.slice(0, 160) }; };
    const routes = ['/settings', '/sync/push-batch', '/clients/blacklist-check', '/stage/transition', '/order/accept', '/order/cancel', '/order/inspection', '/order/handover-close', '/order/handover-pay', '/order/number', '/payout/payNow', '/payout/correct', '/period/close', '/studio/timezone', '/order-docs/sign',
      // 1.5: the write routes added since 1.4 (studio-join answers 404 while its switch is off)
      '/payout/advance', '/payout/adjust', '/payout/part', '/payout/run', '/view-settings', '/studio-join/search', '/studio-join/ask', '/studio-join/cancel'];
    const before: any = await (await fetch(W + '/settings', { headers: A.H })).json();
    const bodies: [string, string | undefined][] = [['empty body', undefined], ['null', 'null'], ['[]', '[]'], ['text "x"', '"x"'], ['broken JSON', '{bad']];
    for (const route of routes) for (const [label, b] of bodies) {
      const r = await send(route, b);
      const bad = /bad_body/.test(r.text);
      const ok = r.status === 400 && bad;
      // a 404 means no such route in this build; 401/403 mean the gate answered before the body (not the reader's case)
      chk(`${route} ${label} -> 400 bad_body, never 5xx`, ok ? true : r.status < 500 && r.status !== 200 ? (r.status === 404 ? 'CNC' : false) : false, `${r.status} ${r.text}`);
    }
    const after: any = await (await fetch(W + '/settings', { headers: A.H })).json();
    chk('nothing written: studio settings identical before and after the bad bodies', JSON.stringify(before?.settings ?? before) === JSON.stringify(after?.settings ?? after), `updatedAt before ${before?.settings?.updatedAt} after ${after?.settings?.updatedAt}`);
    // the N3 route that reads no body as {}: control that an empty body is still allowed there
    const ctl = await send('/support/link-token', undefined); chk('control: support/link-token with no body is not a 400 bad_body (N3 route)', !/bad_body/.test(ctl.text) && ctl.status < 500, `${ctl.status} ${ctl.text}`);
  }

  if (WHAT === 'draft') {
    const udir = fs.mkdtempSync(path.join(os.tmpdir(), 'p14dr-'));
    const c = await (ENG === 'webkit' ? webkit : chromium).launchPersistentContext(udir, ENG === 'webkit' ? { ...devices['iPhone 15'], baseURL, locale: 'ru-RU', timezoneId: 'Europe/Moscow' } : { viewport: { width: 375, height: 812 }, baseURL, locale: 'ru-RU', timezoneId: 'Europe/Moscow' });
    const p = c.pages()[0] ?? await c.newPage(); p.setDefaultTimeout(30_000); await initScript(p); hook(p);
    await loginViaUi(p, CRED.email, CRED.password); await p.waitForTimeout(8000); await dismissNotices(p);
    await p.evaluate(() => navigator.serviceWorker?.ready.then(() => 1).catch(() => 0)); await p.reload(); await p.waitForTimeout(6000); await dismissNotices(p);
    for (const u of ['/clients/create', '/clients', '/settings/sync']) await go(p, u, 2500);
    const formState = async () => ({ phone: await p.getByPlaceholder('+7 (900) 123-45-67').inputValue().catch(() => 'n/a'), last: await p.getByPlaceholder('Иванов', { exact: true }).inputValue().catch(() => 'n/a'), first: await p.getByPlaceholder('Иван', { exact: true }).inputValue().catch(() => 'n/a'), step1: await p.getByText('Шаг 1 из 4').isVisible().catch(() => false), drafts: await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('form-draft:'))) });
    const isEmpty = (s: any) => (s.phone === '' || s.phone === '+7') && s.last === '' && s.first === '' && s.step1;
    await go(p, '/clients/create', 2500); const s0 = await formState();
    chk('control (online, before anything): create client form is empty on step 1', isEmpty(s0), JSON.stringify(s0));
    await c.setOffline(true); await p.waitForTimeout(1500);
    const made: any[] = [];
    for (const n of [1, 2]) {
      const last = 'Черновик' + sfx + n; const phone = '+7905' + n + sfx.padStart(6, '4');
      // NO draft clearing here: the app has to clean its own draft after a save
      await go(p, '/clients/create', 2500);
      await p.getByPlaceholder('+7 (900) 123-45-67').fill(phone); await p.getByPlaceholder('Иванов', { exact: true }).fill(last); await p.getByPlaceholder('Иван', { exact: true }).fill('Иван');
      await p.getByRole('button', { name: /Далее/ }).click(); await p.getByPlaceholder('А123ВВ77').waitFor({ timeout: 15000 });
      await p.getByPlaceholder('А123ВВ77').fill('Ч' + sfx.slice(0, 2) + n + 'ЧЧ77'); await p.getByPlaceholder('2020').fill('2020'); await p.getByPlaceholder('Toyota').fill('Toyota'); await p.getByPlaceholder('Camry').fill('Camry');
      await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Шаг 3 из 4').waitFor({ timeout: 20000 });
      await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Шаг 4 из 4').waitFor({ timeout: 20000 });
      await p.getByRole('button', { name: 'Сохранить', exact: true }).click(); await p.getByText('Клиент сохранён').first().waitFor({ timeout: 20000 }).catch(() => {}); await p.waitForTimeout(1500);
      const t = await txt(p); made.push({ last, phone, saved: /Клиент сохранён/.test(t) });
      await shot(p, 'saved-' + n);
      // a person taps «Готово», then the + button of the client list (the real way back to the form)
      await p.getByRole('button', { name: 'Готово', exact: true }).click({ timeout: 8000 }).catch(() => {}); await p.waitForTimeout(2000);
      await p.getByRole('button', { name: 'Добавить клиента' }).click({ timeout: 8000 }).catch(() => {}); await p.waitForTimeout(2500);
      const sf = await formState(); await shot(p, 'offline-fab-after-' + n);
      chk(`offline, after client ${n}, «Готово» then the + button: create client form is empty`, /\/clients\/create/.test(p.url()) ? isEmpty(sf) : false, p.url() + ' ' + JSON.stringify(sf));
      await go(p, '/clients', 1500);
      await go(p, '/clients/create', 2500); const so = await formState(); await shot(p, 'offline-create-after-' + n);
      chk(`offline, after client ${n}, route /clients/create opened again: the form is empty`, isEmpty(so), JSON.stringify(so));
      await go(p, '/clients', 1500);
    }
    chk('offline: two clients saved (sheet «Клиент сохранён»)', made.every((m) => m.saved), JSON.stringify(made));
    await go(p, '/clients', 1500);
    await c.setOffline(false); await p.waitForTimeout(500);
    const A = await api(); let got: any[] = [];
    for (let i = 0; i < 24; i++) { await p.waitForTimeout(5000); got = ((await A.pull()).clients ?? []).filter((x: any) => made.some((m) => m.last === x.lastName)); if (got.length === 2) break; if (i === 4) await p.reload().catch(() => {}); }
    chk('network on: both clients reached the server', got.length === 2, JSON.stringify(got.map((x: any) => ({ n: x.lastName, cars: (x.cars ?? []).length, phone: x.phone }))));
    await p.waitForTimeout(3000);
    await go(p, '/clients/create', 3000); const s1 = await formState(); await shot(p, 'online-create-after');
    chk('NETWORK ON, create client opened again: the form is EMPTY (FAIL if it shows the last client)', isEmpty(s1) && !made.some((m) => s1.last.includes(m.last) || digits(s1.phone).endsWith(digits(m.phone).slice(-9))), JSON.stringify(s1));
    await p.reload(); await p.waitForTimeout(6000); await dismissNotices(p);
    await go(p, '/clients/create', 3000); const s2 = await formState();
    chk('after a reload, create client: the form is EMPTY', isEmpty(s2), JSON.stringify(s2));
    // second route to the form: the FAB on the client list
    await go(p, '/clients', 2000); await p.getByRole('button', { name: 'Добавить клиента' }).first().click({ timeout: 5000 }).catch(() => {}); await p.waitForTimeout(2500);
    const s3 = await formState(); chk('create client via the list button: the form is EMPTY', /\/clients\/create/.test(p.url()) ? isEmpty(s3) : 'CNC', p.url() + ' ' + JSON.stringify(s3));
    await c.close();
  }
  // a part of the app asked for while this walk holds the air off cannot load: that is the walk's own act
  takeAirErrors(out, WHAT === 'draft'); save();
});
