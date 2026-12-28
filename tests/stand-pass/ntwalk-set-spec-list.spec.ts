// SET-SPEC-001E (part 10, nativelead 348): «Специальности», the stored specialties listed (or «Специальностей пока нет»),
// the add button «Новая специальность». Nothing is saved.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { BASIS_P10, headingShown, storedRows } from './settingsWalk';

test('set-spec-list web', async ({ app: p }) => {
  test.setTimeout(240_000);
  await orderWalk(p, 'set-spec-list', pairOwner(), async (w) => {
    await go(p, '/settings/specialties', 3000, 'Специальности');
    await w.ok('header «Специальности»', await headingShown(p, 'Специальности'));
    const live = await storedRows(p, 'specialties');
    const t = await w.text();
    if (live.length === 0) await w.ok('none: «Специальностей пока нет»', t.includes('Специальностей пока нет'));
    else await w.ok('every stored specialty is listed', live.every((s) => t.includes(String(s.name).trim())), `specialties ${live.length}`);
    await w.ok('the add button «Новая специальность»', await p.getByRole('button', { name: 'Новая специальность' }).first().isVisible().catch(() => false));
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('specialties');
  }, BASIS_P10);
});
