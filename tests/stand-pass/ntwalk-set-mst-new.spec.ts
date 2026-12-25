// SET-MST-002E (part 10, nativelead 348): the old masters address /settings/masters/new lands on the team: /settings/employees with «Команда»,
// no masters form and no redirect loop. The route maps no screen of its own (a redirect), so screen-cases keeps it in noCase.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { BASIS_P10, headingShown } from './settingsWalk';

test('set-mst-new web', async ({ app: p }) => {
  test.setTimeout(240_000);
  await orderWalk(p, 'set-mst-new', pairOwner(), async (w) => {
    await go(p, '/settings/masters/new', 4000, 'Команда');
    await w.ok('lands on /settings/employees', new URL(p.url()).pathname === '/settings/employees', p.url());
    await w.ok('header «Команда»', await headingShown(p, 'Команда'));
    await p.waitForTimeout(3000);
    await w.ok('it stays there (no loop)', new URL(p.url()).pathname === '/settings/employees', p.url());
    const t = await w.text();
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('team');
  }, BASIS_P10);
});
