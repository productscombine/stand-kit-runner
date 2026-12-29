// release/apk (1) smoke: the pair owner signs in through the app's own form, every route is opened, per screen the text,
// horizontal overflow, page errors and HTTP 4xx/5xx; then sign-out through the app.
import { test } from '../shard';
import { signOutNative, adbFacts, dismissNotices } from './android';
import { openApp, setRun, out, save, chk, txt, shot, api, W } from './common';

const BROKEN = /Что-то пошло не так|Ошибка загрузки|Не удалось загрузить|Unexpected Application Error|Страница не найдена/;

test('b7 smoke', { tag: ['@screens-auth', '@app-layout', '@screens-orders', '@screens-clients', '@screens-bookings', '@screens-settings'] }, async () => {
  setRun('smoke');
  const { p } = await openApp({ routes: false });
  out.device = adbFacts();
  const want = process.env.P14_SHA ?? '';
  chk('sign in through the app, the APK carries the build under test (P14_SHA ' + want.slice(0, 9) + ')', !/\/login/.test(p.url()) && !!want && out.build?.sha === want, `${p.url()} | build ${JSON.stringify(out.build)} | app ${out.device.app.versionName} (${out.device.app.versionCode}) on ${out.device.avd}`);
  let cur = '';
  const errs: string[] = [];
  p.on('pageerror', (e) => errs.push(cur + ' | ' + String(e).slice(0, 200)));
  p.on('response', (r) => { if (r.status() >= 400) errs.push(cur + ' | ' + r.status() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 90)); });
  const pull: any = await (await fetch(W + '/sync/pull', { method: 'POST', headers: api.H, body: JSON.stringify({ userId: api.userId, since: {} }) })).json();
  const live = (k: string) => (pull[k] ?? []).map((x: any) => x?.data ?? x).filter((x: any) => !x.deletedAt);
  const cl = live('clients').at(-1)?.id, od = live('orders').at(-1)?.id, bk = live('bookings').at(-1)?.id, sv = live('services')[0]?.id;
  const em = (live('employees').find((e: any) => !e.isOwner) ?? live('employees')[0])?.id, rl = live('roles')[0]?.id, sp = live('specialties')[0]?.id, wb = live('workbays')[0]?.id;
  const routes: string[] = ['/studio?tab=summary', '/studio?tab=payouts', '/studio?tab=timeoff', '/orders', '/orders/create', '/clients', '/clients/create', '/clients?blacklist=1', '/clients?deleted=1', '/bookings/new', '/notifications',
    '/settings', '/settings/section/company', '/settings/section/catalog', '/settings/section/team', '/settings/section/clients', '/settings/section/data', '/settings/section/app', '/settings/account', '/settings/studio', '/settings/studios', '/settings/studio/working-hours', '/settings/order-money', '/settings/document-templates',
    '/settings/services', '/settings/services/new', '/settings/categories', '/settings/categories/new', '/settings/stages', '/settings/inspections', '/settings/inspections/templates', '/settings/inspections/damages', '/settings/car-classes',
    '/settings/workbays', '/settings/workbays/new', '/settings/roles', '/settings/roles/new', '/settings/specialties', '/settings/specialties/new', '/settings/employees', '/settings/employees/new',
    '/settings/funnel', '/settings/client-work', '/settings/export', '/settings/import', '/settings/import/clients', '/settings/import/services', '/settings/import/employees', '/settings/sync', '/uploads', '/settings/app', '/settings/support', '/onboarding', '/onboarding/all'];
  if (cl) routes.push('/clients/' + cl, '/clients/' + cl + '/history');
  if (od) for (const s of ['', '/documents', '/media', '/inspection', '/documents/contract', '/documents/addendum', '/documents/annex', '/documents/refusal', '/documents/handover', '/inspection/checklist', '/inspection/complete']) routes.push('/orders/' + od + s);
  if (bk) routes.push('/bookings/' + bk);
  if (sv) routes.push('/settings/services/' + sv);
  if (rl) routes.push('/settings/roles/' + rl); if (sp) routes.push('/settings/specialties/' + sp); if (wb) routes.push('/settings/workbays/' + wb); if (em) routes.push('/settings/employees/' + em);
  out.screens = [];
  for (const [i, r] of routes.entries()) {
    cur = r; const s: any = { route: r };
    try {
      await p.evaluate((u) => { window.history.pushState({}, '', u); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, r);
      await p.waitForTimeout(2500); await dismissNotices(p);
      const t = await txt(p); s.text = t.slice(0, 200); s.len = t.length; s.broken = BROKEN.test(t);
      s.overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      await shot(p, String(i + 1).padStart(2, '0'));
    } catch (e: any) { s.error = String(e?.message ?? e).slice(0, 200); }
    out.screens.push(s); save();
  }
  const bad = out.screens.filter((s: any) => s.error || s.broken || s.len < 20);
  chk(`every section opens (${routes.length} screens), none empty or with an error text`, !bad.length, bad.map((s: any) => s.route + ' ' + (s.error ?? s.text)).join(' || ') || `${out.screens.length} screens`);
  const over = out.screens.filter((s: any) => s.overflow).map((s: any) => s.route);
  chk('no screen is wider than the phone', !over.length, over.join(', ') || 'none');
  chk('no page error and no HTTP 4xx/5xx while walking the screens', !errs.length, errs.join(' || ') || 'none');
  cur = 'signout';
  const o = await signOutNative(p);
  chk('sign out returns to the login screen', o.ok, o.note);
  out.endedAt = new Date().toISOString(); save();
});
