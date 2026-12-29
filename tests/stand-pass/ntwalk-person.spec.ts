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
    // the processes of the simulator's page, and what each of them does at this moment
    const stacks = () => { const l = sh('ps', ['axo', 'pid,etime,pcpu,rss,comm']).split('\n').filter((x) => /WebKit\.(WebContent|GPU)|App\.app\/App/.test(x)); return { ps: l.join('\n').slice(0, 3000), of: l.sort((x, y) => Number(y.trim().split(/\s+/)[2]) - Number(x.trim().split(/\s+/)[2])).slice(0, 4).map((x) => { const pid = x.trim().split(/\s+/)[0]; return { who: x.trim().slice(0, 160), text: sh('sample', [pid, '4', '-mayDie'], 90_000).slice(0, 24_000) }; }) }; };
    for (let k = 1; k <= 44 && Date.now() - t00 < TILL_MS; k += 1) {
      const row: Record<string, unknown> = { kind: 'tick', k, at: new Date().toISOString() };
      try {
        await go(p, '/clients/create', 1200);
        row.field = await spot('#phone'); await p.waitForTimeout(900);
        row.typed = await late(hand.make({ do: 'type', text: `90055501${String(10 + k)}` }), 120_000).then((r) => r.e ?? r.ms); await p.waitForTimeout(400);
        const was = await late(p.evaluate(LOOK as any), 15_000); row.before = was.v ?? was.e;
        row.tick = await late(hand.make({ do: 'tap', x: 577 / 644, y: 838 / 1398 }), 150_000).then((r) => r.e ?? r.ms);
        const one = await late(p.evaluate(LOOK as any), 15_000); row.look = one.v ?? one.e; row.ms = one.ms;
        const ill = !one.v || (one.v as any).frame === null; row.ill = ill; done += 1;
        if (ill) { bad += 1; row.stacks = stacks(); Object.assign(row, load()); }
        const kept = ill ? null : await late(p.evaluate(() => ({ phone: (document.querySelector('#phone') as HTMLInputElement)?.value, focus: document.activeElement?.id ?? '' })), 15_000); row.kept = kept?.v ?? kept?.e;
        await send(row, ill || k % 11 === 1 ? (await late(hand.picture(), 60_000)).v : null);
        if (ill) for (let j = 1; j <= 14; j += 1) { await p.waitForTimeout(8000); const l = await late(p.evaluate(LOOK as any), 15_000); await send({ kind: 'after', k, j, look: l.v ?? l.e, ms: l.ms, ...(j === 3 ? { stacks: stacks() } : {}) }); if (l.v && (l.v as any).frame !== null) break; if (j === 14) await late(hand.make({ do: 'reopen' }), 180_000); }
        await go(p, '/clients', 500);
      } catch (e) { row.fell = String((e as Error)?.message ?? e).slice(0, 300); row.stacks = stacks(); bad += 1; await send(row, null); await late(hand.make({ do: 'reopen' }), 180_000); }
    }
    const fresh = (fs.existsSync(reports) ? fs.readdirSync(reports) : []).filter((f) => !had.has(f));
    await send({ kind: 'end', done, bad, minutes: Math.round((Date.now() - t00) / 60_000), reports: fresh.slice(0, 20), first: fresh.filter((f) => /WebKit|App/i.test(f)).slice(0, 3).map((f) => fs.readFileSync(path.join(reports, f), 'utf8').slice(0, 30_000)), ...load() });
    await w.ok('the probe went to its end', true, `rounds ${done}, ill ${bad}`);
  });
});
