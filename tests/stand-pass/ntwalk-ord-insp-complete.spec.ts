// ORD-INSPCOMPLETE-001E (part 8, nativelead 2970): the inspection completion route opens for a real order and is a clean
// «Заказ не найден» for an id that does not exist. Nothing is pressed: completing is the p77 walk's, not this one's.
import { test } from './kit';
import { sharedOpenOrder } from './standPass';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';

test('ord-insp-complete web', async ({ app: p }) => {
  test.setTimeout(300_000);
  const oid = sharedOpenOrder('ord-insp-complete');
  await orderWalk(p, 'ord-insp-complete', pairOwner(), async (w) => {
    await go(p, `/orders/${oid}`, 4000);
    await go(p, `/orders/${oid}/inspection/complete`, 5000);
    let t = await w.text();
    await w.ok('a real order is never «Заказ не найден»', !t.includes('Заказ не найден'));
    await w.ok('a real order draws a screen', t.length > 40, t.slice(0, 200));
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    w.note('completion screen', t.slice(0, 400));
    await w.shot('real');
    await go(p, '/orders/zzz/inspection/complete', 4000);
    t = await w.text();
    await w.ok('id zzz: «Заказ не найден»', t.includes('Заказ не найден'));
    await w.ok('id zzz: not a blank page', t.length > 10);
    await w.shot('zzz');
  });
});
