// SET-ROLE-001E, seat 2 (part 10, nativelead 348): seat 2 opens «Роли и доступ». The route has no rights gate, so what seat 2
// sees follows its matrix: the screen opens clean or it gets a clean refusal, never a crash or raw text; what it sees is noted.
import { test } from './kit';
import { orderWalk, pairSeat2, go, buttons, RAW_TEXT } from './ordersWalk';
import { BASIS_P10, headingShown } from './settingsWalk';

test('set-role-list-seat2 web', async ({ app: p }) => {
  test.setTimeout(240_000);
  await orderWalk(p, 'set-role-list-seat2', pairSeat2(), async (w) => {
    await go(p, '/settings/roles', 4000, 'Роли и доступ');
    const t = await w.text();
    await w.ok('no crash, no raw text', !RAW_TEXT.test(t) && !/Что-то пошло не так/.test(t), t.match(RAW_TEXT)?.[0]);
    const opened = await headingShown(p, 'Роли и доступ');
    w.note('seat 2 on «Роли и доступ»', opened ? 'the screen opened' : `not opened, at ${new URL(p.url()).pathname}`);
    w.note('the add button «Новая роль» for seat 2', String(await p.getByRole('button', { name: 'Новая роль' }).first().isVisible().catch(() => false)));
    w.note('buttons', (await buttons(p)).slice(0, 20).join(' | '));
    await w.shot('roles-seat2');
  }, BASIS_P10);
});
