// DOC-REF-001E (part 12, nativelead 2996): the refusal act step on the walk's OWN order (never the shared p77 one, whose
// cancel would break WALK_ORDER): open order = «Заказ не отменён…»; cancelled by the client with no signed contract =
// «Договор не подписан…». The order is removed in finally. A signed contract and a studio cancel need a contract signed on
// an order the walk may cancel: not walked.
import { test } from './kit';
import { RAW_TEXT, go, newOrderOf, orderWalk, pairOwner } from './ordersWalk';
import { sharedClient } from './standPass';
import { BASIS_P12, cancelOwnOrder, dropOwnOrder, shown } from './shellWalk';

const NOT_CANCELLED = 'Заказ не отменён. Акт об отказе оформляют после отмены заказа.';
const NO_CONTRACT = 'Договор не подписан. Акт об отказе оформляют к подписанному договору.';

test('sh-doc-ref web', async ({ app: p }) => {
  test.setTimeout(300_000);
  await orderWalk(p, 'sh-doc-ref', pairOwner(), async (w) => {
    const client = sharedClient('sh-doc-ref');
    await w.need('the p77 client (run «p77 a» first)', !!client);
    const id = await newOrderOf(w, client!);
    try {
      await go(p, `/orders/${id}/documents/refusal`, 3000);
      await w.ok('open order: «Заказ не отменён…»', await shown(p, NOT_CANCELLED, 30_000));
      await w.ok('open order: no «Составить акт»', !(await p.getByRole('button', { name: 'Составить акт' }).first().isVisible().catch(() => false)));
      await w.shot('open');
      const stopped = await cancelOwnOrder(w, id);
      await w.need('the order is cancelled as «Клиент отменил»', !stopped, stopped);
      await go(p, `/orders/${id}/documents/refusal`, 3000);
      await w.ok('cancelled, no contract: «Договор не подписан…»', await shown(p, NO_CONTRACT, 30_000), `in place of the line: ${(await w.text()).slice(0, 300)}`);
      await w.ok('cancelled, no contract: no «Составить акт»', !(await p.getByRole('button', { name: 'Составить акт' }).first().isVisible().catch(() => false)));
      const t = await w.text();
      await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
      await w.shot('cancelled');
      w.skipped('signed contract, client refused: fields, compose, photo', 'needs a signed contract on an order the walk may cancel');
      w.skipped('cancelled by the studio: «…от заказа отказался не клиент.»', 'needs a signed contract (the contract block comes first)');
    } finally {
      await w.ok('the T12 order is removed', await dropOwnOrder(w, id), `${id}: ${(await w.text()).slice(0, 200)}`);
    }
  }, BASIS_P12);
});
