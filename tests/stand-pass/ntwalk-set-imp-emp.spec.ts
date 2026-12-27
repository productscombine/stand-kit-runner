// SET-IMP-004E (part 11, nativelead 356, 357): the owner imports employees from a file the walk builds. The template has the
// headers of the code; a file without «ФИО» is refused by toast; the walk's file gives 2 new (one of them «подрядчик») and 2
// error rows (no name, a repeat in the file); «Импортировать 2» makes them, «Импорт завершён» names the next steps. The app
// has no employee delete: the walk archives every T11 employee after (names carry a run mark, an archived one keeps its
// name), and the active count is the same as before.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { headingShown, toastSeen } from './settingsWalk';
import { BASIS_P11, tag11, runMark, xlsxFile, giveFile, downloaded, settledCounts, countDiff, taggedEmployees, archiveT11Employees, walkPhone, counter, fullName } from './tailWalk';

const HEADERS = ['ФИО', 'Телефон', 'Telegram', 'Тип'];

test('set-imp-emp web', async ({ app: p }) => {
  test.setTimeout(420_000);
  await orderWalk(p, 'set-imp-emp', pairOwner(), async (w) => {
    await go(p, '/settings/employees', 4000);
    const left = await archiveT11Employees(w);
    if (left) w.note('leftover of an earlier run', `${left} T11 employee(s) archived first`);
    const before = await settledCounts(p);
    const m = runMark();
    const [a, b] = [tag11(11, `Мастер${m} Иван`), tag11(12, `Подряд${m} Пётр`)];
    try {
      await go(p, '/settings/import/employees', 3000, 'Импорт сотрудников');
      await w.ok('header «Импорт сотрудников»', await headingShown(p, 'Импорт сотрудников'));
      const tpl = await downloaded(p, () => p.getByRole('button', { name: 'Скачать шаблон .xlsx' }).click());
      await w.ok('the template downloads with the headers of the code', !!tpl && tpl.name === 'izzi-сотрудники-шаблон.xlsx'
        && Object.values(tpl.sheets).some((rows) => rows.some((r) => HEADERS.every((h, i) => r[i] === h))), tpl?.name);
      await giveFile(p, xlsxFile('t11-bad.xlsx', 'Лист', [['Кто', 'Что'], ['x', 'y']]));
      await w.ok('a file without «ФИО»: «Не нашли колонку «ФИО»…»', await toastSeen(p, /Не нашли колонку «ФИО»/));
      await giveFile(p, xlsxFile(`t11-team-${m}.xlsx`, 'Сотрудники', [
        HEADERS,
        [a, walkPhone(), '', 'сотрудник'],
        [b, walkPhone(), '', 'подрядчик'],
        ['', walkPhone(), '', ''],
        [a, walkPhone(), '', ''],
      ]));
      const t0 = await w.text();
      const [n0, e0] = [await counter(p, 'новых'), await counter(p, 'с ошибкой')];
      await w.ok('preview: 2 new, 2 with an error', n0 === 2 && e0 === 2, `new ${n0}, errors ${e0}`);
      await w.ok('the reasons «нет ФИО» and «повтор в файле»', t0.includes('нет ФИО') && t0.includes('повтор в файле'));
      await w.ok('the preview names the contractor «Подрядчик»', t0.includes('Подрядчик'));
      await w.shot('preview');
      await p.getByRole('button', { name: 'Импортировать 2' }).click();
      await w.ok('«Импорт завершён» with the next steps', await p.getByText('Импорт завершён').first().waitFor({ timeout: 30_000 }).then(() => true, () => false)
        && (await w.text()).includes('Дальше — роли, навыки, оплата и доступ у каждого'));
      let made: Array<Record<string, any>> = [];
      for (let i = 0; i < 15 && made.length < 2; i++) {
        made = (await taggedEmployees(p)).filter((e) => fullName(e).includes(m));
        if (made.length < 2) await p.waitForTimeout(1000);
      }
      await w.ok('the 2 employees are stored active', made.length === 2, `stored ${made.length}`);
      const contractor = made.find((e) => fullName(e).includes(`Подряд${m}`));
      await w.ok('«подрядчик» is stored as a contractor', !!contractor && (contractor.type === 'contractor' || contractor.isContractor === true),
        String(contractor?.type ?? contractor?.isContractor));
      const t = await w.text();
      await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    } finally {
      const gone = await archiveT11Employees(w).catch(() => 0);
      const after = await settledCounts(p);
      await w.ok('every employee the file made is archived: the active count is back', after.employees === before.employees,
        `active ${before.employees}->${after.employees}, archived ${gone}; ${countDiff(before, after)}`);
    }
  }, BASIS_P11);
});
