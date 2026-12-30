// pass-1-4 build 5 full: the two areas build 2 walked on the APK only, here on the web. P14_X = drafts | errors.
//  drafts: device A leaves the wizard (order) and the visit form, device B (another context, same account) lists both drafts,
//          a tap reopens, «Удалить черновик» removes on the server, A stops showing them.
//  errors: unknown ids, offline open and reload, back online: a screen each time, no crash, no server code on it.
// Needs the order of passWrite phase a with P14_ENGINE=photo (its client is the drafts' client).
import { chromium, devices, webkit, type Locator, type Page } from '@playwright/test';
import { test } from '../shard';
import { account, PAIR_OWNER } from '../accounts';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loginViaUi } from './loginViaUi';
import { outDir, ENV_FILE, API } from './standEnv';
import { onPageError, takeAirErrors } from '../airOff';

const DIR = outDir();
const WHAT = process.env.P14_X || 'drafts';
const ENG = process.env.P14_ENGINE || 'chrome';
const CRED = account(PAIR_OWNER);
const out: any = { what: WHAT, engine: ENG, startedAt: new Date().toISOString(), checks: [], http: [], pageErrors: [] };
const save = () => fs.writeFileSync(`${DIR}/passExtra-${WHAT}-${ENG}.json`, JSON.stringify(out, null, 1));
const chk = (name: string, ok: boolean | 'CNC', seen: string) => { out.checks.push({ name, result: ok === 'CNC' ? 'COULD-NOT-CHECK' : ok ? 'PASS' : 'FAIL', seen: String(seen).slice(0, 400) }); save(); console.log('CHK', ok === 'CNC' ? 'CNC' : ok ? 'PASS' : 'FAIL', name, '|', String(seen).slice(0, 200)); };
const txt = async (p: Page) => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const dismissNotices = async (p: Page) => { for (const n of ['Позже', 'Понятно', 'Не сейчас']) { const b = p.getByRole('button', { name: n, exact: true }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); } };
const go = async (p: Page, u: string, ms = 3000) => { await p.evaluate((x) => { window.history.pushState({}, '', x); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, u); await p.waitForTimeout(ms); await dismissNotices(p); };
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
/** The rows of one client; an unfolded row names a visit («…, визит»), the line of a single draft names no kind. */
const draftRows = async (line: Locator, client: string, kind: 'order' | 'visit') => {
  const rows = line.locator('div.flex.items-center').filter({ hasText: client }).filter({ has: line.page().getByRole('button', { name: /^Удалить черновик/ }) });
  if (!await line.locator('[aria-expanded="true"]').count()) return rows;
  return kind === 'visit' ? rows.filter({ hasText: /визит/i }) : rows.filter({ hasNotText: /визит/i });
};
/**
 * The wizard draft this device itself keeps (useFormDraft) outlives a delete made on another device, and the line shows it in the same words
 * as the shared one. It is not what the check judges: taken away and noted, so any row left is the shared draft. True = there was one.
 */
const dropOwnWizardDraft = (p: Page, id: string) => p.evaluate((x) => {
  const own = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '').filter((k) => k.endsWith(':create-order-wizard') && (localStorage.getItem(k) ?? '').includes(x));
  own.forEach((k) => localStorage.removeItem(k));
  return own.length > 0;
}, id).catch(() => false);
const env = Object.fromEntries(fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/).filter((l) => /^STAGING_SUPABASE_(URL|ANON_KEY)=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
async function pull(): Promise<any> {
  const tj: any = await (await fetch(`${env.STAGING_SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: env.STAGING_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: CRED.email, password: CRED.password }) })).json();
  const r: any = await (await fetch(API + '/sync/pull', { method: 'POST', headers: { Authorization: 'Bearer ' + tj.access_token, 'X-Studio-Id': CRED.studioId, 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: tj.user.id, since: {} }) })).json();
  const o: any = {}; for (const k of Object.keys(r)) if (Array.isArray(r[k])) o[k] = r[k].map((x: any) => x?.data ?? x); return o;
}
let step = 'start'; // names the step a page error happened in
const hook = (p: Page) => {
  onPageError(p, (e) => { out.pageErrors.push(`[${step}] ${String(e).slice(0, 200)}`); save(); });
  p.on('response', (r) => { if (r.status() >= 400) out.http.push(r.status() + ' ' + r.request().method() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 90)); });
};
const initScript = (p: Page) => p.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch {} });
const shot = (p: Page, n: string) => p.screenshot({ path: `${DIR}/w-passExtra-${WHAT}-${ENG}-${n}.png` }).catch(() => {});

test('passExtra ' + WHAT + ' ' + ENG, { tag: ['@screens-drafts', '@screens-orders', '@screens-bookings', '@app-layout'] }, async ({ browser, baseURL }) => {
  test.setTimeout(900_000);
  const state = JSON.parse(fs.readFileSync(`${DIR}/p14w-photo-state.json`, 'utf8'));
  if (WHAT === 'drafts') {
    const dev = async () => { const c = await browser.newContext(); const p = await c.newPage(); await initScript(p); hook(p); await loginViaUi(p, CRED.email, CRED.password); await p.waitForTimeout(8000); await dismissNotices(p); return { c, p }; };
    const A = await dev();
    const name = state.client as string;
    const liveDraftsNow = async () => ((await pull()).drafts ?? []).filter((d: any) => !d.deletedAt && !d.convertedToOrderId);
    const before = new Set((await liveDraftsNow()).map((d: any) => d.id));
    const clientId = ((await pull()).clients ?? []).find((c: any) => c.lastName === name)?.id; // other walks run on the pair: only this client's drafts count
    const waitNew = async (kind: string) => { for (let i = 0; i < 12; i++) { const d = (await liveDraftsNow()).find((x: any) => x.kind === kind && x.clientId === clientId && !before.has(x.id)); if (d) return d; await A.p.waitForTimeout(4000); } return null; };
    for (const kind of ['order', 'visit'] as const) {
      await go(A.p, kind === 'order' ? '/orders/create' : '/bookings/new');
      await A.p.getByPlaceholder('Имя или телефон').first().fill(name); await A.p.waitForTimeout(1500);
      await A.p.getByRole('button').filter({ hasText: name }).first().click({ timeout: 15000 }); await A.p.waitForTimeout(1500);
      if (kind === 'order') { await A.p.getByRole('button', { name: 'Далее' }).first().click({ timeout: 10000 }).catch(() => {}); await A.p.waitForTimeout(1500); }
      await shot(A.p, 'A-' + kind);
      await go(A.p, '/orders', 4000);
      const draft = await waitNew(kind);
      chk(`A: leaving the ${kind} form puts a new ${kind} draft on the server`, !!draft, JSON.stringify(draft ? { id: draft.id, kind: draft.kind } : null));
      if (!draft) continue;
      const B = await dev();
      const list = async () => { await go(B.p, '/orders', 3000); await openList(B.p); return draftLine(B.p); };
      const line = await list(); const mine = (await draftRows(line, name, kind)).first();
      const tb = (await line.innerText({ timeout: 5000 }).catch(() => '')).replace(/\s+/g, ' '); await shot(B.p, 'B-list-' + kind);
      const shown = await mine.isVisible().catch(() => false);
      chk(`B: «Черновики» on the order list shows the ${kind} draft`, shown, tb.slice(0, 400) || '(no line of drafts) ' + (await txt(B.p)).slice(0, 300));
      if (shown) {
        await mine.getByText(name).first().click({ timeout: 10000 });
        await B.p.waitForTimeout(4000); const at = new URL(B.p.url()).pathname;
        // an order draft reopens on the step it was left (step 2): the client is on step 1, one «Назад» away
        if (kind === 'order') { await B.p.getByRole('button', { name: /^(← )?Назад$/ }).last().click({ timeout: 8000 }).catch(() => {}); await B.p.waitForTimeout(2000); }
        const tr = await txt(B.p); await shot(B.p, 'B-reopened-' + kind);
        chk(`B: a tap on the ${kind} draft reopens its form with the client`, at === (kind === 'order' ? '/orders/create' : '/bookings/new') && tr.includes(name), at + ' | ' + tr.slice(0, 250));
        await (await draftRows(await list(), name, kind)).first().getByRole('button', { name: /^Удалить черновик/ }).click({ timeout: 10000 }).catch(() => {}); await B.p.waitForTimeout(2000);
        let gone = false; for (let i = 0; i < 12 && !gone; i++) { gone = !(await liveDraftsNow()).some((d: any) => d.id === draft.id); if (!gone) await B.p.waitForTimeout(4000); }
        chk(`B: «Удалить черновик» removes the ${kind} draft on the server`, gone, 'server gone ' + gone);
        const own = await dropOwnWizardDraft(A.p, draft.id); if (own) (out.localCard ??= []).push(draft.id);
        await A.p.reload(); await A.p.waitForTimeout(9000); await dismissNotices(A.p); await go(A.p, '/orders', 3000);
        await openList(A.p); const lineA = await draftLine(A.p); await shot(A.p, 'A-after-' + kind);
        const left = await (await draftRows(lineA, name, kind)).count(); const seen = (await lineA.innerText({ timeout: 2000 }).catch(() => '')).replace(/\s+/g, ' ');
        chk(`A: the deleted ${kind} draft leaves «Черновики»`, left === 0, `rows ${left}, own wizard draft taken away ${own} | ` + (seen || '(no line of drafts)'));
      }
      await B.c.close();
    }
    await A.c.close();
  }
  if (WHAT === 'errors') {
    const udir = fs.mkdtempSync(path.join(os.tmpdir(), 'p14err-'));
    const c = await (ENG === 'webkit' ? webkit : chromium).launchPersistentContext(udir, ENG === 'webkit' ? { ...devices['iPhone 15'], baseURL, locale: 'ru-RU', timezoneId: 'Europe/Moscow' } : { viewport: { width: 375, height: 812 }, baseURL, locale: 'ru-RU', timezoneId: 'Europe/Moscow' });
    const p = c.pages()[0] ?? await c.newPage(); p.setDefaultTimeout(30_000); await initScript(p); hook(p);
    await loginViaUi(p, CRED.email, CRED.password); await p.waitForTimeout(8000); await dismissNotices(p);
    await p.evaluate(() => navigator.serviceWorker?.ready.then(() => 1).catch(() => 0)); await p.reload(); await p.waitForTimeout(6000); await dismissNotices(p);
    const BAD = /код:|_not_found|document_exists|undefined|NaN|\[object|Unexpected|TypeError|Что-то пошло не так/;
    const look = async (label: string, url: string, ms = 9000) => { step = label; await go(p, url, ms); const t = await txt(p); await shot(p, label); chk(`${label}: a screen with text, no code on it`, t.length > 10 && !BAD.test(t), url + ' | ' + t.slice(0, 200)); return t; };
    const nil = '00000000-0000-4000-8000-000000000000';
    await look('unknown-order', '/orders/zz-no-dot', 10000);
    await look('unknown-order-docs', `/orders/${nil}/documents`);
    await look('unknown-order-inspection', `/orders/${nil}/inspection`);
    await look('unknown-order-handover', `/orders/${nil}/documents/handover`);
    await look('unknown-client', `/clients/${nil}`);
    await look('unknown-booking', `/bookings/${nil}`);
    await look('unknown-service', `/settings/services/${nil}`);
    await look('unknown-route', '/zz/no/such/screen');
    await go(p, '/orders', 4000);
    step = 'going offline'; await c.setOffline(true); await p.waitForTimeout(2000);
    await look('offline-unknown-order', '/orders/zz-no-dot');
    await look('offline-order', `/orders/${state.oid}`, 5000);
    await look('offline-order-documents', `/orders/${state.oid}/documents`, 6000);
    if (ENG === 'webkit') chk('offline reload', 'CNC', 'Playwright WebKit gives about:blank on an offline load');
    else { step = 'offline reload'; await p.reload().catch(() => {}); await p.waitForTimeout(9000); const t = await txt(p); await shot(p, 'offline-reload'); chk('offline reload: the app comes back with a screen, no code on it', t.length > 10 && !BAD.test(t), p.url() + ' | ' + t.slice(0, 200)); }
    step = 'going online'; await c.setOffline(false); await p.waitForTimeout(3000);
    await look('online-back', '/orders', 6000);
    chk('no page errors over the whole walk', takeAirErrors(out, true).length === 0, out.pageErrors.join(' ; '));
    await c.close();
  }
  out.endedAt = new Date().toISOString(); save();
});
