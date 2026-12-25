// ORD-STAGECHK-002E (part 8, nativelead 2970): a stage id that does not exist is a clean stop with a way back.
import { test } from './kit';
import { sharedOpenOrder } from './standPass';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';

test('ord-stagechk-bad web', async ({ app: p }) => {
  test.setTimeout(300_000);
  const oid = sharedOpenOrder('ord-stagechk-bad');
  await orderWalk(p, 'ord-stagechk-bad', pairOwner(), async (w) => {
    await go(p, `/orders/${oid}/stages/zzz/checklist`, 5000);
    const t = await w.text();
    await w.ok('«Стадия не найдена»', t.includes('Стадия не найдена'));
    await w.ok('no stack trace or raw text', !RAW_TEXT.test(t) && !/at \w+ \(|TypeError|ReferenceError/.test(t), t.slice(0, 200));
    await w.ok('no endless spinner', !(await p.locator('.animate-spin').first().isVisible().catch(() => false)));
    await w.shot('bad-id');
    // the way back: the app's own navigation leaves the dead id (the screen itself draws only the line)
    const nav = p.getByRole('link', { name: /Заказы/ }).first();
    const back = (await nav.isVisible().catch(() => false)) ? nav : p.getByRole('button', { name: /Заказы|Назад/ }).first();
    await w.ok('a way back is offered', await back.isVisible().catch(() => false));
    if (await back.isVisible().catch(() => false)) { await back.click(); await p.waitForTimeout(3000); await w.ok('the way back leaves the dead id', !p.url().includes('/stages/zzz'), p.url()); }
  });
});
