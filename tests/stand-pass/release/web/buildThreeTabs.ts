// release 1.5 build 3: TWO TABS OF ONE BROWSER, one studio. P16_PART = ticks (t1: the checklist of one order stage, #5484,
// #5526) | lists (t2: specialties, damage types and the stage library edited in both tabs, #5481). The account is a fresh pair
// (STAND_PASS_SECRETS). A tab «without network» is Chrome's own offline for that tab; WebKit cuts its API requests.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { chromium, webkit, devices, type Page } from '@playwright/test';
import { test } from '../shard';
import { takeAirErrors } from '../airOff';
import { api, go, notices, report, seedClient, shot, txt, uniq, API, ENG, OW } from './newRowsKit';
import { loginViaUi } from './loginViaUi';
import { phoneUA } from './standEnv';
import { buildOrder, pullLib, pushOrder } from '../../../../scripts/stand-fill/orders.mjs';
import * as F from '../../../../scripts/stand-fill/flow.mjs';

const PART = process.env.P16_PART || 'ticks';
const ONLY = (process.env.P16_ONLY || '').split(',').filter(Boolean);

test(`build3 tabs ${PART} ${ENG}`, { tag: ['@screens-orders', '@screens-settings'] }, async ({ baseURL }) => {
  test.setTimeout(1_500_000);
  const r = report(`b3-tabs-${PART}`); const { chk, flow } = r;
  const a = await api();
  const browser = async (login: boolean) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'b3t-'));
    const opts = { baseURL, locale: 'ru-RU', timezoneId: 'Europe/Moscow' };
    const ctx = ENG === 'webkit'
      ? await webkit.launchPersistentContext(dir, { ...devices['iPhone 15'], ...phoneUA('webkit'), ...opts })
      : await chromium.launchPersistentContext(dir, { ...devices['Desktop Chrome'], ...opts, viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch { /* private mode */ } });
    const tab = async (p: Page) => { p.setDefaultTimeout(12_000); p.setDefaultNavigationTimeout(60_000); p.on('pageerror', (e) => r.out.pageErrors.push(String(e).slice(0, 250))); return p; };
    const p = await tab(ctx.pages()[0] ?? await ctx.newPage());
    if (login) { await loginViaUi(p, OW.email, OW.password); await p.waitForTimeout(5000); await notices(p); }
    return { ctx, p, second: async () => { const q = await tab(await ctx.newPage()); await q.goto('/clients'); await q.waitForTimeout(6000); await notices(q); return q; } };
  };
  const d = await browser(true);
  const A = d.p, B = await d.second();
  const host = new URL(API).host;
  const offline = async (p: Page, off: boolean) => {
    if (ENG === 'webkit') { if (off) await p.route((u) => u.host === host, (route) => route.abort()); else await p.unroute((u) => u.host === host); await p.unrouteAll({ behavior: 'ignoreErrors' }); if (off) await p.route(`**://${host}/**`, (route) => route.abort()); }
    else { const s = await d.ctx.newCDPSession(p); await s.send('Network.enable'); await s.send('Network.emulateNetworkConditions', { offline: off, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); if (!off) await s.detach(); }
    await p.evaluate((v) => window.dispatchEvent(new Event(v ? 'offline' : 'online')), off);
  };
  const reload = async (p: Page, url: string) => { await p.goto(url); await p.waitForTimeout(6000); await notices(p); };

  if (PART === 'ticks') {
    const client = await seedClient(a, 'Вкладкин' + uniq());
    const shim = { call: async (_t: string, _s: string, method: string, route: string, body?: unknown) => a.call(method, route.replace(/^\/api\/v1/, ''), body) };
    const lib = await pullLib(shim, '', OW.studioId!);
    const items = Array.from({ length: 8 }, (_, i) => ({ id: crypto.randomUUID(), text: `Пункт ${i + 1}`, isMandatory: false, photo: 'none', video: 'none' }));
    const service = { ...lib.services[0], stageChain: lib.services[0].stageChain.map((x: any) => (x.kind === 'work' ? { ...x, checklist: items } : x)) };
    const settings = (await a.call('GET', '/settings')).settings;
    const now = new Date().toISOString();
    const b = await buildOrder(lib, OW.studioId!, { client, car: client.cars[0], services: [service], createdByEmployeeId: a.me.employeeId, orderNumber: `T-${uniq().slice(-6)}`, startAt: now, endAt: new Date(Date.now() + 864e5).toISOString(), createdAt: now, settings, priority: 'normal' });
    await pushOrder(shim, '', OW.studioId!, b);
    await F.contractNotNeeded(shim, '', OW.studioId!, b.order.id);
    const stage = (await F.stagesOf(shim, '', OW.studioId!, b.order.id)).find((x: any) => x.type === 'work' && x.checklist?.length);
    if (!stage) throw new Error('no work stage with a checklist was made');
    const url = `/orders/${b.order.id}/stages/${stage.id}/checklist`;
    const card = (p: Page, n: number) => p.locator('div.rounded-xl').filter({ has: p.getByText(`Пункт ${n}`, { exact: true }) }).last();
    const tap = async (p: Page, n: number, word: 'Готово' | 'Не применимо') => { await card(p, n).getByRole('button', { name: word }).click(); await p.waitForTimeout(700); };
    const seen = async (p: Page, n: number) => {
      const on = async (word: string) => /bg-\[var\(--izz-(s5|quiet)\)\]/.test((await card(p, n).getByRole('button', { name: word }).getAttribute('class')) ?? '');
      return (await on('Готово')) ? 'done' : (await on('Не применимо')) ? 'na' : 'pending';
    };
    const server = async (n: number) => {
      const st = ((await a.pull()).orderStageInstances ?? []).map((x: any) => x.data ?? x).find((x: any) => x.id === stage.id);
      return st?.checklistResults?.[items[n - 1].id]?.state ?? 'pending';
    };
    // every checklist command that leaves a tab, with the server's answer: the order of arrival is the evidence of a lost word
    const sent: string[] = []; r.out.sent = sent;
    for (const [tag, p] of [['A', A], ['B', B]] as const) p.on('response', (res) => { if (res.url().includes('/stage/checklist') && res.request().method() === 'POST') sent.push(`${new Date().toISOString().slice(11, 23)} tab ${tag} ${res.status()} ${Object.values(JSON.parse(res.request().postData() || '{}').results ?? {}).map((x: any) => x?.state ?? 'removed')}`); });
    const both = async () => { await reload(A, url); await reload(B, url); };
    await both();
    const judge = async (name: string, want: Record<number, string>) => {
      await A.waitForTimeout(8000);
      await both(); await A.waitForTimeout(4000); await both();
      const got: any = {};
      for (const [n, w] of Object.entries(want)) got[n] = { want: w, server: await server(+n), tabA: await seen(A, +n), tabB: await seen(B, +n) };
      await shot(A, `b3-t1-${name}-A`);
      chk(`t1 ${name}: after a reload of both tabs the right words stand, in both tabs and on the server`, Object.values(got).every((g: any) => g.server === g.want && g.tabA === g.want && g.tabB === g.want), JSON.stringify(got));
    };
    const run = async (name: string, fn: () => Promise<void>) => { if (ONLY.length && !ONLY.includes(name)) return; await flow(`t1 ${name}`, A, fn); await offline(B, false).catch(() => {}); };
    const want: Record<number, string> = {};
    await run('online-two-items', async () => {
      await both(); await tap(A, 1, 'Готово'); await tap(B, 2, 'Готово');
      Object.assign(want, { 1: 'done', 2: 'done' }); await judge('online-two-items', { ...want });
    });
    await run('offline-two-items', async () => {
      await both(); await offline(B, true); await tap(B, 3, 'Готово'); await tap(A, 4, 'Готово'); await A.waitForTimeout(5000); await offline(B, false);
      Object.assign(want, { 3: 'done', 4: 'done' }); await judge('offline-two-items', { ...want });
    });
    await run('online-same-item', async () => {
      await both(); await tap(A, 5, 'Готово'); await A.waitForTimeout(1500); await tap(B, 5, 'Не применимо');
      await judge('online-same-item', { 5: 'na' });
    });
    await run('offline-earlier-word', async () => {
      await both(); await offline(B, true); await tap(B, 6, 'Готово'); await A.waitForTimeout(2000); await tap(A, 6, 'Не применимо'); await A.waitForTimeout(5000);
      r.note(`t1 offline-earlier-word before tab B is back: server ${await server(6)}, tab A ${await seen(A, 6)}, tab B ${await seen(B, 6)}`); await offline(B, false); await A.waitForTimeout(8000);
      r.note(`t1 offline-earlier-word, tab B back, before any reload: server ${await server(6)}; sent ${sent.slice(-4).join(' ; ')}`);
      await judge('offline-earlier-word', { 6: 'na' });
    });
    await run('offline-later-word', async () => {
      await both(); await offline(B, true); await tap(A, 7, 'Готово'); await A.waitForTimeout(5000); await tap(B, 7, 'Не применимо'); await offline(B, false);
      await judge('offline-later-word', { 7: 'na' });
    });
    await run('offline-later-removal', async () => {
      await both(); await tap(A, 8, 'Готово'); await A.waitForTimeout(6000); await both();
      await offline(B, true); await tap(A, 8, 'Не применимо'); await A.waitForTimeout(3000);
      // tab B still shows «Готово»: pressing it takes the tick off, later than the word of tab A
      await tap(B, 8, 'Готово'); await offline(B, false);
      await judge('offline-later-removal', { 8: 'pending' });
    });
    await run('second-device', async () => {
      const other = await browser(true);
      await reload(other.p, url);
      const got: any = {};
      for (let n = 1; n <= 8; n++) got[n] = { server: await server(n), device2: await seen(other.p, n) };
      await shot(other.p, 'b3-t1-second-device');
      chk('t1 a second device shows the same words as the server', Object.values(got).every((g: any) => g.server === g.device2), JSON.stringify(got));
      await other.ctx.close();
    });
  }

  if (PART === 'lists') {
    const names = async (key: 'specialties' | 'stageDefinitions') => (await a.live(key)).map((x) => x.name as string);
    const damages = async () => ((await a.call('GET', '/settings')).settings.inspectionDamageTypes ?? []).map((x: any) => x.name as string);
    const addSpecialty = async (p: Page, name: string) => {
      await p.getByRole('button', { name: 'Новая специальность' }).click(); await p.getByPlaceholder('Например: Детейлер').fill(name);
      await p.getByRole('button', { name: /^(Создать|Сохранить)$/ }).click(); await p.waitForTimeout(1500);
    };
    const addDamage = async (p: Page, name: string) => {
      await p.getByRole('button', { name: 'Повреждение' }).click(); await p.getByPlaceholder('Например, Скол').last().fill(name);
      await p.getByRole('button', { name: 'Сохранить и закрыть' }).click(); await p.waitForTimeout(1500);
    };
    const addStage = async (p: Page, name: string) => {
      await p.getByRole('button', { name: 'Стадия' }).click(); await p.getByPlaceholder('Название стадии').last().fill(name);
      await p.getByRole('button', { name: 'Сохранить', exact: true }).click(); await p.waitForTimeout(1500);
    };
    const onScreen = async (p: Page, name: string) => (await p.locator('input').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).includes(name) || (await txt(p)).includes(name);
    const LISTS = [
      ['specialties', '/settings/specialties', addSpecialty, () => names('specialties')],
      ['damage-types', '/settings/inspections/damages', addDamage, damages],
      ['stage-library', '/settings/stages', addStage, () => names('stageDefinitions')],
    ] as const;
    for (const mode of ['online', 'offline'] as const) {
      for (const [list, url, add, server] of LISTS) {
        const name = `${list}-${mode}`;
        if (ONLY.length && !ONLY.includes(name)) continue;
        await flow(`t2 ${name}`, A, async () => {
          await reload(A, url); await reload(B, url);
          const s = uniq().slice(-5); const x = `Перв ${list.slice(0, 3)} ${s}`, y = `Втор ${list.slice(0, 3)} ${s}`;
          if (mode === 'offline') { await offline(A, true); await offline(B, true); }
          await add(A, x); if (!process.env.P16_NOBACK) await go(A, url);
          await add(B, y); if (!process.env.P16_NOBACK) await go(B, url);
          if (mode === 'offline') { await offline(A, false); await offline(B, false); }
          await A.waitForTimeout(10_000);
          await reload(A, url); await reload(B, url); await A.waitForTimeout(5000); await reload(A, url);
          const srv = await server();
          const got = { server: [srv.includes(x), srv.includes(y)], tabA: [await onScreen(A, x), await onScreen(A, y)], tabB: [await onScreen(B, x), await onScreen(B, y)] };
          if (list === 'damage-types') r.note(`t2 ${name} server rows: ${JSON.stringify(((await a.call('GET', '/settings')).settings.inspectionDamageTypes ?? []).filter((z: any) => z.name.includes(s)))}; inputs of tab A with this run: ${await A.locator('input').evaluateAll((els, k) => els.map((e) => (e as HTMLInputElement).value).filter((v) => v.includes(k as string)).join(' | '), s)}; count ${await A.locator('input[type=text], input:not([type])').count()}`);
          await shot(A, `b3-t2-${name}`);
          chk(`t2 ${name}: the rows of both tabs stay (server and both tabs)`, Object.values(got).every((g) => g[0] && g[1]), JSON.stringify(got));
          // the settings blob only: whether the row the screen lacks comes later, on a second device, and after one more save
          if (list === 'damage-types') {
            await A.waitForTimeout(90_000); await reload(A, url);
            const later = [await onScreen(A, x), await onScreen(A, y)];
            const other = await browser(true); await reload(other.p, url);
            const dev2 = [await onScreen(other.p, x), await onScreen(other.p, y)]; await other.ctx.close();
            const z = `Трет dam ${s}`; A.on('request', (q) => { const b = q.postData() ?? ''; if (q.method() !== 'GET' && b.includes('inspectionDamageTypes')) r.note(`t2 tab A sends ${q.method()} ${new URL(q.url()).pathname}: listEdits ${/"listEdits":(\{.{0,400})/.exec(b)?.[1] ?? 'none'}; x ${b.includes(x)} y ${b.includes(y)}`); }); await add(A, z); await A.waitForTimeout(8000); await reload(A, url);
            const kept = await server();
            r.note(`t2 ${name} [x,y] on tab A 90 s later: ${later}; on a second device: ${dev2}; after one more save in tab A: tab ${[await onScreen(A, x), await onScreen(A, y), await onScreen(A, z)]}, server ${[kept.includes(x), kept.includes(y), kept.includes(z)]}`);
            await shot(A, `b3-t2-${name}-later`);
          }
        });
        await offline(A, false).catch(() => {}); await offline(B, false).catch(() => {});
      }
    }
  }

  // one tab, no second tab: the screen of the damage types is left by the bottom bar, another device adds a row, the screen is
  // opened again. The list it shows, and what its next save does to the row of the other device.
  if (PART === 'draft') {
    const damages = async () => ((await a.call('GET', '/settings')).settings.inspectionDamageTypes ?? []).map((x: any) => x.name as string);
    const url = '/settings/inspections/damages';
    const add = async (p: Page, name: string) => { await p.getByRole('button', { name: 'Повреждение' }).click(); await p.getByPlaceholder('Например, Скол').last().fill(name); await p.getByRole('button', { name: 'Сохранить и закрыть' }).click(); await p.waitForTimeout(1500); };
    const values = async (p: Page) => p.locator('input').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
    await flow('draft left-screen', A, async () => {
      await B.close();
      const s = uniq().slice(-5), y = `Чужой ${s}`, z = `Свой ${s}`;
      await reload(A, url);
      await A.getByText('Клиенты', { exact: true }).last().click(); await A.waitForTimeout(2000);
      const other = await browser(true); await reload(other.p, url); await add(other.p, y); await other.p.waitForTimeout(8000); await other.ctx.close();
      const added = (await damages()).includes(y);
      await reload(A, '/clients'); await reload(A, url); await A.waitForTimeout(8000);
      const shown = (await values(A)).includes(y);
      await shot(A, 'b3-t2-left-screen');
      chk('t2 a row added on another device is on the screen that was left earlier without a save', added && shown, `server ${added}, screen ${shown}`);
      await add(A, z); await A.waitForTimeout(8000);
      const srv = await damages();
      chk('t2 a save of that screen keeps the row of the other device on the server', srv.includes(y) && srv.includes(z), `server: other ${srv.includes(y)}, own ${srv.includes(z)}`);
    });
  }

  await d.ctx.close();
  chk(`b3-tabs-${PART}: no page error`, !takeAirErrors(r.out, PART !== 'draft').length, r.out.pageErrors.slice(0, 4).join(' | '));
  r.out.endedAt = new Date().toISOString(); r.save();
});
