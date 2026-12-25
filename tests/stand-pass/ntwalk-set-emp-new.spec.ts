// SET-EMP-001E (part 10, nativelead 348): the owner opens the new employee wizard: first step «Кто это» (departure from the
// case: that is the heading the code gives), «Далее» idle with no name, a name `T10-6 Тест` lets it on to «Что умеет»; then
// «Назад» and «Команда» leave the wizard, and no employee was created. Nothing is saved.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { BASIS_P10, headingShown, storedRows } from './settingsWalk';

const FIRST = 'T10-6';

test('set-emp-new web', async ({ app: p }) => {
  test.setTimeout(240_000);
  await orderWalk(p, 'set-emp-new', pairOwner(), async (w) => {
    await go(p, '/settings/employees', 3000, 'Команда');
    const before = (await storedRows(p, 'employees')).length;
    await go(p, '/settings/employees/new', 3000, 'Кто это');
    await w.ok('the first step «Кто это»', await headingShown(p, 'Кто это'));
    const next = p.getByRole('button', { name: /Далее/ }).first();
    await w.ok('«Далее» idle with no name', await next.isDisabled().catch(() => false));
    await p.getByPlaceholder('Иванов').first().fill('Тест');
    await p.getByPlaceholder('Иван', { exact: true }).first().fill(FIRST);
    await p.waitForTimeout(500);
    await w.ok('«Далее» on with a name', await next.isEnabled().catch(() => false));
    await next.click(); await p.waitForTimeout(1500);
    await w.ok('the next step «Что умеет»', await headingShown(p, 'Что умеет'));
    await w.shot('skills');
    await p.getByRole('button', { name: 'Назад' }).last().click(); await p.waitForTimeout(1000);
    await w.ok('«Назад» returns to «Кто это»', await headingShown(p, 'Кто это'));
    await p.getByRole('button', { name: 'Команда' }).first().click(); await p.waitForTimeout(3000);
    await w.ok('«Команда» leaves the wizard', new URL(p.url()).pathname === '/settings/employees' && await headingShown(p, 'Команда'), p.url());
    const after = await storedRows(p, 'employees');
    await w.ok('no employee was created', after.length === before && !after.some((e) => e.firstName === FIRST), `employees ${before} → ${after.length}`);
    const t = await w.text();
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
  }, BASIS_P10);
});
