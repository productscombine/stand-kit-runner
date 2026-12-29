// SET-MST-003E (part 10, nativelead 348): the old masters address of a real employee (/settings/masters/<id>) lands on the
// team: /settings/employees with «Команда», no masters form and no redirect loop. A redirect maps no screen (noCase).
import { test } from './kit';
import { orderWalk, pairOwner, pairSeat2, go, RAW_TEXT } from './ordersWalk';
import { BASIS_P10, headingShown, aTeamMember } from './settingsWalk';

test('set-mst-id web', async ({ app: p }) => {
  test.setTimeout(240_000);
  const seat2 = pairSeat2();
  await orderWalk(p, 'set-mst-id', pairOwner(), async (w) => {
    await go(p, '/settings/employees', 3000, 'Команда');
    const emp = await aTeamMember(p, seat2.userId);
    await w.need('the studio has an employee besides the owner', !!emp);
    await go(p, `/settings/masters/${emp!.id}`, 4000, 'Команда');
    await w.ok('lands on /settings/employees', new URL(p.url()).pathname === '/settings/employees', p.url());
    await w.ok('header «Команда»', await headingShown(p, 'Команда'));
    await p.waitForTimeout(3000);
    await w.ok('it stays there (no loop)', new URL(p.url()).pathname === '/settings/employees', p.url());
    const t = await w.text();
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('team');
  }, BASIS_P10);
});
