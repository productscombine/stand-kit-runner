// pass-1-4-web: (A) smoke + (D) repaint crawl. Signs in as the pair owner, opens every route at phone width, records per screen:
// the text, horizontal overflow, clipped/offscreen text, overlapping text, console/page errors, and a screenshot. Then signs out.
// P14_ENGINE=chrome|webkit. Output out/passCrawl-<engine>.json + out/shots-<engine>/<n>.png
import { onPageError } from '../airOff';
import { phoneUA } from './standEnv.ts';
import { fileURLToPath } from 'node:url';
import { webkit, devices, type Page } from '@playwright/test';
import { test } from '../shard';
import { account, PAIR_OWNER } from '../accounts';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { loginViaUi } from './loginViaUi';
import { outDir } from '../../standPass.ts';
import { standHosts } from '../../../../scripts/lib/stagingVmDeploy.mjs';

const HOSTS = standHosts(process.env);
const envFile = () => process.env.STAND_PASS_ENV || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../.env.local');
const DIR = outDir().replace(/\\/g, '/');
const OW: any = account(PAIR_OWNER);
const ENG = process.env.P14_ENGINE || 'chrome';
const W = `${HOSTS.api}/api/v1`;
const SH = `${DIR}/shots-${ENG}`; fs.mkdirSync(SH, { recursive: true });
const raw: any = { engine: ENG, startedAt: new Date().toISOString(), screens: [], http: [], pageErrors: [], consoleErrors: [] };
const save = () => fs.writeFileSync(`${DIR}/passCrawl-${ENG}.json`, JSON.stringify(raw, null, 1));
const dismissNotices = async (p: Page) => { for (const n of ['Позже', 'Понятно', 'Не сейчас']) { const b = p.getByRole('button', { name: n, exact: true }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); } };
const txt = async (p: Page) => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');

const AUDIT = () => {
  const vw = window.innerWidth; const out: any = { docOverflow: document.documentElement.scrollWidth > vw + 1, offscreen: [], clipped: [], overlap: [], tiny: 0 };
  const leaf = (el: Element) => [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent || '').trim().length > 0);
  const all = [...document.querySelectorAll('body *')].filter((el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0'; });
  const inHScroll = (el: Element) => { for (let e: Element | null = el.parentElement; e; e = e.parentElement) { const o = getComputedStyle(e).overflowX; if ((o === 'auto' || o === 'scroll') && e.scrollWidth > e.clientWidth + 1) return true; } return false; };
  const label = (el: Element) => ((el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50)) + ' <' + el.tagName.toLowerCase() + '>';
  const texts = all.filter(leaf);
  for (const el of texts) { const r = el.getBoundingClientRect(); if ((r.right > vw + 1 || r.left < -1) && !inHScroll(el)) out.offscreen.push(label(el)); }
  for (const el of all) {
    const cs = getComputedStyle(el); const t = (el.textContent || '').trim(); if (!t) continue;
    const ox = cs.overflowX === 'hidden' || cs.overflowX === 'clip'; const oy = cs.overflowY === 'hidden' || cs.overflowY === 'clip';
    if (ox && cs.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0 && leaf(el)) out.clipped.push('x:' + label(el));
    if (oy && el.scrollHeight > el.clientHeight + 2 && el.clientHeight > 0 && leaf(el) && !/webkit-box/.test(cs.display) && !(cs as any).webkitLineClamp?.match?.(/\d/)) out.clipped.push('y:' + label(el));
  }
  const fixedAnc = (el: Element) => { for (let e: Element | null = el; e; e = e.parentElement) { const p = getComputedStyle(e).position; if (p === 'fixed' || p === 'sticky') return true; } return false; };
  const items = texts.filter((e) => !fixedAnc(e)).slice(0, 400).map((e) => ({ e, r: e.getBoundingClientRect() })).filter((x) => x.r.top < innerHeight && x.r.bottom > 0);
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j]; if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
    const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left); const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (w > 4 && h > 4 && (w * h) / Math.min(a.r.width * a.r.height, b.r.width * b.r.height) > 0.3) out.overlap.push(label(a.e) + ' x ' + label(b.e));
  }
  out.tiny = [...document.querySelectorAll('button,a,[role=button]')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 28 || r.width < 28) && r.top < innerHeight; }).length;
  for (const k of ['offscreen', 'clipped', 'overlap']) out[k] = [...new Set(out[k] as string[])].slice(0, 8);
  return out;
};

test('p14crawl ' + ENG, { tag: ['@screens-auth', '@app-layout', '@screens-orders', '@screens-clients', '@screens-bookings', '@screens-settings'] }, async ({ page: fixturePage, baseURL }) => {
  test.setTimeout(1_500_000);
  const pctx = ENG === 'webkit' ? await webkit.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'p14wk-')), { ...devices['iPhone 15'], ...phoneUA('webkit'), baseURL, locale: 'ru-RU', timezoneId: 'Europe/Moscow' }) : null;
  const p = pctx ? (pctx.pages()[0] ?? await pctx.newPage()) : fixturePage;
  if (pctx) { p.setDefaultTimeout(30_000); p.setDefaultNavigationTimeout(60_000); }
  await p.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch {} });
  let cur = '';
  onPageError(p, (e) => { raw.pageErrors.push(cur + ' | ' + String(e).slice(0, 200)); save(); });
  p.on('console', (m) => { if (m.type() === 'error') raw.consoleErrors.push(cur + ' | ' + m.text().slice(0, 160)); });
  p.on('response', (r) => { if (r.status() >= 400) raw.http.push(cur + ' | ' + r.status() + ' ' + r.request().method() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 90)); });
  await loginViaUi(p, OW.email, OW.password); await p.waitForTimeout(8000); await dismissNotices(p);
  raw.build = await p.evaluate(async () => { try { return (await (await fetch('/version.json', { cache: 'no-store' })).json())?.build?.sha ?? null; } catch { return null; } });
  raw.afterSignInText = (await txt(p)).slice(0, 300); raw.afterSignInUrl = p.url();
  // ids for the dynamic routes, read through the API
  const env = Object.fromEntries(fs.readFileSync(envFile(), 'utf8').split(/\r?\n/).filter((l) => /^STAGING_SUPABASE_(URL|ANON_KEY)=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
  const tj: any = await (await fetch(`${env.STAGING_SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: env.STAGING_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: OW.email, password: OW.password }) })).json();
  const H = { Authorization: 'Bearer ' + tj.access_token, 'X-Studio-Id': OW.studioId, 'Content-Type': 'application/json' };
  const pull: any = await (await fetch(W + '/sync/pull', { method: 'POST', headers: H, body: JSON.stringify({ userId: tj.user.id, since: {} }) })).json();
  const un = (x: any) => x?.data ?? x; const live = (k: string) => (pull[k] ?? []).map(un).filter((x: any) => !x.deletedAt);
  const cl = live('clients').at(-1)?.id; const od = live('orders').at(-1)?.id; const bk = live('bookings').at(-1)?.id; const sv = live('services')[0]?.id; const em = live('employees').find((e: any) => !e.isOwner)?.id ?? live('employees')[0]?.id;
  const rl = live('roles')[0]?.id; const sp = live('specialties')[0]?.id; const wb = live('workbays')[0]?.id;
  raw.ids = { cl, od, bk, sv, em, rl, sp, wb };
  const routes: string[] = ['/studio?tab=summary', '/studio?tab=payouts', '/studio?tab=timeoff', '/orders', '/orders/create', '/clients', '/clients/create', '/clients?blacklist=1', '/clients?deleted=1', '/bookings/new', '/notifications',
    '/settings', '/settings/section/company', '/settings/section/catalog', '/settings/section/team', '/settings/section/clients', '/settings/section/data', '/settings/section/app', '/settings/account', '/settings/studio', '/settings/studios', '/settings/studio/working-hours', '/settings/order-money', '/settings/document-templates',
    '/settings/services', '/settings/services/new', '/settings/categories', '/settings/categories/new', '/settings/stages', '/settings/inspections', '/settings/inspections/templates', '/settings/inspections/damages', '/settings/car-classes',
    '/settings/workbays', '/settings/workbays/new', '/settings/roles', '/settings/roles/new', '/settings/specialties', '/settings/specialties/new', '/settings/employees', '/settings/employees/new',
    '/settings/funnel', '/settings/client-work', '/settings/export', '/settings/import', '/settings/import/clients', '/settings/import/services', '/settings/import/employees', '/settings/sync', '/uploads', '/settings/app', '/settings/support', '/onboarding', '/onboarding/all'];
  if (cl) routes.push('/clients/' + cl, '/clients/' + cl + '/history');
  if (od) routes.push('/orders/' + od, '/orders/' + od + '/documents', '/orders/' + od + '/media', '/orders/' + od + '/inspection', '/orders/' + od + '/documents/contract', '/orders/' + od + '/documents/addendum', '/orders/' + od + '/documents/annex', '/orders/' + od + '/documents/refusal', '/orders/' + od + '/documents/handover', '/orders/' + od + '/inspection/checklist', '/orders/' + od + '/inspection/complete');
  if (bk) routes.push('/bookings/' + bk);
  if (sv) routes.push('/settings/services/' + sv);
  if (rl) routes.push('/settings/roles/' + rl); if (sp) routes.push('/settings/specialties/' + sp); if (wb) routes.push('/settings/workbays/' + wb); if (em) routes.push('/settings/employees/' + em);
  let n = 0;
  for (const r of routes) {
    cur = r; n++;
    const s: any = { n, route: r };
    try {
      await p.evaluate((u) => { window.history.pushState({}, '', u); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, r);
      await p.waitForTimeout(2800); await dismissNotices(p);
      s.url = p.url().replace(/^https?:\/\/[^/]+/, ''); const t = await txt(p); s.text = t.slice(0, 260); s.len = t.length;
      s.audit = await p.evaluate(AUDIT);
      await p.screenshot({ path: `${SH}/${String(n).padStart(2, '0')}.png` });
    } catch (e: any) { s.error = String(e?.message ?? e).slice(0, 200); }
    raw.screens.push(s); save();
  }
  // sign out
  cur = 'signout';
  try {
    await p.evaluate(() => { window.history.pushState({}, '', '/settings/app'); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }); await p.waitForTimeout(2500);
    const so = p.getByRole('button', { name: /Выйти/ }).first();
    if (!(await so.isVisible().catch(() => false))) { await p.evaluate(() => { window.history.pushState({}, '', '/settings'); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }); await p.waitForTimeout(2500); }
    await p.getByRole('button', { name: /Выйти/ }).first().click({ timeout: 15000 }); await p.waitForTimeout(1500);
    raw.signoutDialog = (await txt(p)).slice(0, 300);
    const conf = p.getByRole('alertdialog').getByRole('button', { name: /Выйти/ }).first(); if (await conf.isVisible().catch(() => false)) await conf.click();
    await p.waitForURL((u) => u.pathname.startsWith('/login'), { timeout: 20000 }); raw.signout = 'PASS ' + p.url();
  } catch (e: any) { raw.signout = 'FAIL ' + String(e?.message ?? e).slice(0, 200) + ' | ' + (await txt(p)).slice(0, 300); }
  const bad = raw.screens.filter((s: any) => s.error || !s.len);
  const boundary = raw.screens.filter((s: any) => /Что-то пошло не так/.test(s.text ?? ''));
  raw.checks = [
    { name: 'the page runs the build under test', result: raw.build === process.env.P14_SHA ? 'PASS' : 'FAIL', seen: String(raw.build) },
    { name: 'sign in as the pair owner', result: raw.afterSignInUrl && !/\/login/.test(raw.afterSignInUrl) ? 'PASS' : 'FAIL', seen: raw.afterSignInUrl },
    { name: `every section opens (${raw.screens.length} screens), no crash screen, no page error`, result: !bad.length && !boundary.length && !raw.pageErrors.length ? 'PASS' : 'FAIL', seen: JSON.stringify({ bad: bad.map((s: any) => s.route), boundary: boundary.map((s: any) => s.route), pageErrors: raw.pageErrors.slice(0, 5) }) },
    { name: 'sign out', result: String(raw.signout).startsWith('PASS') ? 'PASS' : 'FAIL', seen: raw.signout },
  ];
  for (const c of raw.checks) console.log('CHK', c.result, c.name, '|', String(c.seen).slice(0, 200));
  raw.endedAt = new Date().toISOString(); save();
  if (pctx) await pctx.close();
});
