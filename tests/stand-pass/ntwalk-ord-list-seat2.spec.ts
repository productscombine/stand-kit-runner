// ORD-LIST-002E (part 8, nativelead 2970): seat 2 sees what its rights give; a direct link opens or is a clean denial.
import { test } from './kit';
import { sharedOpenOrder } from './standPass';
import { orderWalk, pairSeat2, go, buttons, RAW_TEXT } from './ordersWalk';

const CRASH = /Что-то пошло не так|Ошибка приложения|Application error|Unexpected Application Error/i;

test('ord-list-seat2 web', async ({ app: p }) => {
  test.setTimeout(420_000);
  const oid = sharedOpenOrder('ord-list-seat2');
  await orderWalk(p, 'ord-list-seat2', pairSeat2(), async (w) => {
    await go(p, '/orders', 3000, 'Заказы');
    let t = await w.text();
    await w.ok('the list opens', !CRASH.test(t) && !/\/login/.test(p.url()), p.url());
    await w.ok('no raw text on the list', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('list');
    const rights = await p.evaluate(() => { try { return localStorage.getItem('izzi.lastLogin'); } catch { return null; } });
    w.note('signed in as', String(rights));
    await go(p, `/orders/${oid}`, 6000);
    t = await w.text();
    const opened = !/Заказ не найден/.test(t);
    w.note('direct link', opened ? 'opened' : 'denied («Заказ не найден»)');
    await w.ok('direct link: opens or a clean denial, never a crash', !CRASH.test(t) && t.length > 20);
    await w.ok('direct link: no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    // the case names «owner-only buttons» and «prices if closed for the role» but not the role's matrix: what the card offers
    // is recorded for the tester to judge against the seat's role, never guessed here as a verdict
    w.note('order card buttons', (await buttons(p)).join(' | ').slice(0, 600));
    w.note('order card shows a price', String(/\d\s?₽/.test(t)));
    await w.shot('order');
  });
});
