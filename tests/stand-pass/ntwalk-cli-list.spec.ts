// CLI-LIST-001E (part 9, nativelead 2974): the client list opens and its search finds the client of «p77 a».
// The list, its sections and its search are read through clientAnchors.ts (stand-walks-client-card-1912): the main list has
// no heading since the December redesign, so the search field is the anchor that the list opened.
import { type Page } from '@playwright/test';
import { test } from './kit';
import { sharedClient } from './standPass';
import { orderWalk, pairOwner, RAW_TEXT } from './ordersWalk';
import { BASIS_P9, openClientList } from './clientsWalk';
import { LIST_ADD, LIST_NOTHING_FOUND, LIST_SEARCH, LIST_SECTIONS } from './clientAnchors';

/** A section button of the list: one more button of that name than the bottom bar holds («Клиенты» is a tab there too). */
const sectionShown = async (p: Page, name: string): Promise<boolean> => {
  const re = new RegExp(`^${name}`);
  const all = await p.getByRole('button', { name: re }).count().catch(() => 0);
  const bar = await p.locator('nav').getByRole('button', { name: re }).count().catch(() => 0);
  return all - bar >= 1;
};

test('cli-list web', async ({ app: p }) => {
  test.setTimeout(300_000);
  const client = sharedClient('cli-list');
  await orderWalk(p, 'cli-list', pairOwner(), async (w) => {
    await w.need('p77 a left the name of its client', !!client, 'p77-state.json has no «client»: rerun «p77 a»');
    await w.ok(`the list opened: its search field «${LIST_SEARCH}»`, await openClientList(p), (await w.text()).slice(0, 200));
    for (const s of LIST_SECTIONS) await w.ok(`section «${s}»`, await sectionShown(p, s));
    let t = await w.text();
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.ok(`the add button «${LIST_ADD}» (FAB)`, await p.getByRole('button', { name: LIST_ADD }).first().isVisible().catch(() => false));
    const search = p.getByPlaceholder(LIST_SEARCH).first();
    await search.fill(client!); await p.waitForTimeout(2000);
    t = await w.text();
    await w.ok(`the search finds «${client}»`, t.includes(client!) && !t.includes(LIST_NOTHING_FOUND), t.slice(0, 300));
    await w.shot('found');
    await search.fill('Яяя' + Date.now()); await p.waitForTimeout(2000);
    await w.ok(`a name no client has: «${LIST_NOTHING_FOUND}»`, (await w.text()).includes(LIST_NOTHING_FOUND));
    await search.fill(''); await p.waitForTimeout(1500);
    t = await w.text();
    await w.ok('the cleared search keeps the list: the field and the sections, no raw text',
      !RAW_TEXT.test(t) && (await search.isVisible().catch(() => false)) && (await sectionShown(p, LIST_SECTIONS[0])), t.match(RAW_TEXT)?.[0]);
  }, BASIS_P9);
});
