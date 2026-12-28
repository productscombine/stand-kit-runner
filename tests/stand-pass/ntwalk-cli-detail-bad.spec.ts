// CLI-DETAIL-002E (part 9, nativelead 2974): a client id that does not exist shows «Клиент не найден», and the app goes on.
// The card and the list are read through clientAnchors.ts (stand-walks-client-card-1912).
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { BASIS_P9, openClientList } from './clientsWalk';
import { CARD_ACTIONS, CARD_NOT_FOUND, FORM_HEADING, LIST_SEARCH } from './clientAnchors';

test('cli-detail-bad web', async ({ app: p }) => {
  test.setTimeout(240_000);
  await orderWalk(p, 'cli-detail-bad', pairOwner(), async (w) => {
    await go(p, '/clients/zzz', 4000);
    const t = await w.text();
    await w.ok(`«${CARD_NOT_FOUND}»`, t.includes(CARD_NOT_FOUND), t.slice(0, 200));
    await w.ok(`no other client card (no «${FORM_HEADING}»)`, !t.includes(FORM_HEADING));
    await w.ok(`no read card either (no group «${CARD_ACTIONS}»)`, !(await p.getByRole('group', { name: CARD_ACTIONS }).first().isVisible().catch(() => false)));
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('bad');
    await w.ok(`the app goes on: the list opens after (its search field «${LIST_SEARCH}»)`, await openClientList(p), (await w.text()).slice(0, 200));
  }, BASIS_P9);
});
