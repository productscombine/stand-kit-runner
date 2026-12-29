// release 1.5 build 3 on the APK: what buildThreeTaps.ts and buildThreeNarrow.ts share over newRowsKit.ts: the width of the
// device itself (an emulated one is lost after the first screenshot), a double tap of real touch events with a measured
// pause, and the layout measures (a cut field, a cut text, the audit of the narrow sweep). Ported from the web walk of build 3.
import { type Locator, type Page } from '@playwright/test';
import { adb } from './android';
import { deviceSizes } from '../deviceSize';
import { AUDIT } from './narrow/audit';

export const HEIGHT: Record<number, number> = { 320: 568, 340: 800, 360: 740, 390: 844, 412: 915 };

/** Density 480 (1 css px = 3 device px); the device height is corrected until the WebView is `w` x `h` css px. */
export async function setSize(p: Page, w: number, h = HEIGHT[w] ?? 844) {
  const facts = () => p.evaluate(() => [window.innerWidth, window.innerHeight]);
  let tall = h * 3 + 250;
  let got = [0, 0];
  await deviceSizes();
  adb('shell', 'wm', 'density', '480');
  for (let turn = 0; turn < 4; turn++) {
    adb('shell', 'wm', 'size', `${w * 3}x${tall}`);
    for (let i = 0; i < 12; i++) { await p.waitForTimeout(400); got = await facts(); if (got[0] === w && Math.abs(got[1] - h) <= 2) break; }
    if (got[0] === w && Math.abs(got[1] - h) <= 2) break;
    tall += (h - got[1]) * 3;
  }
  await p.waitForTimeout(500);
  if (got[0] !== w) throw new Error(`viewport is ${got.join('x')}, asked ${w}x${h}`);
  return got;
}
export const resetSize = () => { adb('shell', 'wm', 'size', 'reset'); adb('shell', 'wm', 'density', 'reset'); };

/** Two touches at the centre of a button with a pause between them, at the app's normal motion. Returns the presses the page saw. */
export async function doubleTap(p: Page, button: Locator, pause: number) {
  await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await button.scrollIntoViewIfNeeded(); await p.waitForTimeout(900);
  // a slow phone lays the screen out after the look: a place where another part lies over the button is looked for again
  for (let k = 0; k < 5; k++) {
    const clear = await button.evaluate((e) => { const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && e.contains(t); });
    if (clear) break;
    await button.evaluate((e) => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(1500);
  }
  const b = (await button.boundingBox())!;
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await p.evaluate(() => {
    const w = window as any; w.__taps = [];
    if (w.__tapsOn) return; w.__tapsOn = true;
    document.addEventListener('pointerdown', (e) => {
      const t = e.target as Element;
      w.__taps.push([Math.round(e.timeStamp), Math.round(e.clientX), Math.round(e.clientY), (t.closest('button,a,[role=button],[role=tab]')?.textContent || t.closest('[aria-label]')?.getAttribute('aria-label') || t.tagName).trim().slice(0, 40)]);
    }, true);
  });
  const s = await p.context().newCDPSession(p);
  const tap = async () => { await s.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await s.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  // `pause` is the wanted time between the two presses: the protocol itself takes some of it
  const t0 = Date.now(); await tap(); await p.waitForTimeout(Math.max(0, pause - (Date.now() - t0) - 40)); await tap();
  await p.waitForTimeout(2500); await s.detach().catch(() => {});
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
