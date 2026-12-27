// CLI-LIST-002E (part 9, nativelead 2974): seat 2 opens the client list. How a name is shown (full or initials) and the
// add button follow the seat's rights (clients.visibility, clients.create|edit): noted, not judged. The list is read through
// clientAnchors.ts (stand-walks-client-card-1912): its search field is the anchor that it opened. A seat with no clients
// right gets the no-access screen (LIST_NO_ACCESS) in place of the list: that is noted, and the list part is not walked.
// The seed puts seat 2 on a stage of the shared order (sharedSeatClient), so its base holds that client: an EMPTY base
// (LIST_EMPTY_BASE, no search field) is a FAIL that says so.
import { test } from './kit';
import { sharedSeatClient } from './standPass';
import { orderWalk, pairSeat2, buttons, RAW_TEXT, clientsNoAccess } from './ordersWalk';
import { BASIS_P9, openClientList } from './clientsWalk';
import { LIST_ADD, LIST_NO_ACCESS, LIST_NOTHING_FOUND, LIST_SEARCH } from './clientAnchors';

/** What /clients shows, with no search field, to a seat whose base holds nobody (EmployeeOnboarding.tsx for an employee,
 * ClientList.tsx for the rest); scripts/standPassLock.test.mjs holds both equal to the source. */
const LIST_EMPTY_BASE = ['Владелец ещё настраивает студию', 'База клиентов пуста'];

test('cli-list-seat2 web', async ({ app: p }) => {
  test.setTimeout(300_000);
  const client = sharedSeatClient('cli-list-seat2');
  await orderWalk(p, 'cli-list-seat2', pairSeat2(), async (w) => {
    const listed = await openClientList(p);
    let t = await w.text();
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    if (!listed && await clientsNoAccess(p).isVisible().catch(() => false)) {
      w.note('seat 2 has no clients right on this stand', `the screen «${LIST_NO_ACCESS}» in place of the list`);
      w.skipped('the list, its add button and its search', `seat 2 has no clients right on this stand: «${LIST_NO_ACCESS}»`);
      await w.shot('no-access');
      return;
    }
    const empty = LIST_EMPTY_BASE.find((x) => t.includes(x));
    await w.ok('the base of seat 2 is not empty: it sees the client of its own order', !!listed || !empty, `the client base of seat 2 is empty: «${empty}», no search field`);
    await w.ok(`the list opened: its search field «${LIST_SEARCH}»`, listed, t.slice(0, 200));
    // neither the list nor the no-access screen: the FAIL above is the verdict, nothing below would find a field
    if (!listed) return;
    w.note('the add button for seat 2', String(await p.getByRole('button', { name: LIST_ADD }).first().isVisible().catch(() => false)));
    const search = p.getByPlaceholder(LIST_SEARCH).first();
    await w.ok('the search field is there', await search.isVisible().catch(() => false));
    if (client) {
      await search.fill(client); await p.waitForTimeout(2000);
      t = await w.text();
      w.note(`the client of p77 a for seat 2 («${client}»)`, t.includes(client) ? 'shown in full' : t.includes(LIST_NOTHING_FOUND) ? 'not found by its name' : 'not shown by its name');
      await w.ok('the search shows no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    } else w.note('client of p77 a', 'p77-state.json has no «client»: the search part is skipped');
    w.note('buttons', (await buttons(p)).slice(0, 20).join(' | '));
    await w.shot('list');
  }, BASIS_P9);
});
