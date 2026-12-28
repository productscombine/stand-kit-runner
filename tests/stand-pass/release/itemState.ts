// The word an item of the stage checklist holds (OrderStageChecklistScreen.tsx). Its two buttons say it by their fill alone, no role
// or aria tells it: read as the browser computes it, never by a class (the classes go with every change of the design tokens).
import type { Locator } from '@playwright/test';

export type ItemState = 'done' | 'na' | 'none';
export type Look = { ground: string; ink: string };

/** Pure: idle, both buttons stand on one ground; the pressed one has a ground of its own and white ink. Anything else is said, never read as «none». */
export function stateOf(done: Look, na: Look): ItemState {
  if (done.ground === na.ground && done.ink === na.ink) return 'none';
  const white = (x: Look) => /^rgba?\(255, 255, 255\b/.test(x.ink);
  if (done.ground === na.ground || white(done) === white(na)) throw new Error(`the buttons of the checklist item tell no state: «Готово» ${JSON.stringify(done)}, «Не применимо» ${JSON.stringify(na)}`);
  return white(done) ? 'done' : 'na';
}

const look = (l: Locator): Promise<Look> => l.evaluate((el) => { const s = getComputedStyle(el); return { ground: s.backgroundColor, ink: s.color }; });
const DONE = { name: 'Готово', exact: true }; const NA = { name: 'Не применимо', exact: true };

/** The state of the item whose card is `card`. */
export const itemState = async (card: Locator): Promise<ItemState> => stateOf(await look(card.getByRole('button', DONE)), await look(card.getByRole('button', NA)));

/** How many items of the open checklist are ticked: the n-th «Готово» and the n-th «Не применимо» are one item (the «Готово» of the screen itself stands last). */
export async function tickedItems(p: { getByRole: (role: 'button', o: { name: string; exact: boolean }) => Locator }): Promise<number> {
  let n = 0;
  for (let i = 0; i < await p.getByRole('button', NA).count(); i++) if (stateOf(await look(p.getByRole('button', DONE).nth(i)), await look(p.getByRole('button', NA).nth(i))) === 'done') n += 1;
  return n;
}
