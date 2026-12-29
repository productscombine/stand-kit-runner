// SET-IMP-002E (part 11, nativelead 356, 357): the owner imports clients from a file the walk builds (never the template's
// sample people). The template downloads with the headers of the code; a file without «Телефон»/«ФИО» and a file with only
// the header are refused by toast; the walk's file gives 2 new (one phone twice = one client with 2 cars) and 1 error row;
// «Импортировать 2» adds them; the same file again shows them «уже есть». Every T11 client is removed after, and the live
// client count is the same before and after (counted by dataCounts).
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { headingShown, toastSeen } from './settingsWalk';
import { BASIS_P11, tag11, runMark, xlsxFile, giveFile, downloaded, settledCounts, countDiff, taggedClients, removeT11Clients, walkPhone, counter } from './tailWalk';
import { IMP_BAD, IMP_DUP, IMP_DUPS_NOTE, IMP_NEW, impButton, impCars } from './settingsAnchors';

const HEADERS = ['ФИО', 'Телефон', 'Email', 'Источник', 'Марка', 'Модель', 'Госномер', 'Год'];

test('set-imp-cli web', async ({ app: p }) => {
  test.setTimeout(420_000);
  await orderWalk(p, 'set-imp-cli', pairOwner(), async (w) => {
    await go(p, '/clients', 4000);
    const left = await removeT11Clients(w);
    if (left) w.note('leftover of an earlier run', `${left} T11 client(s) removed first`);
    const before = await settledCounts(p);
    const m = runMark();
    const [a, b] = [tag11(4, `Клиент ${m}`), tag11(5, `Клиент ${m}`)];
    const [pa, pb] = [walkPhone(), walkPhone()];
    const file = xlsxFile(`t11-clients-${m}.xlsx`, 'Клиенты', [
      HEADERS,
      [a, pa, '', '', 'Toyota', 'Camry', '', '2020'],
      [a, pa, '', '', 'BMW', 'X5', '', ''],
      [b, pb, '', '', '', '', '', ''],
      ['', '12', '', '', '', '', '', ''],
    ]);
    try {
      await go(p, '/settings/import/clients', 3000, 'Импорт клиентов');
      await w.ok('header «Импорт клиентов»', await headingShown(p, 'Импорт клиентов'));
      const tpl = await downloaded(p, () => p.getByRole('button', { name: 'Скачать шаблон .xlsx' }).click());
      const rows = tpl?.sheets['Клиенты'] ?? [];
      await w.ok('the template downloads with the headers of the code', !!tpl && tpl.name === 'izzi-клиенты-шаблон.xlsx'
        && rows.some((r) => HEADERS.every((h, i) => r[i] === h)), tpl?.name);
      await giveFile(p, xlsxFile('t11-bad.xlsx', 'Лист', [['Кто', 'Что'], ['x', 'y']]));
      await w.ok('a file without the columns: «Не нашли колонки…»', await toastSeen(p, /Не нашли колонки/));
      await giveFile(p, xlsxFile('t11-head.xlsx', 'Клиенты', [HEADERS]));
      await w.ok('a file with only the header: «В файле нет данных под шапкой»', await toastSeen(p, 'В файле нет данных под шапкой'));
      await giveFile(p, file);
      const [n0, e0] = [await counter(p, IMP_NEW), await counter(p, IMP_BAD)];
      await w.ok('preview: 2 new, 1 with an error', n0 === 2 && e0 >= 1, `new ${n0}, errors ${e0}`);
      await w.ok('one phone twice = one client with 2 cars', (await w.text()).includes(impCars(2)));
      await w.shot('preview');
      await p.getByRole('button', { name: impButton(2) }).click();
      await w.ok('«Импорт завершён»', await p.getByText('Импорт завершён').first().waitFor({ timeout: 20_000 }).then(() => true, () => false));
      let made = 0;
      for (let i = 0; i < 15 && made < 2; i++) {
        made = (await taggedClients(p)).filter((c) => JSON.stringify(c).includes(m)).length;
        if (made < 2) await p.waitForTimeout(1000);
      }
      await w.ok('the 2 clients are stored', made === 2, `stored ${made}`);
      // the done step stays mounted on the same route: leave it first, or the file input is not there (tester 2053 timeout)
      await go(p, '/settings/import', 2500, 'Импорт данных');
      await go(p, '/settings/import/clients', 3000, 'Импорт клиентов');
      await giveFile(p, file);
      const [n1, d1] = [await counter(p, IMP_NEW), await counter(p, IMP_DUP)];
      await w.ok('the same file again: both «уже есть», none new', d1 === 2 && n1 === 0, `new ${n1}, dup ${d1}`);
      await w.ok('«Дубли по телефону пропускаем…»', (await w.text()).includes(IMP_DUPS_NOTE));
      await p.getByRole('button', { name: 'Назад' }).click().catch(() => {});
      const t = await w.text();
      await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    } finally {
      const gone = await removeT11Clients(w).catch(() => 0);
      const after = await settledCounts(p);
      await w.ok('every client the file made is removed: the live count is back', after.clients === before.clients,
        `before ${before.clients}, after ${after.clients}, removed ${gone}; ${countDiff(before, after)}`);
      w.note('cars of the imported clients', 'go with the client removal (soft delete), not counted');
    }
  }, BASIS_P11);
});
