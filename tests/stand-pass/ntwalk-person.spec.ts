// A trial, never merged (row 155 of 1.5): «Зарплата» then «Заказы», many times. After each change the page is asked whether it still
// draws (a frame of its own) and the screen is weighed; when it is silent or white, the log of the simulator is taken.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { test } from './kit';
import { dismissNotices, go, orderWalk, pairOwner, persistedState } from './ordersWalk';
import { handOf, relayOf, wayTo } from './personHand';

const ROUNDS = 50;
const TILL_MS = 75 * 60_000;
const sh = (cmd: string, args: string[], ms = 60_000): string => {
  try { return execFileSync(cmd, args, { encoding: 'utf8', timeout: ms, maxBuffer: 2e8, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { return `ERR ${String((e as Error).message).slice(0, 120)} ${String((e as any).stdout ?? '').slice(-20_000)}`; }
};
const late = <T>(job: Promise<T>, ms: number): Promise<{ ms: number; v: T | null; e?: string }> => {
  const t0 = Date.now(); let t: ReturnType<typeof setTimeout>;
  return Promise.race([
    job.then((v) => ({ ms: Date.now() - t0, v }), (e) => ({ ms: Date.now() - t0, v: null, e: String(e?.message ?? e).slice(0, 160) })),
    new Promise<{ ms: number; v: null; e: string }>((d) => { t = setTimeout(() => d({ ms, v: null, e: 'silent' }), ms); }),
  ]).finally(() => clearTimeout(t));
};
/** What the page says of itself, and in how many ms it drew two frames of its own (null: none in 4 s). */
const LOOK = () => new Promise((done) => {
  const t0 = performance.now(); let over = false;
  const say = (frame: number | null) => { if (over) return; over = true; const r = document.getElementById('root'); done({ path: location.pathname, frame, seen: document.visibilityState, nodes: document.querySelectorAll('*').length, words: (document.body.innerText || '').length, root: r ? r.getBoundingClientRect().height : -1, busy: document.getAnimations ? document.getAnimations().length : -1 }); };
  requestAnimationFrame(() => requestAnimationFrame(() => say(Math.round(performance.now() - t0))));
  setTimeout(() => say(null), 4000);
});
const PLACE = (label: string) => {
  const all = [...document.querySelectorAll('a,button,[role="button"],[role="tab"]')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (e.textContent || '').trim().startsWith(label); });
  const e = all[all.length - 1]; if (!e) return null; const r = e.getBoundingClientRect();
  return { x: (r.left + r.width / 2) / window.screen.width, y: (r.top + r.height / 2) / window.screen.height, high: window.screen.height };
};
/** Where the page felt the last finger: the page may begin under the bar of the system, so the first press tells the shift. */
const FEEL = () => { (window as any).__felt = null; document.addEventListener('pointerdown', (e) => { (window as any).__felt = e.clientY; }, true); return [window.innerHeight, window.screen.height]; };

test('person web', async ({ app: p }) => {
  test.setTimeout(5_300_000);
  await orderWalk(p, 'person', pairOwner(), async (w) => {
    const hand = handOf(p); const relay = relayOf();
    if (!relay || hand.target !== 'ios') { await w.ok('the probe is of the iPhone', false, hand.target); return; }
    const way = wayTo(relay); let n = 0;
    const send = async (note: Record<string, unknown>, png?: Buffer | null) => { n += 1; if (n < 990) await way.show(n, png ?? Buffer.from('none'), note).catch(() => null); };
    const load = () => ({ uptime: sh('uptime', []).trim(), top: sh('top', ['-l', '1', '-n', '14', '-o', 'cpu', '-stats', 'pid,command,cpu,mem,time'], 90_000).slice(0, 2600) });
    let shift = 0;
    const press = async (label: string) => { const at = await late(p.evaluate(PLACE as any, label), 60_000); if (!at.v) return `no place of ${label}: ${at.e ?? ''}`; const { x, y, high } = at.v as { x: number; y: number; high: number }; const t0 = Date.now(); const said = await late(hand.make({ do: 'tap', x, y: y + shift / high }), 120_000); return said.e ? `press ${label}: ${said.e}` : Date.now() - t0; };
    const t00 = Date.now(); const reports = path.join(os.homedir(), 'Library/Logs/DiagnosticReports'); const had = new Set(fs.existsSync(reports) ? fs.readdirSync(reports) : []);
    await send({ kind: 'start', role: 'owner', mac: sh('sysctl', ['-n', 'machdep.cpu.brand_string', 'hw.ncpu', 'hw.memsize']).trim(), ...load() });
    await dismissNotices(p).catch(() => null);
    const sizes = await p.evaluate(FEEL as any); const aim = await p.evaluate(PLACE as any, 'Клиенты') as { y: number; high: number } | null; const tried = await press('Клиенты'); await p.waitForTimeout(800);
    const felt = await p.evaluate(() => (window as any).__felt as number | null); if (aim && typeof felt === 'number') shift = Math.round(aim.y * aim.high - felt);
    await send({ kind: 'shift', sizes, aim, tried, felt, shift }, await hand.picture());
    let bad = 0; let done = 0;
    const px = (x: number, y: number) => late(hand.make({ do: 'tap', x: x / 644, y: y / 1398 }), 120_000);
    const spot = async (css: string) => { const at = await late(p.evaluate(((c: string) => { const e = document.querySelector(c); if (!e) return null; const r = e.getBoundingClientRect(); return { x: (r.left + Math.min(r.width / 2, 90)) / window.screen.width, y: (r.top + r.height / 2) / window.screen.height, high: window.screen.height }; }) as any, css), 60_000); if (!at.v) return `no ${css}`; const { x, y, high } = at.v as any; await late(hand.make({ do: 'tap', x, y: y + shift / high }), 120_000); return 'pressed'; };
    // what the field holds, what the app holds for it, and every event the field gave since the last look
    const FIELD = () => { const e = document.querySelector('#plannedAt') as any; if (!e) return { none: location.pathname }; const k = Object.keys(e).find((x) => x.startsWith('__reactProps')); const w = window as any; const ev = w.__ev || []; w.__ev = []; return { dom: e.value, app: k ? e[k].value : null, attr: e.getAttribute('value'), same: w.__el === e, focus: document.activeElement === e, ev, car: (document.querySelector('#carId') as any)?.value ?? null }; };
    const HEAR = () => { const w = window as any; const e = document.querySelector('#plannedAt') as any; w.__el = e; w.__ev = []; if (!e) return false; for (const n of ['input', 'change', 'focus', 'blur']) document.addEventListener(n, (x) => { if ((x.target as any)?.id === 'plannedAt') w.__ev.push(`${n} ${(x.target as any).value} ${Math.round(performance.now())}`); }, true); return true; };
    const names = ['Смирнов', 'Васильева', 'Павлова', 'Волков', 'Никитин Егор', 'Никитин Михаил', 'Петров'];
    const days = [{ d: 5, x: 242, y: 565 }, { d: 6, x: 321, y: 565 }, { d: 7, x: 400, y: 565 }, { d: 12, x: 242, y: 633 }, { d: 13, x: 321, y: 633 }, { d: 14, x: 400, y: 633 }];
    for (let k = 1; k <= 26 && Date.now() - t00 < TILL_MS; k += 1) {
      const day = days[k % days.length]; const row: Record<string, unknown> = { kind: 'visit', k, want: `2027-01-${String(day.d).padStart(2, '0')}T10:00`, at: new Date().toISOString() };
      const look = async (at: string) => { const v = await late(p.evaluate(FIELD as any), 15_000); row[at] = v.v ?? v.e; return v.v as any; };
      try {
        row.home = await press('Клиенты'); await p.waitForTimeout(1500); await dismissNotices(p).catch(() => null);
        row.visit = await press('Визит'); if (typeof row.visit !== 'number') await go(p, '/bookings/new', 1000); await p.waitForTimeout(2000);
        const row0 = await late(p.evaluate(((n: number) => { const all = [...document.querySelectorAll('a,button,[role="button"]')].map((e) => ({ t: (e.textContent || '').trim(), r: e.getBoundingClientRect() })).filter((e) => /900\s?000/.test(e.t) && e.r.height > 20 && e.r.top > window.screen.height * 0.18 && e.r.bottom < window.screen.height * 0.72); const e = all[n % Math.max(all.length, 1)]; return e ? { t: e.t.slice(0, 30), x: (e.r.left + e.r.width / 2) / window.screen.width, y: (e.r.top + e.r.height / 2) / window.screen.height, high: window.screen.height, of: all.length } : { none: [...document.querySelectorAll('button')].map((x) => (x.textContent || '').trim().slice(0, 24)).slice(0, 12) }; }) as any, k), 60_000);
        const c0 = row0.v as any; row.who = c0?.t ?? c0 ?? row0.e; if (c0?.x) await late(hand.make({ do: 'tap', x: c0.x, y: c0.y + shift / c0.high }), 120_000);
        let formed = false; for (let j = 0; j < 15 && !formed; j += 1) { await p.waitForTimeout(1000); formed = !!(await late(p.evaluate(() => !!document.querySelector('#plannedAt')), 15_000)).v; }
        row.formed = formed; if (!formed) { row.void = 'the form did not open'; await send(row, (await late(hand.picture(), 60_000)).v); await late(hand.make({ do: 'reopen' }), 180_000); continue; }
        row.heard = await p.evaluate(HEAR as any); await look('fresh');
        row.open = await spot('#plannedAt'); await p.waitForTimeout(1500);
        await px(572, 378); await p.waitForTimeout(1200); await look('month');
        await px(day.x, day.y); await p.waitForTimeout(1200); await look('day');
        await px(528, 1020); await p.waitForTimeout(1500); await look('tick');
        await send({ kind: 'picture', k, after: 'tick' }, (await late(hand.picture(), 60_000)).v);
        if (k % 4) {
          row.cars = await spot('#carId'); await p.waitForTimeout(2000);
          await send({ kind: 'picture', k, after: 'the list of cars is open' }, (await late(hand.picture(), 60_000)).v);
          await px(320, 690); await p.waitForTimeout(1500); await look('chosen');
          await send({ kind: 'picture', k, after: 'car' }, (await late(hand.picture(), 60_000)).v);
        }
        row.save = await press('Сохранить и закрыть'); await p.waitForTimeout(4000);
        const st = await persistedState(p); const all = ((st as any)?.bookings ?? []).map((b: any) => ({ at: b.plannedAt, car: !!b.carId, made: b.createdAt })).sort((x: any, y: any) => String(x.made).localeCompare(String(y.made)));
        row.saved = all.at(-1) ?? null; row.total = all.length; row.path = p.url().replace(/[0-9a-f-]{36}/g, 'id').slice(-60);
        done += 1; await send(row, (await late(hand.picture(), 60_000)).v);
      } catch (e) { row.fell = String((e as Error)?.message ?? e).slice(0, 300); bad += 1; await send(row, await hand.picture().catch(() => null)); await late(hand.make({ do: 'reopen' }), 180_000); }
    }
    const fresh = (fs.existsSync(reports) ? fs.readdirSync(reports) : []).filter((f) => !had.has(f));
    await send({ kind: 'end', done, bad, minutes: Math.round((Date.now() - t00) / 60_000), reports: fresh.slice(0, 20), first: fresh.filter((f) => /WebKit|App/i.test(f)).slice(0, 3).map((f) => fs.readFileSync(path.join(reports, f), 'utf8').slice(0, 30_000)), ...load() });
    await w.ok('the probe went to its end', true, `rounds ${done}, ill ${bad}`);
  });
});
