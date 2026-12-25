// SET-BAY-001E (part 10, nativelead 348): the owner opens the bays: «Боксы», the stored bays listed (or «Пока нет боксов»),
// the add button «Добавить бокс», «Выше»/«Ниже» when there are two or more. Nothing is saved.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { BASIS_P10, headingShown, storedRows } from './settingsWalk';

test('set-bay-list web', async ({ app: p }) => {
  test.setTimeout(240_000);
  await orderWalk(p, 'set-bay-list', pairOwner(), async (w) => {
    await go(p, '/settings/workbays', 3000, 'Боксы');
    await w.ok('header «Боксы»', await headingShown(p, 'Боксы'));
    const live = await storedRows(p, 'workBays');
    const t = await w.text();
    if (live.length === 0) await w.ok('no bays: «Пока нет боксов»', t.includes('Пока нет боксов'));
    else await w.ok('every stored bay is listed', live.every((b) => t.includes(String(b.name).trim())), `bays ${live.length}`);
    await w.ok('the add button «Добавить бокс»', await p.getByRole('button', { name: 'Добавить бокс' }).first().isVisible().catch(() => false));
    if (live.length > 1) await w.ok('«Выше»/«Ниже» on the rows', await p.getByRole('button', { name: 'Выше' }).first().isVisible().catch(() => false));
    else w.skipped('«Выше»/«Ниже» on the rows', `${live.length} bay(s): the order controls need two`);
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('bays');
  }, BASIS_P10);
});
