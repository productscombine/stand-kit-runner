// SET-STG-001E (part 10, nativelead 348): the owner opens «Библиотека стадий»: the system stages are there and locked; a new
// row with no name shows «У некоторых стадий пустое имя.» and «Сохранить» stays idle; named `T10-7 Сушка` it saves, toast
// «Библиотека стадий сохранена» (departure from the case: «Стадия создана» shows only on a return to the order wizard), stored
// once; then the walk removes it «Только из библиотеки и услуг» and saves (the pair studio only).
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { BASIS_P10, tagged, headingShown, rowsNamed, toastSeen, removeListRows } from './settingsWalk';

const NAME = tagged(7, 'Сушка');
const ROW = 'Название стадии';

test('set-stg-lib web', async ({ app: p }) => {
  test.setTimeout(300_000);
  await orderWalk(p, 'set-stg-lib', pairOwner(), async (w) => {
    await go(p, '/settings/stages', 3000, 'Библиотека стадий');
    await w.ok('header «Библиотека стадий»', await headingShown(p, 'Библиотека стадий'));
    const left = await removeListRows(w, ROW, NAME, 'Только из библиотеки и услуг');
    if (left) w.note('leftover of an earlier run', `${left} «${NAME}» removed first`);
    const locked = await p.getByPlaceholder(ROW).evaluateAll((els) => els.filter((e) => (e as HTMLInputElement).disabled).length);
    await w.ok('the system stages are there and locked', locked >= 3, `locked rows ${locked}`);
    const save = p.getByRole('button', { name: 'Сохранить', exact: true }).last();
    await w.ok('«Сохранить» idle while nothing changed', await save.isDisabled().catch(() => false));
    await p.getByRole('button', { name: 'Стадия', exact: true }).first().click(); await p.waitForTimeout(800);
    let t = await w.text();
    await w.ok('a blank row: «У некоторых стадий пустое имя.»', t.includes('У некоторых стадий пустое имя.'));
    await w.ok('a blank row: «Сохранить» idle', await save.isDisabled().catch(() => false));
    await p.getByPlaceholder(ROW).last().fill(NAME); await p.waitForTimeout(800);
    await w.ok('named: «Сохранить» on', await save.isEnabled().catch(() => false));
    await w.shot('named');
    await save.click();
    await w.ok('toast «Библиотека стадий сохранена»', await toastSeen(p, 'Библиотека стадий сохранена'));
    let rows = await rowsNamed(p, 'stageDefinitions', NAME, (n) => n === 1);
    await w.ok('the stage is stored once', rows.length === 1, `rows ${rows.length}`);
    await p.reload(); await p.waitForTimeout(8000);
    const names = await p.getByPlaceholder(ROW).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value.trim()));
    await w.ok('after reload the library holds it once', names.filter((n) => n === NAME).length === 1);
    t = await w.text();
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    const gone = await removeListRows(w, ROW, NAME, 'Только из библиотеки и услуг');
    await w.ok('toast «Библиотека стадий сохранена» on removal', gone === 1 && await toastSeen(p, 'Библиотека стадий сохранена'));
    rows = await rowsNamed(p, 'stageDefinitions', NAME, (n) => n === 0);
    await w.ok('the walk removed its stage', rows.length === 0, `left ${rows.length}`);
  }, BASIS_P10);
});
