// STU-RED-003E (part 12, nativelead 2996): /settings/timeoff, the link of notifications already sent, goes to
// /studio?tab=timeoff by replace.
import { test } from './kit';
import { go, orderWalk, pairOwner } from './ordersWalk';
import { BASIS_P12, landedOn } from './shellWalk';

test('sh-stu-red-off web', async ({ app: p }) => {
  test.setTimeout(180_000);
  await orderWalk(p, 'sh-stu-red-off', pairOwner(), async (w) => {
    await go(p, '/settings/timeoff', 1000);
    const at = await landedOn(p, (x) => x.startsWith('/studio'));
    await w.ok('lands on /studio?tab=timeoff', at.startsWith('/studio') && at.includes('tab=timeoff'), at);
    const t = await w.text();
    await w.ok('not a blank screen', t.trim().length > 40, t.slice(0, 120));
    await w.shot('timeoff');
  }, BASIS_P12);
});
