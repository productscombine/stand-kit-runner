// release 1.5 build 4 on the APK: touches of the finger itself over CDP (a tap, a hold, a swipe), what buildFourLayers.ts and
// buildFourText.ts share over buildThreeKit.ts.
import type { Page } from '@playwright/test';

/** One finger from the first point through the rest, staying `hold` ms before it moves or lifts, `step` ms per move. */
export async function touch(p: Page, points: [number, number][], hold = 40, step = 16) {
  const s = await p.context().newCDPSession(p);
  const at = ([x, y]: [number, number]) => [{ x: Math.round(x), y: Math.round(y) }];
  await s.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(points[0]) });
  await p.waitForTimeout(hold);
  for (const pt of points.slice(1)) { await s.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(pt) }); await p.waitForTimeout(step); }
  await s.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await s.detach().catch(() => {});
}
export const tapAt = async (p: Page, x: number, y: number) => { await touch(p, [[x, y]]); await p.waitForTimeout(1200); };
export const holdAt = async (p: Page, x: number, y: number) => { await touch(p, [[x, y]], 800); await p.waitForTimeout(800); };
/** A straight swipe from a point by (dx, dy) in 12 moves. */
export async function swipeBy(p: Page, x: number, y: number, dx: number, dy: number, step = 16) {
  await touch(p, Array.from({ length: 13 }, (_, i) => [x + (dx * i) / 12, y + (dy * i) / 12] as [number, number]), 40, step);
  await p.waitForTimeout(1400);
}
