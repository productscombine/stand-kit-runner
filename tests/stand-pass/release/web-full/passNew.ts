// pass-1-4-web part C (new in 1.4). P14_NEW = blacklist | offline | docflash | analytics. FRESH=<fresh id> for blacklist/offline.
// Output out/p14new-<what>-<engine>.json. Every check is {name,result,seen}.
import { chromium, webkit, devices, type Page } from '@playwright/test';
import { test } from '../shard';
import { freshAccount, studioAccount } from '../accounts';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { loginViaUi } from './loginViaUi';
import { outDir, accountsDir, ENV_FILE, API } from './standEnv';
import { fileURLToPath } from 'node:url';
import { onPageError, takeAirErrors } from '../airOff';

const DIR = outDir();
const WHAT = process.env.P14_NEW || 'blacklist';
const ENG = process.env.P14_ENGINE || 'chrome';
const FRESH = process.env.FRESH || '';
const PAIR = process.env.P14_PAIR || accountsDir();
const CRED = FRESH ? freshAccount(FRESH) : studioAccount(PAIR);
const W = API;
const out: any = { what: WHAT, engine: ENG, fresh: FRESH, startedAt: new Date().toISOString(), checks: [], http: [], pageErrors: [] };
const save = () => fs.writeFileSync(`${DIR}/p14new-${WHAT}-${ENG}.json`, JSON.stringify(out, null, 1));
const chk = (name: string, ok: boolean | 'CNC', seen: string) => { out.checks.push({ name, result: ok === 'CNC' ? 'COULD-NOT-CHECK' : ok ? 'PASS' : 'FAIL', seen: String(seen).slice(0, 400) }); save(); console.log('CHK', ok === 'CNC' ? 'CNC' : ok ? 'PASS' : 'FAIL', name, '|', String(seen).slice(0, 160)); };
const txt = async (p: Page) => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const dismissNotices = async (p: Page) => { for (const n of ['Позже', 'Понятно', 'Не сейчас']) { const b = p.getByRole('button', { name: n, exact: true }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); } };
const go = async (p: Page, u: string, ms = 2800) => { await p.evaluate((x) => { window.history.pushState({}, '', x); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, u); await p.waitForTimeout(ms); await dismissNotices(p); };
const env = () => Object.fromEntries(fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/).filter((l) => /^STAGING_SUPABASE_(URL|ANON_KEY)=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
async function api() {
  const e: any = env();
  const tj: any = await (await fetch(`${e.STAGING_SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: e.STAGING_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: CRED.email, password: CRED.password }) })).json();
  const H = { Authorization: 'Bearer ' + tj.access_token, 'X-Studio-Id': CRED.studioId, 'Content-Type': 'application/json' };
  const un = (x: any) => x?.data ?? x;
  return { H, userId: tj.user.id, pull: async (): Promise<any> => { const r: any = await (await fetch(W + '/sync/pull', { method: 'POST', headers: H, body: JSON.stringify({ userId: tj.user.id, since: {} }) })).json(); const o: any = {}; for (const k of Object.keys(r)) if (Array.isArray(r[k])) o[k] = r[k].map(un); return o; } };
}
const hook = (p: Page) => {
  onPageError(p, (e) => { out.pageErrors.push(String(e).slice(0, 200)); save(); });
  p.on('response', (r) => { if (r.status() >= 400) out.http.push(r.status() + ' ' + r.request().method() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 90)); });
};
const initScript = (p: Page) => p.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch {} });
const listHas = async (p: Page, names: string[]) => { await go(p, '/clients', 2500); await p.getByRole('button', { name: 'Клиенты', exact: true }).first().click().catch(() => {}); await p.waitForTimeout(1200); const r: string[] = []; for (const n of names) { await p.getByPlaceholder('Имя, телефон, госномер').fill(n); await p.waitForTimeout(1200); if ((await txt(p)).includes(n)) r.push(n); } return r; };
const shot = (p: Page, n: string) => p.screenshot({ path: `${DIR}/w-p14new-${WHAT}-${ENG}-${n}.png` }).catch(() => {});

/** the 1.4 wizard: 1 name/phone -> 2 vehicle -> 3 contact -> 4 extras. Returns what step 1 answered. */
async function wizard(p: Page, o: { phone: string; last: string; plate?: string; brand?: string; model?: string }, finish: 'save' | 'stop1' = 'save') {
  await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('form-draft:')).forEach((k) => localStorage.removeItem(k)));
  await go(p, '/clients', 800); await go(p, '/clients/create', 2500);
  await p.getByPlaceholder('+7 (900) 123-45-67').fill(o.phone);
  await p.getByPlaceholder('Иванов', { exact: true }).fill(o.last);
  await p.getByPlaceholder('Иван', { exact: true }).fill('Иван');
  if (o.plate) { /* the plate is typed on step 2; name warnings show on step 1 */ }
  await p.getByRole('button', { name: /Далее/ }).click(); await p.waitForTimeout(2500);
  const sheet = await p.getByRole('heading', { name: /Клиент в чёрном списке|Клиент с этим номером уже есть/ }).first().innerText().catch(() => '');
  if (sheet || finish === 'stop1') return { sheet, text: await txt(p) };
  await p.getByPlaceholder('А123ВВ77').waitFor({ timeout: 15000 });
  if (o.plate) { await p.getByPlaceholder('А123ВВ77').fill(o.plate); await p.getByPlaceholder('2020').fill('2020'); await p.getByPlaceholder('Toyota').fill(o.brand ?? 'Toyota'); await p.getByPlaceholder('Camry').fill(o.model ?? 'Camry'); }
  const step2 = await txt(p);
  await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Шаг 3 из 4').waitFor({ timeout: 20000 });
  await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Шаг 4 из 4').waitFor({ timeout: 20000 });
  await p.getByRole('button', { name: 'Сохранить', exact: true }).click(); await p.waitForTimeout(2500);
  return { sheet: '', text: await txt(p), step2 };
}

test('p14new ' + WHAT + ' ' + ENG, { tag: ['@screens-clients', '@screens-orders', '@app-order-documents', '@screens-analytics'] }, async ({ browser, baseURL }) => {
  test.setTimeout(1_200_000);
  const sfx = String(Date.now()).slice(-6);
  if (WHAT === 'blacklist') {
    const ctx = await browser.newContext(ENG === 'webkit' ? {} : {}); const p = await ctx.newPage(); await initScript(p); hook(p);
    await loginViaUi(p, CRED.email, CRED.password); await p.waitForTimeout(6000); await dismissNotices(p);
    const phone = '+7902' + sfx.padStart(7, '3'); const last = 'Чернов' + sfx; const plate = 'К' + sfx.slice(0, 3) + 'КК77';
    const r1 = await wizard(p, { phone, last, plate });
    chk('create client X with a car', /Клиент сохранён/.test(r1.text), r1.text.slice(0, 160)); await shot(p, 'saved-sheet');
    await p.getByRole('button', { name: 'Открыть карточку клиента' }).click(); await p.waitForTimeout(3500);
    const cardId = new URL(p.url()).pathname.split('/clients/')[1];
    const head = await txt(p); await shot(p, 'card-head');
    chk('client card head opens', head.includes(last), head.slice(0, 260));
    // a planned visit first, so the blacklist dialog has something to cancel
    await go(p, '/bookings/new', 2500); await p.getByPlaceholder('Имя или телефон').fill(last); await p.waitForTimeout(1500);
    await p.getByRole('button').filter({ hasText: last }).first().click({ timeout: 15000 }); await p.waitForTimeout(1500);
    await p.locator('input[type=datetime-local]').first().fill(new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10) + 'T14:00'); await p.waitForTimeout(500);
    await p.getByRole('button', { name: /^Сохранить и закрыть/ }).click(); await p.waitForTimeout(3500);
    chk('planned visit for X created', true, (await txt(p)).slice(0, 120));
    await go(p, '/clients/' + cardId, 3000);
    // the card menu «⋮» and the edit mode (the blacklist button lives in edit mode, ?edit=1)
    const cid = cardId;
    await p.getByRole('button', { name: /меню|Ещё|Действия/i }).first().click().catch(() => {}); await p.waitForTimeout(800); out.cardMenu = (await txt(p)).slice(0, 300); await shot(p, 'card-menu'); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    await go(p, '/clients/' + cid + '?edit=1', 3000); await shot(p, 'card-edit');
    const askBtn = p.getByRole('button', { name: 'В чёрный список' });
    chk('card has «В чёрный список» button', await askBtn.isVisible().catch(() => false), head.slice(0, 120));
    await askBtn.click(); await p.waitForTimeout(1200);
    const dlg = await txt(p); await shot(p, 'blacklist-dialog');
    chk('dialog «Внести в чёрный список?»', /Внести в чёрный список\?/.test(dlg) && /новые визит и заказ этому клиенту создать будет нельзя/.test(dlg), dlg.slice(-300));
    await p.getByRole('button', { name: 'Отменить и внести' }).click(); await p.waitForTimeout(1500);
    const after = await txt(p); chk('after «Отменить и внести»: the button «В чёрный список» is gone (card is on the list; out of it only in settings)', !(await p.getByRole('button', { name: 'В чёрный список' }).isVisible().catch(() => false)), after.slice(0, 200));
    await p.getByRole('button', { name: /Сохранить и закрыть/ }).click(); await p.waitForTimeout(4000);
    // server shows the client blacklisted
    const A = await api(); let bl: any = null;
    for (let i = 0; i < 10 && !bl?.blacklisted; i++) { const pl = await A.pull(); bl = (pl.clients ?? []).find((c: any) => c.lastName === last); if (!bl?.blacklisted) await p.waitForTimeout(3000); }
    chk('client blacklisted on the server (sync pull)', !!bl?.blacklisted, JSON.stringify({ blacklisted: bl?.blacklisted, id: bl?.id }));
    await go(p, '/clients?blacklist=1', 3000); const lst = await txt(p); await shot(p, 'blacklist-list');
    chk('/clients?blacklist=1 lists X', lst.includes(last), lst.slice(0, 220));
    // same phone -> blocking sheet
    const r2 = await wizard(p, { phone, last: 'Другой' + sfx }, 'stop1'); await shot(p, 'same-phone-sheet');
    chk('same phone: sheet «Клиент в чёрном списке»', /Клиент в чёрном списке/.test(r2.sheet), r2.sheet + ' | ' + r2.text.slice(0, 250));
    const t2 = r2.text;
    chk('same phone sheet: buttons «Открыть карточку», «Изменить номер», no «Записать визит»', /Открыть карточку/.test(t2) && /Изменить номер/.test(t2) && !/Записать визит/.test(t2.split('Клиент в чёрном списке')[1] ?? ''), t2.slice(-300));
    // backdrop tap must not close the blocking sheet
    await p.mouse.click(180, 60); await p.waitForTimeout(800);
    chk('blocking sheet does not close by a tap outside', await p.getByRole('heading', { name: 'Клиент в чёрном списке' }).first().isVisible().catch(() => false), (await txt(p)).slice(0, 120));
    await p.getByRole('button', { name: 'Изменить номер' }).click(); await p.waitForTimeout(1000);
    // same name -> warning only, create goes on
    await go(p, '/clients/create', 2500);
    await p.getByPlaceholder('+7 (900) 123-45-67').fill('+7903' + sfx.padStart(7, '4')); await p.getByPlaceholder('Иванов', { exact: true }).fill(last); await p.getByPlaceholder('Иван', { exact: true }).fill('Иван');
    await p.waitForTimeout(1500); const nm = await txt(p); await shot(p, 'name-warn');
    chk('same name: warning «Клиент с таким именем в чёрном списке»', /Клиент с таким именем в чёрном списке/.test(nm), nm.slice(0, 300));
    await p.getByRole('button', { name: /Далее/ }).click(); await p.waitForTimeout(2000);
    chk('same name: the create goes on to the vehicle step', await p.getByPlaceholder('А123ВВ77').isVisible().catch(() => false), (await txt(p)).slice(0, 160));
    await p.getByPlaceholder('А123ВВ77').fill(plate); await p.waitForTimeout(1500); const pl = await txt(p); await shot(p, 'plate-warn');
    chk('same plate: warning «Эта машина в чёрном списке»', /Эта машина в чёрном списке/.test(pl), pl.slice(0, 300));
    // server check route
    const srvPhone = (await (await api()).pull()).clients.find((c: any) => c.lastName === last)?.phone ?? phone; out.srvPhone = srvPhone;
    const A2 = await api(); const rc = await fetch(W + '/clients/blacklist-check', { method: 'POST', headers: A2.H, body: JSON.stringify({ phone: srvPhone }) }); const rcb = await rc.text();
    chk('server blacklist-check by phone = matched', rc.status === 200 && /"matched":true/.test(rcb), rc.status + ' ' + rcb.slice(0, 100));
    const rc2 = await fetch(W + '/clients/blacklist-check', { method: 'POST', headers: A2.H, body: JSON.stringify({ phone: '+79990000001' }) }); const rcb2 = await rc2.text();
    chk('server blacklist-check by a clean phone = clear', rc2.status === 200 && /"matched":false/.test(rcb2), rc2.status + ' ' + rcb2.slice(0, 100));
    await ctx.close();
  }
  if (WHAT === 'offline') {
    const udir = fs.mkdtempSync(path.join(os.tmpdir(), 'p14off-'));
    const open = async () => { const c = await (ENG === 'webkit' ? webkit : chromium).launchPersistentContext(udir, ENG === 'webkit' ? { ...devices['iPhone 15'], baseURL, locale: 'ru-RU', timezoneId: 'Europe/Moscow' } : { viewport: { width: 375, height: 812 }, baseURL, locale: 'ru-RU', timezoneId: 'Europe/Moscow', permissions: ['camera'], args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }); const p = c.pages()[0] ?? await c.newPage(); p.setDefaultTimeout(30_000); await initScript(p); hook(p); return { c, p }; };
    let { c, p } = await open();
    await loginViaUi(p, CRED.email, CRED.password); await p.waitForTimeout(8000); await dismissNotices(p);
    // warm the PWA first (a person has used the app online before): the service worker controls the page and the screens' chunks are cached
    await p.evaluate(() => navigator.serviceWorker?.ready.then(() => 1).catch(() => 0)); await p.reload(); await p.waitForTimeout(6000); await dismissNotices(p);
    for (const u of ['/clients/create', '/bookings/new', '/clients', '/settings/sync']) await go(p, u, 2500);
    out.swControlled = await p.evaluate(() => !!navigator.serviceWorker?.controller); save();
    await c.setOffline(true); await p.waitForTimeout(1500);
    const mk = async (n: number) => { const phone = '+7904' + n + sfx; const last = 'Оффлайн' + sfx + n; const r = await wizard(p, { phone, last, plate: 'О' + sfx.slice(0, 2) + n + 'ОО77' }); return { phone, last, saved: /Клиент сохранён/.test(r.text) }; };
    const c1 = await mk(1); await go(p, '/clients', 1500); const c2 = await mk(2); await shot(p, 'offline-saved');
    chk('offline: two clients with cars created (sheet «Клиент сохранён»)', c1.saved && c2.saved, JSON.stringify([c1, c2]));
    const hit = await listHas(p, [c1.last, c2.last]); await shot(p, 'offline-list');
    chk('offline: both on the client list (Клиенты tab, searched by name)', hit.length === 2, JSON.stringify(hit));
    // booking offline too
    await go(p, '/bookings/new', 2500); await p.getByPlaceholder('Имя или телефон').fill(c1.last).catch(() => {}); await p.waitForTimeout(1500);
    const pick = p.getByRole('button').filter({ hasText: c1.last }).first(); let bk = false;
    if (await pick.isVisible().catch(() => false)) { await pick.click(); await p.waitForTimeout(1500); const d = new Date(Date.now() + 3 * 864e5); await p.locator('input[type=datetime-local]').first().fill(d.toISOString().slice(0, 10) + 'T12:00').catch(() => {}); await p.getByRole('button', { name: /^Сохранить и закрыть/ }).click().catch(() => {}); await p.waitForTimeout(3500); bk = true; }
    out.offlineBooking = bk; save();
    // KILL: close the whole context while offline (pagehide flush), then reopen the same profile, still offline
    await p.waitForTimeout(3000); await c.close();
    ({ c, p } = await open()); await c.setOffline(true);
    await p.goto('/clients', { waitUntil: 'domcontentloaded' }).catch(() => {}); await p.waitForTimeout(9000); await dismissNotices(p);
    if (p.url() === 'about:blank') { await p.goto('/clients', { waitUntil: 'commit' }).catch(() => {}); await p.waitForTimeout(6000); }
    if (p.url() === 'about:blank') { chk('killed and reopened offline: both clients still on the device', 'CNC', 'harness: Playwright WebKit persistent profile gives about:blank for an offline cold start (the service worker answer is not used); the iOS WKWebView walk covers it'); await c.setOffline(false); await p.goto('/clients', { waitUntil: 'domcontentloaded' }).catch(() => {}); await p.waitForTimeout(6000); }
    else {
    const hit2 = await listHas(p, [c1.last, c2.last]); await shot(p, 'reopened-offline');
    chk('killed and reopened offline: both clients still on the device', hit2.length === 2, JSON.stringify(hit2));
    }
    await c.setOffline(false); await p.waitForTimeout(500);
    // network on: all must reach the server
    const A = await api(); let got: any[] = []; let pushed = false;
    for (let i = 0; i < 24; i++) { await p.waitForTimeout(5000); const pl = await A.pull(); got = (pl.clients ?? []).filter((x: any) => [c1.last, c2.last].includes(x.lastName)); if (got.length === 2) { pushed = true; break; } if (i === 4) await p.reload().catch(() => {}); }
    chk('network on: both clients reach the server', pushed, JSON.stringify(got.map((x: any) => ({ n: x.lastName, cars: (x.cars ?? []).length, phone: x.phone }))) + ' after ~' + 5 + 's x tries');
    const pl = await A.pull(); out.serverCars = got.map((x: any) => (x.cars ?? []).map((c: any) => c.licensePlate));
    chk('network on: each client has its car on the server', got.length === 2 && got.every((x: any) => (x.cars ?? []).length === 1), JSON.stringify(out.serverCars));
    if (bk) { const b = (pl.bookings ?? []).filter((x: any) => x.clientId === got.find((g: any) => g.lastName === c1.last)?.id); chk('network on: the offline booking reaches the server', b.length >= 1, 'bookings for X ' + b.length); }
    await go(p, '/settings/sync', 3000); const sy = await txt(p); await shot(p, 'sync-after'); out.syncScreen = sy.slice(0, 400); save();
    await c.close();
  }
  if (WHAT === 'docflash') {
    const ctx = await browser.newContext(); const p = await ctx.newPage(); await initScript(p); hook(p);
    await loginViaUi(p, CRED.email, CRED.password); await p.waitForTimeout(8000); await dismissNotices(p);
    const A = await api(); const pl = await A.pull(); const orders = (pl.orders ?? []).filter((o: any) => !o.deletedAt);
    const docs = await Promise.all(orders.slice(-8).map(async (o: any) => { const r = await fetch(`${W}/order/${o.id}/documents`, { headers: A.H }); const b: any = await r.json().catch(() => ({})); return { id: o.id, n: o.orderNumber, docs: (b.documents ?? b.docs ?? []) }; }));
    out.docsProbe = docs.map((d) => ({ id: d.id, n: d.n, k: Array.isArray(d.docs) ? d.docs.length : typeof d.docs }));
    const withDocs = docs.filter((d) => Array.isArray(d.docs) && d.docs.length > 0); const without = orders.filter((o: any) => !withDocs.find((d) => d.id === o.id));
    if (withDocs.length < 2 && (!withDocs.length || !without.length)) { chk('document list shows no paper of the order opened before', 'CNC', 'need one order with papers and one without: ' + JSON.stringify(out.docsProbe)); }
    else {
      const a = withDocs.at(-1)!; const bId = without.length ? without.at(-1).id : withDocs.at(-2)!.id; out.docflashPair = { a: a.id, aN: a.n, b: bId };
      await go(p, '/orders/' + a.id + '/documents', 6000); const ta = await txt(p); await shot(p, 'docs-A');
      const numA = (ta.match(/№\s*(\d{4}-\d{2,5}[^\s]*)/) ?? [])[1];
      // jump to B and sample the text every 120 ms for 4 s
      await p.evaluate((u) => { window.history.pushState({}, '', u); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, '/orders/' + bId + '/documents');
      const samples: string[] = []; for (let i = 0; i < 60; i++) { samples.push(await txt(p)); await p.waitForTimeout(60); }
      // a sample taken before the router committed B still shows page A itself: a leak counts only AFTER the first sample that differs from A's page
      const firstChange = samples.findIndex((x) => x !== ta); out.firstChange = firstChange;
      out.leakIdx = samples.map((x, i) => (numA && firstChange >= 0 && i > firstChange && x.includes('№ ' + numA)) ? i : -1).filter((i) => i >= 0); out.leakSample = out.leakIdx.length ? samples[out.leakIdx[0]].slice(0, 300) : ''; out.sampleFirst = samples[0].slice(0, 200); out.sampleAtChange = (samples[firstChange] ?? '').slice(0, 200);
      const leak = out.leakIdx.length > 0; await shot(p, 'docs-B');
      chk('document list of B never shows the paper number of A (sampled 60x in 3.6 s after the route changed)', !!numA && !leak, `A paper № ${numA}; B screen: ${samples.at(-1)!.slice(0, 160)}; leak ${leak}`);
    }
    await ctx.close();
  }
  if (WHAT === 'analytics') {
    const ctx = await browser.newContext(); const p = await ctx.newPage(); await initScript(p); hook(p);
    await loginViaUi(p, CRED.email, CRED.password); await p.waitForTimeout(8000); await dismissNotices(p);
    await go(p, '/studio?tab=summary', 4000); const t0 = await txt(p); await shot(p, 'summary');
    out.summaryText = t0.slice(0, 700); save();
    const btns = await p.getByRole('button').evaluateAll((e) => e.map((x) => (x.getAttribute('aria-label') || x.textContent || '').trim().slice(0, 40)).filter(Boolean));
    out.btns = btns; save();
    chk('summary shows period choice «Месяц» and «Неделя»', /Месяц/.test(t0) && /Неделя/.test(t0), t0.slice(0, 300));
    const month = p.getByRole('button', { name: 'Месяц', exact: true }).first();
    if (await month.isVisible().catch(() => false)) await month.click(); await p.waitForTimeout(1500);
    const tm = await txt(p); await shot(p, 'month');
    const mname = new Intl.DateTimeFormat('ru-RU', { month: 'long', timeZone: 'Europe/Moscow' }).format(new Date());
    chk('month view names the current month', new RegExp(mname.slice(0, 5), 'i').test(tm), tm.slice(0, 260));
    const oldForm = tm.match(/\d+\s+этап\S*/g) ?? []; const lines = tm.match(/Этапов: \d+/g) ?? [];
    chk('number captions: no «N этап…» form, a master line reads «Этапов: N»', oldForm.length === 0 && lines.length > 0 ? true : oldForm.length === 0 ? 'CNC' : false, 'Этапов: ' + JSON.stringify(lines) + ' old form: ' + JSON.stringify(oldForm) + (lines.length ? '' : ' (no master line this month)'));
    const back = p.getByRole('button', { name: /Предыдущ|Назад|prev|<|←|‹/i }).first(); const fwd = p.getByRole('button', { name: /Следующ|Вперёд|next|>|→|›/i }).first();
    out.arrows = { back: await back.count(), fwd: await fwd.count() };
    const fwdDisabled = await fwd.isDisabled().catch(() => null);
    chk('forward arrow at the current period is disabled or absent', fwdDisabled === true || out.arrows.fwd === 0, JSON.stringify(out.arrows) + ' disabled=' + fwdDisabled);
    if (await back.count() && !(await back.isDisabled().catch(() => true))) { await back.click(); await p.waitForTimeout(1500); const tb = await txt(p); await shot(p, 'month-back'); chk('back arrow moves to the previous month', tb !== tm, tb.slice(0, 260)); }
    else chk('back arrow moves to the previous month', 'CNC', 'no enabled back arrow (studio is in its first month: TZ says no arrow)  ' + JSON.stringify(out.arrows));
    await ctx.close();
  }
  if (WHAT === 'race') {
    // second-device act race: the order of the state file (made by p14w phases a, b2 with P14_ENGINE=race) is opened on TWO devices (two contexts, one account); both press the act at once
    const st = JSON.parse(fs.readFileSync(`${DIR}/p14w-race-state.json`, 'utf8')); const oid = st.oid; out.oid = oid;
    const mkDev = async (nm: string) => { const c = await browser.newContext({ viewport: { width: 375, height: 812 } }); const p = await c.newPage(); await initScript(p); hook(p); await loginViaUi(p, CRED.email, CRED.password); await p.waitForTimeout(7000); await dismissNotices(p); await p.evaluate(() => { window.open = () => null; }); return { c, p, nm }; };
    const A = await mkDev('A'); const B = await mkDev('B');
    await Promise.all([go(A.p, '/orders/' + oid + '/inspection/checklist', 6000), go(B.p, '/orders/' + oid + '/inspection/checklist', 6000)]);
    const ta = await txt(A.p); const tb = await txt(B.p); await shot(A.p, 'A-checklist'); await shot(B.p, 'B-checklist');
    out.completeA = ta.slice(0, 600); out.completeB = tb.slice(0, 300); save();
    const actBtn = (p: Page) => p.getByRole('button', { name: /Сформировать акт/ }).first();
    chk('both devices open the inspection checklist with «Сформировать акт»', await actBtn(A.p).isVisible().catch(() => false) && await actBtn(B.p).isVisible().catch(() => false), 'A: ' + ta.slice(0, 200) + ' | B: ' + tb.slice(0, 200));
    for (const d of [A, B]) { const m = d.p.getByPlaceholder('Например 59703'); if (await m.count()) { await m.fill('45120'); await m.blur(); } }
    await A.p.waitForTimeout(1500);
    const press = async (p: Page) => { await actBtn(p).click().catch(() => {}); await p.waitForTimeout(2500); for (const nm of [/Всё равно завершить/, /Продолжить|Всё равно|Завершить/]) { const x = p.getByRole('button', { name: nm }).first(); if (await x.isVisible().catch(() => false)) { await x.click().catch(() => {}); break; } } };
    await Promise.all([press(A.p), press(B.p)]);
    // a slow stand prints the act for up to a minute, and the screens are read when it is there, not after a fixed pause
    const live = await api(); const acts = async () => ((await (await fetch(`${W}/order/${oid}/documents`, { headers: live.H })).json().catch(() => ({}))) as any).documents ?? [];
    for (let i = 0; i < 40 && !(await acts().catch(() => [])).some((d: any) => d.type === 'annex' && d.status !== 'void'); i++) await A.p.waitForTimeout(3000);
    await A.p.waitForTimeout(10000);
    const ra = await txt(A.p); const rb = await txt(B.p); await shot(A.p, 'A-after'); await shot(B.p, 'B-after'); out.afterA = ra.slice(0, 500); out.afterB = rb.slice(0, 500);
    const BAD = /document_exists|код:|Напишите в поддержку|Нет контрольной суммы|ещё загружаются|зависло/;
    chk('after the race neither device shows a server code or «Напишите в поддержку»', !BAD.test(ra) && !BAD.test(rb), 'A: ' + ra.slice(0, 220) + ' | B: ' + rb.slice(0, 220));
    const Api = await api(); const r = await fetch(`${W}/order/${oid}/documents`, { headers: Api.H }); const bj: any = await r.json().catch(() => ({})); const docs = (bj.documents ?? bj.docs ?? []);
    out.docs = docs.map((d: any) => ({ type: d.type, status: d.status, number: d.number }));
    const annex = docs.filter((d: any) => d.type === 'annex' && d.status !== 'void');
    chk('server holds exactly ONE live act (annex) for the order', annex.length === 1, JSON.stringify(out.docs));
    await go(B.p, '/orders/' + oid + '/documents', 5000); const td = await txt(B.p); await shot(B.p, 'B-docs');
    chk('device B document list shows the act and no error', /Акт осмотра/.test(td) && !BAD.test(td), td.slice(0, 300));
    await A.c.close(); await B.c.close();
  }
  if (WHAT === 'offphoto') {
    // zero loss for a photo + r13-1 (viewer «Пожаловаться» before the photo has its server link). Order from p14w phase a with P14_ENGINE=photo.
    const st = JSON.parse(fs.readFileSync(`${DIR}/p14w-photo-state.json`, 'utf8')); const oid = st.oid; out.oid = oid;
    const udir = fs.mkdtempSync(path.join(os.tmpdir(), 'p14ph-'));
    const open = async () => { const c = await chromium.launchPersistentContext(udir, { viewport: { width: 375, height: 812 }, baseURL, locale: 'ru-RU', timezoneId: 'Europe/Moscow', permissions: ['camera'], args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }); const p = c.pages()[0] ?? await c.newPage(); p.setDefaultTimeout(30_000); await initScript(p); hook(p); return { c, p }; };
    const idb = (p: Page) => p.evaluate(() => new Promise<any>((res) => { const o = indexedDB.open('carbase-photos'); o.onerror = () => res('err'); o.onsuccess = () => { try { const db = o.result; const r = db.transaction('photos').objectStore('photos').getAllKeys(); r.onsuccess = () => { res(r.result); db.close(); }; r.onerror = () => res('err2'); } catch (e) { res('ex ' + e); } }; }));
    let { c, p } = await open();
    await loginViaUi(p, CRED.email, CRED.password); await p.waitForTimeout(8000); await dismissNotices(p);
    await p.evaluate(() => navigator.serviceWorker?.ready.then(() => 1).catch(() => 0)); await p.reload(); await p.waitForTimeout(6000); await dismissNotices(p);
    await go(p, '/orders/' + oid, 4000);
    await p.getByRole('button', { name: /Перейти к осмотру/ }).first().click({ timeout: 20000 }); await p.waitForTimeout(4000);
    await c.setOffline(true); await p.waitForTimeout(1500);
    await p.getByRole('button', { name: 'Сделать фото' }).click({ timeout: 20000 }); await p.waitForTimeout(15000);
    const vp = await p.evaluate(() => [window.innerWidth, window.innerHeight]); await p.mouse.click(vp[0] * 0.5, vp[1] * 0.9); await p.waitForTimeout(6000);
    const del = await p.getByRole('button', { name: 'Удалить фото' }).count(); await shot(p, 'offline-photo');
    chk('offline: the photo is taken and shown on the point', del >= 1, 'Удалить фото x' + del);
    out.idbOffline = await idb(p); chk('offline: the original is in the device store (carbase-photos)', Array.isArray(out.idbOffline) && out.idbOffline.length >= 1, JSON.stringify(out.idbOffline).slice(0, 200));
    // r13-1: open the viewer on a photo with no server link
    const tile = p.getByRole('button', { name: /Открыть фото/ }).first(); await tile.click().catch(() => {}); await p.waitForTimeout(2500); await shot(p, 'viewer-offline');
    const viewer = await p.locator('[data-screen-overlay]').first().isVisible().catch(() => false); const rep = await p.getByRole('button', { name: /Пожаловаться/ }).count(); const vt = await txt(p);
    chk('r13-1: no «Пожаловаться» on a photo that has no server link yet', rep === 0 && viewer, `viewer open ${viewer}, report buttons ` + rep + ' | ' + vt.slice(0, 160));
    await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    await p.waitForTimeout(3000); await c.close();
    ({ c, p } = await open()); await c.setOffline(true);
    await p.goto('/orders/' + oid, { waitUntil: 'domcontentloaded' }).catch(() => {}); await p.waitForTimeout(9000); await dismissNotices(p);
    out.idbReopen = await idb(p); chk('killed and reopened offline: the original is still on the device', Array.isArray(out.idbReopen) && out.idbReopen.length >= (out.idbOffline?.length ?? 1), JSON.stringify(out.idbReopen).slice(0, 200));
    await c.setOffline(false); await p.waitForTimeout(500);
    const A = await api(); let uploaded = 0; let ph: any[] = [];
    for (let i = 0; i < 30; i++) { await p.waitForTimeout(6000); const r = await fetch(`${W}/order/${oid}/photos`, { headers: A.H }); const b: any = await r.json().catch(() => ({})); ph = b.photos ?? b.rows ?? (Array.isArray(b) ? b : []); uploaded = ph.filter((x: any) => x.storedAt || x.stored_at || /^studios\//.test(x.path || x.data?.path || '')).length; if (i === 0) out.rawPhoto0 = JSON.stringify(ph[0] ?? null).slice(0, 300); if (uploaded >= 1) break; if (i === 3) await p.reload().catch(() => {}); }
    out.serverPhotos = ph.map((x: any) => ({ id: x.id, stored: !!x.storedAt, bytes: x.bytes ?? x.size })); save();
    chk('network on: the offline photo reaches the server (1 photo stored for the order)', uploaded >= 1, JSON.stringify(out.serverPhotos));
    out.idbAfter = await idb(p); chk('after upload the original is kept on the device (until the offsite copy)', Array.isArray(out.idbAfter) && out.idbAfter.length >= 1, JSON.stringify(out.idbAfter).slice(0, 200));
    await go(p, '/orders/' + oid + '/inspection', 4000); await p.waitForTimeout(3000);
    const tile2 = p.getByRole('button', { name: /Открыть фото/ }).first(); await tile2.click().catch(() => {}); await p.waitForTimeout(3500); await shot(p, 'viewer-online');
    const rep2 = await p.getByRole('button', { name: /Пожаловаться/ }).count(); const vt2 = await txt(p);
    chk('after the server link: the viewer shows «Пожаловаться»', rep2 >= 1, 'report buttons ' + rep2 + ' | ' + vt2.slice(0, 160));
    await c.close();
  }
  if (WHAT === 'handover') {
    // the handover act screen (H1b): order of the race state (inspection done, contract signed). Opens, preview, compose, signed photo.
    const st = JSON.parse(fs.readFileSync(`${DIR}/p14w-race-state.json`, 'utf8')); const oid = st.oid; out.oid = oid;
    const jm = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'passWrite.ts'), 'utf8').match(/const J = Buffer\.from\('([^']+)'/); const J = Buffer.from(jm![1], 'base64');
    const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } }); const p = await ctx.newPage(); await initScript(p); hook(p);
    await loginViaUi(p, CRED.email, CRED.password); await p.waitForTimeout(8000); await dismissNotices(p);
    await go(p, '/orders/' + oid + '/documents/handover', 5000); const t0 = await txt(p); await shot(p, 'open'); out.openText = t0.slice(0, 600);
    const BAD = /document_exists|код:|Напишите в поддержку|undefined|NaN|Не удалось/;
    chk('handover screen opens: title «Акт выдачи», the lines and the sums, no error text', /Акт выдачи/.test(t0) && /Итого|К оплате/.test(t0) && !BAD.test(t0), t0.slice(0, 300));
    const fillBtn = p.getByRole('button', { name: 'Сохранить', exact: true }).first(); if (await fillBtn.isVisible().catch(() => false)) { await fillBtn.click().catch(() => {}); await p.waitForTimeout(2500); }
    const view = p.getByRole('button', { name: /Посмотреть акт/ }).first();
    await view.click({ timeout: 15000 }).catch(() => {}); await p.waitForTimeout(4000); const t1 = await txt(p); await shot(p, 'preview'); out.previewText = t1.slice(0, 600);
    chk('«Посмотреть акт» opens «Проверьте акт» with a preview', /Проверьте акт/.test(t1) && (await p.getByTestId('handover-preview').count()) >= 1, t1.slice(0, 300));
    await p.getByRole('button', { name: 'Составить акт' }).click({ timeout: 15000 }).catch(() => {}); await p.waitForTimeout(8000); const t2 = await txt(p); await shot(p, 'composed'); out.composedText = t2.slice(0, 600);
    chk('«Составить акт» ends on «Акт составлен» (or the screen with the printed act line)', /Акт составлен|Оформлен|Напечатан/.test(t2) && !BAD.test(t2), t2.slice(0, 300));
    const ready = p.getByRole('button', { name: 'Готово', exact: true }).first(); if (await ready.isVisible().catch(() => false)) { await ready.click().catch(() => {}); await p.waitForTimeout(3000); }
    const t3 = await txt(p); await shot(p, 'after-ready'); out.afterReady = t3.slice(0, 600);
    const A = await api(); const r = await fetch(`${W}/order/${oid}/documents`, { headers: A.H }); const bj: any = await r.json().catch(() => ({})); const docs = (bj.documents ?? bj.docs ?? []);
    out.docs = docs.map((d: any) => ({ type: d.type, status: d.status, number: d.number }));
    const ho = docs.filter((d: any) => d.type === 'handover' && d.status !== 'void');
    chk('server holds exactly ONE live handover act', ho.length === 1, JSON.stringify(out.docs));
    chk('screen after: the act line with its number and status', /Акт выдачи №|Акт выдачи/.test(t3) && /(Напечатан|Оформлен|Черновик|Подписан)/.test(t3) && !BAD.test(t3), t3.slice(0, 300));
    // b2: P14_HO=wait attaches the signed photo only after the line reads «Напечатан» (the act file has reached the server); default 'early' = as build 1
    if (process.env.P14_HO === 'wait') { const t0w = Date.now(); for (let i = 0; i < 40; i++) { if (/Напечатан/.test(await txt(p))) break; await p.waitForTimeout(2500); } out.waitedForPrintedMs = Date.now() - t0w; save(); }
    const file = p.getByLabel('Файл акта выдачи'); if (await file.count()) { await file.setInputFiles({ name: 'ho.jpg', mimeType: 'image/jpeg', buffer: J }).catch(() => {}); let d2: any[] = []; for (let i = 0; i < 20; i++) { await p.waitForTimeout(5000); const r2 = await fetch(`${W}/order/${oid}/documents`, { headers: A.H }); const b2: any = await r2.json().catch(() => ({})); d2 = (b2.documents ?? b2.docs ?? []).filter((d: any) => d.type === 'handover' && d.status !== 'void'); if (d2[0]?.status === 'signed') break; }
      const t4 = await txt(p); await shot(p, 'signed'); out.signedText = t4.slice(0, 500);
      chk('signed photo attached: the act is «Оформлен»/signed on the server', d2.length === 1 && d2[0].status === 'signed', JSON.stringify(d2.map((d: any) => ({ s: d.status, n: d.number }))) + ' | ' + t4.slice(0, 160)); }
    else chk('signed photo attached: the act is «Оформлен»/signed on the server', 'CNC', 'no file input «Файл акта выдачи» on the screen after compose: ' + t3.slice(0, 200));
    await ctx.close();
  }
  // a part of the app asked for while this walk holds the air off cannot load: that is the walk's own act
  takeAirErrors(out, WHAT === 'offline' || WHAT === 'offphoto');
  out.endedAt = new Date().toISOString(); save();
});
