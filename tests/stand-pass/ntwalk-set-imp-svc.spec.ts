// SET-IMP-003E (part 11, nativelead 356, 357): the owner imports services from a file the walk builds. The template has the
// headers of the code; a file without «Название» is refused by toast; the walk's file gives 2 new services in a new section
// and 4 error rows (no name, no section, a repeat in the file, a warranty of 130 months); «Импортировать 2» adds them and
// the section. After, every T11 service and the section are removed, and the live counts are the same as before.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { headingShown, toastSeen, storedRows } from './settingsWalk';
import { BASIS_P11, tag11, runMark, xlsxFile, giveFile, downloaded, settledCounts, countDiff, removeT11Services, removeT11Categories, counter } from './tailWalk';

const HEADERS = ['Категория', 'Название', 'Цена', 'Длительность (мин)', 'Гарантия, мес', 'Памятка по уходу'];

test('set-imp-svc web', async ({ app: p }) => {
  test.setTimeout(420_000);
  await orderWalk(p, 'set-imp-svc', pairOwner(), async (w) => {
    await go(p, '/settings/services', 4000);
    const left = await removeT11Services(w) + await removeT11Categories(w);
    if (left) w.note('leftover of an earlier run', `${left} T11 row(s) removed first`);
    const before = await settledCounts(p);
    const m = runMark();
    const cat = tag11(6, `Раздел ${m}`);
    const [s1, s2] = [tag11(7, `Услуга ${m}`), tag11(8, `Услуга ${m}`)];
    try {
      await go(p, '/settings/import/services', 3000, 'Импорт услуг');
      await w.ok('header «Импорт услуг»', await headingShown(p, 'Импорт услуг'));
      const tpl = await downloaded(p, () => p.getByRole('button', { name: 'Скачать шаблон .xlsx' }).click());
      await w.ok('the template downloads with the headers of the code', !!tpl && tpl.name === 'izzi-услуги-шаблон.xlsx'
        && Object.values(tpl.sheets).some((rows) => rows.some((r) => HEADERS.every((h, i) => r[i] === h))), tpl?.name);
      await giveFile(p, xlsxFile('t11-bad.xlsx', 'Лист', [['Кто', 'Что'], ['x', 'y']]));
      await w.ok('a file without «Название»: «Не нашли колонку «Название»…»', await toastSeen(p, /Не нашли колонку «Название»/));
      await giveFile(p, xlsxFile(`t11-services-${m}.xlsx`, 'Услуги', [
        HEADERS,
        [cat, s1, '1000', '60', '', ''],
        [cat, s2, '2000', '90', '12', 'T11 памятка'],
        [cat, '', '500', '30', '', ''],
        ['', tag11(9, `Услуга ${m}`), '500', '30', '', ''],
        [cat, s1, '1000', '60', '', ''],
        [cat, tag11(10, `Услуга ${m}`), '500', '30', '130', ''],
      ]));
      const t0 = await w.text();
      const [n0, e0] = [await counter(p, 'новых'), await counter(p, 'с ошибкой')];
      await w.ok('preview: 2 new, 4 with an error', n0 === 2 && e0 === 4, `new ${n0}, errors ${e0}`);
      await w.ok('the reasons «нет названия», «нет категории», «повтор в файле», the warranty',
        ['нет названия', 'нет категории', 'повтор в файле', 'нужно от 1 до 120 месяцев'].every((x) => t0.includes(x)));
      await w.shot('preview');
      await p.getByRole('button', { name: 'Импортировать 2' }).click();
      await w.ok('«Импорт завершён»', await p.getByText('Импорт завершён').first().waitFor({ timeout: 20_000 }).then(() => true, () => false));
      let made: Array<Record<string, any>> = [];
      for (let i = 0; i < 15 && made.length < 2; i++) {
        made = (await storedRows(p, 'services')).filter((s) => [s1, s2].includes(String(s.name)));
        if (made.length < 2) await p.waitForTimeout(1000);
      }
      await w.ok('the 2 services are stored', made.length === 2, `stored ${made.length}`);
      const section = (await storedRows(p, 'categories')).find((c) => String(c.name).trim() === cat);
      await w.ok('the new section is stored and holds them', !!section && made.every((s) => s.categoryId === section.id));
      const t = await w.text();
      await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    } finally {
      const gone = await removeT11Services(w).catch(() => 0);
      const sections = await removeT11Categories(w).catch(() => 0);
      const after = await settledCounts(p);
      await w.ok('every service and section the file made is removed: the live counts are back',
        after.services === before.services && after.categories === before.categories,
        `services ${before.services}->${after.services}, sections ${before.categories}->${after.categories}, removed ${gone}+${sections}; ${countDiff(before, after)}`);
    }
  }, BASIS_P11);
});
