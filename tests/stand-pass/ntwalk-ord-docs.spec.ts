// ORD-DOCS-001E (part 8, nativelead 2970): the documents screen loads its list from the server; with no network it says so
// and offers «Повторить», and the retry works once the network is back. «Go offline and reload» is walked as an in-app
// re-open (a full reload offline would test the service worker, not this screen).
import { test } from './kit';
import { sharedOpenOrder } from './standPass';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { watchRequests } from './tailWalk';

const LOADING = 'Загружаем документы с сервера…';
const FAILED = 'Не удалось загрузить документы с сервера';

test('ord-docs web', async ({ app: p }) => {
  test.setTimeout(420_000);
  const oid = sharedOpenOrder('ord-docs');
  await orderWalk(p, 'ord-docs', pairOwner(), async (w) => {
    await go(p, `/orders/${oid}`, 4000);
    await go(p, `/orders/${oid}/documents`, 500, 'Документы');
    w.note('loading line seen at open', String((await w.text()).includes(LOADING)));
    await p.getByText(LOADING).first().waitFor({ state: 'hidden', timeout: 60_000 }).catch(() => {});
    let t = await w.text();
    await w.ok('heading «Документы»', await p.getByRole('heading', { name: 'Документы' }).first().isVisible().catch(() => false));
    await w.ok('online: the list loaded (no failure line, no endless loading)', !t.includes(FAILED) && !t.includes(LOADING), t.slice(0, 200));
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('online');
    const list = watchRequests(p, /\/order\/[^/]+\/documents$/);
    await p.context().setOffline(true);
    try {
      await go(p, `/orders/${oid}`, 2000);
      await go(p, `/orders/${oid}/documents`, 500, 'Документы');
      const failed = await p.getByText(FAILED).first().waitFor({ timeout: 60_000 }).then(() => true).catch(() => false);
      t = await w.text();
      const said = `the list request: ${list.said()}; still open: ${list.open()}`;
      w.note('offline: the list request and the screen at the end', `${said}; ${t.slice(0, 300)}`);
      await w.ok('offline: the failure is said, not an empty list shown as final', failed, `${said}; ${t.slice(0, 300)}`);
      await w.ok('offline: «Повторить» is offered', await p.getByRole('button', { name: 'Повторить' }).first().isVisible().catch(() => false));
      await w.shot('offline');
    } finally { await p.context().setOffline(false); }
    await p.waitForTimeout(2000);
    const retry = p.getByRole('button', { name: 'Повторить' }).first();
    if (await retry.isVisible().catch(() => false)) await retry.click();
    await p.getByText(FAILED).first().waitFor({ state: 'hidden', timeout: 60_000 }).catch(() => {});
    await p.getByText(LOADING).first().waitFor({ state: 'hidden', timeout: 60_000 }).catch(() => {});
    t = await w.text();
    await w.ok('back online: «Повторить» loads the list', !t.includes(FAILED) && !t.includes(LOADING), t.slice(0, 200));
    const titles = await p.locator('main li, main [data-testid*="doc" i]').allInnerTexts().catch(() => [] as string[]);
    const firstLines = titles.map((x) => x.split('\n')[0].trim()).filter(Boolean);
    w.note('document rows', firstLines.join(' | ').slice(0, 500));
    if (!firstLines.length) w.skipped('the loaded list shows the documents of the order', 'no document row on the screen: the list checks passed on an empty list');
    await w.shot('retried');
  });
});
