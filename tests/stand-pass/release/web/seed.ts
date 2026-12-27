// pass-1-4-b7-narrow: fresh STAGING studios with data that stresses a narrow screen. Built over the stand-fill modules
// (catalog, order assembler, server commands), so the rows are the app's own shape. Writes only into studios it creates.
//   node --env-file=<.env.local> tests/stand-pass/release/web/seed.ts
// Accounts and ids go to <secrets>/stand-pass/fresh/narrow-<stamp>/{stress,empty,fresh}.json (outside the repo).
/* global process, console */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import '../kitFetch.ts';
import { accountsDir } from '../../standPass.ts';
import { makeApi, assertStagingWorker, assertStagingAuth } from '../../../../scripts/stand-fill/api.mjs';
import { fillSettings } from '../../../../scripts/stand-fill/settings.mjs';
import { buildCatalog, buildClients } from '../../../../scripts/stand-fill/catalog.mjs';
import { buildOrder, pullLib, pushOrder } from '../../../../scripts/stand-fill/orders.mjs';
import * as F from '../../../../scripts/stand-fill/flow.mjs';
import { recordMade, seedNames } from '../groups.ts';
import { studioMe } from '../../../../scripts/stand-fill/studioSeat.mjs';

const E = process.env;
const cfg = { workerUrl: E.STAGING_WORKER_URL.replace(/\/$/, ''), supabaseUrl: E.STAGING_SUPABASE_URL.replace(/\/$/, ''), anonKey: E.STAGING_SUPABASE_ANON_KEY, serviceKey: E.STAGING_SUPABASE_SERVICE_ROLE_KEY };
assertStagingWorker(cfg.workerUrl); assertStagingAuth(cfg.supabaseUrl);
const api = makeApi(cfg);
const names = seedNames();
const stamp = names.grouped ? names.id : names.id.slice(0, 12); // by hand the minute, in a group the run, the group and the width (groups.ts)
const OUT = path.resolve(accountsDir(), '..', 'stand-pass', 'fresh', 'narrow-' + stamp);
fs.mkdirSync(OUT, { recursive: true });
const uuid = () => crypto.randomUUID();
const note = [];
const attempt = async (name, fn) => { try { const r = await fn(); note.push('ok ' + name); return r; } catch (e) { note.push('FAILED ' + name + ': ' + String(e.message).slice(0, 300)); return null; } };

async function mkStudio(key, studioName) {
  const email = names.login(`stand-fresh+narrow-${key}-${stamp}`, key); const password = crypto.randomBytes(18).toString('base64url');
  recordMade({ studio: studioName, login: email }); // before the calls: the runner removes by these names whatever fails later
  await api.createUser(email, password);
  const token = await api.signIn(email, password);
  const r = await api.call(token, undefined, 'POST', '/api/v1/studio/init', { name: studioName, ownerEmail: email, referralSource: 'stand-fill' });
  const acc = { email, password, studioId: r.studioId };
  fs.writeFileSync(path.join(OUT, key + '.json'), JSON.stringify(acc));
  return { ...acc, token };
}

const push = async (s, items) => {
  for (let i = 0; i < items.length; i += 20) {
    const res = await api.call(s.token, s.studioId, 'POST', '/api/v1/sync/push-batch', { items: items.slice(i, i + 20).map((x) => ({ opId: uuid(), baseVersion: -1, ...x })) });
    const bad = (res.results ?? []).find((r) => r.status !== 'applied');
    if (bad) throw new Error('push refused: ' + JSON.stringify(bad).slice(0, 300));
  }
};

const LONG_STUDIO = 'Детейлинг-центр Превосходный Автомобильный Сервис на Кудринской';

// 1. brand new studio: onboarding not started (onboarding, navigator, car-class window screens)
await attempt('fresh studio', () => mkStudio('fresh', names.studio('Новая студия ' + stamp)));
// 2. onboarding done, no data: empty states
const empty = await mkStudio('empty', names.studio('Пустая студия ' + stamp));
await fillSettings(api, empty.token, empty.studioId, { studioName: 'Пустая студия', email: empty.email, phone: '+7 (900) 555-01-21' });
note.push('ok empty studio');

// 3. stress studio
const s = await mkStudio('stress', names.studio(names.grouped ? `${LONG_STUDIO} ${stamp}` : LONG_STUDIO));
await fillSettings(api, s.token, s.studioId, { studioName: LONG_STUDIO, email: s.email, phone: '+7 (900) 555-01-21' });
await attempt('settings long', async () => {
  const got = (await api.call(s.token, s.studioId, 'GET', '/api/v1/settings')).settings;
  await api.call(s.token, s.studioId, 'POST', '/api/v1/settings', { settings: { ...got, clientContractsEnabled: true,
    companyAddress: 'Российская Федерация, Санкт-Петербург, Красногвардейский район, проспект Энтузиастов, дом 123, корпус 4, литера А',
    signatoryName: 'Константинопольская-Преображенская Александра Всеволодовна', signatoryPost: 'Генеральный директор по развитию клиентского сервиса',
    updatedAt: new Date(Date.parse(got.updatedAt) + 1000).toISOString() } });
});
const me = await studioMe(api, s.token, s.studioId);
const now = new Date().toISOString();
const defs = ((await api.call(s.token, s.studioId, 'POST', '/api/v1/sync/pull', { entities: ['stageDefinitions'] })).stageDefinitions ?? []).map((r) => r.data).filter(Boolean);

const row = (cat, name, price, dur, memo = '', w = 12) => ({ 'Категория': cat, 'Название': name, 'Цена': price, 'Длительность (мин)': dur, 'Гарантия, мес': w, 'Памятка по уходу': memo });
const C1 = 'Восстановительная полировка и многослойная керамическая защита';
const C2 = 'Антигравийная полиуретановая плёнка';
const C3 = 'Шумовиброизоляция';
const { categories, services } = buildCatalog([
  row(C1, 'Восстановительная полировка кузова с нанесением керамики в три слоя', 12345678, 2880, 'Не мыть автомобиль на бесконтактной мойке четырнадцать дней после нанесения состава, не применять щёлочные средства.', 36),
  row(C1, 'Супергидрофобизацияветровогостекла', 1500, 60),
  row(C2, 'Антигравийная плёнка на весь кузов с разбором элементов и полировкой', 98765432, 5760, '', 60),
  row(C2, 'Оклейка зон риска: капот, бампер, фары, зеркала, пороги и стойки', 87654321, 960),
  row(C3, 'Комплексная шумоизоляция дверей, пола, багажника и колёсных арок премиум-материалами', 45000000, 1440, '', 0),
], defs, s.studioId, now);
await push(s, [...categories.map((entity) => ({ entityType: 'category', entity })), ...services.map((entity) => ({ entityType: 'service', entity }))]);
await attempt('bundle', () => push(s, [{ entityType: 'service', entity: { id: uuid(), studioId: s.studioId, name: 'Комплекс «Полная защита кузова и салона перед зимним сезоном»', categoryId: categories[0].id,
  defaultPrice: 76543210, defaultDuration: 4320, noWarranty: true, isBundle: true, stageChain: [],
  components: services.slice(0, 3).map((v) => ({ serviceId: v.id, name: v.name, price: v.defaultPrice, durationMin: v.defaultDuration, categoryId: v.categoryId })), createdAt: now, updatedAt: now } }]));

const cl = (fio, phone, brand, model, plate, year = '2024', src = 'Рекомендация') => ({ 'ФИО': fio, 'Телефон': phone, 'Марка': brand, 'Модель': model, 'Госномер': plate, 'Год': year, 'Источник': src, 'Email': '' });
const LN = 'Константинопольский-Преображенский';
const clients = buildClients([
  cl(`${LN} Александр Всеволодович`, '+79001110001', 'Mercedes-Benz', 'AMG GLE 63 S 4MATIC+ Coupé Exclusive Edition', 'А777АА777', '2024', 'Директ / соцсети'),
  cl(`${LN} Александр Всеволодович`, '+79001110001', 'Great Wall', 'Wingle 7 Luxury Premium Plus', 'В123ВВ198'),
  cl('Старообрядцевскийвелосипедистов Маймонид', '+79001110002', 'Land Rover', 'Range Rover Sport Autobiography Dynamic', 'С333СС799'),
  cl('Воронцова-Дашкова Екатерина Владимировна', '+79001110003', 'Lamborghini', 'Aventador SVJ Roadster', 'Е555ЕЕ750', '2023', 'Проходил мимо'),
  cl('Новиков Илья', '+79001110010', 'Toyota', 'Land Cruiser Prado', 'К010КК77', '2022', 'Авито'),
  cl('Связалсяев Пётр Константинович', '+79001110011', 'Volkswagen', 'Multivan Business Highline', 'М011ММ77'),
  cl('Думающая Анастасия Александровна', '+79001110012', 'Porsche', 'Panamera Turbo S E-Hybrid', 'Н012НН77'),
  cl('Визитов Константин Константинопольский', '+79001110013', 'BMW', 'X7 M60i xDrive', 'О013ОО77'),
  cl('Приехавшая Мария Преображенская', '+79001110014', 'Audi', 'RS Q8 performance', 'Р014РР77'),
  cl('Отказавшийся Владислав Святославович', '+79001110015', 'Genesis', 'GV80 Prestige', 'Т015ТТ77'),
  cl('Безномерова Виктория', '', 'Chevrolet', 'Tahoe High Country', 'У016УУ77'),
  cl('Чёрныйсписков Анатолий Геннадьевич', '+79001110017', 'Kia', 'Carnival', 'Х017ХХ77'),
  cl(`Заказов ${'Максимилиан'} Аристархович`, '+79001110018', 'Lexus', 'LX 600 Ultra Luxury', 'Х018ХХ77'),
  // r14-12 «steps change while open»: one fresh lead per width (320, 360, 412); r14-13 N-10: a lead that came back from «Отказ»
  cl('Переключаев Степан', '+79001110031', 'Skoda', 'Octavia', 'А031АА77'),
  cl('Переключаев Тимофей', '+79001110032', 'Skoda', 'Kodiaq', 'А032АА77'),
  cl('Переключаев Феофан', '+79001110033', 'Skoda', 'Superb', 'А033АА77'),
  cl('Вернувшийся Константин', '+79001110019', 'Volvo', 'XC90', 'А019АА77'),
], s.studioId, now, me.employeeId);
const by = (p) => clients.find((c) => c.phone === p);
const LONG = 'Клиент просит согласовывать каждый дополнительный этап по телефону после восемнадцати часов. Парковать только в боксе, ключи не передавать третьим лицам, фотофиксацию отправлять в мессенджер.';
const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
const step = (c, codes) => { c.leadStatus = codes.at(-1); c.leadStatusHistory = codes.map((code, i) => ({ code, at: ago(codes.length - i), byEmployeeId: me.employeeId })); c.nextContactAt = ago(1); c.nextContactKind = 'callback'; c.nextContactNote = 'Перезвонить и уточнить удобное время визита на осмотр кузова'; };
step(by('+79001110010'), ['new']);
for (const n of ['31', '32', '33']) step(by('+790011100' + n), ['new']);
step(by('+79001110019'), ['new', 'contacted', 'lost', 'new']);
step(by('+79001110011'), ['new', 'contacted']);
step(by('+79001110012'), ['new', 'contacted', 'thinking']);
step(by('+79001110013'), ['new', 'contacted', 'thinking', 'visit_set']);
step(by('+79001110014'), ['new', 'contacted', 'thinking', 'visit_set', 'arrived']);
Object.assign(by('+79001110015'), { leadStatus: 'lost', leadStatusHistory: [{ code: 'new', at: ago(5) }, { code: 'thinking', at: ago(3) }, { code: 'lost', at: ago(1) }], lostReasons: ['Дорого', 'Долго ждать', 'Выбрал другую студию'], lostReasonNote: LONG });
const nophone = clients.find((c) => c.lastName === 'Безномерова'); Object.assign(nophone, { noPhoneReason: 'other', noPhoneReasonNote: LONG });
by('+79001110017').blacklisted = true; by('+79001110017').blacklistReason = LONG;
Object.assign(by('+79001110001'), { internalNotes: LONG, email: 'alexander.konstantinopolsky-preobrazhensky@very-long-domain-example.com', tags: ['постоянный клиент', 'сложный', 'согласование только письменно'], address: 'Санкт-Петербург, проспект Энтузиастов, дом 123, корпус 4, квартира 1567', contactMethod: 'other', contactMethodOther: 'Письмо на корпоративную почту помощника руководителя',
  nextContactAt: ago(2), nextContactKind: 'callback', nextContactNote: LONG, contactLog: [{ at: ago(10), outcome: 'reached', kind: 'quality', note: LONG, score: 10, byEmployeeId: me.employeeId }, { at: ago(8), outcome: 'no_answer', kind: 'callback', byEmployeeId: me.employeeId }] });
by('+79001110001').cars[0].notes = LONG; by('+79001110001').cars[0].color = 'Матовый графитовый металлик';
await push(s, clients.map((entity) => ({ entityType: 'client', entity })));
note.push('ok catalog and ' + clients.length + ' clients');

// team: long names, a contractor, a role, a specialty, workbays
const role = await attempt('role', () => api.call(s.token, s.studioId, 'POST', '/api/v1/team/roles', { name: 'Старший мастер-приёмщик по керамическим покрытиям и плёнкам', toggles: {} }));
await attempt('specialty', () => push(s, [{ entityType: 'specialty', entity: { id: uuid(), studioId: s.studioId, name: 'Специалист по многослойным керамическим покрытиям', skillIds: categories.map((c) => c.id), position: 0, createdAt: now, updatedAt: now } }]));
await attempt('workbays', () => push(s, ['Бокс полировки и керамики номер один с вытяжкой', 'Малярно-сушильная камера'].map((name, i) => ({ entityType: 'workbay', entity: { id: uuid(), studioId: s.studioId, name, position: i, createdAt: now, updatedAt: now } }))));
const emps = [];
for (const [type, firstName, lastName, extra] of [
  ['staff', 'Александр-Константин', 'Преображенский-Воскресенский', { position: 'Старший мастер по керамическим покрытиям' }],
  ['staff', 'Екатерина', 'Малиновская', {}],
  ['contractor', 'Индивидуальный предприниматель Всеволод', 'Старообрядцевский-Рождественский', { phone: '+79005550199' }],
]) {
  const e = await attempt('employee ' + type, () => api.call(s.token, s.studioId, 'POST', '/api/v1/team/employees', { type, firstName, lastName, opId: uuid(), ...extra, ...(type === 'staff' && role ? { basedOnRoleId: role.role.id } : {}) }));
  if (e) emps.push(e.employee);
}
for (const e of emps.slice(0, 2)) await attempt('pay', () => api.call(s.token, s.studioId, 'PATCH', `/api/v1/team/employees/${e.id}/pay`, { pay: [], skillPay: categories.map((c) => ({ skillId: c.id, mode: 'percent', percentBasisPoints: 3500 })) }));

// orders in every status
const lib = await pullLib(api, s.token, s.studioId);
const settings = (await api.call(s.token, s.studioId, 'GET', '/api/v1/settings')).settings;
const svc = (i) => lib.services.find((x) => x.id === services[i].id);
const owner = by('+79001110001'); const big = by('+79001110018'); const second = by('+79001110002');
const ORDERS = [
  ['fresh', owner, 0, [0, 2], 'urgent'], ['progress', owner, 1, [2], 'vip'], ['qc', second, 0, [0], 'normal'], ['ready', big, 0, [3], 'vip'],
  ['done', owner, 0, [0, 3], 'normal'], ['done2', big, 0, [2, 4], 'normal'], ['cancelled', second, 0, [4], 'normal'], ['nocontract', big, 0, [1], 'urgent'], ['pending', second, 0, [2, 0, 3], 'normal'],
];
const orders = {};
for (const [i, [kind, client, carIx, ix, priority]] of ORDERS.entries()) {
  await attempt('order ' + kind, async () => {
    const start = new Date(Date.now() + (kind === 'fresh' ? 0 : -i) * 864e5).toISOString();
    const b = await buildOrder(lib, s.studioId, { client, car: client.cars[carIx], services: ix.map(svc), createdByEmployeeId: me.employeeId, orderNumber: `2026-${String(i + 1).padStart(4, '0')}`, startAt: start, endAt: new Date(Date.parse(start) + 3 * 864e5).toISOString(), createdAt: now, settings, priority });
    b.order.notes = LONG;
    await pushOrder(api, s.token, s.studioId, b);
    const oid = b.order.id; orders[kind] = oid;
    if (kind === 'pending') return;
    if (kind === 'nocontract') await F.startWithoutContract(api, s.token, s.studioId, oid, LONG); else await F.contractNotNeeded(api, s.token, s.studioId, oid);
    const work = (await F.stagesOf(api, s.token, s.studioId, oid)).filter((x) => x.type === 'work');
    for (const [n, w] of work.entries()) if (emps.length && kind !== 'fresh') await attempt('assign ' + kind, () => F.assignStage(api, s.token, s.studioId, oid, w.id, emps[n % Math.min(2, emps.length)].id));
    if (kind === 'fresh' && emps[2] && work[0]) await attempt('assign contractor', () => F.assignStage(api, s.token, s.studioId, oid, work[0].id, emps[2].id));
    if (kind === 'cancelled') return api.call(s.token, s.studioId, 'POST', '/api/v1/order/cancel', { orderId: oid, reason: LONG, opId: 'cancel-' + oid });
    if (kind === 'progress' || kind === 'nocontract') { const st = (await F.stagesOf(api, s.token, s.studioId, oid))[0]; await F.transition(api, s.token, s.studioId, oid, [{ stageInstanceId: st.id, status: 'in_progress' }]); return; }
    if (kind === 'qc') { for (const st of await F.stagesOf(api, s.token, s.studioId, oid)) { if (st.systemKind === 'qc' || st.systemKind === 'handover') continue; await F.transition(api, s.token, s.studioId, oid, [{ stageInstanceId: st.id, status: 'in_progress' }]); await F.transition(api, s.token, s.studioId, oid, [{ stageInstanceId: st.id, status: 'done' }]); } return; }
    if (kind === 'ready') await F.runToHandover(api, s.token, s.studioId, oid, { handover: false });
    if (kind.startsWith('done')) await F.runToHandover(api, s.token, s.studioId, oid);
  });
}

// visits in every status
const bookings = {};
await attempt('bookings', async () => {
  const items = [['planned', 1, 10], ['planned', 0, 18], ['arrived', 0, 9], ['no_show', -3, 15], ['cancelled', -1, 13]].map(([status, d, h], i) => {
    const client = i % 2 ? second : owner; const car = client.cars[0]; const id = uuid(); bookings[status] = id;
    const day = new Date(Date.now() + d * 864e5); day.setUTCHours(h - 3, 0, 0, 0);
    const sv = [svc(0), svc(2)].map((v) => ({ serviceId: v.id, name: v.name, price: v.defaultPrice, durationMin: v.defaultDuration }));
    return { entityType: 'booking', entity: { id, studioId: s.studioId, clientId: client.id, clientSnapshot: { fullName: [client.lastName, client.firstName, client.patronymic].filter(Boolean).join(' '), phone: client.phone },
      carId: car.id, carSnapshot: { brand: car.brand, model: car.model, licensePlate: car.licensePlate, year: car.year }, plannedAt: day.toISOString(), durationMin: 180, status, statusChangedAt: now, services: sv, serviceHint: sv.map((x) => x.name).join(', '), createdByEmployeeId: me.employeeId, note: LONG, createdAt: now, updatedAt: now } };
  });
  await push(s, items);
});
if (emps[0]) await attempt('timeoff', () => api.call(s.token, s.studioId, 'POST', '/api/v1/timeoff/create', { opId: uuid(), id: uuid(), employeeId: emps[0].id, type: 'vacation', startDate: new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10), endDate: new Date(Date.now() + 16 * 864e5).toISOString().slice(0, 10), comment: LONG }));

const ids = { dir: OUT, clients: Object.fromEntries(clients.map((c) => [c.phone || 'nophone', c.id])), orders, bookings, services: services.map((v) => v.id), categories: categories.map((c) => c.id), employees: emps.map((e) => e.id), role: role?.role?.id };
fs.writeFileSync(path.join(OUT, 'ids.json'), JSON.stringify(ids, null, 1));
console.log(note.join('\n'));
console.log('DIR', OUT);
