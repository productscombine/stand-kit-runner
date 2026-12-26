// release 1.5, new rows n4, n5, n6, n7: (n4) checklist ticks made offline survive a kill and reach the server and a second
// device; (n5) two devices edit one client's cars and one studio's settings, nothing is lost; (n6) handover without papers
// with its reason (the jump over an undone inspection is in passWrite.ts); (n7) a deleted client: the card, its history and
// its order papers open. P15_PART = ticks | devices | papers | deleted. See newRowsKit.ts for the account.
import crypto from 'node:crypto';
import { type Page } from '@playwright/test';
import { test } from '../shard';
import { takeAirErrors } from '../airOff';
import * as F from '../../../../scripts/stand-fill/flow.mjs';
import { buildOrder, pullLib, pushOrder } from '../../../../scripts/stand-fill/orders.mjs';
import { API, ENG, OW, api, device, dropMade, go, notices, path_, report, seedClient, shot, txt, uniq, visible, type Api } from './newRowsKit';

const PART = process.env.P15_PART || 'ticks';
test.setTimeout(20 * 60_000);

const shimOf = (a: Api) => ({ call: async (_t: string, _s: string, method: string, r: string, body?: unknown) => a.call(method, r.replace(/^\/api\/v1/, ''), body) });

/** A fresh order of a seeded client; `edit` changes its stages before the push. */
async function order(a: Api, client: any, edit: (stages: any[]) => void = () => {}) {
  const shim = shimOf(a);
  const lib = await pullLib(shim, '', OW.studioId);
  const settings = (await a.call('GET', '/settings')).settings;
  const now = new Date().toISOString();
  const b = await buildOrder(lib, OW.studioId, { client, car: client.cars[0], services: [lib.services[0]], createdByEmployeeId: a.me.employeeId, orderNumber: `N15-${uniq().slice(-6)}`, startAt: now, endAt: new Date(Date.now() + 864e5).toISOString(), createdAt: now, settings, priority: 'normal' });
  b.stages.sort((x: any, y: any) => x.position - y.position);
  edit(b.stages);
  await pushOrder(shim, '', OW.studioId, b);
  return b;
}

test(`new15b ${PART} ${ENG}`, { tag: ['@screens-orders', '@screens-clients', '@screens-settings'] }, async ({ baseURL }) => {
  const r = report(PART);
  const { chk, flow, note } = r;
  const a = await api();
  const shim = shimOf(a);
  const made: string[] = [];

  try {
  if (PART === 'ticks') {
    const client = await seedClient(a, 'Галочкин' + uniq());
    const ids = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
    let stage: any;
    const b = await order(a, client, (stages) => {
      stage = stages.find((s) => s.systemKind !== 'inspection' && s.systemKind !== 'qc' && s.systemKind !== 'handover');
      stage.checklist = ids.map((id, i) => ({ id, text: `Пункт ${i + 1} прохода`, isMandatory: i < 2 }));
    });
    const oid = b.order.id; made.push(oid);
    await F.contractNotNeeded(shim, '', OW.studioId, oid);
    // 1.5: nobody jumps an undone inspection, so every stage before the walked one is closed first
    for (const s of b.stages.filter((x: any) => x.position < stage.position)) {
      await F.transition(shim, '', OW.studioId, oid, [{ stageInstanceId: s.id, status: 'in_progress' }]);
      await F.passChecklist(shim, '', OW.studioId, oid, s);
      await F.transition(shim, '', OW.studioId, oid, [{ stageInstanceId: s.id, status: 'done' }]);
    }
    await F.transition(shim, '', OW.studioId, oid, [{ stageInstanceId: stage.id, status: 'in_progress' }]);
    const onServer = async () => ((await a.live('orderStageInstances')).find((s) => s.id === stage.id)?.checklistResults ?? {}) as Record<string, any>;
    const url = `/orders/${oid}/stages/${stage.id}/checklist`;
    const pressed = (p: Page) => p.getByRole('button', { name: 'Готово', exact: true }).evaluateAll((els) => els.filter((e) => e.className.includes('--izz-s5')).length);
    const first = await device(baseURL!, r.out);
    let p = first.p;
    await flow('n4 ticks offline', p, async () => {
      await go(p, '/orders'); await go(p, '/orders/' + oid); await go(p, url);
      await p.getByText('Пункт 1 прохода').waitFor();
      // the service worker must hold the shell before the network goes
      await p.evaluate(() => navigator.serviceWorker?.ready.then(() => true));
      await p.reload(); await p.waitForTimeout(6000); await notices(p);
      await p.getByText('Пункт 1 прохода').waitFor();
      await first.ctx.setOffline(true); await p.waitForTimeout(1500);
      const done = p.getByRole('button', { name: 'Готово', exact: true });
      await done.nth(0).click(); await p.waitForTimeout(500); await done.nth(1).click(); await p.waitForTimeout(2500);
      chk('n4 offline: both ticks are shown on', (await pressed(p)) === 2, `${await pressed(p)} on`);
      chk('n4 offline: the server has no tick yet', !Object.keys(await onServer()).length, JSON.stringify(await onServer()));
      await shot(p, 'n4-offline-ticked');
    });
    await first.close(); // the app is killed with the ticks unsent
    await new Promise((done) => setTimeout(done, 8000));
    chk('n4 killed offline: the server still has no tick', !Object.keys(await onServer()).length, JSON.stringify(await onServer()));
    const again = await device(baseURL!, r.out, { dir: first.dir, login: false });
    p = again.p;
    // Playwright's WebKit cannot load a page with the network off (an internal error): there the shell comes from the network
    // and the SERVER is cut off, so nothing can be sent or re-read while the two ticks are looked at
    const cut = ENG === 'webkit';
    // (context.route would not do: the requests of an installed service worker pass it, so the page's own fetch refuses them)
    if (cut) await p.addInitScript((origin) => {
      const real = window.fetch.bind(window);
      (window as any).__cut = true;
      window.fetch = (input, init) => ((window as any).__cut && String(input instanceof Request ? input.url : input).startsWith(origin) ? Promise.reject(new TypeError('Load failed')) : real(input, init));
    }, new URL(API).origin); else await again.ctx.setOffline(true);
    await flow('n4 reopen offline', p, async () => {
      await p.goto(url); await p.waitForTimeout(8000); await notices(p);
      await p.getByText('Пункт 1 прохода').waitFor();
      chk('n4 reopened without a network: the two ticks stay', (await pressed(p)) === 2, `${await pressed(p)} on${cut ? ' (server blocked)' : ''}`);
      if (cut) chk('n4 reopened with the server blocked: the server still has no tick', !Object.keys(await onServer()).length, JSON.stringify(await onServer()));
      await shot(p, 'n4-reopened');
    });
    await flow('n4 network back', p, async () => {
      if (cut) await p.evaluate(() => { (window as any).__cut = false; }); else await again.ctx.setOffline(false);
      await p.evaluate(() => window.dispatchEvent(new Event('online')));
      let got: Record<string, any> = {};
      for (let i = 0; i < 24; i++) { got = await onServer(); if (got[ids[0]]?.state === 'done' && got[ids[1]]?.state === 'done') break; await p.waitForTimeout(2500); }
      chk('n4 network on: both ticks are on the server', got[ids[0]]?.state === 'done' && got[ids[1]]?.state === 'done' && !got[ids[2]], JSON.stringify(got));
    });
    const second = await device(baseURL!, r.out);
    await flow('n4 second device', second.p, async () => {
      await go(second.p, '/orders'); await go(second.p, '/orders/' + oid); await go(second.p, url);
      await second.p.getByText('Пункт 1 прохода').waitFor(); await second.p.waitForTimeout(3000);
      chk('n4 a second device shows the two ticks', (await pressed(second.p)) === 2, `${await pressed(second.p)} on`);
      await shot(second.p, 'n4-second');
    });
    await again.close(); await second.close();
  }

  if (PART === 'devices') {
    const client = await seedClient(a, 'Двухмашинный' + uniq());
    const one = await device(baseURL!, r.out), two = await device(baseURL!, r.out);
    const carsOnServer = async () => ((await a.live('clients')).find((c) => c.id === client.id)?.cars ?? []).map((c: any) => `${c.brand} ${c.model}`);
    const addCar = async (p: Page, brand: string, model: string) => {
      await p.getByRole('button', { name: 'Добавить машину' }).first().click(); await p.waitForTimeout(1800);
      await p.getByPlaceholder('Toyota').last().fill(brand); await p.getByPlaceholder('Camry').last().fill(model);
      const plate = p.getByPlaceholder('А123ВВ77').last(); await plate.fill('О' + uniq().slice(-3) + 'ОО77');
      const year = p.getByPlaceholder('2020').last(); if (await year.isVisible().catch(() => false)) await year.fill('2023');
      await p.getByRole('button', { name: /^(Сохранить и закрыть|Сохранить|Добавить)$/ }).last().click(); await p.waitForTimeout(3000);
    };
    await flow('n5 cars', one.p, async () => {
      for (const d of [one, two]) { await go(d.p, '/clients'); await go(d.p, '/clients/' + client.id); await d.p.getByText(client.lastName).first().waitFor(); }
      await one.ctx.setOffline(true); await two.ctx.setOffline(true);
      await addCar(one.p, 'Kia', 'Rio'); await shot(one.p, 'n5-one-added');
      await addCar(two.p, 'Lada', 'Vesta'); await shot(two.p, 'n5-two-added');
      note(`n5 offline screens: one «${(await txt(one.p)).slice(0, 160)}»; two «${(await txt(two.p)).slice(0, 160)}»`);
      await one.ctx.setOffline(false); await one.p.evaluate(() => window.dispatchEvent(new Event('online'))); await one.p.waitForTimeout(15000);
      await two.ctx.setOffline(false); await two.p.evaluate(() => window.dispatchEvent(new Event('online'))); await two.p.waitForTimeout(20000);
      const cars = await carsOnServer();
      chk('n5 a car added on each of two devices offline: the server holds all three', ['Toyota Camry', 'Kia Rio', 'Lada Vesta'].every((c) => cars.includes(c)), JSON.stringify(cars));
      for (const [k, d] of [['one', one], ['two', two]] as const) {
        await d.p.reload(); await d.p.waitForTimeout(9000); await notices(d.p);
        const more = d.p.getByRole('button', { name: /ещё \d/ }).first(); if (await visible(more, 4000)) await more.click(); await d.p.waitForTimeout(1200);
        const t = await txt(d.p); await shot(d.p, `n5-cars-${k}`);
        chk(`n5 device ${k} shows all three cars after a reload`, ['Camry', 'Rio', 'Vesta'].every((c) => t.includes(c)), t.slice(0, 300));
      }
    });
    await flow('n5 settings', one.p, async () => {
      const settings = async () => (await a.call('GET', '/settings')).settings;
      for (const d of [one, two]) { await go(d.p, '/settings'); await go(d.p, '/settings/studio'); await d.p.getByPlaceholder('Detail Lab').waitFor(); await d.p.waitForTimeout(1500); }
      const site = 'n5-' + uniq() + '.ru', address = 'г. Москва, ул. Проходная, д. ' + uniq().slice(-3);
      await one.ctx.setOffline(true); await two.ctx.setOffline(true);
      const save = async (p: Page, placeholder: string, value: string) => {
        const f = p.getByPlaceholder(placeholder).first(); await f.fill(value); await f.blur();
        await p.getByRole('button', { name: 'Сохранить и закрыть' }).first().click(); await p.waitForTimeout(3000);
      };
      await save(one.p, 'example.ru', site); note(`n5 settings offline, device one after save: ${path_(one.p)} ${(await txt(one.p)).slice(0, 140)}`);
      await save(two.p, 'г. Москва, ул. Примерная, д. 1', address); note(`n5 settings offline, device two after save: ${path_(two.p)}`);
      await one.ctx.setOffline(false); await one.p.evaluate(() => window.dispatchEvent(new Event('online'))); await one.p.waitForTimeout(15000);
      await two.ctx.setOffline(false); await two.p.evaluate(() => window.dispatchEvent(new Event('online'))); await two.p.waitForTimeout(20000);
      const s = await settings(); const flat = JSON.stringify(s);
      chk('n5 two different settings fields saved offline on two devices: both are on the server', flat.includes(site) && flat.includes(address), `site ${flat.includes(site)}, address ${flat.includes(address)}`);
    });
    await one.close(); await two.close();
  }

  if (PART === 'papers') {
    const client = await seedClient(a, 'Безбумажный' + uniq());
    const b = await order(a, client);
    const oid = b.order.id; made.push(oid);
    // the contract stays owed (not «not needed»): the hand-over step then has papers to leave without
    await F.startWithoutContract(shim, '', OW.studioId, oid, 'проход n6');
    await F.runToHandover(shim, '', OW.studioId, oid, { handover: false });
    const d = await device(baseURL!, r.out); const p = d.p;
    await flow('n6 handover without papers', p, async () => {
      // a contract printed and not signed is the paper the hand-over step holds: made on the app's own compose screen
      await go(p, '/orders'); await go(p, `/orders/${oid}/documents/contract`); await p.waitForTimeout(4000);
      const sign = p.getByRole('button', { name: 'Подписать договор' }).first();
      const none = p.getByRole('radio', { name: 'Без аванса' });
      if (!(await visible(none, 6000))) {
        if (!(await sign.isVisible().catch(() => false))) { const sw = p.getByRole('switch').first(); if (await sw.isVisible().catch(() => false)) await sw.click(); await p.waitForTimeout(3000); }
        await sign.click({ timeout: 30000 });
      }
      await none.waitFor({ timeout: 30000 }); await none.check();
      const post = p.getByLabel('Должность'); if (await post.isEditable().catch(() => false)) { await post.fill('Управляющий'); await post.blur(); }
      const nv = p.getByLabel('VIN нет'); if (await nv.isVisible().catch(() => false)) { await nv.check(); const bn = p.getByLabel('Номер кузова (рамы)'); await bn.fill('KUZOV-12345'); await bn.blur(); }
      const dl = p.getByLabel('Срок по договору'); if (await dl.isVisible().catch(() => false)) { await dl.fill(new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10)); await dl.blur(); }
      const nw = p.getByLabel(/^Без гарантии:/); for (let k = 0, n = await nw.count(); k < n; k++) { await nw.nth(k).check(); await nw.nth(k).blur(); }
      await p.evaluate(() => { window.open = () => null; });
      await p.getByRole('button', { name: 'Печать', exact: true }).click(); await p.waitForTimeout(12000);
      note('n6 after print: ' + path_(p) + ' ' + (await txt(p)).slice(0, 300));
      await go(p, '/orders'); await go(p, '/orders/' + oid); await p.waitForTimeout(5000);
      const without = p.getByTestId('handover-without');
      await without.waitFor({ timeout: 30000 }); await without.scrollIntoViewIfNeeded();
      await shot(p, 'n6-before');
      const block = await p.getByTestId('handover-block').innerText().catch(async () => (await txt(p)).slice(0, 600));
      note('n6 block: ' + block.replace(/\s+/g, ' ').slice(0, 500));
      const docs = async () => JSON.stringify(await a.call('GET', `/order-docs/${oid}`).catch((e: Error) => String(e).slice(0, 120))).slice(0, 400);
      note('n6 documents: ' + await docs());
      chk('n6 the hand-over step offers «Выдать без них» under the unsigned paper', /Выдать без них/.test(await without.innerText()), await without.innerText());
      await without.click(); await p.waitForTimeout(1500);
      await shot(p, 'n6-reasons');
      const held = (await a.live('orders')).find((o) => o.id === oid);
      chk('n6 «Выдать без них» asks the reason first, the order is not handed over yet', held.status === 'active' && (await p.getByText('Клиент спешит').first().isVisible()), `${held.status}; ${(await txt(p)).slice(-300)}`);
      await p.getByText('Клиент спешит').first().click(); await p.waitForTimeout(9000);
      const after = (await a.live('orders')).find((o) => o.id === oid);
      const j = await a.call('GET', `/order/${oid}/journal`);
      const line = JSON.stringify(j).match(/"papersReason":\{[^}]*\}|papersReason[^}]{0,80}/)?.[0] ?? '';
      chk('n6 handed over with the reason «Клиент спешит»: the order is closed', after.status !== 'active', `${after.status}; screen ${path_(p)}`);
      chk('n6 the order journal keeps the reason', line.includes('hurry'), line || JSON.stringify(j).slice(0, 300));
      await shot(p, 'n6-done');
    });
    await d.close();
  }

  if (PART === 'deleted') {
    const calls = Array.from({ length: 12 }, (_, i) => ({ id: crypto.randomUUID(), at: new Date(Date.now() - (i + 2) * 864e5).toISOString(), result: 'no_answer', note: `звонок ${i + 1}` }));
    const client = await seedClient(a, 'Удаляемый' + uniq(), (c) => { c.contactLog = calls; });
    const b = await order(a, client);
    const oid = b.order.id; made.push(oid);
    await F.contractNotNeeded(shim, '', OW.studioId, oid);
    await F.runToHandover(shim, '', OW.studioId, oid);
    // a planned visit of the same client, in the app's own shape (scripts/stand-fill/fillOrders.mjs): it keeps the name too
    const visitId = crypto.randomUUID(), stamp = new Date().toISOString(), car = client.cars[0];
    await a.push([{ entityType: 'booking', entity: {
      id: visitId, studioId: OW.studioId, clientId: client.id, clientSnapshot: { fullName: `${client.lastName} ${client.firstName} ${client.patronymic}`, phone: client.phone },
      carId: car.id, carSnapshot: { brand: car.brand, model: car.model, licensePlate: car.licensePlate, year: car.year },
      plannedAt: new Date(Date.now() + 2 * 864e5).toISOString(), durationMin: 60, status: 'planned', statusChangedAt: stamp, services: [], serviceHint: 'визит прохода n7', createdByEmployeeId: a.me.employeeId, createdAt: stamp, updatedAt: stamp,
    } }]);
    const d = await device(baseURL!, r.out); const p = d.p;
    await flow('n7 delete the client', p, async () => {
      await go(p, '/clients'); await go(p, '/clients/' + client.id); await p.getByText(client.lastName).first().waitFor();
      await p.getByRole('button', { name: /Ещё|Меню|Действия/ }).first().click(); await p.waitForTimeout(1200);
      await p.getByText(/^Удалить( клиента)?$/).first().click(); await p.waitForTimeout(1200);
      await shot(p, 'n7-delete-ask');
      await p.getByRole('button', { name: /^Удалить( клиента)?$/ }).last().click(); await p.waitForTimeout(8000);
      const live = (await a.live('clients')).some((c) => c.id === client.id);
      chk('n7 the client is deleted, the server holds it as deleted', !live, `live ${live}; screen ${path_(p)}`);
    });
    await flow('n7 the deleted card', p, async () => {
      await go(p, '/clients?deleted=1'); await p.getByText(client.lastName).first().click(); await p.waitForTimeout(2500);
      let t = await txt(p); await shot(p, 'n7-card');
      chk('n7 the deleted card opens from the folder with «Удалён» and the car', t.includes(client.lastName) && /Удал[её]н/.test(t) && t.includes('Camry'), path_(p) + ' ' + t.slice(0, 240));
      await p.getByText(/Показать все|Вся история/).first().click(); await p.waitForTimeout(2500);
      t = await txt(p); await shot(p, 'n7-history');
      chk('n7 the full history of the deleted client opens', /История/.test(t) && !/Клиент не найден/.test(t) && (t.match(/дозвонились/gi)?.length ?? 0) >= 10, path_(p) + ' ' + t.slice(0, 240));
    });
    await flow('n7 the order papers', p, async () => {
      await go(p, '/orders'); await go(p, '/orders/' + oid); await p.waitForTimeout(3000);
      let t = await txt(p); await shot(p, 'n7-order');
      chk('n7 the order of the deleted client opens', t.includes('Camry') && !/Заказ не найден/.test(t), t.slice(0, 240));
      for (const doc of ['handover', 'contract']) {
        await go(p, `/orders/${oid}/documents/${doc}`); await p.waitForTimeout(5000);
        t = await txt(p); await shot(p, `n7-doc-${doc}`);
        // the hand-over act of an order without a signed contract names no client: the screen opens and says why
        if (doc === 'handover') chk('n7 the hand-over act screen of the order opens (no signed contract: it says so)', path_(p).endsWith('/documents/handover') && /Договор не подписан/.test(t), path_(p) + ' ' + t.slice(0, 240));
        else chk(`n7 the ${doc} of the deleted client's order opens with the client's name`, t.includes(client.lastName) || t.includes(client.phone), path_(p) + ' ' + t.slice(0, 240));
      }
    });
    await flow('n7 the visit and the order list keep the name', p, async () => {
      await go(p, '/orders'); await go(p, '/bookings/' + visitId); await p.waitForTimeout(3000);
      let t = await txt(p); await shot(p, 'n7-visit');
      chk('n7 the visit of the deleted client opens with his name', t.includes(client.lastName), path_(p) + ' ' + t.slice(0, 240));
      await go(p, '/orders'); await p.waitForTimeout(1500);
      // the one-time hint of the board (the key is on for every studio) covers the switch of the views
      await p.getByRole('button', { name: 'Готово', exact: true }).click({ timeout: 2500 }).catch(() => {});
      const list = p.getByRole('tab', { name: /^Список/ }).or(p.getByRole('button', { name: 'Список', exact: true })).first();
      // a press on the view that is open already raises its sheet of settings, so it is pressed only from another view
      if ((await list.getAttribute('aria-selected')) !== 'true') await list.click();
      await p.waitForTimeout(1500);
      await p.getByText(/^Заверш[её]нные/).first().click(); await p.waitForTimeout(2500);
      t = await txt(p); await shot(p, 'n7-orders-list');
      // the new list: a row carries the plate (with a space before the region) and the last name; the old one the name and the plate
      chk('n7 the order of the deleted client stands in the list with the short name and the plate', (t.includes('Пётр Константинович') || t.includes(client.lastName)) && t.replace(/\s+/g, '').includes(client.cars[0].licensePlate), path_(p) + ' ' + t.slice(0, 240));
      await p.getByPlaceholder(/Имя, телефон, номер|Поиск/).fill(client.lastName); await p.waitForTimeout(1500);
      t = await txt(p); await shot(p, 'n7-orders-search');
      chk('n7 the search of the list finds the order by the deleted client\'s last name with the plate', t.includes(client.lastName) && t.replace(/\s+/g, '').includes(client.cars[0].licensePlate), path_(p) + ' ' + t.slice(0, 300));
    });
    await d.close();
  }
  } finally {
    for (const oid of made) await dropMade(baseURL!, r.out, a, oid).catch((e) => r.note('drop failed ' + oid + ' ' + String(e).slice(0, 200)));
  }
  // a part of the app asked for while this walk holds the air off cannot load: that is the walk's own act
  chk(`${PART}: no page error`, !takeAirErrors(r.out, PART === 'ticks' || PART === 'devices').length, r.out.pageErrors.slice(0, 4).join(' | '));
  r.out.endedAt = new Date().toISOString(); r.save();
});
