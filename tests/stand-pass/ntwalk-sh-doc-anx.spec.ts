// DOC-ANX-001E (part 12, nativelead 2996): the inspection act step on the walk's OWN order (a T12 order of the p77 client,
// removed in finally): before the act is printed it says so, and neither «Открыть PDF» nor the photo step shows. After
// print and after the photo need an inspection act printed: the p77 chain prints the shared one, which a walk keeps closed.
import { test } from './kit';
import { RAW_TEXT, go, newOrderOf, orderWalk, pairOwner } from './ordersWalk';
import { sharedClient } from './standPass';
import { BASIS_P12, dropOwnOrder, shown } from './shellWalk';

test('sh-doc-anx web', async ({ app: p }) => {
  test.setTimeout(300_000);
  await orderWalk(p, 'sh-doc-anx', pairOwner(), async (w) => {
    const client = sharedClient('sh-doc-anx');
    await w.need('the p77 client (run «p77 a» first)', !!client);
    const id = await newOrderOf(w, client!);
    try {
      await go(p, `/orders/${id}/documents/annex`, 3000, 'Акт осмотра');
      await w.ok('title «Акт осмотра»', await shown(p, 'Акт осмотра', 30_000));
      await w.ok('before print: «Акт осмотра ещё не напечатан.»', await shown(p, 'Акт осмотра ещё не напечатан.', 15_000));
      await w.ok('before print: no «Открыть PDF»', !(await p.getByRole('button', { name: 'Открыть PDF' }).first().isVisible().catch(() => false)));
      await w.ok('before print: no photo step', !(await p.getByRole('button', { name: 'Сфотографировать' }).first().isVisible().catch(() => false)));
      const t = await w.text();
      await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
      await w.shot('before-print');
      w.skipped('after print, after the photo, offline photo', 'needs a printed inspection act on an order the walk may photograph');
    } finally {
      await w.ok('the T12 order is removed', await dropOwnOrder(w, id), id);
    }
  }, BASIS_P12);
});
