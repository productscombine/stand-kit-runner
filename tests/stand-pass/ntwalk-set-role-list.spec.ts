// SET-ROLE-001E, owner (part 10, nativelead 348): «Роли и доступ», the stored roles listed (or «Ролей пока нет»), the add
// button «Новая роль». Nothing is saved. Seat 2 walks the same screen in set-role-list-seat2.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { BASIS_P10, headingShown, storedRows } from './settingsWalk';

test('set-role-list web', async ({ app: p }) => {
  test.setTimeout(240_000);
  await orderWalk(p, 'set-role-list', pairOwner(), async (w) => {
    await go(p, '/settings/roles', 3000, 'Роли и доступ');
    await w.ok('header «Роли и доступ»', await headingShown(p, 'Роли и доступ'));
    const live = await storedRows(p, 'roles');
    const t = await w.text();
    if (live.length === 0) await w.ok('no roles: «Ролей пока нет»', t.includes('Ролей пока нет'));
    else await w.ok('every stored role is listed', live.every((r) => t.includes(String(r.name).trim())), `roles ${live.length}`);
    await w.ok('the add button «Новая роль»', await p.getByRole('button', { name: 'Новая роль' }).first().isVisible().catch(() => false));
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('roles');
  }, BASIS_P10);
});
