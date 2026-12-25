// SET-BAY-003E (part 10, nativelead 348): a bay address with no bay shows «Бокс не найден» and «К списку боксов» leads back.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { BASIS_P10, headingShown } from './settingsWalk';

test('set-bay-bad web', async ({ app: p }) => {
  test.setTimeout(240_000);
  await orderWalk(p, 'set-bay-bad', pairOwner(), async (w) => {
    await go(p, '/settings/workbays/zzz', 4000);
    const t = await w.text();
    await w.ok('«Бокс не найден»', t.includes('Бокс не найден'));
    await w.ok('no raw text, no crash', !RAW_TEXT.test(t) && !/Что-то пошло не так/.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('not-found');
    const back = p.getByRole('button', { name: 'К списку боксов' }).first();
    await w.ok('«К списку боксов» is there', await back.isVisible().catch(() => false));
    await back.click().catch(() => {}); await p.waitForTimeout(3000);
    await w.ok('it leads to «Боксы»', new URL(p.url()).pathname === '/settings/workbays' && await headingShown(p, 'Боксы'), p.url());
  }, BASIS_P10);
});
