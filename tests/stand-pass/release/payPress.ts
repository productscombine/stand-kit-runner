// «Выплатить сотруднику» as a person presses it. When the server did not answer, the app says so and asks for the button once more (one
// key per press: a second payout does not come). The walk does what it is told, twice at most, and says the words it was told.
import type { Locator, Page } from '@playwright/test';

const PRESSES = 3;

/** Presses until the sheet of the payout closes. Returns the words of every refusal (`TOLD` lines of the log); throws them when the third press is refused too. */
export async function pressPay(p: Page, pay: Locator): Promise<string[]> {
  const said: string[] = [];
  await p.waitForTimeout(600); // a layer refuses a press at the place of the tap that opened it for its first 350 ms (ui/justOpened.ts)
  for (let k = 0; k < PRESSES; k += 1) {
    await pay.click({ timeout: 20_000 });
    const closed = pay.waitFor({ state: 'hidden', timeout: 25_000 }).then(() => '', () => { throw new Error('the sheet of the payout stays after the press, and no word why'); });
    closed.catch(() => {});
    const refused = p.locator('[data-sonner-toast]').filter({ hasText: 'Выплата не подтверждена' }).last();
    const word = await Promise.race([closed, refused.waitFor({ timeout: 25_000 }).then(() => refused.innerText(), () => closed)]);
    if (!word) return said.map((w) => `told «${w}»`);
    said.push(word.replace(/\s+/g, ' '));
    if (k < PRESSES - 1) await refused.waitFor({ state: 'hidden', timeout: 25_000 }).catch(() => {}); // the word of this press is not read as the next one's
  }
  throw new Error(`the payout was refused ${PRESSES} times: ${said.join(' | ')}`);
}
