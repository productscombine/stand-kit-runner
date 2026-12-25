// SET-CAT-001E (part 10, nativelead 348): the owner opens the catalog sections: «Категории каталога», a row per section with
// «Выше»/«Ниже», «Повторять через, дней» behind the row's «Стадии и проверки (N)» toggle (departure from the case: there is no
// section menu, the toggle opens the row), «Сохранить»/«Отменить» idle while nothing changed. Nothing is saved.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { BASIS_P10, headingShown, storedRows, labelShown } from './settingsWalk';

test('set-cat-list web', async ({ app: p }) => {
  test.setTimeout(240_000);
  await orderWalk(p, 'set-cat-list', pairOwner(), async (w) => {
    await go(p, '/settings/categories', 3000, 'Категории каталога');
    await w.ok('header «Категории каталога»', await headingShown(p, 'Категории каталога'));
    const live = await storedRows(p, 'categories');
    await w.need('the pair studio has a section', live.length > 0, `categories ${live.length}`);
    const names = await p.getByPlaceholder('Название категории').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value.trim()));
    await w.ok('a row per stored section', live.every((c) => names.includes(String(c.name).trim())), `rows ${names.length}, stored ${live.length}`);
    await w.ok('«Выше»/«Ниже» on the rows', await p.getByRole('button', { name: 'Выше' }).first().isVisible().catch(() => false)
      && await p.getByRole('button', { name: 'Ниже' }).first().isVisible().catch(() => false));
    await w.ok('«Сохранить» idle while nothing changed', await p.getByRole('button', { name: 'Сохранить', exact: true }).last().isDisabled().catch(() => false));
    const toggle = p.getByRole('button', { name: /Стадии и проверки \(\d+\)/ }).first();
    if (await toggle.isVisible().catch(() => false)) {
      await toggle.click(); await p.waitForTimeout(800);
      await w.ok('the toggle shows «Повторять через, дней»', await labelShown(p, 'Повторять через, дней'));
    } else await w.ok('a row toggle «Стадии и проверки (N)»', false);
    const t = await w.text();
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('sections');
  }, BASIS_P10);
});
