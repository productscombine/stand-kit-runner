// The clock walk (../clockWalk.ts) on the site: a phone is a browser profile of its own, its clock is the Date of the page, moved by a mark
// the profile keeps, so it stays moved after the app is closed and opened. Output <STAND_PASS_OUT>/last-clock-<engine>.json.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BrowserContext, Page } from '@playwright/test';
import { test } from '../shard';
import { clockWalk, type Phone } from '../clockWalk';
import { api, device, go, notices, seedClient, uniq, OW, DIR, ENG } from './newRowsKit';
import { J } from '../samplePhoto';

/** Runs in the page before the app: every «now» is the machine's now plus the minutes of the mark. */
function movedDate(mark: string): void {
  const Real = Date;
  const now = (): number => { let min = 0; try { min = Number(localStorage.getItem(mark)) || 0; } catch { /* a page with no storage */ } return Real.now() + min * 60_000; };
  window.Date = new Proxy(Real, {
    construct: (t, args, nt) => Reflect.construct(t, args.length ? args : [now()], nt),
    get: (t, key) => (key === 'now' ? now : Reflect.get(t, key)),
  });
}
const MARK = 'walk-clock-minutes';

test('the clock of the phone between two words of one checklist item', { tag: ['@screens-orders', '@app-core'] }, async ({ baseURL }) => {
  test.setTimeout(3_000_000);
  const out: any = { what: 'last-clock', engine: ENG, sha: process.env.P14_SHA ?? '', startedAt: new Date().toISOString(), checks: [], notes: [], pageErrors: [], http: [] };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clock-'));
  let shift = 0; let offline = false; let now: { ctx: BrowserContext; p: Page } | null = null;
  const setMark = (p: Page) => p.evaluate(([k, v]) => localStorage.setItem(k, v), [MARK, String(shift)] as const);
  const phone: Phone = {
    name: ENG, dir: DIR, photo: J, studioId: OW.studioId, api, seedClient, uniq, go,
    open: async (again) => {
      const d = await device(baseURL!, out, { dir, login: !again, init: (p) => p.addInitScript(movedDate, MARK).then(() => {}) });
      now = d;
      if (again) {
        await d.p.goto('/version.json'); await setMark(d.p); // the clock stands before the app starts
        await d.ctx.setOffline(offline);
        await d.p.goto('/'); await d.p.waitForTimeout(5000); await notices(d.p);
      }
      return { p: d.p, close: async () => { now = null; await d.close(); } };
    },
    second: () => device(baseURL!, out),
    network: async (on) => { offline = !on; await now?.ctx.setOffline(offline); },
    moveClock: async (minutes) => { shift = minutes; if (now) await setMark(now.p); },
    restoreClock: async () => { shift = 0; if (now) await setMark(now.p).catch(() => {}); },
  };
  await clockWalk(phone, out);
});
