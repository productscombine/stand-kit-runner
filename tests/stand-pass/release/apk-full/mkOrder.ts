// pass-1-4-b8-full-apk: one order with NO paper in the run's own studio (mkPair.ts), for the «documents of the previous
// order» check of passNew.ts (it needs an order with papers and one without). Same env as the walks.
//   node --experimental-strip-types --env-file=<.env.local> mkOrder.ts
import { loadConfig, makeApi } from '../../../../scripts/stand-fill/api.mjs';
import { buildOrder, pullLib, pushOrder } from '../../../../scripts/stand-fill/orders.mjs';
import { studioMe } from '../../../../scripts/stand-fill/studioSeat.mjs';
import { pairCred } from './common.ts';

const api = makeApi(loadConfig(process.env)); // refuses any host that is not staging
const a = pairCred('ntowner2');
const token = await api.signIn(a.email, a.password);
const me = await studioMe(api, token, a.studioId);
const lib = await pullLib(api, token, a.studioId);
const settings = (await api.call(token, a.studioId, 'GET', '/api/v1/settings')).settings;
const clients = ((await api.call(token, a.studioId, 'POST', '/api/v1/sync/pull', { entities: ['clients'] })).clients ?? []).map((x: any) => x.data ?? x);
const client = clients.find((c: any) => !c.deletedAt && c.cars?.length);
const now = new Date().toISOString();
const b = await buildOrder(lib, a.studioId, { client, car: client.cars[0], services: [lib.services.find((s: any) => !s.isBundle)], createdByEmployeeId: me.employeeId, orderNumber: '2026-0900', startAt: now, endAt: new Date(Date.now() + 2 * 864e5).toISOString(), createdAt: now, settings, priority: 'normal' });
await pushOrder(api, token, a.studioId, b);
console.log(b.order.id);
