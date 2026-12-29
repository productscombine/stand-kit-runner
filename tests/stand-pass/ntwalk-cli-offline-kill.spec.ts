// CLI-ZERO-001E (release 1.5, case 15 of the hand test): with no way to the server a call is planned, a second car is added and an
// item of a checklist is ticked; the app is killed and opened again. All three are on the screens and reach the server.
import { leaveField, test } from './kit';
import { orderWalk, pairOwner, go, persistedState, dismissNotices } from './ordersWalk';
import { BASIS_P9 } from './clientsWalk';
import { cutOff, killed, ownChecklist, ownClient } from './phoneHand';

const NOTE = 'Обсудить плёнку';

test('cli-offline-kill web', async ({ app: p }) => {
  test.setTimeout(600_000);
  const owner = pairOwner();
  const mine = await ownClient(owner, 'Безсети');
  const { orderId, stageId, itemId } = await ownChecklist(owner, mine);
  await orderWalk(p, 'cli-offline-kill', owner, async (w) => {
    const list = `/orders/${orderId}/stages/${stageId}/checklist`;
    const server = async () => {
      const c = (await mine.server.live('clients')).find((x) => x.id === mine.id);
      const s = (await mine.server.live('orderStageInstances')).find((x) => x.id === stageId);
      return { call: c?.nextContactNote === NOTE, car: (c?.cars ?? []).some((x: any) => x.model === 'Rio'), tick: s?.checklistResults?.[itemId]?.state === 'done' };
    };

    // the card shows one car and «ещё 1»: the other one is behind it
    const secondCar = async () => {
      await p.getByText(/^ещё 1$/).first().click({ timeout: 10_000 }).catch(() => {}); await p.waitForTimeout(1500);
      return (await w.text()).includes('Rio');
    };

    await go(p, '/clients'); await go(p, `/clients/${mine.id}`, 4000);
    await p.getByText(mine.lastName).first().waitFor({ timeout: 30_000 });
    await cutOff(p);
    await p.getByRole('button', { name: 'Запланировать звонок' }).first().click();
    await p.getByPlaceholder('Заметка: что обсудить').fill(NOTE); await leaveField(p);
    await p.getByRole('button', { name: '+2 недели' }).click();
    await p.getByRole('button', { name: 'Запланировать', exact: true }).last().click(); await p.waitForTimeout(2500);
    await w.ok('no network: the planned call is on the card', (await w.text()).includes(NOTE), (await w.text()).slice(0, 300));
    await p.getByRole('button', { name: 'Добавить машину' }).first().click(); await p.waitForTimeout(1800);
    await p.getByPlaceholder('Toyota').last().fill('Kia'); await p.getByPlaceholder('Camry').last().fill('Rio');
    await p.getByPlaceholder('А123ВВ77').last().fill('О' + String(Date.now()).slice(-3) + 'ОО77');
    const year = p.getByPlaceholder('2020').last(); if (await year.isVisible().catch(() => false)) await year.fill('2023');
    await leaveField(p);
    await p.getByRole('button', { name: /^(Сохранить и закрыть|Сохранить|Добавить)$/ }).last().click(); await p.waitForTimeout(3000);
    await go(p, `/clients/${mine.id}`, 2500);
    await w.ok('no network: the second car is on the card', await secondCar(), (await w.text()).slice(0, 400));
    await go(p, '/clients');
    await go(p, '/orders'); await go(p, `/orders/${orderId}`); await go(p, list, 4000);
    await p.getByText('Пункт прохода').first().waitFor({ timeout: 20_000 });
    await p.getByRole('button', { name: 'Готово', exact: true }).first().click(); await p.waitForTimeout(3000);
    await w.shot('ticked-offline');
    const none = await server();
    await w.ok('no network: the server has none of the three yet', !none.call && !none.car && !none.tick, JSON.stringify(none));

    w.note('the kill', await killed(p));
    await p.waitForTimeout(10_000); await dismissNotices(p);
    await go(p, `/clients/${mine.id}`, 4000);
    const card = await w.text(); await w.shot('card-after');
    await w.ok('opened again: the planned call is on the card', card.includes(NOTE), card.slice(0, 300));
    await w.ok('opened again: the second car is on the card', await secondCar(), (await w.text()).slice(0, 400));
    let got = await server();
    for (let i = 0; i < 30 && !(got.call && got.car && got.tick); i++) { await p.waitForTimeout(3000); got = await server(); }
    await w.ok('the server holds the call, the car and the tick', got.call && got.car && got.tick, JSON.stringify(got));
    const kept = ((await persistedState(p))?.orderStageInstances ?? []).find((s: any) => s.id === stageId);
    await w.ok('the tick stands in the app', kept?.checklistResults?.[itemId]?.state === 'done', JSON.stringify(kept?.checklistResults?.[itemId] ?? null));
  }, BASIS_P9);
});
