// «Сформировать акт» ends when the app itself opens «Завершение осмотра»: before that it reads the papers of the order, builds the act and
// prints it, which takes a slow stand a minute and more. A walk that left the checklist after a fixed pause was taken back by that screen
// from the order it had gone to, and then found no stage to press. So the walk stays until the screen has come.
import type { ConsoleMessage, Page } from '@playwright/test';

export const INSPECTION_END_MS = 180_000;
/** The act may be refused for a moment (a photo that did not load) and the app says «…повторите» or «Попробуйте позже»: a person presses again, so does the walk. */
export const AGAIN = /повторите|попробуйте (позже|через)/i;
const AGAIN_MAX = 2;

/** What one line of the app's document journal says of the act: «annex issue.refused photo-race»; '' for any other line. */
export function actLine(text: string): string {
  const at = text.indexOf('[doc-event] ');
  if (at < 0) return '';
  try {
    const e = JSON.parse(text.slice(at + 12)) as Record<string, unknown>;
    const why = [e.status, e.reasons, e.reason, e.why, e.list].filter((x) => x !== undefined && x !== null).map(String).join(' ');
    return `${String(e.event).replace(/^doc\./, '')}${why ? ' ' + why : ''}`.slice(0, 60);
  } catch { return ''; }
}

/** Waits for the screen after the inspection of this order; throws with what the app said meanwhile when it does not come. Returns the seconds. */
export async function inspectionEnds(p: Page, oid: string, ms = INSPECTION_END_MS): Promise<number> {
  const from = Date.now(); const told: string[] = []; const acts: string[] = []; let again = 0; // a toast lives for seconds, so it is read on the way: «N s: words»
  const secs = () => Math.round((Date.now() - from) / 1000);
  const words = (css: string) => p.locator(css).allInnerTexts().then((a) => a.map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean), () => [] as string[]);
  const onLine = (m: ConsoleMessage) => { const l = actLine(m.text()); if (l) acts.push(`${secs()} s ${l}`); };
  p.on('console', onLine);
  try {
    while (new URL(p.url()).pathname !== `/orders/${oid}/inspection/complete`) {
      const toasts = await words('[data-sonner-toast]');
      for (const w of toasts) if (!told.some((x) => x.endsWith(w))) told.push(`${secs()} s: ${w}`);
      if (again < AGAIN_MAX && toasts.some((w) => AGAIN.test(w))) {
        await p.locator('[data-sonner-toast]').first().waitFor({ state: 'hidden', timeout: 20_000 }).catch(() => {}); // the words of THIS press are read, not of the last one
        again += 1; told.push(`${secs()} s: pressed again`);
        await p.getByRole('button', { name: /Сформировать акт/ }).first().click({ timeout: 10_000 }).catch(() => {}); // gone = the app went on by itself
      }
      if (Date.now() - from > ms) {
        const open = await words('[role=alertdialog], [role=dialog]');
        throw new Error(`the inspection did not end in ${ms / 1000} s: said [${told.join('; ') || 'nothing'}], open window [${open.join('; ').slice(0, 60) || 'none'}], act [${acts.slice(-4).join('; ') || 'no line'}], still on ${new URL(p.url()).pathname}`);
      }
      await p.waitForTimeout(500);
    }
    return secs();
  } finally { p.off('console', onLine); }
}
