// NTF-LST-001E (part 12, nativelead 2996): the notifications screen: «Уведомления», the list or «Уведомлений нет», the push
// row. «Включить» is not pressed: the browser permission decides it, and a granted one leaves a push subscription of the
// pair owner on the server. An entry of another point needs an owner of 2 points (sh-ntf-go).
import { test } from './kit';
import { RAW_TEXT, go, orderWalk, pairOwner } from './ordersWalk';
import { BASIS_P12, shown } from './shellWalk';

test('sh-ntf-lst web', async ({ app: p }) => {
  test.setTimeout(180_000);
  await orderWalk(p, 'sh-ntf-lst', pairOwner(), async (w) => {
    await go(p, '/notifications', 3000, 'Уведомления');
    await w.ok('title «Уведомления»', await shown(p, 'Уведомления', 30_000));
    await p.getByText('Загрузка…').first().waitFor({ state: 'hidden', timeout: 30_000 }).catch(() => {});
    const t = await w.text();
    const empty = t.includes('Уведомлений нет');
    w.note('the list', empty ? 'Уведомлений нет' : t.slice(0, 200));
    await w.ok('the list or «Уведомлений нет» (no endless «Загрузка…»)', empty || !t.includes('Загрузка…'));
    if (await shown(p, 'Получать пуш-уведомления на этом устройстве')) {
      await w.ok('push row: «Включить»', await p.getByRole('button', { name: 'Включить' }).first().isVisible().catch(() => false));
    } else w.note('push row', 'not shown: the browser permission is denied or the device is subscribed');
    w.skipped('press «Включить»', 'a granted permission leaves a push subscription of the pair owner on the server');
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('list');
  }, BASIS_P12);
});
