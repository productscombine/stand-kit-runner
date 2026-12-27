// pass-1-4-b7-narrow: the passCrawl of the b7 full web pass, extended to narrow widths and to opened states.
// P14_W=320|360|375|412 (its own width; the kit's loop adds 320 and 412). P14_STUDIO = the folder seed.ts printed. P14_PART = routes (stress, empty, fresh, web pair READ ONLY),
// states (stress: every sheet, tab and dialog a button opens, and the wizards). Output: <STAND_PASS_OUT>/<part>-<w>.json + shots.
import { onPageError } from '../airOff';
import { expect, type Page } from '@playwright/test';
import { test } from '../shard';
import { studioAccount } from '../accounts';
import fs from 'node:fs';
import { loginViaUi } from './loginViaUi';
import { outDir, accountsDir, API } from './standEnv';
import { auditScreen } from './audit';

const W = Number(process.env.P14_W || 360);
const PART = process.env.P14_PART || 'routes';
const HEIGHT: Record<number, number> = { 320: 640, 360: 740, 375: 812, 412: 915 };
const DIR = outDir();
const SD = process.env.P14_STUDIO!;
const SH = `${DIR}/shots`; fs.mkdirSync(SH, { recursive: true });
const acct = (f: string) => JSON.parse(fs.readFileSync(f, 'utf8'));
const out: any = { width: W, part: PART, startedAt: new Date().toISOString(), screens: [], pageErrors: [], consoleErrors: [], http: [], skipped: [] };
const save = () => fs.writeFileSync(`${DIR}/${PART}${process.env.P14_ONLY ? '-' + process.env.P14_ONLY : ''}-${W}.json`, JSON.stringify(out));
let cur = 'start';
let seq = 0;

async function open(browser: any, baseURL: string, a: { email: string; password: string }) {
  const ctx = await browser.newContext({ baseURL, viewport: { width: W, height: HEIGHT[W] }, deviceScaleFactor: 2, isMobile: true, permissions: ['camera', 'notifications'], locale: 'ru-RU', timezoneId: 'Europe/Moscow' });
  const p: Page = await ctx.newPage(); p.setDefaultTimeout(8000);
  await p.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch {} });
  onPageError(p, (e) => out.pageErrors.push(cur + ' | ' + String(e).slice(0, 250)));
  p.on('console', (m) => { if (m.type() === 'error') out.consoleErrors.push(cur + ' | ' + m.text().slice(0, 200)); });
  p.on('response', (r) => { if (r.status() >= 400) out.http.push(cur + ' | ' + r.status() + ' ' + r.request().method() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 90)); });
  cur = 'login'; await loginViaUi(p, a.email, a.password); await p.waitForTimeout(5000);
  return { ctx, p };
}
const push = (p: Page, u: string) => p.evaluate((x) => { window.history.pushState({}, '', x); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, u);
const settle = async (p: Page, ms = 1400) => { await p.waitForTimeout(ms); };
const go = async (p: Page, u: string, ms = 1600) => { await push(p, u); await settle(p, ms); };
const path = (p: Page) => new URL(p.url()).pathname + new URL(p.url()).search;

async function look(p: Page, studio: string, screen: string) {
  cur = `${studio} ${screen}`;
  const id = ++seq;
  const rec: any = { studio, screen, url: path(p) };
  try {
    rec.text = (await p.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 160);
    rec.findings = await auditScreen(p, async (s) => { const f = `${PART}${process.env.P14_ONLY ? '-' + process.env.P14_ONLY : ''}-${W}-${id}${s}.png`; await p.screenshot({ path: `${SH}/${f}` }); return f; });
  } catch (e: any) { rec.error = String(e?.message ?? e).slice(0, 200); }
  out.screens.push(rec); save();
}

const LIST = ['/studio?tab=summary', '/studio?tab=payouts', '/studio?tab=timeoff', '/orders', '/orders/create', '/clients', '/clients/create', '/clients?blacklist=1', '/clients?deleted=1', '/bookings/new', '/notifications',
  '/settings', '/settings/section/company', '/settings/section/catalog', '/settings/section/team', '/settings/section/clients', '/settings/section/data', '/settings/section/app', '/settings/account', '/settings/studio', '/settings/studios', '/settings/studio/working-hours', '/settings/order-money', '/settings/document-templates',
  '/settings/services', '/settings/services/new', '/settings/categories', '/settings/categories/new', '/settings/stages', '/settings/inspections', '/settings/inspections/templates', '/settings/inspections/damages', '/settings/car-classes',
  '/settings/workbays', '/settings/workbays/new', '/settings/roles', '/settings/roles/new', '/settings/specialties', '/settings/specialties/new', '/settings/employees', '/settings/employees/new',
  '/settings/funnel', '/settings/client-work', '/settings/export', '/settings/import', '/settings/import/clients', '/settings/import/services', '/settings/import/employees', '/settings/sync', '/uploads', '/settings/app', '/settings/support', '/onboarding', '/onboarding/all'];
const ONB = ['company', 'workingHours', 'catalog', 'team', 'workbays', 'bot', 'clients'].map((s) => '/onboarding/step/' + s);

async function ids(a: any) {
  const ID = acct(`${SD}/ids.json`);
  const env = process.env;
  const tj: any = await (await fetch(`${env.STAGING_SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: env.STAGING_SUPABASE_ANON_KEY!, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: a.email, password: a.password }) })).json();
  const H = { Authorization: 'Bearer ' + tj.access_token, 'X-Studio-Id': a.studioId, 'Content-Type': 'application/json' };
  const pull: any = await (await fetch(API + '/sync/pull', { method: 'POST', headers: H, body: JSON.stringify({ userId: tj.user.id, since: {} }) })).json();
  const live = (k: string) => (pull[k] ?? []).map((x: any) => ({ id: x.id, ...(x?.data ?? x) })).filter((x: any) => !x.deletedAt);
  return { ID, live };
}

async function stressRoutes(a: any) {
  const { ID, live } = await ids(a);
  const r: string[] = [];
  for (const k of ['+79001110001', '+79001110010', '+79001110011', '+79001110012', '+79001110013', '+79001110014', '+79001110015', 'nophone', '+79001110017', '+79001110018', '+79001110002']) if (ID.clients[k]) r.push('/clients/' + ID.clients[k]);
  r.push('/clients/' + ID.clients['+79001110001'] + '/history');
  for (const [k, o] of Object.entries<string>(ID.orders)) { r.push('/orders/' + o); if (['fresh', 'progress', 'done', 'pending'].includes(k)) r.push(`/orders/${o}/documents`, `/orders/${o}/media`, `/orders/${o}/inspection`); }
  const o = ID.orders.fresh;
  for (const d of ['contract', 'contract/compose', 'addendum', 'annex', 'refusal', 'handover']) r.push(`/orders/${ID.orders.pending}/documents/${d}`);
  r.push(`/orders/${ID.orders.done}/documents/handover`, `/orders/${o}/inspection/checklist`, `/orders/${o}/inspection/complete`);
  const stage = live('orderStageInstances').find((s: any) => s.orderId === ID.orders.progress && s.type === 'work');
  if (stage) r.push(`/orders/${ID.orders.progress}/stages/${stage.id}/checklist`);
  for (const b of Object.values<string>(ID.bookings)) r.push('/bookings/' + b);
  for (const s of ID.services.slice(0, 3)) r.push('/settings/services/' + s);
  const bundle = live('services').find((s: any) => s.isBundle); if (bundle) r.push('/settings/services/' + bundle.id);
  if (ID.role) r.push('/settings/roles/' + ID.role);
  for (const e of ID.employees) r.push('/settings/employees/' + e);
  for (const [k, pre] of [['specialties', '/settings/specialties/'], ['workbays', '/settings/workbays/'], ['inspectionTemplates', '/settings/inspections/templates/']]) { const x = live(k)[0]; if (x) r.push(pre + x.id); }
  return r;
}

// never pressed: they leave the account or the app, or move the seeded state the next width reads
const NEVER = /Выйти|Удалить студию|Удалить аккаунт|Принять работу|Начать|Завершить|Выплатить|Пришёл|Не пришёл|Сохранить|Создать заказ|Записать|Выдать|Оплатить|Позвонить|Написать|WhatsApp|Telegram|Скачать|Поделиться|Печать|Обновить приложение|Синхронизировать|Отправить|Скопировать|Выгрузить|Восстановить|Подтвердить|Сделать фото|Включить/i;

async function explore(p: Page, studio: string, route: string, seen: Set<string>) {
  await go(p, route);
  const Q = 'button:visible, [role=button]:visible, [role=tab]:visible, [role=combobox]:visible';
  const labels: string[] = await p.locator(Q).evaluateAll((els) => els.map((e) => (e.closest('nav') || (e as HTMLButtonElement).disabled) ? '' : (e.getAttribute('aria-label') || e.textContent || e.getAttribute('title') || 'icon:' + (e.querySelector('svg')?.getAttribute('class') || '')).trim().replace(/\s+/g, ' ').slice(0, 60)));
  const done = new Map<string, number>();
  let dirty = false, used = 0;
  for (let i = 0; i < labels.length && used < 22; i++) {
    const label = labels[i]; if (!label) continue;
    if (NEVER.test(label)) { out.skipped.push(`${route} | ${label}`); continue; }
    const key = label.replace(/[\d\s]+/g, '').slice(0, 14);
    if ((done.get(key) ?? 0) >= 1) continue; done.set(key, 1);
    if (/^Назад$|^icon:.*(arrow-left|chevron-left)/.test(label)) continue;
    used++;
    try {
      if (dirty) { await go(p, '/notifications', 300); await go(p, route); dirty = false; }
      const before = path(p); const t0 = await p.locator('body').innerText();
      cur = `${studio} ${route} [${label}]`;
      await p.locator(Q).nth(i).click({ timeout: 2500 });
      await p.waitForTimeout(800);
      const after = path(p);
      if (after !== before) {
        dirty = true;
        const shape = after.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id');
        if (!seen.has(shape)) { seen.add(shape); await look(p, studio, `${route} -> [${label}] ${shape}`); }
        continue;
      }
      const t1 = await p.locator('body').innerText();
      if (t1 === t0) continue;
      dirty = true;
      const sig = t1.replace(/\d+/g, '').replace(/\s+/g, ' ').slice(0, 1500);
      if (seen.has(sig)) continue; seen.add(sig);
      await look(p, studio, `${route} [${label}]`);
      await p.keyboard.press('Escape'); await p.waitForTimeout(350);
      if ((await p.locator('body').innerText()) === t0) dirty = false;
    } catch { dirty = true; }
  }
}

const btn = (p: Page, re: RegExp) => p.getByRole('button', { name: re }).last();
const vis = (l: any) => l.isVisible().catch(() => false);
const tryFill = async (p: Page, ph: string, v: string) => { const f = p.getByPlaceholder(ph, { exact: true }).first(); if (await vis(f)) await f.fill(v).catch(() => {}); };

async function wizards(p: Page) {
  const step = async (name: string, fn: () => Promise<void>) => { try { await fn(); } catch (e: any) { out.skipped.push(`wizard ${name}: ${String(e.message).slice(0, 200)}`); } };
  const next = async () => { await btn(p, /^(Далее|Продолжить)/).click(); await p.waitForTimeout(1400); };
  await step('client', async () => {
    await go(p, '/clients/create'); await look(p, 'stress', 'wizard client: empty step 1');
    await tryFill(p, '+7 (900) 123-45-67', '+79005557766'); await tryFill(p, 'Иванов', 'Константинопольский-Преображенский'); await tryFill(p, 'Иван', 'Александр-Константин'); await tryFill(p, 'Иванович', 'Всеволодович');
    await look(p, 'stress', 'wizard client: step 1 filled'); await next();
    await look(p, 'stress', 'wizard client: step 2 car');
    await tryFill(p, 'А123ВВ77', 'А777АА777'); await tryFill(p, '2020', '2024'); await tryFill(p, 'Toyota', 'Mercedes-Benz'); await tryFill(p, 'Camry', 'AMG GLE 63 S 4MATIC+ Coupé Exclusive Edition');
    await p.keyboard.press('Escape'); await look(p, 'stress', 'wizard client: step 2 filled'); await next();
    await look(p, 'stress', 'wizard client: step 3'); await next(); await look(p, 'stress', 'wizard client: step 4');
  });
  await step('order', async () => {
    await go(p, '/notifications', 300); await go(p, '/orders/create');
    await look(p, 'stress', 'wizard order: first step');
    const search = p.getByPlaceholder(/Имя|телефон|клиент/i).first();
    if (await vis(search)) { await search.fill('Заказов'); await p.waitForTimeout(900); await look(p, 'stress', 'wizard order: client search results'); await p.getByRole('button').filter({ hasText: 'Заказов' }).first().click(); await p.waitForTimeout(1200); await look(p, 'stress', 'wizard order: client picked'); }
    for (let i = 0; i < 2 && !(await vis(p.getByPlaceholder('Найти услугу или комплекс'))); i++) await next();
    const s = p.getByPlaceholder('Найти услугу или комплекс'); await s.click(); await look(p, 'stress', 'wizard order: service list open');
    for (const q of ['Восстановительная', 'Антигравийная плёнка', 'Комплекс']) { await s.fill(q); await p.waitForTimeout(600); await p.getByRole('button').filter({ hasText: q }).filter({ hasText: '₽' }).first().click().catch(() => {}); await p.waitForTimeout(700); }
    await p.keyboard.press('Escape'); await look(p, 'stress', 'wizard order: services picked');
    for (let k = 0; k < 8; k++) {
      if (await vis(btn(p, /^Создать заказ$/))) break;
      await next(); await look(p, 'stress', `wizard order: next step ${k + 1}`);
      const ex = p.getByRole('button', { name: /Исполнитель/ }).first();
      if (await vis(ex)) { await ex.click(); await p.waitForTimeout(900); await look(p, 'stress', 'wizard order: executor sheet'); const c = p.getByRole('button', { name: '+ Подрядчик' }).first(); if (await vis(c)) { await c.click(); await p.waitForTimeout(700); await look(p, 'stress', 'wizard order: new contractor form'); } await p.keyboard.press('Escape'); await p.waitForTimeout(500); }
    }
  });
  await step('booking', async () => {
    await go(p, '/notifications', 300); await go(p, '/bookings/new');
    await p.getByPlaceholder('Имя или телефон').fill('Констант'); await p.waitForTimeout(900); await look(p, 'stress', 'wizard booking: client results');
    await p.getByRole('button').filter({ hasText: 'Константинопольский' }).first().click(); await p.waitForTimeout(1200);
    await p.locator('input[type=datetime-local]').first().fill(new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10) + 'T11:00').catch(() => {});
    await tryFill(p, 'Комментарий к визиту', 'Клиент просит согласовывать каждый дополнительный этап по телефону после восемнадцати часов');
    await look(p, 'stress', 'wizard booking: filled');
    const s = p.getByPlaceholder(/Найти услугу/).first(); if (await vis(s)) { await s.fill('Антигравийная'); await p.waitForTimeout(700); await look(p, 'stress', 'wizard booking: service search'); await p.getByRole('button').filter({ hasText: '₽' }).first().click().catch(() => {}); await p.waitForTimeout(700); await look(p, 'stress', 'wizard booking: service picked'); }
  });
  await step('employee', async () => {
    await go(p, '/notifications', 300); await go(p, '/settings/employees/new');
    for (let k = 0; k < 6; k++) {
      const inputs = p.locator('input:visible[type=text], input:visible[type=tel], input:visible:not([type])');
      for (let i = 0; i < await inputs.count(); i++) { const f = inputs.nth(i); if (!(await f.inputValue())) await f.fill((await f.getAttribute('type')) === 'tel' ? '+79005550177' : 'Преображенский-Воскресенский').catch(() => {}); }
      await look(p, 'stress', `wizard employee: step ${k + 1}`);
      const n = btn(p, /^(Далее|Продолжить)/); if (!(await vis(n)) || await n.isDisabled()) break;
      await next();
    }
  });
}

test(`narrow ${PART} ${W}`, { tag: ['@screens-orders', '@screens-clients', '@screens-studio', '@screens-settings', '@screens-notifications', '@screens-onboarding', '@app-layout'] }, async ({ browser, baseURL }) => {
  test.setTimeout(3_000_000);
  const stress = studioAccount(SD, 'stress');
  if (PART === 'routes') {
    const webPair = studioAccount(`${accountsDir()}/web`);
    const plan: [string, any, () => Promise<string[]>][] = [
      ['stress', stress, async () => [...await stressRoutes(stress), ...LIST]],
      ['empty', studioAccount(SD, 'empty'), async () => LIST],
      ['fresh', studioAccount(SD, 'fresh'), async () => ['/', '/onboarding', '/onboarding/all', ...ONB, '/orders', '/clients', '/studio?tab=summary', '/settings']],
      // the web stand pair, READ ONLY: screens are opened, nothing is pressed
      ['webpair', webPair, async () => ['/orders', '/clients', '/studio?tab=summary', '/studio?tab=payouts', '/studio?tab=timeoff', '/notifications', '/settings', '/settings/services', '/settings/employees', '/settings/roles']],
    ];
    for (const [studio, a, routes] of plan) {
      if (process.env.P14_ONLY && process.env.P14_ONLY !== studio) continue;
      const { ctx, p } = await open(browser, baseURL!, a);
      out.build ??= await p.evaluate(async () => (await (await fetch('/version.json', { cache: 'no-store' })).json())?.build?.sha);
      if (studio === 'fresh') await look(p, studio, 'first screen after sign-in ' + path(p));
      for (const r of await routes()) { cur = `${studio} ${r}`; await go(p, r, 1800); await look(p, studio, r.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, (m) => m.slice(0, 8))); }
      await ctx.close();
    }
    // signed out: the screens before the account exists (opened, nothing pressed); from web-full/narrow/crawl.ts (folded)
    if (!process.env.P14_ONLY || process.env.P14_ONLY === 'signedout') {
      const ctx = await browser.newContext({ baseURL, viewport: { width: W, height: HEIGHT[W] }, deviceScaleFactor: 2, isMobile: true, locale: 'ru-RU', timezoneId: 'Europe/Moscow' });
      const p: Page = await ctx.newPage(); p.setDefaultTimeout(8000);
      await p.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch {} });
      onPageError(p, (e) => out.pageErrors.push(cur + ' | ' + String(e).slice(0, 250)));
      for (const r of ['/login', '/invite', '/invite?token=nttoken', '/auth/recovery']) { cur = `signedout ${r}`; await p.goto(r); await p.waitForTimeout(3000); await look(p, 'signedout', r); }
      await ctx.close();
    }
  } else {
    const { ctx, p } = await open(browser, baseURL!, stress);
    const { ID } = await ids(stress);
    if (!process.env.P14_ONLY || process.env.P14_ONLY === 'wizards') await wizards(p);
    if (!process.env.P14_ONLY || process.env.P14_ONLY === 'explore') {
      const seen = new Set<string>();
      const o = ID.orders;
      for (const r of ['/orders', '/clients', '/studio?tab=summary', '/studio?tab=payouts', '/studio?tab=timeoff', '/notifications', `/clients/${ID.clients['+79001110001']}`, `/clients/${ID.clients['+79001110010']}`, `/clients/${ID.clients['+79001110015']}`, `/clients/${ID.clients['+79001110017']}`,
        `/orders/${o.fresh}`, `/orders/${o.progress}`, `/orders/${o.qc}`, `/orders/${o.ready}`, `/orders/${o.done}`, `/orders/${o.cancelled}`, `/orders/${o.pending}`, `/orders/${o.pending}/documents`, `/orders/${o.fresh}/inspection`, `/orders/${o.fresh}/inspection/checklist`,
        `/bookings/${ID.bookings.planned}`, '/settings', '/settings/services', `/settings/services/${ID.services[0]}`, '/settings/categories', '/settings/stages', '/settings/inspections/templates', '/settings/inspections/damages', '/settings/car-classes', '/settings/workbays',
        '/settings/roles', `/settings/roles/${ID.role}`, '/settings/specialties', '/settings/employees', ...ID.employees.map((e: string) => '/settings/employees/' + e), '/settings/funnel', '/settings/client-work', '/settings/order-money', '/settings/document-templates', '/settings/studio', '/settings/studio/working-hours', '/settings/account', '/settings/app']) await explore(p, 'stress', r, seen);
    }
    await ctx.close();
  }
  out.endedAt = new Date().toISOString(); save();
  expect(out.screens.length).toBeGreaterThan(0);
});
