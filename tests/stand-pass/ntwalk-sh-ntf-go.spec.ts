// NTF-GO-001E (part 12, nativelead 2996, 2997): the studio switch redirect /go. With no target it goes straight to `next`;
// a junk target shows «Переключаем точку…», then after its 8 s wait (SwitchStudioRedirect WAIT_MS) the toast and
// /notifications. A valid other point needs an owner of 2 points: not exercised (nativelead 2997 Q2, a follow-up slice).
import { test } from './kit';
import { go, orderWalk, pairOwner } from './ordersWalk';
import { BASIS_P12, landedOn, shown } from './shellWalk';

test('sh-ntf-go web', async ({ app: p }) => {
  test.setTimeout(180_000);
  await orderWalk(p, 'sh-ntf-go', pairOwner(), async (w) => {
    await go(p, '/go?next=%2Fclients', 500);
    const direct = await landedOn(p, (x) => x.startsWith('/clients'), 10_000);
    await w.ok('no target: straight to next (/clients)', direct.startsWith('/clients'), direct);
    await go(p, `/go?studioId=zzz-t12-${Date.now()}&next=%2Fclients`, 0);
    await w.ok('junk target: «Переключаем точку…»', await shown(p, 'Переключаем точку…', 5000));
    const toast = shown(p, /Другая точка не открылась за отведённое время/, 25_000);
    const at = await landedOn(p, (x) => x.startsWith('/notifications'), 25_000);
    await w.ok('junk target: the timeout toast', await toast);
    await w.ok('junk target: lands on /notifications, not the old screen', at.startsWith('/notifications'), at);
    await w.shot('junk');
    w.skipped('switch to a valid other point', 'the pair owner has one point; 2 points come with the fresh 2-point form (nativelead 2997 Q2)');
    await go(p, '/clients', 1500);
  }, BASIS_P12);
});
