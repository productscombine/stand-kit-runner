// BKG-DETAIL-002E (part 9, nativelead 2974): a visit id that does not exist shows «Визит не найден», and the app goes on.
// The client list after it is read through clientAnchors.ts (stand-walks-client-card-1912): its search field.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { BASIS_P9, openClientList } from './clientsWalk';
import { LIST_SEARCH } from './clientAnchors';

test('bkg-detail-bad web', async ({ app: p }) => {
  test.setTimeout(240_000);
  await orderWalk(p, 'bkg-detail-bad', pairOwner(), async (w) => {
    await go(p, '/bookings/zzz', 4000);
    const t = await w.text();
    await w.ok('«Визит не найден»', t.includes('Визит не найден'), t.slice(0, 200));
    await w.ok('no other visit (no «Детали»)', !t.includes('Детали'));
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('bad');
    await w.ok(`the app goes on: the client list opens after (its search field «${LIST_SEARCH}»)`, await openClientList(p), (await w.text()).slice(0, 200));
  }, BASIS_P9);
});
