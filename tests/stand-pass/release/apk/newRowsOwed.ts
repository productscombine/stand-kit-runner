// release 1.5 build 2 on the APK, what the web walks of build 1 did not cover: (n8) «Это он» on the contract screen keeps
// the frame number; (n6) a jump over an undone inspection is refused; (owed since 12.12) a planned call and an added car
// made offline survive a force stop and reach the server; the client card in light and dark. P15_PART = this | jump | owed.
import { test } from '../shard';
import { buildOrder, draftInspection, pullLib, pushOrder } from '../../../../scripts/stand-fill/orders.mjs';
import { adb } from './android';
import { OW, airplane, api, device, dropMade, go, notices, path_, report, seedClient, shot, txt, uniq, visible, type Api } from './newRowsKit';

const PART = process.env.P15_PART || 'this';
test.setTimeout(20 * 60_000);

const shimOf = (a: Api) => ({ call: async (_t: string, _s: string, method: string, r: string, body?: unknown) => a.call(method, r.replace(/^\/api\/v1/, ''), body) });
/** A fresh order of a seeded client, in the app's own shape. */
async function order(a: Api, client: any, extra: Record<string, unknown> = {}) {
  const shim = shimOf(a);
  const lib = await pullLib(shim, '', OW.studioId);
  const settings = (await a.call('GET', '/settings')).settings;
  const now = new Date().toISOString();
  const b = await buildOrder(lib, OW.studioId, { client, car: client.cars[0], services: [lib.services[0]], createdByEmployeeId: a.me.employeeId, orderNumber: `N15-${uniq().slice(-6)}`, startAt: now, endAt: new Date(Date.now() + 864e5).toISOString(), createdAt: now, settings, priority: 'normal' });
  b.stages.sort((x: any, y: any) => x.position - y.position);
  Object.assign(b.order, extra);
  await pushOrder(shim, '', OW.studioId, b);
  return b;
}

test(`new15c ${PART} apk`, { tag: ['@screens-orders', '@screens-clients', '@app-order-documents'] }, async () => {
  const r = report(PART);
  const { chk, flow, note } = r;
  const a = await api();
  const made: string[] = [];
  const read = async (id: string) => (await a.live('clients')).find((c) => c.id === id);
  try {
    if (PART === 'this') {
      const plate = 'Т' + uniq().slice(-3) + 'ТТ77', frame = 'JZA80-' + uniq().slice(-6);
      const phone = '+79' + uniq().padStart(9, '6').slice(-9);
      const found = await seedClient(a, 'Найденный' + uniq(), (c) => { c.cars[0].licensePlate = plate; delete c.cars[0].vin; delete c.cars[0].noVin; delete c.cars[0].frameNumber; }, { phone });
      const mine = await seedClient(a, 'Заказчик' + uniq(), (c) => { c.phone = ''; c.noPhoneReason = 'проход n8'; c.cars[0].licensePlate = plate; delete c.cars[0].vin; c.cars[0].noVin = true; c.cars[0].frameNumber = frame; });
      const b = await order(a, mine);
      const oid = b.order.id; made.push(oid);
      note(`n8 order car snapshot before: ${JSON.stringify(b.order.carSnapshot)}`);
      const d = await device(r.out); const p = d.p;
      await flow('n8 «Это он»', p, async () => {
        await go(p, '/orders'); await go(p, '/orders/' + oid); await p.waitForTimeout(2000); await go(p, `/orders/${oid}/documents/contract/compose`); await p.waitForTimeout(3000);
        const ph = p.getByLabel('Телефон клиента'); await ph.waitFor({ timeout: 30_000 });
        await ph.fill(phone); await ph.blur(); await p.waitForTimeout(2500);
        const same = p.getByRole('button', { name: 'Это он', exact: true });
        await shot(p, 'n8-offered');
        chk('n8 the contract screen names the found client and offers «Это он»', await visible(same), (await p.getByTestId('phone-dup').innerText().catch(async () => (await txt(p)).slice(0, 300))).replace(/\s+/g, ' '));
        await same.click(); await p.waitForTimeout(12_000); await shot(p, 'n8-after');
        const o = (await a.live('orders')).find((x) => x.id === oid);
        chk('n8 the order moved to the found client', o?.clientId === found.id, `clientId ${o?.clientId === found.id ? 'found' : o?.clientId === mine.id ? 'still the order\'s' : o?.clientId}`);
        const card = await read(found.id);
        const car = card.cars.find((c: any) => c.id === o?.carId) ?? card.cars.find((c: any) => c.licensePlate === plate);
        chk('n8 the car on the found card keeps «VIN нет» and the frame number', car?.noVin === true && car?.frameNumber === frame, JSON.stringify({ cars: card.cars.length, noVin: car?.noVin, frameNumber: car?.frameNumber, expected: frame }));
        const shown = await txt(p);
        // the row that was asked stays on the open screen so the rows do not jump: it must hold the number, not ask it anew
        const kept = await p.getByLabel('Номер кузова (рамы)').inputValue().catch(() => null);
        chk('n8 the open contract screen holds the frame number, the order keeps it too', (kept === null || kept === frame) && o?.carSnapshot?.frameNumber === frame, JSON.stringify({ field: kept, snapshot: o?.carSnapshot }));
        await go(p, '/orders'); await go(p, '/orders/' + oid); await p.waitForTimeout(1500); await go(p, `/orders/${oid}/documents/contract/compose`); await p.waitForTimeout(3000);
        await shot(p, 'n8-again');
        chk('n8 the contract screen opened again asks neither the frame number nor the phone', !(await p.getByLabel('VIN нет').isVisible().catch(() => false)) && !(await p.getByLabel('Телефон клиента').isVisible().catch(() => false)), shown.slice(0, 0) + (await txt(p)).slice(0, 250));
        await go(p, '/clients'); await go(p, '/clients/' + found.id); await p.waitForTimeout(2000);
        await p.getByRole('button', { name: new RegExp(plate) }).first().click().catch(() => {}); await p.waitForTimeout(2000);
        await shot(p, 'n8-found-car');
        const values = await p.locator('input').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value).filter(Boolean));
        chk('n8 the card of the found client shows the frame number', values.includes(frame) || (await txt(p)).includes(frame), `${path_(p)} ${JSON.stringify(values).slice(0, 200)}`);
      });
      await d.close();
    }

    if (PART === 'jump') {
      const client = await seedClient(a, 'Прыгунов' + uniq());
      const b = await order(a, client, { inspection: draftInspection() });
      const oid = b.order.id; made.push(oid);
      const stages = async () => (await a.live('orderStageInstances')).filter((s) => s.orderId === oid).sort((x, y) => x.position - y.position).map((s) => s.status).join(',');
      const later = b.stages.find((s: any) => s.systemKind !== 'inspection' && s.systemKind !== 'qc' && s.systemKind !== 'handover');
      note(`n6 jump stages: ${b.stages.map((s: any) => `${s.stageName}:${s.systemKind ?? ''}`).join(', ')}`);
      const d = await device(r.out); const p = d.p;
      await flow('n6 jump over an undone inspection', p, async () => {
        const before = await stages();
        await go(p, '/orders'); await go(p, '/orders/' + oid); await p.waitForTimeout(4000); await shot(p, 'n6j-card');
        await p.getByRole('button', { name: new RegExp(later.stageName) }).or(p.getByText(later.stageName, { exact: true })).first().click(); await p.waitForTimeout(700);
        let t = await txt(p); await shot(p, 'n6j-tap');
        const go_ = p.getByRole('button', { name: /^(Начать|В работу|Перейти|Взять в работу)/ }).first();
        if (!/Сначала проведите осмотр/.test(t) && await go_.isVisible().catch(() => false)) { await go_.click(); await p.waitForTimeout(700); t = await txt(p); await shot(p, 'n6j-tap2'); }
        chk('n6 a tap on a later stage with the inspection undone says «Сначала проведите осмотр»', /Сначала проведите осмотр/.test(t), t.slice(-300));
        await p.waitForTimeout(8000);
        chk('n6 the refused jump changes no stage on the server', (await stages()) === before, `${before} -> ${await stages()}`);
      });
      await d.close();
    }

    if (PART === 'owed') {
      const client = await seedClient(a, 'Константинопольский-Преображенский' + uniq(), (c) => { c.contactLog = [{ at: new Date(Date.now() - 3 * 864e5).toISOString(), outcome: 'reached', kind: 'callback', note: 'первый разговор', byEmployeeId: a.me.employeeId }]; });
      const first = await device(r.out); let p = first.p;
      await flow('owed offline call and car', p, async () => {
        await go(p, '/clients'); await go(p, '/clients/' + client.id); await p.getByText(client.lastName).first().waitFor();
        await p.waitForTimeout(2000);
        airplane(true); await p.waitForTimeout(3000);
        await p.getByRole('button', { name: 'Запланировать звонок' }).first().click();
        const s = p.getByRole('dialog'); await s.first().waitFor(); await p.waitForTimeout(600);
        await s.getByRole('button', { name: '+2 недели' }).click();
        await s.getByPlaceholder('Заметка: что обсудить').fill('Офлайн звонок прохода');
        await s.getByRole('button', { name: 'Запланировать', exact: true }).click(); await p.waitForTimeout(2000);
        await p.getByRole('button', { name: 'Добавить машину' }).first().click(); await p.waitForTimeout(2000);
        await p.getByPlaceholder('Toyota').last().fill('Kia'); await p.getByPlaceholder('Camry').last().fill('Sorento');
        await p.getByPlaceholder('А123ВВ77').last().fill('О' + uniq().slice(-3) + 'ОО77');
        const year = p.getByPlaceholder('2020').last(); if (await year.isVisible().catch(() => false)) await year.fill('2023');
        await p.getByRole('button', { name: /^(Сохранить и закрыть|Сохранить|Добавить)$/ }).last().click(); await p.waitForTimeout(4000);
        await shot(p, 'owed-offline');
        const c = await read(client.id);
        chk('owed offline: the server has neither the call nor the car yet', !c.nextContactAt && c.cars.length === 1, JSON.stringify({ next: c.nextContactAt, cars: c.cars.length }));
      });
      await first.close(); // force stop with both unsent
      await new Promise((done) => setTimeout(done, 5000));
      const again = await device(r.out, { reopen: true }); p = again.p;
      await flow('owed reopen offline', p, async () => {
        await notices(p); await go(p, '/clients'); await go(p, '/clients/' + client.id); await p.waitForTimeout(3000);
        const more = p.getByRole('button', { name: /ещё \d/ }).first(); if (await visible(more, 5000)) await more.click(); await p.waitForTimeout(1200); // the second car is folded under «ещё 1»
        const t = await txt(p); await shot(p, 'owed-reopened');
        chk('owed force stop and reopen without a network: the planned call and the added car are on the card', t.includes('Офлайн звонок прохода') && t.includes('Sorento'), t.slice(0, 350));
      });
      await flow('owed network back', p, async () => {
        airplane(false); await p.waitForTimeout(3000); await p.evaluate(() => window.dispatchEvent(new Event('online')));
        let c: any;
        for (let i = 0; i < 30; i++) { c = await read(client.id); if (c.nextContactAt && c.cars.length === 2) break; await p.waitForTimeout(3000); }
        chk('owed network on: the planned call and the car reach the server', !!c.nextContactAt && c.nextContactNote === 'Офлайн звонок прохода' && c.cars.length === 2 && c.cars.some((x: any) => x.model === 'Sorento'), JSON.stringify({ next: c.nextContactAt, note: c.nextContactNote, cars: c.cars.map((x: any) => x.model), log: c.contactLog?.length }));
      });
      for (const mode of ['no', 'yes']) {
        await flow(`owed card ${mode === 'yes' ? 'dark' : 'light'}`, p, async () => {
          adb('shell', 'cmd', 'uimode', 'night', mode); await p.waitForTimeout(3000);
          await go(p, '/clients'); await go(p, '/clients/' + client.id); await p.waitForTimeout(2500);
          await shot(p, `owed-card-${mode === 'yes' ? 'dark' : 'light'}`);
          const look = await p.evaluate(() => ({ dark: matchMedia('(prefers-color-scheme: dark)').matches, cls: document.documentElement.className, bg: getComputedStyle(document.body).backgroundColor, ink: getComputedStyle(document.body).color }));
          const more = p.getByRole('button', { name: /ещё \d/ }).first(); if (await visible(more, 4000)) await more.click(); await p.waitForTimeout(1000);
          chk(`owed the client card opens with the system in ${mode === 'yes' ? 'dark' : 'light'}: the whole card is drawn`, (await txt(p)).includes('Sorento'), JSON.stringify(look));
        });
      }
      adb('shell', 'cmd', 'uimode', 'night', 'no');
      await again.close();
    }
  } finally {
    airplane(false);
    for (const oid of made) await dropMade(r.out, a, oid).catch((e) => note('drop failed ' + oid + ' ' + String(e).slice(0, 200)));
  }
  chk(`${PART}: no page error`, !r.out.pageErrors.length, r.out.pageErrors.slice(0, 4).join(' | '));
  r.out.endedAt = new Date().toISOString(); r.save();
});
