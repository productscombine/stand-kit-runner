// SET-EMP-002E (part 10, nativelead 348): the owner opens the employee of seat 2: «Имя», «Оклад и надбавки», and «Доступ (роль)»
// and «Должность» where the seat has them (noted). An edit of the title shows «Есть несохранённые изменения»; leaving by
// «Команда» saves nothing (no auto-save: the iron rule of an explicit save). Nothing is saved.
import { test } from './kit';
import { orderWalk, pairOwner, pairSeat2, go, RAW_TEXT } from './ordersWalk';
import { BASIS_P10, headingShown, aTeamMember, storedRows, labelShown } from './settingsWalk';

test('set-emp-form web', async ({ app: p }) => {
  test.setTimeout(240_000);
  const seat2 = pairSeat2();
  await orderWalk(p, 'set-emp-form', pairOwner(), async (w) => {
    await go(p, '/settings/employees', 3000, 'Команда');
    const emp = await aTeamMember(p, seat2.userId);
    await w.need('the studio has an employee besides the owner', !!emp);
    w.note('employee', emp!.authUserId && emp!.authUserId === seat2.userId ? 'the pair seat 2' : 'another employee (seat 2 not found by its user id)');
    await go(p, `/settings/employees/${emp!.id}`, 4000);
    let t = await w.text();
    await w.ok('the form opened (not «Сотрудник не найден»)', !t.includes('Сотрудник не найден') && new URL(p.url()).pathname === `/settings/employees/${emp!.id}`, p.url());
    await w.ok('«Имя»', await labelShown(p, 'Имя'));
    await w.ok('«Оклад и надбавки»', await labelShown(p, 'Оклад и надбавки'));
    w.note('«Доступ (роль)»', await labelShown(p, 'Доступ (роль)') ? 'shown' : 'not shown (staff seats only, and the owner needs the role right)');
    w.note('«Должность»', await labelShown(p, 'Должность') ? 'shown' : 'not shown (seats that sign contracts only)');
    const title = p.getByPlaceholder('Например: Старший детейлер').first();
    await w.need('the title field', await title.isVisible().catch(() => false));
    const was = await title.inputValue();
    await title.fill(`${was} T10-6`); await p.waitForTimeout(800);
    await w.ok('«Есть несохранённые изменения»', (await w.text()).includes('Есть несохранённые изменения'));
    await w.shot('dirty');
    await p.getByRole('button', { name: 'Команда' }).first().click(); await p.waitForTimeout(3000);
    await w.ok('«Команда» leads to the team', new URL(p.url()).pathname === '/settings/employees' && await headingShown(p, 'Команда'), p.url());
    await p.waitForTimeout(3000);
    const now = (await storedRows(p, 'employees')).find((e) => e.id === emp!.id);
    await w.ok('the title is not saved (no auto-save)', (now?.customTitle ?? '') === (emp!.customTitle ?? ''), `stored «${now?.customTitle ?? ''}»`);
    t = await w.text();
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
  }, BASIS_P10);
});
