// SET-EXP-001E, seat 2 (part 11, nativelead 356): seat 2 opens the export by link. Without `studio.export`: «Выгрузка данных
// доступна не всем. Обратитесь к владельцу студии.» and no download button. With it: the staff note «В копии только то, что
// вам открыто в приложении», and the tables hold no price that seat 2's own app does not hold (the sheet copies the store).
import { test } from './kit';
import { orderWalk, pairSeat2, go, RAW_TEXT } from './ordersWalk';
import { headingShown, storedRows } from './settingsWalk';
import { BASIS_P11, downloaded } from './tailWalk';

test('set-exp-seat2 web', async ({ app: p }) => {
  test.setTimeout(240_000);
  await orderWalk(p, 'set-exp-seat2', pairSeat2(), async (w) => {
    await go(p, '/settings/export', 4000, 'Выгрузка данных');
    const t = await w.text();
    if (t.includes('Выгрузка данных доступна не всем')) {
      w.note('seat 2 and the export', 'no right: the refusal line');
      // without the right the screen draws the refusal only, no header (tester 2053)
      await w.ok('the refusal line «Выгрузка данных доступна не всем. Обратитесь к владельцу студии.»', t.includes('Выгрузка данных доступна не всем. Обратитесь к владельцу студии.'));
      await w.ok('no download button without the right', !(await p.getByRole('button', { name: /Скачать (таблицы|копию)/ }).first().isVisible().catch(() => false)));
    } else {
      w.note('seat 2 and the export', 'holds the right');
      await w.ok('header «Выгрузка данных»', await headingShown(p, 'Выгрузка данных'));
      await w.ok('the staff note «В копии только то, что вам открыто в приложении»', t.includes('В копии только то, что вам открыто в приложении'));
      const x = await downloaded(p, () => p.getByRole('button', { name: 'Скачать таблицы' }).click());
      const rows = (x?.sheets['Услуги'] ?? []).slice(1);
      const priced = rows.filter((r) => String(r[2] ?? '') !== '').length;
      const held = (await storedRows(p, 'services')).filter((s) => typeof s.defaultPrice === 'number').length;
      await w.ok('the tables hold no more prices than seat 2 holds', !!x && priced <= held, `priced rows ${priced}, prices held ${held}`);
    }
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('seat2');
  }, BASIS_P11);
});
