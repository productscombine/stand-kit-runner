// SET-IMP-001E (part 11, nativelead 356): the owner opens the import hub: «Импорт данных», the line «Загрузка из Excel
// (.xlsx). Выберите, что импортировать.», three cards with their descriptions; each card opens its own screen; no card is
// marked «скоро». Nothing is saved.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { headingShown, labelShown } from './settingsWalk';
import { BASIS_P11 } from './tailWalk';

const CARDS = [
  { label: 'Клиенты', text: 'ФИО, телефон, e-mail, источник, автомобили', path: '/settings/import/clients', head: 'Импорт клиентов' },
  { label: 'Услуги', text: 'Категория, название, цена, длительность', path: '/settings/import/services', head: 'Импорт услуг' },
  { label: 'Сотрудники', text: 'Профиль: ФИО, телефон, тип (роли/оплата — в приложении)', path: '/settings/import/employees', head: 'Импорт сотрудников' },
];

test('set-imp web', async ({ app: p }) => {
  test.setTimeout(240_000);
  await orderWalk(p, 'set-imp', pairOwner(), async (w) => {
    await go(p, '/settings/import', 3000, 'Импорт данных');
    await w.ok('header «Импорт данных»', await headingShown(p, 'Импорт данных'));
    await w.ok('the line «Загрузка из Excel (.xlsx)…»', await labelShown(p, 'Загрузка из Excel (.xlsx). Выберите, что импортировать.'));
    await w.ok('no card is marked «скоро»', !(await labelShown(p, 'скоро')));
    for (const c of CARDS) {
      await go(p, '/settings/import', 2500, 'Импорт данных');
      await w.ok(`card «${c.label}» with its description`, await labelShown(p, c.text));
      await p.getByText(c.text, { exact: true }).click(); await p.waitForTimeout(3000);
      await w.ok(`«${c.label}» opens ${c.path}`, new URL(p.url()).pathname === c.path && await headingShown(p, c.head), p.url());
    }
    const t = await w.text();
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('hub');
  }, BASIS_P11);
});
