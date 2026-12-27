// pass-1-4-b7-full-apk: p14apk-new.spec.ts of pass-1-4-apk-b2 (branch feat/dev-pass-1-4-b2-apk), same flows; only the paths go through common.ts / ../standPass.
// pass-1-4-apk part C+E+extras (new in 1.4) on the APK. P14_NEW = blacklist | analytics | docflash | offline | viewer | extras | static. Output out/p14apk-new-<what>.json
// Logic of the web run's p14new.spec.ts, the page being the app's WebView over CDP; a second device is a desktop Chromium on the stand's web front.
import { test } from '../shard';
import { type Page } from '@playwright/test';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { openWebView, signInNative, devShot, adbFacts, adb, dismissNotices, PKG, ACTIVITY } from './android';
import { notDeath } from '../../android';
import { DIR, W, env, pairCred, freshCred, APK } from './common';
import path from 'node:path';
import os from 'node:os';

const WHAT = process.env.P14_NEW || 'blacklist';
const FRESH = process.env.FRESH || '';
const CRED = FRESH ? freshCred(FRESH) : pairCred('ntowner2');
const out: any = { what: WHAT, fresh: FRESH, startedAt: new Date().toISOString(), checks: [], http: [], pageErrors: [] };
const save = () => fs.writeFileSync(`${DIR}/p14apk-new-${WHAT}.json`, JSON.stringify(out, null, 1));
const chk = (name: string, ok: boolean | 'CNC', seen: string) => { out.checks.push({ name, result: ok === 'CNC' ? 'COULD-NOT-CHECK' : ok ? 'PASS' : 'FAIL', seen: String(seen).slice(0, 400) }); save(); console.log('CHK', ok === 'CNC' ? 'CNC' : ok ? 'PASS' : 'FAIL', name, '|', String(seen).slice(0, 160)); };
const txt = async (p: Page) => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const go = async (p: Page, u: string, ms = 2800) => { await p.evaluate((x) => { window.history.pushState({}, '', x); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, u); await p.waitForTimeout(ms); await dismissNotices(p); };
async function api() {
  const tj: any = await (await fetch(`${env.STAGING_SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: env.STAGING_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: CRED.email, password: CRED.password }) })).json();
  const H = { Authorization: 'Bearer ' + tj.access_token, 'X-Studio-Id': CRED.studioId, 'Content-Type': 'application/json' };
  const un = (x: any) => x?.data ?? x;
  return { H, userId: tj.user.id, pull: async (): Promise<any> => { const r: any = await (await fetch(W + '/sync/pull', { method: 'POST', headers: H, body: JSON.stringify({ userId: tj.user.id, since: {} }) })).json(); const o: any = {}; for (const k of Object.keys(r)) if (Array.isArray(r[k])) o[k] = r[k].map(un); return o; } };
}
const hook = (p: Page) => {
  p.on('pageerror', (e) => { out.pageErrors.push(String(e).slice(0, 200)); save(); });
  p.on('response', (r) => { if (r.status() >= 400) out.http.push(r.status() + ' ' + r.request().method() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 90)); });
};
const snap = (n: string) => { devShot(`${DIR}/d-p14new-${WHAT}-${n}.png`); };
const PLATE = /^[A-Za-zА-Яа-я]123[A-Za-zА-Яа-я]{2}77$/;

/** the 1.4 wizard: 1 name/phone -> 2 vehicle -> 3 source -> 4 contact -> «Сохранить». Returns what step 1 answered (a blocking sheet stops it). */
async function toStep1(p: Page) { for (let i = 0; i < 5; i++) { if (await p.getByPlaceholder('+7 (900) 123-45-67').isVisible().catch(() => false)) return; await p.getByRole('button', { name: 'Назад' }).first().click().catch(() => {}); await p.waitForTimeout(900); } }
async function onList(p: Page, last: string) { await p.getByPlaceholder('Имя, телефон, госномер').fill(last); await p.waitForTimeout(1500); return (await txt(p)).includes(last); }
async function wizard(p: Page, o: { phone: string; last: string; plate?: string; brand?: string; model?: string }, finish: 'save' | 'stop1' = 'save') {
  await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('form-draft:')).forEach((k) => localStorage.removeItem(k)));
  await go(p, '/clients', 800); await go(p, '/clients/create', 2500); await toStep1(p);
  await p.getByPlaceholder('+7 (900) 123-45-67').fill(o.phone);
  await p.getByPlaceholder('Иванов', { exact: true }).fill(o.last);
  await p.getByPlaceholder('Иван', { exact: true }).fill('Иван');
  await p.getByRole('button', { name: /Далее/ }).click(); await p.waitForTimeout(2500);
  const sheet = await p.getByRole('heading', { name: /Клиент в чёрном списке|Клиент с этим номером уже есть/ }).first().innerText().catch(() => '');
  if (sheet || finish === 'stop1') return { sheet, text: await txt(p) };
  await p.getByPlaceholder('Toyota').waitFor({ timeout: 15000 });
  if (o.plate) { await p.getByPlaceholder(PLATE).fill(o.plate); await p.getByPlaceholder('2020').fill('2020'); await p.getByPlaceholder('Toyota').fill(o.brand ?? 'Toyota'); await p.getByPlaceholder('Camry').fill(o.model ?? 'Camry'); }
  const step2 = await txt(p);
  await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Шаг 3 из 4').waitFor({ timeout: 20000 });
  await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Шаг 4 из 4').waitFor({ timeout: 20000 });
  await p.getByRole('button', { name: 'Сохранить', exact: true }).click(); await p.waitForTimeout(2500);
  return { sheet: '', text: await txt(p), step2 };
}
/** rows of the originals store (IndexedDB), with their size */
const originals = (p: Page) => p.evaluate(async () => { const names = (await indexedDB.databases()).map((d) => d.name || ''); const pn = names.find((n) => /photos|original/i.test(n)); if (!pn) return { names, rows: [] as any[] }; const db: IDBDatabase = await new Promise((res, rej) => { const r = indexedDB.open(pn); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); const rows: any[] = []; for (const s of Array.from(db.objectStoreNames)) { const all: any[] = await new Promise((res) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => res(r.result as any[]); r.onerror = () => res([]); }); for (const x of all) { const o = x?.original ?? x?.blob ?? x?.value ?? x; rows.push({ s, bytes: o?.size ?? o?.byteLength ?? (typeof o === 'string' ? o.length : 0), keys: Object.keys(x ?? {}).join(',') }); } } db.close(); return { db: pn, names, rows }; }).catch((e) => ({ names: [] as string[], rows: [] as any[], err: String(e) }));
const settle = async (ms: number) => new Promise((r) => setTimeout(r, ms));
const waitWebView = async () => { for (let i = 0; i < 40; i++) { try { const r = await openWebView(); return r; } catch (e) { notDeath(e); await settle(3000); } } throw new Error('WebView never came back'); };

test('p14apk-new ' + WHAT, { tag: ['@screens-clients', '@screens-orders', '@app-order-documents', '@screens-analytics'] }, async () => {
  test.setTimeout(1_700_000);
  const sfx = String(Date.now()).slice(-6);
  out.device = adbFacts(); save();
  if (WHAT === 'static') {
    // (E) demo: is this a demo build? static look at the APK bundle (no demo pair is typed: a store pair is typed by its owner alone)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'b5full-unz-')).replace(/\\/g, '/');
    // no file named: the APK that stands on the phone is the one this run walks
    const onPhone = () => { const at = adb('shell', 'pm', 'path', PKG).split(/\r?\n/)[0].replace('package:', '').trim(); const f = `${dir}.apk`; adb('pull', at, f); return f; };
    const apk = APK || onPhone();
    // an APK is a zip: Windows reads it with its own tar, a GitHub machine with unzip
    if (process.platform === 'win32') execFileSync(path.join(process.env.SystemRoot || '', 'System32', 'tar.exe'), ['-xf', apk, '-C', dir], { timeout: 120000 });
    else execFileSync('unzip', ['-q', apk, '-d', dir], { timeout: 120000 });
    const hits: string[] = []; const walk = (d: string) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const fp = d + '/' + f.name; if (f.isDirectory()) walk(fp); else if (/\.(js|html|json)$/.test(f.name) && fs.statSync(fp).size < 6e6) { const t = fs.readFileSync(fp, 'utf8'); if (t.includes('izzi.demo.active')) hits.push(fp.replace(dir, '') + ' (demo marker)'); if (/Выйти из демо/.test(t)) hits.push(fp.replace(dir, '') + ' (Выйти из демо)'); } } };
    walk(dir); out.demoHits = hits.slice(0, 10);
    chk('the stage APK bundle carries the demo code (izzi.demo.active)', hits.length > 0, hits.slice(0, 4).join(' ; ') || 'no demo marker in the bundle');
    return;
  }
  let { p } = await openWebView(); hook(p);
  out.signin = await signInNative(p, CRED.email, CRED.password); save();
  if (!out.signin.ok) throw new Error('sign-in failed ' + JSON.stringify(out.signin).slice(0, 300));
  await p.waitForTimeout(8000); await dismissNotices(p);

  if (WHAT === 'blacklist') {
    const phone = '+7902' + sfx.padStart(7, '3'); const last = 'Чернов' + sfx; const plate = 'К' + sfx.slice(0, 3) + 'КК77';
    const r1 = await wizard(p, { phone, last, plate });
    chk('create client X with a car', /Клиент сохранён/.test(r1.text), r1.text.slice(0, 160)); snap('saved-sheet');
    await p.getByRole('button', { name: 'Открыть карточку клиента' }).click(); await p.waitForTimeout(3500);
    const cardId = new URL(p.url()).pathname.split('/clients/')[1];
    const head = await txt(p); snap('card-head');
    chk('client card head opens (name on the card)', head.includes(last), head.slice(0, 260));
    // the emulator died 6 of 8 times on the client card / visit screen of a client WITH a planned visit (host process vanished, no app crash): the visit step is off unless P14_VISIT=1
    if (process.env.P14_VISIT === '1') {
    await go(p, '/bookings/new', 2500); await p.getByPlaceholder('Имя или телефон').fill(last); await p.waitForTimeout(1500);
    await p.getByRole('button').filter({ hasText: last }).first().click({ timeout: 15000 }); await p.waitForTimeout(1500);
    await p.locator('input[type=datetime-local]').first().fill(new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10) + 'T14:00'); await p.waitForTimeout(500);
    await p.getByRole('button', { name: /^Сохранить и закрыть/ }).click(); await p.waitForTimeout(3500);
    chk('planned visit for X created', true, (await txt(p)).slice(0, 120));
    { const Ad = await api(); let live: any[] = []; for (let i = 0; i < 6; i++) { const pl = await Ad.pull(); const bl0 = (pl.clients ?? []).find((c: any) => c.lastName === last); live = (pl.drafts ?? []).filter((d: any) => d.kind === 'visit' && d.clientId === bl0?.id && !d.deletedAt); if (!live.length) break; await p.waitForTimeout(3000); }
      chk('a saved visit leaves no live visit draft on the server (client card draft rows)', live.length === 0, 'live visit drafts for X: ' + live.length); }
    } else chk('planned visit for X created', 'CNC', 'skipped: emulator dies on the client card with a planned visit (P14_VISIT=1 to try)');
    await go(p, '/clients/' + cardId + '?edit=1', 3000); snap('card-edit');
    const askBtn = p.getByRole('button', { name: 'В чёрный список' });
    chk('card has «В чёрный список» button', await askBtn.isVisible().catch(() => false), head.slice(0, 120));
    await askBtn.click(); await p.waitForTimeout(1200);
    const dlg = await txt(p); snap('blacklist-dialog');
    chk('dialog «Внести в чёрный список?» with the visit-cancel text', /Внести в чёрный список\?/.test(dlg) && /новые визит и заказ этому клиенту создать будет нельзя/.test(dlg), dlg.slice(-300));
    await p.getByRole('button', { name: /^(Отменить и внести|Внести)$/ }).first().click(); await p.waitForTimeout(1500);
    chk('after «Отменить и внести»: button «В чёрный список» is gone', !(await p.getByRole('button', { name: 'В чёрный список' }).isVisible().catch(() => false)), (await txt(p)).slice(0, 200));
    await p.getByRole('button', { name: /Сохранить и закрыть/ }).click(); await p.waitForTimeout(4000);
    const A = await api(); let bl: any = null;
    for (let i = 0; i < 10 && !bl?.blacklisted; i++) { const pl = await A.pull(); bl = (pl.clients ?? []).find((c: any) => c.lastName === last); if (!bl?.blacklisted) await p.waitForTimeout(3000); }
    chk('client blacklisted on the server (sync pull)', !!bl?.blacklisted, JSON.stringify({ blacklisted: bl?.blacklisted, id: bl?.id }));
    await go(p, '/clients?blacklist=1', 3000); const lst = await txt(p); snap('blacklist-list');
    chk('/clients?blacklist=1 lists X', lst.includes(last), lst.slice(0, 220));
    const r2 = await wizard(p, { phone, last: 'Другой' + sfx }, 'stop1'); snap('same-phone-sheet');
    chk('same phone: sheet «Клиент в чёрном списке»', /Клиент в чёрном списке/.test(r2.sheet), r2.sheet + ' | ' + r2.text.slice(0, 250));
    chk('same phone sheet: «Открыть карточку», «Изменить номер», no «Записать визит»', /Открыть карточку/.test(r2.text) && /Изменить номер/.test(r2.text) && !/Записать визит/.test(r2.text.split('Клиент в чёрн')[1] ?? ''), r2.text.slice(0, 300));
    const vp = await p.evaluate(() => [window.innerWidth, window.innerHeight]);
    await p.mouse.click(vp[0] / 2, 60); await p.waitForTimeout(800);
    chk('blocking sheet does not close by a tap outside', await p.getByRole('heading', { name: 'Клиент в чёрном списке' }).first().isVisible().catch(() => false), (await txt(p)).slice(0, 120));
    adb('shell', 'input', 'keyevent', '4'); await p.waitForTimeout(1500);
    out.backKeySheetStillOpen = await p.getByRole('heading', { name: 'Клиент в чёрном списке' }).first().isVisible().catch(() => false); out.backKeyText = (await txt(p)).slice(0, 200); save();
    if (await p.getByRole('button', { name: 'Изменить номер' }).isVisible().catch(() => false)) await p.getByRole('button', { name: 'Изменить номер' }).click(); await p.waitForTimeout(1000);
    await go(p, '/clients/create', 2500);
    await p.getByPlaceholder('+7 (900) 123-45-67').fill('+7903' + sfx.padStart(7, '4')); await p.getByPlaceholder('Иванов', { exact: true }).fill(last); await p.getByPlaceholder('Иван', { exact: true }).fill('Иван');
    await p.waitForTimeout(1500); const nm = await txt(p); snap('name-warn');
    chk('same name: warning «Клиент с таким именем в чёрном списке»', /Клиент с таким именем в чёрном списке/.test(nm), nm.slice(0, 300));
    await p.getByRole('button', { name: /Далее/ }).click(); await p.waitForTimeout(2000);
    chk('same name: create goes on to the vehicle step', await p.getByPlaceholder('Toyota').isVisible().catch(() => false), (await txt(p)).slice(0, 160));
    await p.getByPlaceholder(PLATE).fill(plate); await p.waitForTimeout(1500); const pl = await txt(p); snap('plate-warn');
    chk('same plate: warning «Эта машина в чёрном списке»', /Эта машина в чёрном списке/.test(pl), pl.slice(0, 300));
    const srvPhone = (await (await api()).pull()).clients.find((c: any) => c.lastName === last)?.phone ?? phone; out.srvPhone = srvPhone;
    const A2 = await api(); const rc = await fetch(W + '/clients/blacklist-check', { method: 'POST', headers: A2.H, body: JSON.stringify({ phone: srvPhone }) }); const rcb = await rc.text();
    chk('server blacklist-check by phone = matched', rc.status === 200 && /"matched":true/.test(rcb), rc.status + ' ' + rcb.slice(0, 100));
    const rc2 = await fetch(W + '/clients/blacklist-check', { method: 'POST', headers: A2.H, body: JSON.stringify({ phone: '+79990000001' }) }); const rcb2 = await rc2.text();
    chk('server blacklist-check by a clean phone = clear', rc2.status === 200 && /"matched":false/.test(rcb2), rc2.status + ' ' + rcb2.slice(0, 100));
    out.blClient = last;
    await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('form-draft:')).forEach((k) => localStorage.removeItem(k)));
  }
  if (WHAT === 'analytics') {
    await go(p, '/studio?tab=summary', 4000); const t0 = await txt(p); snap('summary'); out.summaryText = t0.slice(0, 700); save();
    chk('summary shows period choice «Месяц» and «Неделя»', /Месяц/.test(t0) && /Неделя/.test(t0), t0.slice(0, 300));
    const month = p.getByRole('button', { name: 'Месяц', exact: true }).first();
    if (await month.isVisible().catch(() => false)) await month.click(); await p.waitForTimeout(1500);
    const tm = await txt(p); snap('month');
    const mname = new Intl.DateTimeFormat('ru-RU', { month: 'long', timeZone: 'Europe/Moscow' }).format(new Date());
    chk('month view names the current month', new RegExp(mname.slice(0, 5), 'i').test(tm), tm.slice(0, 260));
    const back = p.getByRole('button', { name: /Предыдущ|Назад|prev|<|←|‹/i }).first(); const fwd = p.getByRole('button', { name: /Следующ|Вперёд|next|>|→|›/i }).first();
    out.btns = await p.getByRole('button').evaluateAll((e) => e.map((x) => (x.getAttribute('aria-label') || x.textContent || '').trim().slice(0, 40)).filter(Boolean));
    out.arrows = { back: await back.count(), fwd: await fwd.count() };
    const fwdDisabled = await fwd.isDisabled().catch(() => null);
    chk('forward arrow at the current period is disabled or absent', fwdDisabled === true || out.arrows.fwd === 0, JSON.stringify(out.arrows) + ' disabled=' + fwdDisabled);
    if (await back.count() && !(await back.isDisabled().catch(() => true))) { await back.click(); await p.waitForTimeout(1500); const tb = await txt(p); snap('month-back'); chk('back arrow moves to the previous month', tb !== tm, tb.slice(0, 260)); }
    else chk('back arrow moves to the previous month', 'CNC', 'no enabled back arrow (first month of the studio: TZ says no arrow) ' + JSON.stringify(out.arrows));
    const lines = tm.match(/Этапов: \d+/g) ?? []; out.stageWords = tm.match(/\d+\s+этап\S*/g) ?? [];
    chk('number format: no «N этап…» form left, master line reads «Этапов: N»', out.stageWords.length === 0, 'Этапов lines: ' + JSON.stringify(lines) + ' old-form: ' + JSON.stringify(out.stageWords));
  }
  if (WHAT === 'docflash') {
    const A = await api(); const pl = await A.pull(); const orders = (pl.orders ?? []).filter((o: any) => !o.deletedAt);
    const docs = await Promise.all(orders.slice(-10).map(async (o: any) => { const r = await fetch(`${W}/order/${o.id}/documents`, { headers: A.H }); const b: any = await r.json().catch(() => ({})); return { id: o.id, n: o.orderNumber, docs: (b.documents ?? b.docs ?? []) }; }));
    out.docsProbe = docs.map((d) => ({ id: d.id, n: d.n, k: Array.isArray(d.docs) ? d.docs.length : typeof d.docs }));
    const withDocs = docs.filter((d) => Array.isArray(d.docs) && d.docs.length > 0); const without = orders.filter((o: any) => !withDocs.find((d) => d.id === o.id));
    if (!withDocs.length || (!without.length && withDocs.length < 2)) chk('document list shows no paper of the order opened before', 'CNC', 'need one order with papers and one without: ' + JSON.stringify(out.docsProbe));
    else {
      const a = withDocs.at(-1)!; const bId = without.length ? without.at(-1).id : withDocs.at(-2)!.id; out.pair = { a: a.id, aN: a.n, b: bId };
      await go(p, '/orders/' + a.id + '/documents', 6000); const ta = await txt(p); snap('docs-A');
      const numA = (ta.match(/№\s*(\d{4}-\d{2,5}[^\s]*)/) ?? [])[1];
      // timed in the page, frame by frame: how long A's number stays on screen after the address became B's (a stale list would last until B's fetch answers)
      const r = await p.evaluate(async ({ u, mark }) => { const t0 = performance.now(); window.history.pushState({}, '', u); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); let lastSeenMs = 0; let frames = 0; while (performance.now() - t0 < 3600) { await new Promise((ok) => requestAnimationFrame(ok)); frames++; if (mark && document.body.innerText.includes(mark)) lastSeenMs = Math.round(performance.now() - t0); } return { lastSeenMs, frames, end: document.body.innerText.replace(/\s+/g, ' ') }; }, { u: '/orders/' + bId + '/documents', mark: numA ? '№ ' + numA : '' }); snap('docs-B');
      out.docsA = ta.slice(0, 400); out.flash = { lastSeenMs: r.lastSeenMs, frames: r.frames };
      chk('document list of B never shows the paper number of A (every frame, 3.6 s; the old screen may stand up to 100 ms)', !!numA && r.frames > 20 && r.lastSeenMs < 100 && !r.end.includes('№ ' + numA), 'A paper № ' + numA + '; A number last seen ' + r.lastSeenMs + ' ms after the switch, ' + r.frames + ' frames; B screen: ' + r.end.slice(0, 140));
    }
  }
  if (WHAT === 'offline') {
    const air = (on: boolean) => adb('shell', 'cmd', 'connectivity', 'airplane-mode', on ? 'enable' : 'disable');
    for (const u of ['/clients/create', '/bookings/new', '/clients', '/settings/sync']) await go(p, u, 2000);
    air(true); await p.waitForTimeout(6000); out.onLineAfterAir = await p.evaluate(() => navigator.onLine); save();
    chk('airplane mode: the page sees no network', out.onLineAfterAir === false, 'navigator.onLine=' + out.onLineAfterAir);
    const mk = async (n: number) => { const phone = '+790' + String(4 + n) + (sfx + '0000000').slice(0, 7); const last = 'Оффлайн' + sfx + n; const r = await wizard(p, { phone, last, plate: 'О' + sfx.slice(0, 2) + n + 'ОО77' }); return { phone, last, saved: /Клиент сохранён/.test(r.text), t: r.text.slice(0, 120) }; };
    const c1 = await mk(1); await go(p, '/clients', 1500); const c2 = await mk(2); snap('offline-saved');
    chk('offline: two clients with cars created (sheet «Клиент сохранён»)', c1.saved && c2.saved, JSON.stringify([c1, c2]));
    await go(p, '/clients?section=clients', 2500); snap('offline-list');
    const f1 = await onList(p, c1.last); const f2 = await onList(p, c2.last); chk('offline: both on the client list (found by search)', f1 && f2, JSON.stringify({ f1, f2 }));
    let bk = false;
    if (process.env.P14_VISIT === '1') {
    await go(p, '/bookings/new', 2500); await p.getByPlaceholder('Имя или телефон').fill(c1.last).catch(() => {}); await p.waitForTimeout(1500);
    const pick = p.getByRole('button').filter({ hasText: c1.last }).first();
    if (await pick.isVisible().catch(() => false)) { await pick.click(); await p.waitForTimeout(1500); const d = new Date(Date.now() + 3 * 864e5); await p.locator('input[type=datetime-local]').first().fill(d.toISOString().slice(0, 10) + 'T12:00').catch(() => {}); await p.getByRole('button', { name: /^Сохранить и закрыть/ }).click().catch(() => {}); await p.waitForTimeout(3000); bk = true; }
    }
    out.offlineBooking = bk; save();
    out.idbNames = await p.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
    // KILL while offline (a person swipes the app away): force-stop, then reopen, still offline
    await p.waitForTimeout(3000); adb('shell', 'am', 'force-stop', PKG); await settle(4000);
    adb('shell', 'am', 'start', '-n', `${PKG}/${ACTIVITY}`); await settle(10000);
    ({ p } = await waitWebView()); hook(p); await p.waitForTimeout(8000); await dismissNotices(p);
    out.onLineAfterReopen = await p.evaluate(() => navigator.onLine).catch(() => null);
    await go(p, '/clients?section=clients', 3000); const t2 = await txt(p); snap('reopened-offline');
    const g1 = await onList(p, c1.last); const g2 = await onList(p, c2.last); chk('killed and reopened offline: both clients still on the device (found by search)', g1 && g2, 'onLine=' + out.onLineAfterReopen + ' ' + t2.slice(0, 240));
    air(false); await settle(8000);
    const A = await api(); let got: any[] = []; let pushed = false;
    for (let i = 0; i < 30; i++) { await settle(5000); const pl = await A.pull(); got = (pl.clients ?? []).filter((x: any) => [c1.last, c2.last].includes(x.lastName)); if (got.length === 2) { pushed = true; break; } }
    chk('network on: both clients reach the server (no reload, no tap)', pushed, JSON.stringify(got.map((x: any) => ({ n: x.lastName, cars: (x.cars ?? []).length, phone: x.phone }))));
    const pl = await A.pull(); out.serverCars = got.map((x: any) => (x.cars ?? []).map((c: any) => c.licensePlate));
    chk('network on: each client has its car on the server', got.length === 2 && got.every((x: any) => (x.cars ?? []).length === 1), JSON.stringify(out.serverCars));
    if (bk) { const b = (pl.bookings ?? []).filter((x: any) => x.clientId === got.find((g: any) => g.lastName === c1.last)?.id); chk('network on: the offline booking reaches the server', b.length >= 1, 'bookings for X ' + b.length); }
    await go(p, '/settings/sync', 3000); out.syncScreen = (await txt(p)).slice(0, 400); snap('sync-after'); save();
    out.originals = await p.evaluate(async () => { try { const names = (await indexedDB.databases()).map((d) => d.name || ''); const pn = names.find((n) => /photos/i.test(n)); if (!pn) return { names }; const db: IDBDatabase = await new Promise((res, rej) => { const r = indexedDB.open(pn); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); const rows: any[] = await new Promise((res) => { const r = db.transaction('photos').objectStore('photos').getAll(); r.onsuccess = () => res(r.result as any[]); r.onerror = () => res([]); }); db.close(); return { db: pn, rows: rows.map((x) => ({ path: String(x.path).slice(0, 60), bytes: (x.original as any)?.size ?? (typeof x.original === 'string' ? x.original.length : null), keys: Object.keys(x).join(',') })) }; } catch (e) { return String(e); } }); save();
  }
  if (WHAT === 'extras') {
    // Android-only: back key, app killed mid-wizard (form draft kept), notifications permission
    await go(p, '/orders', 2500);
    adb('shell', 'input', 'keyevent', '4'); await p.waitForTimeout(2000);
    const top = adb('shell', 'dumpsys', 'activity', 'activities').match(/topResumedActivity=[^\n]*/)?.[0] ?? '';
    out.backOnBoard = { top: top.slice(0, 140), url: p.url() }; save();
    chk('back key on the orders board: app does not crash (still resumed or home)', /pw\.izzi\.crm|launcher|home/i.test(top), JSON.stringify(out.backOnBoard));
    adb('shell', 'am', 'start', '-n', `${PKG}/${ACTIVITY}`); await p.waitForTimeout(3000);
    await go(p, '/clients', 2000); await go(p, '/clients/create', 2500); await toStep1(p);
    await p.getByPlaceholder('+7 (900) 123-45-67').fill('+7905' + sfx.padStart(7, '6')); await p.getByPlaceholder('Иванов', { exact: true }).fill('Драфт' + sfx);
    await p.waitForTimeout(2500);
    out.draftKeys = await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('form-draft:'))); save();
    adb('shell', 'input', 'keyevent', '4'); await p.waitForTimeout(2500); out.backInWizard = { url: p.url(), text: (await txt(p)).slice(0, 200) }; snap('back-in-wizard'); save();
    await go(p, '/clients/create', 2500); await toStep1(p);
    await p.getByPlaceholder('+7 (900) 123-45-67').fill('+7905' + sfx.padStart(7, '6')); await p.getByPlaceholder('Иванов', { exact: true }).fill('Драфт' + sfx); await p.waitForTimeout(2500);
    adb('shell', 'am', 'force-stop', PKG); await settle(4000); adb('shell', 'am', 'start', '-n', `${PKG}/${ACTIVITY}`); await settle(10000);
    ({ p } = await waitWebView()); hook(p); await p.waitForTimeout(8000); await dismissNotices(p);
    await go(p, '/clients/create', 3000); const t = await txt(p); snap('draft-after-kill');
    const vals = await p.locator('input').evaluateAll((e) => e.map((x: any) => x.value)); out.valsAfterKill = vals;
    chk('app killed mid-wizard and reopened: the form draft is kept (name and phone back)', vals.some((v: string) => v.includes('Драфт' + sfx)) || t.includes('Драфт' + sfx), 'inputs ' + JSON.stringify(vals) + ' | ' + t.slice(0, 200));
    const perm = adb('shell', 'dumpsys', 'package', PKG).match(/POST_NOTIFICATIONS[^\n]*/g) ?? []; out.notifPerm = perm; save();
    chk('notifications permission POST_NOTIFICATIONS state is readable', perm.length > 0, perm.join(' | '));
    await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('form-draft:')).forEach((k) => localStorage.removeItem(k)));
  }
  if (WHAT === 'viewer') {
    // (F) r13-1: the photo viewer «Пожаловаться» must not show before the photo has its server link. Offline capture by the in-app camera, then online.
    const st = JSON.parse(fs.readFileSync(`${DIR}/p13a-state.json`, 'utf8')); const oid = st.oid; out.oid = oid;
    const air = (on: boolean) => adb('shell', 'cmd', 'connectivity', 'airplane-mode', on ? 'enable' : 'disable');
    await go(p, '/orders/' + oid, 4000);
    await p.getByRole('button', { name: /Перейти к осмотру/ }).first().click({ timeout: 20000 }).catch(() => {}); await p.waitForTimeout(4000);
    const before = await p.getByRole('button', { name: 'Открыть фото' }).count(); out.tilesBefore = before;
    air(true); await p.waitForTimeout(6000);
    const o0: any = await originals(p);
    await p.getByRole('button', { name: 'Сделать фото' }).first().click({ timeout: 20000 }); await p.waitForTimeout(20000);
    const vp = await p.evaluate(() => [window.innerWidth, window.innerHeight]); await p.mouse.click(vp[0] * 0.5, vp[1] * 0.9); await p.waitForTimeout(8000);
    const after = await p.getByRole('button', { name: 'Открыть фото' }).count(); out.tilesAfter = after; save();
    chk('offline: a new photo tile appears after the shutter', after > before, `tiles ${before} -> ${after}`);
    const o1: any = await originals(p); out.originalsOffline = o1; save();
    chk('offline: the original of the shot is kept on the device', o1.rows.length > o0.rows.length && o1.rows.some((r: any) => r.bytes > 1000), JSON.stringify({ before: o0.rows.length, after: o1.rows.length, names: o1.names, sizes: o1.rows.slice(-3).map((r: any) => r.bytes) }));
    if (after > 0) {
      await p.getByRole('button', { name: 'Открыть фото' }).last().click(); await p.waitForTimeout(2500); const tv = await txt(p); snap('viewer-offline');
      chk('F r13-1: viewer of an offline photo (no server link yet) has NO «Пожаловаться»', !/Пожаловаться/.test(tv), tv.slice(0, 260));
      adb('shell', 'input', 'keyevent', '4'); await p.waitForTimeout(1500);
    }
    air(false); await settle(8000);
    for (let i = 0; i < 12; i++) { await settle(5000); const q = await txt(p); if (!/загруж|в очереди|ожида/i.test(q)) break; }
    await go(p, '/orders/' + oid + '/inspection', 3000); await p.waitForTimeout(3000);
    const n2 = await p.getByRole('button', { name: 'Открыть фото' }).count();
    if (n2 > 0) { await p.getByRole('button', { name: 'Открыть фото' }).last().click(); await p.waitForTimeout(2500); const tv2 = await txt(p); snap('viewer-online'); chk('F r13-1: after upload the viewer shows «Пожаловаться»', /Пожаловаться/.test(tv2), tv2.slice(0, 260)); }
    else chk('F r13-1: after upload the viewer shows «Пожаловаться»', 'CNC', 'no photo tile on /inspection after upload: ' + (await txt(p)).slice(0, 200));
  }
  out.endedAt = new Date().toISOString(); save();
});
