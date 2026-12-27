// pass-1-4-b7-full-apk: p14b2-new.spec.ts of pass-1-4-apk-b2 (branch feat/dev-pass-1-4-b2-apk), same flows; only the paths go through common.ts / ../standPass.
// pass-1-4-b2-apk, the two fixes and the offline draft on the APK. P14B2 = phone-create | phone-edit | draft. FRESH = a fresh studio (mkfresh.mjs).
// (C) r14-2 phone paste (#4932): after the +7 prefill that focus puts in the field, a full number pasted (CDP Input.insertText at the caret) or filled
//     must be the SAME number: «+7 (905) 666-91-50», no shift. (F) two clients created offline, network on, «Добавить клиента» again: the form is empty.
import { test } from '../shard';
import { type Page } from '@playwright/test';
import fs from 'node:fs';
import { openWebView, signInNative, adbFacts, adb, dismissNotices, PKG, ACTIVITY } from './android';
import { notDeath } from '../../android';
import { DIR, W, env, freshCred } from './common';

const WHAT = process.env.P14B2 || 'phone-create';
const FRESH = process.env.FRESH || '';
const CRED = freshCred(FRESH);
const out: any = { what: WHAT, fresh: FRESH, startedAt: new Date().toISOString(), checks: [], http: [], pageErrors: [] };
const save = () => fs.writeFileSync(`${DIR}/p14b2-${WHAT}.json`, JSON.stringify(out, null, 1));
const chk = (name: string, ok: boolean | 'CNC', seen: string) => { out.checks.push({ name, result: ok === 'CNC' ? 'COULD-NOT-CHECK' : ok ? 'PASS' : 'FAIL', seen: String(seen).slice(0, 400) }); save(); console.log('CHK', ok === 'CNC' ? 'CNC' : ok ? 'PASS' : 'FAIL', name, '|', String(seen).slice(0, 200)); };
const txt = async (p: Page) => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const go = async (p: Page, u: string, ms = 2800) => { await p.evaluate((x) => { window.history.pushState({}, '', x); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, u); await p.waitForTimeout(ms); await dismissNotices(p); };
async function api() {
  const tj: any = await (await fetch(`${env.STAGING_SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: env.STAGING_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: CRED.email, password: CRED.password }) })).json();
  const H = { Authorization: 'Bearer ' + tj.access_token, 'X-Studio-Id': CRED.studioId, 'Content-Type': 'application/json' };
  const un = (x: any) => x?.data ?? x;
  return { H, pull: async (): Promise<any> => { const r: any = await (await fetch(W + '/sync/pull', { method: 'POST', headers: H, body: JSON.stringify({ userId: tj.user.id, since: {} }) })).json(); const o: any = {}; for (const k of Object.keys(r)) if (Array.isArray(r[k])) o[k] = r[k].map(un); return o; } };
}
const hook = (p: Page) => {
  p.on('pageerror', (e) => { out.pageErrors.push(String(e).slice(0, 200)); save(); });
  p.on('response', (r) => { if (r.status() >= 400) out.http.push(r.status() + ' ' + r.request().method() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 90)); });
};
const settle = (ms: number) => new Promise((r) => setTimeout(r, ms));
const waitWebView = async () => { for (let i = 0; i < 40; i++) { try { return await openWebView(); } catch (e) { notDeath(e); await settle(3000); } } throw new Error('WebView never came back'); };
const PH = '+7 (900) 123-45-67';
const PLATE = /^[A-Za-zА-Яа-я]123[A-Za-zА-Яа-я]{2}77$/;
const WANT = '+7 (905) 666-91-50';
const VARS = ['+79056669150', '89056669150', '9056669150'];
const BY = '+375 29 123 45 67';
const keepsBy = (v: string) => v.startsWith('+375') && v.replace(/\D/g, '') === '375291234567';
const done = async (p: Page) => { await p.getByRole('button', { name: 'Готово', exact: true }).click({ timeout: 8000 }).catch(() => {}); await p.waitForTimeout(1500); };

async function toStep1(p: Page) { for (let i = 0; i < 5; i++) { if (await p.getByPlaceholder(PH).isVisible().catch(() => false)) return; await p.getByRole('button', { name: 'Назад' }).first().click().catch(() => {}); await p.waitForTimeout(900); } }
/** focus the empty phone field (the app puts «+7»), then enter the number as a paste (insertText at the caret) or as a fill */
async function enter(p: Page, v: string, how: 'paste' | 'fill') {
  const f = p.getByPlaceholder(PH);
  await f.click(); await p.waitForTimeout(400); const pre = await f.inputValue();
  if (how === 'paste') await p.keyboard.insertText(v); else await f.fill(v);
  await p.waitForTimeout(500); return { pre, val: await f.inputValue() };
}
async function clearPhone(p: Page) { const f = p.getByPlaceholder(PH); await f.click(); await f.press('Control+A'); await f.press('Delete'); await p.waitForTimeout(300); await p.getByRole('heading').first().click().catch(() => {}); await p.waitForTimeout(400); }

test('p14b2 ' + WHAT, { tag: ['@screens-clients', '@screens-orders', '@screens-drafts'] }, async () => {
  test.setTimeout(1_700_000);
  const sfx = String(Date.now()).slice(-6);
  out.device = adbFacts(); save();
  let { p } = await openWebView(); hook(p);
  out.signin = await signInNative(p, CRED.email, CRED.password); save();
  if (!out.signin.ok) throw new Error('sign-in failed ' + JSON.stringify(out.signin).slice(0, 300));
  await p.waitForTimeout(8000); await dismissNotices(p);
  const clean = () => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('form-draft:')).forEach((k) => localStorage.removeItem(k)));

  if (WHAT === 'phone-create') {
    // variant 1 by paste: shown, saved, stored. Variants 2 and 3: shown the same; the app then names the number as already taken by client A (proof it is the same number).
    for (const how of ['paste', 'fill'] as const) for (const [i, v] of VARS.entries()) {
      await go(p, '/clients', 800); await clean(); await go(p, '/clients/create', 2500); await toStep1(p);
      const r = await enter(p, v, how); out[`${how}${i + 1}`] = r;
      chk(`create client: ${how} «${v}» after the prefill shows ${WANT}`, r.val === WANT, `prefill «${r.pre}» -> «${r.val}»`);
      if (how === 'paste' && i === 0) {
        const last = 'Фон' + sfx; await p.getByPlaceholder('Иванов', { exact: true }).fill(last); await p.getByPlaceholder('Иван', { exact: true }).fill('Иван');
        for (let s = 0; s < 3; s++) { await p.getByRole('button', { name: /Далее/ }).click(); await p.waitForTimeout(2200); }
        await p.getByRole('button', { name: 'Сохранить', exact: true }).click(); await p.waitForTimeout(3000);
        const t = await txt(p); chk('create client: client saved after the pasted number (sheet «Клиент сохранён»)', /Клиент сохранён/.test(t), t.slice(0, 160)); await done(p);
        const A = await api(); let c: any = null; for (let k = 0; k < 8 && !c; k++) { c = ((await A.pull()).clients ?? []).find((x: any) => x.lastName === last); if (!c) await p.waitForTimeout(3000); }
        out.stored = c?.phone; save();
        chk(`create client: the server stores ${WANT} for the pasted number`, c?.phone === WANT, 'server phone «' + c?.phone + '»');
      }
      if (how === 'paste' && i > 0) {
        await p.getByPlaceholder('Иванов', { exact: true }).fill('Дубль' + i + sfx); await p.getByPlaceholder('Иван', { exact: true }).fill('Иван');
        await p.getByRole('button', { name: /Далее/ }).click(); await p.waitForTimeout(2500);
        const h = await p.getByRole('heading', { name: /Клиент с этим номером уже есть/ }).first().innerText().catch(() => ''); const t = await txt(p);
        chk(`create client: paste «${v}» is read as the number of client A (sheet «Клиент с этим номером уже есть»)`, !!h, h + ' | ' + t.slice(0, 160));
      }
    }
    for (const how of ['fill', 'paste'] as const) {
      await go(p, '/clients', 800); await clean(); await go(p, '/clients/create', 2500); await toStep1(p);
      const r = await enter(p, BY, how); out[how + 'By'] = r;
      chk(`create client: ${how} «${BY}» after the prefill keeps its code`, keepsBy(r.val), `prefill «${r.pre}» -> «${r.val}»`);
    }
    {
      const last = 'Бел' + sfx; await p.getByPlaceholder('Иванов', { exact: true }).fill(last); await p.getByPlaceholder('Иван', { exact: true }).fill('Иван');
      for (let s = 0; s < 3; s++) { await p.getByRole('button', { name: /Далее/ }).click(); await p.waitForTimeout(2200); }
      await p.getByRole('button', { name: 'Сохранить', exact: true }).click(); await p.waitForTimeout(3000); await done(p);
      const A = await api(); let c: any = null; for (let k = 0; k < 8 && !c; k++) { c = ((await A.pull()).clients ?? []).find((x: any) => x.lastName === last); if (!c) await p.waitForTimeout(3000); }
      out.storedBy = c?.phone; save(); chk('create client: the server stores the pasted +375 number with its code', !!c && keepsBy(c.phone), 'server phone «' + c?.phone + '»');
    }
    await clean();
  }

  if (WHAT === 'phone-edit') {
    // client B has another number; open its edit form, replace the number by each variant (paste, fill), save the last paste, read the server.
    const last = 'Эдит' + sfx; await clean(); await go(p, '/clients', 800); await go(p, '/clients/create', 2500); await toStep1(p);
    await p.getByPlaceholder(PH).fill('+7903' + '7776655'); await p.getByPlaceholder('Иванов', { exact: true }).fill(last); await p.getByPlaceholder('Иван', { exact: true }).fill('Иван');
    for (let s = 0; s < 3; s++) { await p.getByRole('button', { name: /Далее/ }).click(); await p.waitForTimeout(2200); }
    await p.getByRole('button', { name: 'Сохранить', exact: true }).click(); await p.waitForTimeout(3000); await done(p);
    const A = await api(); let c: any = null; for (let k = 0; k < 8 && !c; k++) { c = ((await A.pull()).clients ?? []).find((x: any) => x.lastName === last); if (!c) await p.waitForTimeout(3000); }
    out.before = c?.phone; save(); chk('client B created with another number', !!c, 'phone «' + c?.phone + '»');
    for (const how of ['paste', 'fill'] as const) for (const [i, v] of VARS.entries()) {
      await go(p, '/clients/' + c.id + '?edit=1', 3000); await clearPhone(p);
      const r = await enter(p, v, how); out[`${how}${i + 1}`] = r;
      chk(`edit client: ${how} «${v}» after the prefill shows ${WANT}`, r.val === WANT, `prefill «${r.pre}» -> «${r.val}»`);
      if (how === 'paste' && i === 2) {
        await p.getByRole('button', { name: /Сохранить и закрыть/ }).click(); await p.waitForTimeout(4000);
        let s: any = null; for (let k = 0; k < 10; k++) { s = ((await (await api()).pull()).clients ?? []).find((x: any) => x.id === c.id); if (s?.phone === WANT) break; await p.waitForTimeout(3000); }
        out.storedAfterEdit = s?.phone; save(); chk(`edit client: the server stores ${WANT} after saving the pasted «${v}»`, s?.phone === WANT, 'server phone «' + s?.phone + '» screen: ' + (await txt(p)).slice(0, 120));
      }
    }
    await go(p, '/clients/' + c.id + '?edit=1', 3000); await clearPhone(p);
    const r = await enter(p, BY, 'paste'); out.editBy = r;
    chk(`edit client: paste «${BY}» after the prefill keeps its code`, keepsBy(r.val), `prefill «${r.pre}» -> «${r.val}»`);
    await p.getByRole('button', { name: /Сохранить и закрыть/ }).click(); await p.waitForTimeout(4000);
    let s: any = null; for (let k = 0; k < 10; k++) { s = ((await (await api()).pull()).clients ?? []).find((x: any) => x.id === c.id); if (s && keepsBy(s.phone)) break; await p.waitForTimeout(3000); }
    out.storedByEdit = s?.phone; save(); chk('edit client: the server stores the +375 number with its code', !!s && keepsBy(s.phone), 'server phone «' + s?.phone + '»');
  }

  if (WHAT === 'draft') {
    // (F) two clients created offline, network on, the create form must be empty (no last client's name, phone, car)
    const air = (on: boolean) => adb('shell', 'cmd', 'connectivity', 'airplane-mode', on ? 'enable' : 'disable');
    const mk = async (n: number) => {
      const phone = '+790' + String(4 + n) + (sfx + '0000000').slice(0, 7); const last = 'Оффлайн' + sfx + n;
      await go(p, '/clients', 1500); await go(p, '/clients/create', 2500); await toStep1(p);
      await p.getByPlaceholder(PH).fill(phone); await p.getByPlaceholder('Иванов', { exact: true }).fill(last); await p.getByPlaceholder('Иван', { exact: true }).fill('Иван');
      await p.getByRole('button', { name: /Далее/ }).click(); await p.getByPlaceholder('Toyota').waitFor({ timeout: 15000 });
      await p.getByPlaceholder(PLATE).fill('О' + sfx.slice(0, 2) + n + 'ОО77'); await p.getByPlaceholder('2020').fill('2020'); await p.getByPlaceholder('Toyota').fill('Toyota'); await p.getByPlaceholder('Camry').fill('Camry');
      await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Шаг 3 из 4').waitFor({ timeout: 20000 });
      await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Шаг 4 из 4').waitFor({ timeout: 20000 });
      await p.getByRole('button', { name: 'Сохранить', exact: true }).click(); await p.waitForTimeout(2500);
      const saved = /Клиент сохранён/.test(await txt(p)); await done(p); return { phone, last, saved };
    };
    const emptyForm = async (label: string) => {
      await go(p, '/clients', 1500); await go(p, '/clients/create', 3000);
      const vals = await p.locator('input:not([type=checkbox]):not([type=radio])').evaluateAll((e) => e.map((x: any) => x.value).filter(Boolean)); const t = await txt(p);
      out['form-' + label] = { vals, text: t.slice(0, 200), draftKeys: await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('form-draft:'))) }; save();
      return vals.filter((v: string) => v !== '+7');
    };
    await clean(); await go(p, '/clients', 2000); await go(p, '/clients/create', 2500); await go(p, '/clients', 1500);
    air(true); await p.waitForTimeout(6000); out.onLine = await p.evaluate(() => navigator.onLine); save();
    chk('airplane mode: the page sees no network', out.onLine === false, 'navigator.onLine=' + out.onLine);
    const c1 = await mk(1); const c2 = await mk(2); out.c = [c1, c2]; save();
    chk('offline: two clients with cars created (sheet «Клиент сохранён»)', c1.saved && c2.saved, JSON.stringify([c1, c2]));
    const e1 = await emptyForm('offline'); chk('offline, create client opened again: the form is empty', e1.length === 0, 'filled inputs ' + JSON.stringify(e1));
    air(false); await settle(8000);
    const A = await api(); let got: any[] = []; for (let i = 0; i < 30; i++) { await settle(5000); got = ((await A.pull()).clients ?? []).filter((x: any) => [c1.last, c2.last].includes(x.lastName)); if (got.length === 2) break; }
    chk('network on: both clients reach the server', got.length === 2, JSON.stringify(got.map((x: any) => ({ n: x.lastName, cars: (x.cars ?? []).length }))));
    const e2 = await emptyForm('online'); chk('F: network on, create client opened again: the form is EMPTY (not the last client)', e2.length === 0, 'filled inputs ' + JSON.stringify(e2) + ' ' + JSON.stringify(out['form-online']));
    adb('shell', 'am', 'force-stop', PKG); await settle(4000); adb('shell', 'am', 'start', '-n', `${PKG}/${ACTIVITY}`); await settle(10000);
    ({ p } = await waitWebView()); hook(p); await p.waitForTimeout(8000); await dismissNotices(p);
    const e3 = await emptyForm('reopened'); chk('F: app killed and reopened, create client opened again: the form is empty', e3.length === 0, 'filled inputs ' + JSON.stringify(e3));
    await clean();
  }

  if (WHAT === 'draft-leave') {
    // INFO probe (not counted): ONLINE, client saved, the «Клиент сохранён» sheet left NOT by «Готово»: (1) system back key, (2) address change (pushState). Then «Добавить клиента» again: empty?
    const mk1 = async (n: number) => {
      const phone = '+790' + String(7 + n) + (sfx + '0000000').slice(0, 7); const last = 'Лив' + sfx + n;
      await go(p, '/clients', 1200); await go(p, '/clients/create', 2500); await toStep1(p);
      await p.getByPlaceholder(PH).fill(phone); await p.getByPlaceholder('Иванов', { exact: true }).fill(last); await p.getByPlaceholder('Иван', { exact: true }).fill('Иван');
      await p.getByRole('button', { name: /Далее/ }).click(); await p.getByPlaceholder('Toyota').waitFor({ timeout: 15000 });
      await p.getByPlaceholder(PLATE).fill('Л' + sfx.slice(0, 2) + n + 'ЛЛ77'); await p.getByPlaceholder('2020').fill('2020'); await p.getByPlaceholder('Toyota').fill('Toyota'); await p.getByPlaceholder('Camry').fill('Camry');
      await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Шаг 3 из 4').waitFor({ timeout: 20000 });
      await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Шаг 4 из 4').waitFor({ timeout: 20000 });
      await p.getByRole('button', { name: 'Сохранить', exact: true }).click(); await p.waitForTimeout(2500);
      return /Клиент сохранён/.test(await txt(p));
    };
    const vals = async () => (await p.locator('input:not([type=checkbox]):not([type=radio])').evaluateAll((e) => e.map((x: any) => x.value).filter(Boolean)));
    await clean();
    out.savedBack = await mk1(1); adb('shell', 'input', 'keyevent', '4'); await p.waitForTimeout(2500); out.urlAfterBack = p.url();
    await go(p, '/clients/create', 3000); out.valsAfterBack = await vals(); save();
    chk('INFO online: saved, left by the system back key, create client again: the form is empty', out.valsAfterBack.length === 0, 'filled inputs ' + JSON.stringify(out.valsAfterBack) + ' url after back ' + out.urlAfterBack);
    await clean(); await go(p, '/clients', 1500);
    out.savedPush = await mk1(2); await go(p, '/clients', 2500); await go(p, '/clients/create', 3000); out.valsAfterPush = await vals(); save();
    chk('INFO online: saved, left by an address change (no «Готово»), create client again: the form is empty', out.valsAfterPush.length === 0, 'filled inputs ' + JSON.stringify(out.valsAfterPush));
    await clean();
  }
  out.endedAt = new Date().toISOString(); save();
});
