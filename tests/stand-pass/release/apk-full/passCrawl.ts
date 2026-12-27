// pass-1-4-b7-full-apk: p14apk-crawl.spec.ts of pass-1-4-apk-b2 (branch feat/dev-pass-1-4-b2-apk), same flows; only the paths go through common.ts / ../standPass.
// pass-1-4-apk (A) smoke + (D) repaint crawl on the APK: the owner of the android pair signs in through the app's own form, every route is opened at the device width,
// per screen: text, horizontal overflow, clipped / offscreen text, overlapping text, console/page errors and a screenshot of the WHOLE device screen (adb screencap), then sign-out.
// Output out/p14apk-crawl.json + out/shots-crawl/<n>.png. The AUDIT function is the web run's (pass-1-4-web p14crawl.spec.ts), so the two halves measure the same thing.
import { test } from '../shard';
import { type Page } from '@playwright/test';
import fs from 'node:fs';
import { openWebView, signInNative, signOutNative, devShot, adbFacts, pageFacts, dismissNotices } from './android';
import { DIR, W, env, pairCred } from './common';

const OW = pairCred('ntowner2');
const SH = `${DIR}/shots-crawl`; fs.mkdirSync(SH, { recursive: true });
const raw: any = { startedAt: new Date().toISOString(), screens: [], http: [], pageErrors: [], consoleErrors: [] };
const FROM = Number(process.env.CRAWL_FROM || 0);
const save = () => fs.writeFileSync(`${DIR}/p14apk-crawl${FROM ? '-from' + FROM : ''}.json`, JSON.stringify(raw, null, 1));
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

test('p14apk crawl', { tag: ['@screens-auth', '@app-layout', '@screens-orders', '@screens-clients', '@screens-bookings', '@screens-settings'] }, async () => {
  test.setTimeout(1_700_000);
  const { p } = await openWebView();
  let cur = '';
  p.on('pageerror', (e) => { raw.pageErrors.push(cur + ' | ' + String(e).slice(0, 200)); save(); });
  p.on('console', (m) => { if (m.type() === 'error') raw.consoleErrors.push(cur + ' | ' + m.text().slice(0, 160)); });
  p.on('response', (r) => { if (r.status() >= 400) raw.http.push(cur + ' | ' + r.status() + ' ' + r.request().method() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 90)); });
  raw.device = adbFacts(); raw.build = await p.evaluate(async () => { try { return (await (await fetch('/version.json', { cache: 'no-store' })).json())?.build?.sha ?? null; } catch { return null; } });
  raw.signin = await signInNative(p, OW.email, OW.password); save();
  if (!raw.signin.ok) throw new Error('sign-in failed ' + JSON.stringify(raw.signin).slice(0, 300));
  await p.waitForTimeout(8000); await dismissNotices(p); raw.page = await pageFacts(p).catch(() => null);
  raw.afterSignInText = (await txt(p)).slice(0, 300); raw.afterSignInUrl = p.url(); devShot(`${SH}/00-after-signin.png`);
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
  let n = FROM;
  for (const r of routes.slice(FROM)) {
    cur = r; n++;
    const s: any = { n, route: r };
    try {
      await p.evaluate((u) => { window.history.pushState({}, '', u); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, r);
      await p.waitForTimeout(2800); await dismissNotices(p);
      s.url = p.url().replace(/^https?:\/\/[^/]+/, ''); const t = await txt(p); s.text = t.slice(0, 260); s.len = t.length;
      s.audit = await p.evaluate(AUDIT);
      await p.screenshot({ path: `${SH}/${String(n).padStart(2, '0')}.png` }).catch(() => {}); devShot(`${SH}/${String(n).padStart(2, '0')}-dev.png`);
    } catch (e: any) { s.error = String(e?.message ?? e).slice(0, 200); }
    raw.screens.push(s); save();
  }
  cur = 'signout';
  const o = await signOutNative(p); raw.signout = o.ok ? 'PASS login screen' : 'FAIL ' + o.note; raw.signoutDialog = o.dialog;
  devShot(`${SH}/99-after-signout.png`);
  raw.endedAt = new Date().toISOString(); save();
});
