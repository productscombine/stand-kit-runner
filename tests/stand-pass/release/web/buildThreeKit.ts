// release 1.5 build 3: what build3Taps.ts, build3Narrow.ts and build3Tabs.ts share over newRowsKit.ts: a touch phone, a double
// tap with a measured pause, and the layout measures (a cut field, a cut text, the audit of the narrow sweep).
import { onPageError } from '../airOff';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, webkit, devices, type Locator, type Page } from '@playwright/test';
import { ENG, OW, notices } from './newRowsKit';
import { loginViaUi } from './loginViaUi';
import { AUDIT } from './audit';

export const HEIGHT: Record<number, number> = { 320: 568, 360: 740, 375: 667, 390: 844, 412: 915 };

/**
 * A phone-width browser in a persistent profile, signed in. The pointer is a mouse: a touch pointer gets the store page on
 * stage (standEnv.ts phoneUA), and both send the same pointerdown. Every press is kept in window.__taps (time, place, target).
 */
export async function phone(baseURL: string, out: any, width = 390, extra: Record<string, unknown> = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'b3-'));
  const size = { width, height: HEIGHT[width] ?? 844 };
  const opts = { baseURL, viewport: size, hasTouch: false, locale: 'ru-RU', timezoneId: 'Europe/Moscow' };
  const ctx = ENG === 'webkit'
    ? await webkit.launchPersistentContext(dir, { ...devices['iPhone 15'], ...opts, userAgent: devices['Desktop Safari'].userAgent, ...extra })
    : await chromium.launchPersistentContext(dir, { ...devices['Desktop Chrome'], ...opts, ...extra });
  const p = ctx.pages()[0] ?? await ctx.newPage();
  await p.setViewportSize(size);
  p.setDefaultTimeout(12_000); p.setDefaultNavigationTimeout(60_000);
  await p.addInitScript(() => {
    try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch { /* private mode */ }
    document.addEventListener('pointerdown', (e) => {
      const t = e.target as Element;
      ((window as any).__taps ??= []).push([Math.round(e.timeStamp), Math.round(e.clientX), Math.round(e.clientY), (t.closest('button,a,[role=button],[role=tab]')?.textContent || t.closest('[aria-label]')?.getAttribute('aria-label') || t.tagName).trim().slice(0, 40)]);
    }, true);
  });
  onPageError(p, (e) => out.pageErrors.push(String(e).slice(0, 250)));
  p.on('response', (r) => { if (r.status() >= 400 && !/health/.test(r.url())) out.http.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
  await loginViaUi(p, OW.email, OW.password); await p.waitForTimeout(5000); await notices(p);
  return { ctx, p, close: () => ctx.close() };
}

/** Two presses at the centre of a button with a pause between them, at the app's normal motion. Returns the presses the page saw. */
export async function doubleTap(p: Page, button: Locator, pause: number) {
  await button.scrollIntoViewIfNeeded(); await p.waitForTimeout(700);
  const b = (await button.boundingBox())!;
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await p.evaluate(() => { (window as any).__taps = []; });
  // `pause` is the wanted time between the two presses: the protocol itself takes about 30 ms of it
  await p.mouse.click(x, y); await p.waitForTimeout(Math.max(0, pause - 30)); await p.mouse.click(x, y);
  await p.waitForTimeout(2500);
  const taps = await p.evaluate(() => (window as any).__taps as [number, number, number, string][]);
  return { gap: taps.length > 1 ? taps[1][0] - taps[0][0] : null, on: taps.map((t) => t[3]) };
}

/** Visible one-line inputs whose value or placeholder is wider than the room of the field: «text» needed/room. */
export const fields = (p: Page, only = '') => p.evaluate((needle) => {
  const g = document.createElement('canvas').getContext('2d')!;
  const res: { text: string; need: number; room: number }[] = [];
  for (const e of document.querySelectorAll<HTMLInputElement>('input')) {
    if (!e.getClientRects().length || /checkbox|radio|file|hidden/.test(e.type)) continue;
    const s = getComputedStyle(e); g.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const text = e.value || e.placeholder; if (!text || (needle && !text.includes(needle))) continue;
    res.push({ text: text.slice(0, 60), need: Math.round(g.measureText(text).width), room: Math.round(e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)) });
  }
  return res;
}, only);

/** Texts cut by their own box, the sideways drag, and the findings of the narrow audit that mean a text is not read whole. */
export async function layout(p: Page) {
  const cuts = await p.evaluate(() => {
    const res: string[] = []; const dots: string[] = []; // dots: «…» put by the design (a truncated line, a clamped text): told, not judged
    for (const e of document.querySelectorAll<HTMLElement>('body *')) {
      if (!e.getClientRects().length || e.closest('.sr-only') || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) continue;
      const s = getComputedStyle(e); if (s.visibility === 'hidden' || e.tagName === 'STYLE' || e.tagName === 'OPTION') continue;
      const x = e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 1 && s.overflowX !== 'visible';
      const y = e.scrollHeight > e.clientHeight + 2 && e.clientHeight > 1 && s.overflowY === 'hidden';
      const clamp = /^\d+$/.test(s.getPropertyValue('-webkit-line-clamp'));
      if (x || y) ((x && s.textOverflow !== 'ellipsis' && !clamp) || (y && !clamp) ? res : dots).push(`cut «${e.textContent!.trim().slice(0, 70)}»`);
    }
    return { drag: Math.max(0, document.documentElement.scrollWidth - window.innerWidth), list: [...new Set(res)].slice(0, 20), dots: [...new Set(dots)].slice(0, 20) };
  });
  const found = (await p.evaluate(AUDIT)) as any[];
  const audit = found.filter((f) => /word-broken|clipped|offscreen|overlap-text|page-hscroll/.test(f.kind))
    .map((f) => `${f.kind} «${String(f.a).slice(0, 40)}»${f.b ? ' x «' + String(f.b).slice(0, 30) + '»' : ''} ${f.px}px`).slice(0, 20);
  // a name in the narrow head of a card breaks where it does not fit its line (the rule of 1.5): said, not judged here
  return { ...cuts, audit, long: found.filter((f) => /^word-(long|narrow)$/.test(f.kind)).map((f) => `${f.kind} «${String(f.a).slice(0, 40)}» ${f.extra}`).slice(0, 20) };
}
