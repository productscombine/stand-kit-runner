// «Сформировать акт» ends when the app itself opens «Завершение осмотра»: before that it reads the papers of the order, builds the act and
// prints it, which takes a slow stand a minute and more. A walk that left the checklist after a fixed pause was taken back by that screen
// from the order it had gone to, and then found no stage to press. So the walk stays until the screen has come.
import type { Page } from '@playwright/test';

export const INSPECTION_END_MS = 180_000;

/** Waits for the screen after the inspection of this order; throws with the words on the screen when it does not come. Returns the seconds. */
export async function inspectionEnds(p: Page, oid: string, ms = INSPECTION_END_MS): Promise<number> {
  const from = Date.now();
  try { await p.waitForURL((u) => u.pathname === `/orders/${oid}/inspection/complete`, { timeout: ms }); } catch {
    const t = (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(-220);
    throw new Error(`the inspection did not end in ${ms / 1000} s, still on ${new URL(p.url()).pathname}: ${t}`);
  }
  return Math.round((Date.now() - from) / 1000);
}
