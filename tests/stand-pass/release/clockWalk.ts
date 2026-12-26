// The clock of the phone is moved BETWEEN two words of one item of a stage checklist, and the word said LATER by the person wins: in the app
// after a restart, on the server and on a second device. Clock: back 30 and 90 minutes, forward 60. Words: «Готово» then «Не применимо»;
// «Готово» then the tick taken off; a tick then a typed text; a tick then a photo linked. Modes: online, and offline with the app closed
// before the network is back. One story = one order with the four items: all first words, the clock moves, all second words.
// The walk is one for the site and for the Android app: what differs is the phone (Phone), given by web/lastClock.ts and apk/lastClock.ts.
// Narrow a run: P14_VARIANTS=-30,-90,60 (minutes), P14_KINDS=online,offline, P14_ONLY=na,off,text,photo.
import fs from 'node:fs';
import crypto from 'node:crypto';
import type { Page } from '@playwright/test';
import { takeAirErrors } from './airOff';
import * as F from '../../../scripts/stand-fill/flow.mjs';
import { buildOrder, pullLib, pushOrder } from '../../../scripts/stand-fill/orders.mjs';

export type Out = Record<string, any>;
type Open = { p: Page; close: () => Promise<void> };
export type Phone = {
  /** The part of the evidence file's name. */ name: string;
  dir: string; photo: Buffer; studioId: string;
  api: () => Promise<any>; seedClient: (a: any, last: string) => Promise<any>; uniq: () => string;
  go: (p: Page, url: string) => Promise<unknown>;
  /** The app under test; again = after it was closed, still signed in. */ open: (again: boolean) => Promise<Open>;
  second: () => Promise<Open>;
  network: (on: boolean) => Promise<void>;
  /** The clock of the phone = the clock of this machine plus minutes. */ moveClock: (minutes: number) => Promise<void>;
  /** Put back; safe to call twice and with a phone that is gone. */ restoreClock: () => Promise<void>;
};

const SHIFTS = (process.env.P14_VARIANTS || '-30,-90,60').split(',').map(Number);
const MODES = (process.env.P14_KINDS || 'online,offline').split(',') as ('online' | 'offline')[];
const ONLY = (process.env.P14_ONLY || '').split(',').filter(Boolean);

type Word = 'done' | 'na' | 'untick' | 'text' | 'photo';
type Seen = { state: 'done' | 'na' | 'none'; comment: string; photos: number };
type Pair = { key: string; item: string; name: string; second: Word; want: (text: string) => Seen };
const PAIRS: Pair[] = [
  { key: 'na', item: 'Пункт А', name: '«Готово» then «Не применимо»', second: 'na', want: () => ({ state: 'na', comment: '', photos: 0 }) },
  { key: 'off', item: 'Пункт Б', name: '«Готово» then the tick taken off', second: 'untick', want: () => ({ state: 'none', comment: '', photos: 0 }) },
  { key: 'text', item: 'Пункт В', name: 'a tick then a typed text', second: 'text', want: (text) => ({ state: 'done', comment: text, photos: 0 }) },
  { key: 'photo', item: 'Пункт Г', name: 'a tick then a photo linked', second: 'photo', want: () => ({ state: 'done', comment: '', photos: 1 }) },
].filter((p) => !ONLY.length || ONLY.includes(p.key)) as Pair[];

// ---------------------------------------------------------------- the walk
type Row = { id: string; pair: string; mode: string; shift: number; place: string; want: string; got: string; ok: boolean | 'CNC' };

export async function clockWalk(phone: Phone, out: Out): Promise<void> {
  const { dir: DIR, photo: J, api, seedClient, uniq, go, moveClock, restoreClock } = phone; const OW = { studioId: phone.studioId };
  const airplane = (on: boolean) => phone.network(!on);
  const save = () => fs.writeFileSync(`${DIR}/last-clock-${phone.name}.json`, JSON.stringify(out, null, 1));
  const note = (s: string) => { out.notes.push(s); save(); console.log('NOTE', s.slice(0, 300)); };
  const put = (name: string, result: string, seen: string) => { out.checks.push({ name, result, seen: seen.slice(0, 500) }); save(); console.log('CHK', result, name, '|', seen.slice(0, 220)); };
  const shot = (p: Page, n: string) => p.screenshot({ path: `${DIR}/w-clock-${n.replace(/[^\w+-]+/g, '_')}.png` }).catch(() => {});
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  // ---------------------------------------------------------------- the screen
  const card = (p: Page, item: string) => p.locator('div.rounded-xl').filter({ has: p.getByText(item, { exact: true }) }).first();
  const tick = (p: Page, item: string, name: 'Готово' | 'Не применимо') => card(p, item).getByRole('button', { name, exact: true });
  async function read(p: Page, item: string): Promise<Seen> {
    const cls = async (name: 'Готово' | 'Не применимо') => (await tick(p, item, name).getAttribute('class')) ?? '';
    const done = (await cls('Готово')).includes('bg-[var(--izz-s5)]');
    const na = (await cls('Не применимо')).includes('bg-[var(--izz-quiet)]');
    return { state: done ? 'done' : na ? 'na' : 'none', comment: await card(p, item).getByPlaceholder('Комментарий').inputValue(), photos: await card(p, item).getByRole('button', { name: 'Удалить' }).count() };
  }
  /** The screen mounted anew (the comment field takes its text once, when it mounts). */
  async function openList(p: Page, oid: string, stageId: string): Promise<void> {
    await go(p, '/orders/' + oid);
    await go(p, `/orders/${oid}/stages/${stageId}/checklist`);
    await p.getByText(PAIRS[0].item, { exact: true }).waitFor({ timeout: 30_000 });
  }
  /** «Фото», then the shutter of the app's camera; where the camera did not start, its «pick a file» input. */
  async function linkPhoto(p: Page, item: string): Promise<string> {
    const before = await card(p, item).getByRole('button', { name: 'Удалить' }).count();
    await card(p, item).getByRole('button', { name: /^Фото/ }).click();
    const shutter = p.locator('button.w-20.h-20.rounded-full');
    const denied = p.locator('[data-camera-denial]');
    let how = 'camera';
    await shutter.or(denied).first().waitFor({ timeout: 30_000 });
    if (await denied.isVisible().catch(() => false)) {
      how = 'file';
      await p.locator('input[type=file][accept="image/*"]').last().setInputFiles({ name: 'clock.jpg', mimeType: 'image/jpeg', buffer: J });
    } else await shutter.click({ timeout: 30_000 }); // enabled once the video runs
    await card(p, item).getByRole('button', { name: 'Удалить' }).nth(before).waitFor({ timeout: 30_000 });
    return how;
  }
  async function say(p: Page, pair: Pair, word: Word, text: string): Promise<void> {
    if (word === 'done' || word === 'untick') await tick(p, pair.item, 'Готово').click();
    else if (word === 'na') await tick(p, pair.item, 'Не применимо').click();
    else if (word === 'text') { const f = card(p, pair.item).getByPlaceholder('Комментарий'); await f.fill(text); await f.blur(); }
    else note(`photo linked by the ${await linkPhoto(p, pair.item)}`);
    await p.waitForTimeout(400);
  }
  const same = (a: Seen, b: Seen) => a.state === b.state && a.comment === b.comment && a.photos === b.photos;
  const words = (s: Seen) => `${s.state}${s.comment ? ` «${s.comment}»` : ''}${s.photos ? ` photos ${s.photos}` : ''}`;

  const a = await api();
  const shim = { call: async (_t: string, _s: string, method: string, r: string, body?: unknown) => a.call(method, r.replace(/^\/api\/v1/, ''), body) };
  const lib = await pullLib(shim, '', OW.studioId);
  const settings = (await a.call('GET', '/settings')).settings;
  const rows: Row[] = [];

  // the first start signs in; every story after it starts the app again on the same session
  const first = await phone.open(false);
  await first.close();
  const second = await phone.second();

  async function story(shift: number, mode: 'online' | 'offline'): Promise<void> {
    const id = `${shift > 0 ? '+' : ''}${shift}min ${mode}`;
    const at = (pair: Pair, place: string): Omit<Row, 'got' | 'ok' | 'want'> => ({ id: `clock ${id}: ${pair.name}: ${place}`, pair: pair.key, mode, shift, place });
    const done: string[] = [];
    const row = (pair: Pair, place: string, want: Seen, got: Seen) => { done.push(pair.key + place); rows.push({ ...at(pair, place), want: words(want), got: words(got), ok: same(want, got) }); };
    const cnc = (why: string) => { for (const pair of PAIRS) for (const place of ['app after restart', 'server', 'second device']) if (!done.includes(pair.key + place)) rows.push({ ...at(pair, place), want: words(pair.want('…')), got: why, ok: 'CNC' }); };
    const text = `текст ${uniq()}`;
    let app: Open | undefined;
    try {
      await restoreClock(); await airplane(false);
      const client = await seedClient(a, 'Часов' + uniq());
      const now = new Date().toISOString();
      const b = await buildOrder(lib, OW.studioId, { client, car: client.cars[0], services: [lib.services[0]], createdByEmployeeId: a.me.employeeId, orderNumber: `CL-${uniq().slice(-6)}`, startAt: now, endAt: new Date(Date.now() + 864e5).toISOString(), createdAt: now, settings, priority: 'normal' });
      const stage: any = [...b.stages].sort((x: any, y: any) => x.position - y.position).find((s: any) => !['inspection', 'qc', 'handover'].includes(s.systemKind));
      if (!stage) throw new Error('no work stage in the order');
      stage.checklist = PAIRS.map((p) => ({ id: crypto.randomUUID(), text: p.item, photo: 'optional', video: 'none', comment: true, isMandatory: false }));
      const ids: Record<string, string> = Object.fromEntries(PAIRS.map((p, i) => [p.key, stage.checklist[i].id]));
      await pushOrder(shim, '', OW.studioId, b);
      const oid: string = b.order.id;
      await F.contractNotNeeded(shim, '', OW.studioId, oid);
      /** The item as the server holds it. */
      const server = async (): Promise<Record<string, Seen>> => {
        const res = ((await a.live('orderStageInstances')).find((s) => s.id === stage.id)?.checklistResults ?? {}) as Record<string, any>;
        return Object.fromEntries(PAIRS.map((p) => { const r = res[ids[p.key]]; return [p.key, { state: r?.state === 'done' ? 'done' : r?.state === 'na' ? 'na' : 'none', comment: r?.comment ?? '', photos: r?.photoIds?.length ?? 0 } as Seen]; }));
      };
      const settle = async (ok: (s: Record<string, Seen>) => boolean, secs: number) => {
        let s = await server();
        for (let t = 0; t < secs && !ok(s); t += 3) { await sleep(3000); s = await server(); }
        return s;
      };

      app = await phone.open(true);
      let p = app.p;
      await openList(p, oid, stage.id);
      if (mode === 'offline') {
        await airplane(true); // the radio drops some seconds after the command: wait until the app itself says it is offline
        await p.waitForFunction(() => !navigator.onLine, undefined, { timeout: 60_000 });
        await p.waitForTimeout(5000);
      }
      for (const pair of PAIRS) await say(p, pair, 'done', text);
      await p.waitForTimeout(2500);
      if (mode === 'online') {
        const s = await settle((x) => PAIRS.every((pair) => x[pair.key].state === 'done'), 45);
        if (!PAIRS.every((pair) => s[pair.key].state === 'done')) throw new Error('the first ticks did not reach the server: ' + JSON.stringify(s));
      } else {
        const s = await server();
        if (PAIRS.some((pair) => s[pair.key].state !== 'none')) throw new Error('not offline: a tick is on the server already');
      }

      await moveClock(shift);
      await p.waitForTimeout(1500);
      const inApp = ((await p.evaluate(() => Date.now())) - Date.now()) / 60_000;
      if (Math.abs(inApp - shift) > 2) throw new Error(`the app does not see the moved clock: ${inApp.toFixed(1)} min, asked ${shift}`);
      for (const pair of PAIRS) await say(p, pair, pair.second, text);
      await p.waitForTimeout(4000); // the queue is written to the disk of the phone before the app is killed
      await shot(p, `${id}-said`);
      if (mode === 'online') await settle((x) => PAIRS.every((pair) => same(x[pair.key], pair.want(text))), 45);
      await app.close(); app = undefined; // the app is killed
      if (mode === 'offline') {
        const s = await server();
        if (PAIRS.some((pair) => s[pair.key].state !== 'none')) throw new Error('not offline: a word is on the server before the network is back');
        await airplane(false); await sleep(5000);
      }

      app = await phone.open(true);
      p = app.p;
      const kept = ((await p.evaluate(() => Date.now())) - Date.now()) / 60_000;
      if (Math.abs(kept - shift) > 2) throw new Error(`the clock did not stay moved: ${kept.toFixed(1)} min`);
      await openList(p, oid, stage.id);
      await settle((x) => PAIRS.every((pair) => same(x[pair.key], pair.want(text))), 60);
      await p.waitForTimeout(6000); // a late command or a pull has its chance to take the word off
      await openList(p, oid, stage.id);
      const held = await server();
      for (const pair of PAIRS) row(pair, 'app after restart', pair.want(text), await read(p, pair.item));
      for (const pair of PAIRS) row(pair, 'server', pair.want(text), held[pair.key]);
      await shot(p, `${id}-app`);

      const q = second.p;
      await q.reload(); await q.waitForTimeout(6000);
      await openList(q, oid, stage.id);
      // the photo records of an order come to a device when its list is opened
      for (let t = 0; t < 30; t += 3) { const seen = await Promise.all(PAIRS.map((pair) => read(q, pair.item))); if (PAIRS.every((pair, i) => same(seen[i], pair.want(text)))) break; await q.waitForTimeout(3000); await openList(q, oid, stage.id); }
      for (const pair of PAIRS) row(pair, 'second device', pair.want(text), await read(q, pair.item));
      await shot(q, `${id}-second`);
    } catch (e: any) {
      const why = String(e?.message ?? e).split('\n').slice(0, 3).join(' ').slice(0, 250);
      if (app) await shot(app.p, `${id}-stopped`);
      note(`story ${id} stopped: ${why}`);
      cnc(why);
    } finally {
      await restoreClock(); await airplane(false);
      await app?.close().catch(() => {});
    }
  }

  try {
    for (const shift of SHIFTS) for (const mode of MODES) {
      const from = Date.now();
      await story(shift, mode);
      const own = rows.filter((r) => r.shift === shift && r.mode === mode);
      note(`story ${shift} ${mode}: ${own.filter((r) => r.ok === true).length} right, ${own.filter((r) => r.ok === false).length} wrong, ${own.filter((r) => r.ok === 'CNC').length} not checked, ${Math.round((Date.now() - from) / 1000)} s`);
      for (const r of own.filter((x) => x.ok === false)) note(`WRONG ${r.id}: want ${r.want}, got ${r.got}`);
    }
    // the control of every wrong row: the same story with the clock untouched
    const wrongModes = [...new Set(rows.filter((r) => r.ok === false).map((r) => r.mode))] as ('online' | 'offline')[];
    for (const mode of wrongModes) await story(0, mode);
  } finally {
    await restoreClock();
    const control = (r: Row) => rows.find((c) => c.shift === 0 && c.mode === r.mode && c.pair === r.pair && c.place === r.place);
    for (const r of rows) {
      const seen = `want ${r.want} | got ${r.got}`;
      if (r.ok === 'CNC') put(r.id, 'COULD-NOT-CHECK', seen);
      else if (r.ok) put(r.id, 'PASS', seen);
      else put(r.id, 'FAIL', `${seen} | with the clock untouched: ${control(r) ? (control(r)!.ok === true ? 'right' : control(r)!.got) : 'the control story itself'}`);
    }
    await second.close().catch(() => {});
  }
  // the sign-in lock taken over by a newer request is the browser's own noise for the app too (src/app/lib/browserNoise.ts)
  const lock = /Lock (?:broken by another request|was stolen by another request)/;
  // every line left in `pageErrors` reddens the step (group.ts), so the noise moves to `airErrors` and stays in the evidence there
  const bad = takeAirErrors(out, true).filter((e: string) => !lock.test(e));
  out.airErrors.push(...out.pageErrors.filter((e: string) => lock.test(e)));
  out.pageErrors.splice(0, out.pageErrors.length, ...bad);
  put('last-clock: no page error', bad.length ? 'FAIL' : 'PASS', (bad.length ? bad : out.airErrors).slice(0, 4).join(' | '));
  out.endedAt = new Date().toISOString(); save();
}
