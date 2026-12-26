// release 1.5 build 2 on the APK: a short walk of the OLD order screens, as a studio without the key `orders-views` gets
// them. Every studio of the stand has the key, so the answer of GET /settings is changed on its way to the page (the other
// direction of ../../ordersViewsWalk.ts ordersViewsKeyOn); nothing is written to the studio. See newRowsKit.ts for the account.
import { test } from '../shard';
import { buildOrder, pullLib, pushOrder } from '../../../../scripts/stand-fill/orders.mjs';
import { OW, api, device, dropMade, go, path_, report, seedClient, shot, txt, uniq, visible } from './newRowsKit';

const KEY_OFF = `(() => {
  if (window.__ordersViewsOff) return;
  window.__ordersViewsOff = true;
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const asked = input instanceof Request ? input : null;
    const method = ((init && init.method) || (asked && asked.method) || 'GET').toUpperCase();
    const res = await real(input, init);
    if (method !== 'GET' || !/\\/api\\/v1\\/settings(\\?|$)/.test(asked ? asked.url : String(input)) || !res.ok) return res;
    const body = await res.clone().json().catch(() => null);
    if (!body || typeof body !== 'object') return res;
    window.__keyTaken = true;
    const named = Array.isArray(body.featureFlags) ? body.featureFlags : [];
    return new Response(JSON.stringify({ ...body, featureFlags: named.filter((f) => f !== 'orders-views') }), { status: res.status, headers: res.headers });
  };
})()`;

test('old order screens apk', { tag: ['@screens-orders'] }, async () => {
  test.setTimeout(10 * 60_000);
  const r = report('old'); const { chk, flow, note } = r;
  const a = await api();
  const client = await seedClient(a, 'Старов' + uniq());
  const shim = { call: async (_t: string, _s: string, method: string, path: string, body?: unknown) => a.call(method, path.replace(/^\/api\/v1/, ''), body) };
  const lib = await pullLib(shim, '', OW.studioId);
  const settings = (await a.call('GET', '/settings')).settings;
  const now = new Date().toISOString();
  const b = await buildOrder(lib, OW.studioId, { client, car: client.cars[0], services: [lib.services[0]], createdByEmployeeId: a.me.employeeId, orderNumber: `N15-${uniq().slice(-6)}`, startAt: now, endAt: new Date(Date.now() + 864e5).toISOString(), createdAt: now, settings, priority: 'normal' });
  await pushOrder(shim, '', OW.studioId, b);
  const plate = client.cars[0].licensePlate;
  const d = await device(r.out); const p = d.p;
  const own = async () => (await txt(p)).replace(/\s/g, '').includes(plate);
  try {
    await flow('old: the key taken from the answer', p, async () => {
      await p.addInitScript(KEY_OFF);
      await p.reload(); await p.waitForTimeout(10_000);
      await go(p, '/studio'); await go(p, '/orders'); await p.waitForTimeout(4000);
      const taken = await p.evaluate(() => (window as any).__keyTaken === true);
      const newTabs = await p.getByRole('tablist', { name: 'Вид заказов' }).count();
      chk('old: the settings answer without the key was given, the new switch «Вид заказов» is not there', taken && !newTabs, `answer changed ${taken}, new switch ${newTabs}`);
    });
    for (const word of ['Доска', 'Календарь', 'Список']) {
      await flow(`old ${word}`, p, async () => {
        const tab = p.getByRole('tab', { name: new RegExp(`^${word}`) }).or(p.getByRole('button', { name: word, exact: true })).first();
        await tab.click(); await p.waitForTimeout(2500);
        for (let i = 0; i < 6; i++) { const next = p.getByTestId('board-hint').getByRole('button', { name: /^(Далее|Готово)$/ }); if (!(await visible(next, 1500))) break; await next.click(); }
        // the old list keeps the last chosen filter and names a client by first name: ask for «Все» and the own plate
        if (word === 'Список') {
          await p.getByRole('button', { name: 'Все', exact: true }).or(p.getByRole('tab', { name: 'Все', exact: true })).first().click();
          await p.getByPlaceholder('Имя, телефон, номер').fill(plate); await p.waitForTimeout(2000);
        }
        const t = await txt(p); await shot(p, `old-${word}`);
        note(`old ${word}: ${path_(p)} ${t.slice(0, 200)}`);
        // the board and the list show the order of this walk; the calendar shows its days
        if (word === 'Календарь') chk(`old ${word} opens`, /декабр|Пн|пн/i.test(t) && !/Что-то пошло не так/.test(t), t.slice(0, 200));
        else chk(`old ${word} opens and holds the order of the walk`, await own() || t.includes(client.lastName), t.slice(0, 300));
      });
    }
    await flow('old card from the list', p, async () => {
      await p.getByText(plate).or(p.getByText(client.lastName)).first().click(); await p.waitForTimeout(3500);
      const t = await txt(p); await shot(p, 'old-card');
      chk('old: a tap on the order of the list opens its card with client and car', path_(p) === `/orders/${b.order.id}` && t.includes(client.lastName) && await own(), `${path_(p)} ${t.slice(0, 200)}`);
      await go(p, '/orders'); await p.waitForTimeout(1500);
      chk('old: the way back stays on the old screens', !(await p.getByRole('tablist', { name: 'Вид заказов' }).count()), path_(p));
    });
  } finally {
    await d.close(); // the app is killed: the changed answer goes with its page
    await dropMade(r.out, a, b.order.id).catch((e) => note('drop failed ' + String(e).slice(0, 200)));
  }
  chk('old: no page error', !r.out.pageErrors.length, r.out.pageErrors.slice(0, 4).join(' | '));
  r.out.endedAt = new Date().toISOString(); r.save();
});
