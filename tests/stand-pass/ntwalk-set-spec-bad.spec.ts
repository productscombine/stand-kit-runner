// SET-SPEC-003E (part 10, nativelead 348): a specialty address with none shows «Специальность не найдена» and
// «← К специальностям» leads back.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { BASIS_P10, headingShown } from './settingsWalk';

test('set-spec-bad web', async ({ app: p }) => {
  test.setTimeout(240_000);
  await orderWalk(p, 'set-spec-bad', pairOwner(), async (w) => {
    await go(p, '/settings/specialties/zzz', 4000);
    const t = await w.text();
    await w.ok('«Специальность не найдена»', t.includes('Специальность не найдена'));
    await w.ok('no raw text, no crash', !RAW_TEXT.test(t) && !/Что-то пошло не так/.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('not-found');
    const back = p.getByRole('button', { name: /К специальностям/ }).first();
    await w.ok('«← К специальностям» is there', await back.isVisible().catch(() => false));
    await back.click().catch(() => {}); await p.waitForTimeout(3000);
    await w.ok('it leads to «Специальности»', new URL(p.url()).pathname === '/settings/specialties' && await headingShown(p, 'Специальности'), p.url());
  }, BASIS_P10);
});
