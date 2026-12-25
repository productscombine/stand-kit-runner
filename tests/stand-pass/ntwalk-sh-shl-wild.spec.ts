// SHL-WILD-001E (part 12, nativelead 2996): an unknown path inside the shell goes to /clients by replace; no 404 page and
// no router error.
import { test } from './kit';
import { go, orderWalk, pairOwner } from './ordersWalk';
import { BASIS_P12, landedOn } from './shellWalk';

test('sh-shl-wild web', async ({ app: p }) => {
  test.setTimeout(180_000);
  await orderWalk(p, 'sh-shl-wild', pairOwner(), async (w) => {
    await go(p, `/zzz-t12-unknown-${Date.now()}`, 1000);
    const at = await landedOn(p, (x) => x.startsWith('/clients'));
    await w.ok('an unknown path lands on /clients', at.startsWith('/clients'), at);
    const t = await w.text();
    await w.ok('no «404» and no router error', !/\b404\b|Unexpected Application Error/.test(t), t.slice(0, 200));
    await w.shot('wild');
  }, BASIS_P12);
});
