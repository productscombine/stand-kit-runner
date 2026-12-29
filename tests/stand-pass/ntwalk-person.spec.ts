// A trial, never merged (row 155 of 1.5): «Зарплата» then «Заказы», many times. After each change the page is asked whether it still
// draws (a frame of its own) and the screen is weighed; when it is silent or white, the log of the simulator is taken.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { test } from './kit';
import { dismissNotices, orderWalk, pairOwner } from './ordersWalk';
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
    await send({ kind: 'start', role: await hand.make({ do: 'as', text: 'manager' }).catch((e) => String(e).slice(0, 200)), mac: sh('sysctl', ['-n', 'machdep.cpu.brand_string', 'hw.ncpu', 'hw.memsize']).trim(), ...load() });
    await dismissNotices(p).catch(() => null);
    const sizes = await p.evaluate(FEEL as any); const aim = await p.evaluate(PLACE as any, 'Клиенты') as { y: number; high: number } | null; const tried = await press('Клиенты'); await p.waitForTimeout(800);
    const felt = await p.evaluate(() => (window as any).__felt as number | null); if (aim && typeof felt === 'number') shift = Math.round(aim.y * aim.high - felt);
    await send({ kind: 'shift', sizes, aim, tried, felt, shift }, await hand.picture());
    let bad = 0; let done = 0;
    for (let k = 1; k <= ROUNDS && Date.now() - t00 < TILL_MS; k += 1) {
      const row: Record<string, unknown> = { kind: 'round', k, at: new Date().toISOString() };
      try {
        // the first visit of «Заказы» after a start of the app, as in the walk; every fifth round goes on warm
        if (k % 5) { row.start = await late(hand.make({ do: 'reopen' }), 180_000).then((r) => r.e ?? r.ms); await p.waitForTimeout(2500); await dismissNotices(p).catch(() => null); }
        for (let j = 0; j < 4 && typeof await press('Далее') === 'number'; j += 1) await p.waitForTimeout(700);
        row.studio = await press('Студия'); await p.waitForTimeout(1500);
        row.pay = await press('Зарплата'); await p.waitForTimeout(1500);
        row.plan = await press('График выплат'); await p.waitForTimeout(1200);
        row.save = await press('Сохранить'); await p.waitForTimeout(700);
        row.first = await press('Заказы');
        const one = await late(p.evaluate(LOOK as any), 15_000); row.look1 = one.v ?? one.e; row.look1ms = one.ms;
        const png1 = await late(hand.picture(), 60_000); row.png1 = png1.v?.length ?? png1.e;
        row.second = await press('Заказы'); await p.waitForTimeout(1500);
        const two = await late(p.evaluate(LOOK as any), 15_000); row.look2 = two.v ?? two.e; row.look2ms = two.ms;
        const png2 = await late(hand.picture(), 60_000); row.png2 = png2.v?.length ?? png2.e;
        const frameless = (v: unknown) => !v || (v as { frame: number | null }).frame === null;
        const thin = (b: Buffer | null) => !b || b.length < 160_000;
        const ill = frameless(one.v) || frameless(two.v) || thin(png1.v) || thin(png2.v);
        row.ill = ill; done += 1;
        await send(row, ill || k % 10 === 1 ? png2.v ?? png1.v : null);
        if (ill) {
          bad += 1; const from = new Date(Date.parse(String(row.at)) - 30_000);
          await send({ kind: 'load', k, ...load(), ps: sh('ps', ['axo', 'pid,etime,rss,comm']).split('\n').filter((l) => /WebKit|App\.app/.test(l)).join('\n') });
          for (let j = 1; j <= 8; j += 1) { await p.waitForTimeout(8000); const l = await late(p.evaluate(LOOK as any), 15_000); const pic = await late(hand.picture(), 60_000); await send({ kind: 'after', k, j, look: l.v ?? l.e, ms: l.ms, png: pic.v?.length ?? pic.e }, pic.v); if (!frameless(l.v) && !thin(pic.v)) break; }
          if (bad <= 4) {
            const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${d.toTimeString().slice(0, 8)}`;
            const text = sh('xcrun', ['simctl', 'spawn', process.env.IOS_UDID!, 'log', 'show', '--start', day(from), '--style', 'compact', '--info', '--predicate', 'process CONTAINS "WebKit" OR process == "App" OR eventMessage CONTAINS[c] "jetsam" OR eventMessage CONTAINS[c] "webkit"'], 240_000);
            const lines = text.split('\n'); const word = /error|fault|crash|terminat|jetsam|memory|unrespons|hang|exit|suspend|assert|GPU|timed? ?out|killed|freez|visib/i;
            await send({ kind: 'log', k, all: lines.length, lines: lines.filter((l) => word.test(l)).slice(-1500).map((l) => l.slice(0, 300)), tail: lines.slice(-200).map((l) => l.slice(0, 300)) });
          }
        }
      } catch (e) { row.fell = String((e as Error)?.message ?? e).slice(0, 300); await send(row, await hand.picture().catch(() => null)); }
    }
    const fresh = (fs.existsSync(reports) ? fs.readdirSync(reports) : []).filter((f) => !had.has(f));
    await send({ kind: 'end', done, bad, minutes: Math.round((Date.now() - t00) / 60_000), reports: fresh.slice(0, 20), first: fresh.filter((f) => /WebKit|App/i.test(f)).slice(0, 3).map((f) => fs.readFileSync(path.join(reports, f), 'utf8').slice(0, 30_000)), ...load() });
    await w.ok('the probe went to its end', true, `rounds ${done}, ill ${bad}`);
  });
});
