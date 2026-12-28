// ORD-LIST-001E (part 8, nativelead 2970): «Заказы» opens and shows the studio's own orders, in each of the three views (the new screens, key `orders-views`).
import { isIos, test } from './kit';
import { sharedOpenOrder, sharedClient } from './standPass';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { BASIS_VIEWS, ordersViewsKeyOn, walkOrdersViews } from './ordersViewsWalk';

test('ord-list web', async ({ app: p }) => {
  test.setTimeout(900_000);
  const oid = sharedOpenOrder('ord-list');
  const client = sharedClient('ord-list');
  await orderWalk(p, 'ord-list', pairOwner(), async (w) => {
    await w.need('p77 a left the client name of its order', !!client, 'p77-state.json has no «client»: rerun «p77 a»');
    await go(p, '/orders', 3000, 'Заказы');
    await w.ok('header «Заказы»', await p.getByRole('heading', { name: 'Заказы' }).first().isVisible().catch(() => false));
    // The stand has the key for every studio; the stub covers a stand whose runtime.env lacks FEATURES_FOR_ALL. No network stub on ios.
    if (!isIos(p)) { await ordersViewsKeyOn(p); await p.reload(); await p.waitForTimeout(5000); }
    const tabs = p.getByRole('tablist', { name: 'Вид заказов' });
    await w.need('the new order screens are on (key orders-views)', await tabs.waitFor({ timeout: 30_000 }).then(() => true, () => false), (await w.text()).slice(0, 300));
    const passHint = async () => { // the first-open hint of a view lies over the tabs too: passed on the way out and on the way in
      const hint = p.getByTestId('board-hint');
      await hint.waitFor({ timeout: 3000 }).catch(() => {});
      for (let i = 0; i < 8 && await hint.isVisible().catch(() => false); i++) { await hint.getByRole('button', { name: /^(Далее|Готово)$/ }).click(); await p.waitForTimeout(300); }
    };
    await passHint();
    for (const view of ['Доска', 'Календарь', 'Список']) {
      const tab = tabs.getByRole('tab', { name: new RegExp(`^${view}`) }); // the chosen one is named «Доска: как показывать», and a tap on it opens that sheet
      if (await tab.getAttribute('aria-selected') !== 'true') await tab.click({ timeout: 20_000 });
      await passHint();
      const t = await w.text();
      await w.ok(`${view}: view kept in the URL`, new URL(p.url()).searchParams.get('view') === ({ 'Доска': 'board', 'Календарь': 'calendar', 'Список': 'list' } as Record<string, string>)[view], p.url());
      // the calendar shows a day, the shared order may sit on another one: there it is noted; a card of the board names no client (boardCard.ts), so it is found by the order
      if (view === 'Календарь') w.note('Календарь: the order of p77 a on the shown day', String(t.includes(client!)));
      else if (view === 'Доска') await w.ok('Доска: the card of the order of p77 a is shown', await p.locator(`[data-board-card="${oid}"]`).first().isVisible().catch(() => false), oid);
      else await w.ok(`${view}: the order of p77 a is shown («${client}»)`, t.includes(client!));
      await w.ok(`${view}: no raw text`, !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
      await w.shot(view);
    }
    const viewBefore = new URL(p.url()).searchParams.get('view');
    await p.reload(); await p.waitForTimeout(8000);
    await w.ok('after reload the same view is kept', new URL(p.url()).searchParams.get('view') === viewBefore, `${viewBefore} -> ${p.url()}`);
    const t = await w.text();
    await w.ok('a studio with orders shows no «Создайте первый заказ»', !t.includes('Создайте первый заказ'));
    await w.ok('the add button (FAB) is there', await p.getByRole('button', { name: 'Создать заказ' }).first().isVisible().catch(() => false));
    w.note('order id under test', oid);
    // orders-views-1312 (lead review 2): the whole walk of the new screens.
    if (isIos(p)) { w.skipped('the new order screens on ios', 'WebDriver has no network switch, and the drag is not proven on a simulator; web and android walk them'); return; }
    w.note('the basis of the new screens', BASIS_VIEWS);
    await walkOrdersViews(w, { orderId: oid, client: client! });
  });
});
