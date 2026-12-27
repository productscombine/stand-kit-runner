// ORD-MEDIA-001E (part 8, nativelead 2970): the media route shows the media block of this order, not the documents list.
import { test } from './kit';
import { sharedOpenOrder } from './standPass';
import { orderWalk, pairOwner, go, persistedState, RAW_TEXT } from './ordersWalk';

test('ord-media web', async ({ app: p }) => {
  test.setTimeout(300_000);
  const oid = sharedOpenOrder('ord-media');
  await orderWalk(p, 'ord-media', pairOwner(), async (w) => {
    await go(p, `/orders/${oid}`, 4000);
    await go(p, `/orders/${oid}/media`, 5000, 'Фото и видео');
    const t = await w.text();
    await w.ok('heading «Фото и видео»', await p.getByRole('heading', { name: 'Фото и видео' }).first().isVisible().catch(() => false));
    await w.ok('not the documents list', !(await p.getByRole('heading', { name: 'Документы' }).first().isVisible().catch(() => false)));
    await w.ok('the way back is «Заказ»', await p.getByRole('button', { name: 'Заказ' }).first().isVisible().catch(() => false));
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    const photos = ((await persistedState(p))?.photos ?? []).filter((x: any) => !x.deletedAt);
    const mine = photos.filter((x: any) => x.orderId === oid).length;
    const shown = await p.locator('.grid-cols-4 > .aspect-square').count().catch(() => 0);
    w.note('photos', `order ${mine}, studio ${photos.length}, thumbnails on screen ${shown}`);
    if (!mine) w.skipped('the photos of the order are shown, none of another', 'the order has no photo at this point of WALK_ORDER');
    await w.ok('no more thumbnails than this order has (no photos of another order)', shown <= mine, `${shown} > ${mine}`);
    await w.shot('media');
  });
});
