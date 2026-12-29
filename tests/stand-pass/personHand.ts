// The hand of a walk by a person's eye (person-eye-2712: does a model go through the app as a person). A model on a
// laptop sees a picture of the screen and names the next press; this file makes the picture and the press on the three targets
// of kit.ts. Every place is a share of the picture (0 to 1), so nobody has to know the size of a screen. The pictures go through
// the closed door (cloudflare/stand-inputs) and never into the log or the report of the job: the runner repository is public.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type { Page } from '@playwright/test';
import { isIos, isNative } from './kit';
import { adb } from './android';
import { cutOff, killed } from './phoneHand';
import type { IosPage } from './ios/page';
import { adbPath } from './standPass';
import { SEAT_ROLES, enterAs } from './personSeat';
import { makePay, makeRate, makeShift, onSite, siteWord } from './personShift';

export type Press = {
  do: 'tap' | 'twice' | 'hold' | 'swipe' | 'type' | 'choose' | 'back' | 'wait' | 'offline' | 'online' | 'reopen' | 'as' | 'scene' | 'site' | 'end';
  x?: number; y?: number; toX?: number; toY?: number; text?: string; clear?: boolean; ms?: number; reached?: boolean; finds?: number;
};
export type Shot = { png: Buffer; note: string | null; end?: boolean };
/** How long the hand waits for one press: past it the eye is gone and the walk ends as not walked. */
export const PRESS_WAIT_MS = 600_000;
/** How long a step tries to send its picture and note: less than the 240 s the eye waits for them (NEXT_MS of its tool). */
export const SHOW_MS = 200_000;
const NEEDS_PLACE = new Set(['tap', 'twice', 'hold', 'swipe']);
const KINDS = new Set(['tap', 'twice', 'hold', 'swipe', 'type', 'choose', 'back', 'wait', 'offline', 'online', 'reopen', 'as', 'scene', 'site', 'end']);
const share = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1;

/** Pure: a press the hand can make, or the reason it cannot. */
export function pressFault(c: Press | null | undefined): string | null {
  if (!c || !KINDS.has(c.do)) return `no such press «${String((c as Press | null)?.do)}»`;
  if (NEEDS_PLACE.has(c.do) && !(share(c.x) && share(c.y))) return 'x and y are shares of the picture, 0 to 1';
  if (c.do === 'swipe' && !(share(c.toX) && share(c.toY))) return 'toX and toY are shares of the picture, 0 to 1';
  if ((c.do === 'type' || c.do === 'choose') && typeof c.text !== 'string') return `${c.do} needs the text`;
  if (c.do === 'scene' && !['shift', 'pay', 'rate'].includes(String(c.text))) return 'scene needs: shift, pay or rate';
  if (c.do === 'site' && !siteWord(String(c.text ?? ''))) return 'site "<check>" or site "<check>|done, na or pending|<words>"';
  if (c.do === 'as' && !Object.hasOwn(SEAT_ROLES, String(c.text))) return `as needs one of: ${Object.keys(SEAT_ROLES).join(', ')}`;
  return null;
}

const deviceSize = (): { w: number; h: number } => {
  const [, w, h] = /(\d+)x(\d+)\s*$/.exec(adb('shell', 'wm', 'size').trim()) ?? [];
  return { w: Number(w), h: Number(h) };
};
/** What only a page over CDP has. The iPhone's page has none of it and takes its own branch before every use. */
type OverCdp = {
  mouse: { wheel: (dx: number, dy: number) => Promise<void> };
  keyboard: { insertText: (text: string) => Promise<void> };
  locator: (css: string) => { fill: (text: string, o: { timeout: number }) => Promise<void>; selectOption: (o: { index: number }, w: { timeout: number }) => Promise<unknown> };
  viewportSize: () => { width: number; height: number } | null;
  context: () => { setOffline: (off: boolean) => Promise<void>; newCDPSession: (p: Page) => Promise<{ send: (method: string, params: unknown) => Promise<unknown> }> };
};
const point = { type: 'pointer', id: 'finger', parameters: { pointerType: 'touch' } };
const down = { type: 'pointerDown', button: 0 }, up = { type: 'pointerUp', button: 0 };
const pause = (duration: number) => ({ type: 'pause', duration });

/** One hand for one target. */
export function handOf(p: Page) {
  const ios = isIos(p), phone = isNative(p) && !ios;
  const iphone = p as unknown as IosPage;
  const cdp = p as unknown as OverCdp;
  let off = false;
  let sharp = false;
  // walk-net-cut-2912: a rented Mac stood still for 80 to 150 s in every walk; the page did not say its size for 120 s and the walk ended there. The screen of an iPhone is read once.
  let screen: { w: number; h: number } | null = null;
  const size = async (): Promise<{ w: number; h: number }> => {
    if (phone) return deviceSize();
    if (ios && screen) return screen;
    const [w, h] = await p.evaluate(() => (window.screen.width && /iPhone/.test(navigator.userAgent) ? [window.screen.width, window.screen.height] : [window.innerWidth, window.innerHeight]));
    return (screen = { w, h });
  };
  /** The path of the page, or null and a word for the eye: a page that stands still is seen on the next picture, the walk goes on. */
  const where = async (ms = 15_000): Promise<{ path: string | null; still: string | null }> => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<{ path: null; still: string }>((d) => { t = setTimeout(() => d({ path: null, still: `the page gave no answer for ${ms / 1000} s: wait 20000 and look again, then say whether it moves` }), ms); });
    try { return await Promise.race([p.evaluate(() => location.pathname).then((path) => ({ path, still: null }), () => ({ path: null, still: null })), late]); } finally { clearTimeout(t); }
  };
  const finger = async (actions: Record<string, unknown>[]) => { await iphone.driver.performActions([{ ...point, actions }]); await iphone.driver.releaseActions(); };
  /** The whole screen as a person sees it, the keyboard too; the page of the browser on the web. */
  const picture = async (): Promise<Buffer> => {
    if (ios) return Buffer.from(await iphone.driver.takeScreenshot(), 'base64');
    if (phone) return execFileSync(adbPath(), ['exec-out', 'screencap', '-p'], { maxBuffer: 1e8, timeout: 60_000 });
    // twice the points, or the small words of a phone's width cannot be read
    if (!sharp) { const s = await cdp.context().newCDPSession(p); await s.send('Emulation.setDeviceMetricsOverride', { ...cdp.viewportSize(), deviceScaleFactor: 2, mobile: false }); sharp = true; }
    return p.screenshot();
  };
  const make = async (c: Press): Promise<string | null> => {
    const { w, h } = await size();
    const x = Math.round((c.x ?? 0) * w), y = Math.round((c.y ?? 0) * h), tx = Math.round((c.toX ?? 0) * w), ty = Math.round((c.toY ?? 0) * h);
    const at = (ax: number, ay: number, duration = 0) => ({ type: 'pointerMove', duration, origin: 'viewport', x: ax, y: ay });
    switch (c.do) {
      case 'tap': case 'twice':
        for (let n = c.do === 'twice' ? 2 : 1; n > 0; n -= 1) {
          if (ios) await finger([at(x, y), down, pause(50), up]);
          else if (phone) adb('shell', 'input', 'tap', String(x), String(y));
          else await p.mouse.click(x, y);
        }
        return null;
      case 'hold':
        if (ios) await finger([at(x, y), down, pause(900), up]);
        else if (phone) adb('shell', 'input', 'swipe', String(x), String(y), String(x), String(y), '900');
        else { await p.mouse.move(x, y); await p.mouse.down(); await p.waitForTimeout(900); await p.mouse.up(); }
        return null;
      case 'swipe':
        if (ios) await finger([at(x, y), down, pause(60), at(tx, ty, 450), up]);
        else if (phone) adb('shell', 'input', 'swipe', String(x), String(y), String(tx), String(ty), '450');
        else { await p.mouse.move(x, y); await cdp.mouse.wheel(x - tx, y - ty); } // a person at a browser turns the wheel
        return null;
      case 'type': {
        // the letters go into the field that holds the cursor, as a keyboard gives them: no field in focus, no letters
        const held = await p.evaluate((clear) => {
          const e = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
          if (!e || !/^(INPUT|TEXTAREA)$/.test(e.tagName)) return null;
          if (clear) e.select?.();
          return e.type;
        }, Boolean(c.clear));
        if (held === null) return 'nothing was typed: no field holds the cursor, press the field first';
        // a field of a date takes no letters: a browser fills it from its own calendar, and here by the whole value
        if (!ios && /^(date|time|month|datetime-local)$/.test(held)) { await cdp.locator(':focus').fill(c.text!, { timeout: 5000 }); return null; }
        if (!ios) { await cdp.keyboard.insertText(c.text!); return null; }
        const el = await iphone.driver.executeScript('return document.activeElement;', []) as Record<string, string>;
        const id = Object.values(el ?? {})[0];
        if (c.clear) await iphone.driver.elementClear(id);
        await iphone.driver.elementSendKeys(id, c.text!);
        return null;
      }
      case 'choose': {
        // the list of a browser is drawn over the page, a press at its line falls through to the form: the line is taken by its words
        if (ios || phone) return 'choose is for the site: on a phone press the line of the list';
        const lines = await p.evaluate(() => { const e = document.activeElement as HTMLSelectElement | null; return e?.tagName === 'SELECT' ? [...e.options].map((o) => o.text.trim()) : null; });
        if (!lines) return 'no list is open: press the list first';
        const n = lines.findIndex((l) => l === c.text!.trim());
        if (n < 0) return `the list has no such line, it has: ${lines.slice(0, 40).join(' | ')}`;
        await cdp.locator(':focus').selectOption({ index: n }, { timeout: 5000 });
        await p.keyboard.press('Escape').catch(() => null);
        return null;
      }
      case 'back':
        if (phone) adb('shell', 'input', 'keyevent', '4');
        else if (ios) await finger([at(2, Math.round(h / 2)), down, pause(60), at(Math.round(w * 0.8), Math.round(h / 2), 350), up]);
        else await p.goBack();
        return null;
      case 'wait': await p.waitForTimeout(Math.min(Math.max(c.ms ?? 2000, 0), 30_000)); return null;
      case 'offline': case 'online': {
        const want = c.do === 'offline';
        if (phone) adb('shell', 'cmd', 'connectivity', 'airplane-mode', want ? 'enable' : 'disable');
        else if (!ios) await cdp.context().setOffline(want);
        else if (want) await cutOff(p);
        else if (off) { await p.reload(); off = false; return 'the page was loaded again: on this iPhone only that brings the network back'; }
        off = want;
        return null;
      }
      case 'as': {
        if (off) return 'the network is off: turn it on first, a sign-in needs it';
        return await enterAs(p, c.text!);
      }
      case 'scene': return await (c.text === 'pay' ? makePay() : c.text === 'rate' ? makeRate() : makeShift());
      case 'site': return await onSite(c.text ?? '');
      case 'reopen':
        off = false;
        return await killed(p);
      default: return null;
    }
  };
  return { size, picture, where, make, target: ios ? 'ios' : phone ? 'app' : 'web' };
}

type Relay = { url: string; run: string; key: string };
/** The way to the eye, written by the fetch of the inputs only for a run of this very spec; none = nobody looks. */
export function relayOf(env = process.env): Relay | null {
  if (!env.RUNNER_TEMP) return null;
  const f = path.join(env.RUNNER_TEMP, 'stand-inputs/person.json');
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) as Relay : null;
}

/** The two ends of the way: a picture goes out with its note, a press comes back. An error names a code, never the address. */
export function wayTo(r: Relay, { ask = fetch, nap = (ms: number) => new Promise<void>((d) => setTimeout(d, ms)), now = Date.now } = {}) {
  const at = (f: string) => `${r.url}/person/${r.run}/${f}`;
  const headers = { Authorization: `Bearer ${r.key}` };
  // walk-net-cut-2912: a machine of GitHub had no net for a minute, five tries were spent in 73 s and a walk of 50 min ended there. A cut net is waited out as long as the eye waits;
  // a door that refuses (4xx) is no cut net and ends it after five tries as before.
  const put = async (file: string, body: Buffer, end: number): Promise<void> => {
    let last: string; let refused = 0;
    for (;;) {
      try {
        const res = await ask(at(file), { method: 'PUT', headers, body: new Uint8Array(body), redirect: 'error', signal: AbortSignal.timeout(20_000) }); if (res.ok) return;
        last = `HTTP ${res.status}`; if (res.status >= 400 && res.status < 500 && ![408, 429].includes(res.status)) refused += 1;
      } catch { last = 'no answer'; }
      if (refused >= 5 || now() >= end) throw new Error(`person: the picture did not go out: ${last}`);
      await nap(2000);
    }
  };
  return {
    // the note goes after the picture: the eye looks for the note, so it never reads half a step
    show: async (n: number, png: Buffer, note: Record<string, unknown>) => { const end = now() + SHOW_MS; await put(`shot-${n}.png`, png, end); await put(`shot-${n}.json`, Buffer.from(JSON.stringify({ n, ...note })), end); },
    next: async (n: number): Promise<Press | null> => {
      for (const end = now() + PRESS_WAIT_MS; now() < end; await nap(1000)) {
        try { const res = await ask(at(`cmd-${n}.json`), { headers, redirect: 'error', signal: AbortSignal.timeout(20_000) }); if (res.ok) return await res.json() as Press; } catch { /* asked again */ }
      }
      return null;
    },
  };
}
