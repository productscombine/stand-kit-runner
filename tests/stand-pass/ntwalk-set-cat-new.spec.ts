// SET-CAT-002E (part 10, nativelead 348): the owner makes a section `T10-2 Полировка`, repeat 365. «Создать раздел» stays idle
// with no name; the section is stored once with its repeat; the walk removes it on «Категории каталога» (the pair studio only).
// Departure from the case: the chain comes pre-filled from the stage library, so the walk adds no link of its own.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { BASIS_P10, tagged, rowsNamed, toastSeen, removeListRows } from './settingsWalk';

const NAME = tagged(2, 'Полировка');

test('set-cat-new web', async ({ app: p }) => {
  test.setTimeout(300_000);
  await orderWalk(p, 'set-cat-new', pairOwner(), async (w) => {
    await go(p, '/settings/categories', 3000, 'Категории каталога');
    const left = await removeListRows(w, 'Название категории', NAME, 'Удалить');
    if (left) w.note('leftover of an earlier run', `${left} «${NAME}» removed first`);
    await go(p, '/settings/categories/new', 3000, 'Новый раздел');
    const create = p.getByRole('button', { name: 'Создать раздел' }).last();
    await w.ok('«Создать раздел» idle with no name', await create.isDisabled().catch(() => false));
    await p.getByPlaceholder('Например Полировка').first().fill(NAME);
    const repeat = p.getByPlaceholder('например 365').first();
    await repeat.fill('365');
    await w.ok('the repeat field holds digits', /^\d+$/.test(await repeat.inputValue()), await repeat.inputValue());
    w.skipped('a link is added to the chain', 'the chain comes pre-filled from the stage library; the walk adds no link of its own');
    await w.shot('filled');
    await create.click();
    await w.ok(`toast «Раздел «${NAME}» создан»`, await toastSeen(p, `Раздел «${NAME}» создан`));
    await p.waitForTimeout(2000);
    await w.ok('back on the catalog', new URL(p.url()).pathname === '/settings/services', p.url());
    let rows = await rowsNamed(p, 'categories', NAME, (n) => n === 1);
    await w.ok('the section is stored once', rows.length === 1, `rows ${rows.length}`);
    await w.ok('its repeat is 365 days', rows[0]?.repeatIntervalDays === 365, `repeatIntervalDays ${rows[0]?.repeatIntervalDays}`);
    await w.ok('it has a chain', Array.isArray(rows[0]?.stageChain) && rows[0].stageChain.length > 0, `links ${rows[0]?.stageChain?.length}`);
    await go(p, '/settings/categories/new', 3000, 'Новый раздел');
    await p.getByPlaceholder('Например Полировка').first().fill(NAME); await p.waitForTimeout(800);
    const t = await w.text();
    await w.ok('the same name again is refused', t.includes('Раздел с таким названием уже есть') && await p.getByRole('button', { name: 'Создать раздел' }).last().isDisabled().catch(() => false));
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await go(p, '/settings/categories', 3000, 'Категории каталога');
    const gone = await removeListRows(w, 'Название категории', NAME, 'Удалить');
    rows = await rowsNamed(p, 'categories', NAME, (n) => n === 0);
    await w.ok('the walk removed its section', gone === 1 && rows.length === 0, `removed ${gone}, left ${rows.length}`);
  }, BASIS_P10);
});
