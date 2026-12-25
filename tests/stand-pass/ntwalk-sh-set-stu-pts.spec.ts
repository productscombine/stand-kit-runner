// SET-STU-003E (part 12, nativelead 2996, 2997, 3004): my studios and points. The owner: «Студии и точки», «Владелец», the
// button «Добавить точку» opens the «Новая точка» form, closed by «Отмена». A created point cannot be removed in the UI, so create is not walked
// (nativelead 2997: NOTE not exercised). Seat 2 reads its role.
import { type Locator } from '@playwright/test';
import { test } from './kit';
import { go, orderWalk, pairOwner, pairSeat2 } from './ordersWalk';
import { BASIS_P12, shown } from './shellWalk';

test('sh-set-stu-pts web', async ({ app: p }) => {
  test.setTimeout(180_000);
  await orderWalk(p, 'sh-set-stu-pts', pairOwner(), async (w) => {
    await go(p, '/settings/studios', 3000, 'Студии и точки');
    await w.ok('title «Студии и точки»', await shown(p, 'Студии и точки', 30_000));
    await w.ok('role «Владелец»', await shown(p, 'Владелец'));
    const add = p.getByRole('button', { name: /Добавить точку/ }).first();
    const seen = async (l: Locator): Promise<boolean> => l.waitFor({ timeout: 10_000 }).then(() => true, () => false);
    await w.ok('«Добавить точку»', await seen(add));
    await add.click().catch(() => {});
    await w.ok('the form: «Новая точка»', await shown(p, 'Новая точка', 10_000));
    await w.ok('the form: «Название точки»', await seen(p.getByPlaceholder('Название точки')));
    await w.ok('the form: «Создать точку»', await seen(p.getByRole('button', { name: 'Создать точку' }).first()));
    await w.shot('form');
    await p.getByRole('button', { name: 'Отмена' }).first().click().catch(() => {});
    w.skipped('create «T12-1», empty name, «Перейти», the point limit', 'a created point cannot be removed in the UI (nativelead 2997)');
  }, BASIS_P12);
});

test('sh-set-stu-pts web seat2', async ({ app: p }) => {
  test.setTimeout(180_000);
  await orderWalk(p, 'sh-set-stu-pts-seat2', pairSeat2(), async (w) => {
    await go(p, '/settings/studios', 3000, 'Студии и точки');
    await w.ok('seat 2: title «Студии и точки»', await shown(p, 'Студии и точки', 30_000));
    await w.ok('seat 2: role «Сотрудник»', await shown(p, 'Сотрудник'));
    w.note('seat 2: «Добавить точку» on view', String(await p.getByRole('button', { name: /Добавить точку/ }).first().isVisible().catch(() => false)));
    await w.shot('seat2');
  }, BASIS_P12);
});
