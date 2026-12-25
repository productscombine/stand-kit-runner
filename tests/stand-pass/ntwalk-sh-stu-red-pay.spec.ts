// STU-RED-002E (part 12, nativelead 2996): /payouts goes to /studio?tab=payouts. The owner lands on that tab; seat 2 lands
// on the studio hub, and on the payouts tab only when its rights hold it (the hub falls back to its first allowed tab).
import { test } from './kit';
import { go, orderWalk, pairOwner, pairSeat2, persistedState } from './ordersWalk';
import { BASIS_P12, landedOn } from './shellWalk';

test('sh-stu-red-pay web', async ({ app: p }) => {
  test.setTimeout(180_000);
  await orderWalk(p, 'sh-stu-red-pay', pairOwner(), async (w) => {
    await go(p, '/payouts', 1000);
    const at = await landedOn(p, (x) => x.startsWith('/studio'));
    await w.ok('owner: lands on /studio?tab=payouts', at.startsWith('/studio') && at.includes('tab=payouts'), at);
    await w.shot('owner');
  }, BASIS_P12);
});

test('sh-stu-red-pay web seat2', async ({ app: p }) => {
  test.setTimeout(180_000);
  await orderWalk(p, 'sh-stu-red-pay-seat2', pairSeat2(), async (w) => {
    await go(p, '/payouts', 1000);
    const at = await landedOn(p, (x) => x.startsWith('/studio'), 15_000);
    await w.ok('seat 2: lands on the studio hub, not a blank or a loop', at.startsWith('/studio'), at);
    const s = await persistedState(p);
    w.note('seat 2: the tab it landed on', `${at}; rights known: ${s ? 'yes' : 'no'}`);
    await w.shot('seat2');
  }, BASIS_P12);
});
