// SET-ROLE-003E (part 10, nativelead 348): a role address with no role shows «Роль не найдена» and «← К ролям» leads back.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { BASIS_P10, headingShown } from './settingsWalk';

test('set-role-bad web', async ({ app: p }) => {
  test.setTimeout(240_000);
  await orderWalk(p, 'set-role-bad', pairOwner(), async (w) => {
    await go(p, '/settings/roles/zzz', 4000);
    const t = await w.text();
    await w.ok('«Роль не найдена»', t.includes('Роль не найдена'));
    await w.ok('no raw text, no crash', !RAW_TEXT.test(t) && !/Что-то пошло не так/.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('not-found');
    const back = p.getByRole('button', { name: /К ролям/ }).first();
    await w.ok('«← К ролям» is there', await back.isVisible().catch(() => false));
    await back.click().catch(() => {}); await p.waitForTimeout(3000);
    await w.ok('it leads to «Роли и доступ»', new URL(p.url()).pathname === '/settings/roles' && await headingShown(p, 'Роли и доступ'), p.url());
  }, BASIS_P10);
});
