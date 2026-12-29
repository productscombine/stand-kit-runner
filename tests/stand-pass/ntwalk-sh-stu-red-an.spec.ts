// STU-RED-001E (part 12, nativelead 2996): /analytics goes to /studio?tab=summary by replace (routes.tsx Navigate):
// «Сводка» on view, back never returns to /analytics. A redirect opens no screen file, so the route stays in noCase.
import { back, test } from './kit';
import { go, orderWalk, pairOwner } from './ordersWalk';
import { BASIS_P12, landedOn, shown } from './shellWalk';

test('sh-stu-red-an web', async ({ app: p }) => {
  test.setTimeout(180_000);
  await orderWalk(p, 'sh-stu-red-an', pairOwner(), async (w) => {
    await go(p, '/analytics', 1000);
    const at = await landedOn(p, (x) => x.startsWith('/studio'));
    await w.ok('lands on /studio?tab=summary', at.startsWith('/studio') && at.includes('tab=summary'), at);
    await w.ok('«Сводка» on view', await shown(p, 'Сводка', 20_000));
    await w.shot('summary');
    await back(p);
    const after = await landedOn(p, (x) => x !== '/analytics', 3000);
    await w.ok('back does not return to /analytics', after !== '/analytics', after);
  }, BASIS_P12);
});
