// kit-red-groups-1-5-2612: the walks pick a service at step 2 of the order wizard in one way. The list under the search is laid out
// anew by every letter, and on a slow machine a press falls beside the row it was aimed at. The list is let stand still first; a press
// that brought no service is made once more, as a person makes it, and said aloud. Two presses with no service = the walk is red and
// says what the screen showed.
import type { Page } from '@playwright/test';

const STILL_MS = 700;

/** The search is filled already. Ends with the service in the order (the block «Услуги в заказе»). */
export async function pickService(p: Page, name: RegExp = /Мойка.*₽/): Promise<void> {
  const row = p.getByRole('button', { name }).first();
  const inOrder = p.getByText('Услуги в заказе').first();
  const came = (timeout: number) => inOrder.waitFor({ timeout }).then(() => true, () => false);
  const screen = async () => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 260);
  await row.waitFor({ timeout: 20_000 });
  await p.waitForTimeout(STILL_MS);
  await row.click({ timeout: 15_000 });
  if (await came(10_000)) return;
  console.log('SERVICE PRESSED AGAIN: the first press brought nothing into the order');
  if (await row.isVisible().catch(() => false)) await row.click({ timeout: 15_000 });
  if (!await came(20_000)) throw new Error(`the service did not come into the order after two presses; screen: ${await screen()}`);
}
