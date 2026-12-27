// SHL-ROOT-001E (part 12, nativelead 2996): «/» inside the shell goes to /clients by replace; a reload stays, back never
// stays on «/».
import { back, test } from './kit';
import { dismissNotices, go, orderWalk, pairOwner } from './ordersWalk';
import { BASIS_P12, here, landedOn } from './shellWalk';

test('sh-shl-root web', async ({ app: p }) => {
  test.setTimeout(180_000);
  await orderWalk(p, 'sh-shl-root', pairOwner(), async (w) => {
    await go(p, '/', 1000);
    const at = await landedOn(p, (x) => x.startsWith('/clients'));
    await w.ok('«/» lands on /clients', at.startsWith('/clients'), at);
    await p.reload(); await p.waitForTimeout(6000); await dismissNotices(p);
    await w.ok('after a reload still on /clients', here(p).startsWith('/clients'), here(p));
    await back(p);
    const after = await landedOn(p, (x) => x !== '/', 3000);
    await w.ok('back does not stay on «/»', after !== '/', after);
    await w.shot('root');
  }, BASIS_P12);
});
