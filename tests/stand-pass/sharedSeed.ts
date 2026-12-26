// The seed of the shared order (kit-shard-p77-seed-2212): the client, car and order «p77 a» makes, made through the stand API
// with the shard's own account (no UI, no file pick), and the shard's p77-state.json written in the shape p77 a writes.
// WHY: a kit shard is a fresh studio (scripts/screen-cases-android.mjs and scripts/screen-cases-ios.mjs kit). The walks that
// read the order or the client of p77 a (sharedOpenOrder, sharedClosedOrder, sharedClient of standPass.ts) had nothing to read
// on a shard without p77 a: on iOS they were «needs: shared-order», on Android such a shard failed. Both runners call
// seedShard before every shard; it seeds only a shard whose specs read the shared state and that holds no p77 a.
// The name: the lock of this folder (scripts/standPassLock.test.mjs) takes helpers named [a-zA-Z]+.ts, so not «p77Seed.ts».
// Node runs this file directly (the runners import it, type stripping): erasable TypeScript only, imports with their extension.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { hidden, standOnVm } from '../../scripts/lib/standAccountPassword.mjs';
import { SEED_REPORT_FILE, SHARED_ORDER_FILE, withStandPassword } from './standPass.ts';

/** The spec of p77: phase a (P72_PHASE unset or «a») makes the shared client and order itself. */
export const P77_SPEC = 'ntwalk-p77.spec.ts';

/** The fields p77 a writes to p77-state.json (setSharedState in ntwalk-p77.spec.ts phase a), the shape the seed writes. */
export const SEED_FIELDS = Object.freeze(['client', 'contractor', 'oid', 'closedBy', 'closedOid']);

/** The readers of the shared state a walk may call (standPass.ts), and the fields each reads. */
export const SHARED_READERS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  sharedOpenOrder: ['oid', 'closedBy'],
  sharedClosedOrder: ['oid', 'closedBy', 'closedOid'],
  sharedClient: ['client'],
  sharedVisit: ['client'],
  sharedSeatClient: ['client'],
});
const READ_RE = new RegExp(`\\b(${Object.keys(SHARED_READERS).join('|')})\\(`, 'g');

/** Pure: the shared readers a spec's code calls, by name. */
export const sharedReadersOf = (text: string): string[] => [...new Set([...String(text ?? '').matchAll(READ_RE)].map((m) => m[1]))];

/** Pure: the fields of the shared state a spec's code reads (through the readers of standPass.ts). */
export const sharedFieldsOf = (text: string): string[] => [...new Set(sharedReadersOf(text).flatMap((r) => SHARED_READERS[r]))];

export type SeedPlan = { seed: boolean; why: string; readers: string[]; close: boolean; both: boolean; visit: boolean; seat2: boolean };

/**
 * Pure: does a shard need the seed? Only when a spec of it reads the shared state BEFORE p77 a runs (p77 a makes the order
 * itself and then writes the state anew). A shard is ONE playwright command, and playwright runs the files it is named in the order
 * of their PATHS whatever order they are given in: so «before» is by name here, never the place in `specs` (WALK_ORDER).
 * `visit` / `seat2`: a reader needs the client's planned visit, or a client seat 2 may see. `close`: every reader wants the order closed (the handover
 * act after p77 b3) and none wants it open, so the seed closes it. `both`: readers of either kind stand in one shard (the deal by
 * seconds puts them there): the order stays open, as p77 a leaves it, and a second one is made and closed for the readers of a closed order.
 */
export function seedPlan(specs: string[], readSpec: (spec: string) => string, env: Record<string, string | undefined> = {}): SeedPlan {
  const names = specs.map((s) => path.basename(s));
  const reads = new Map(names.filter((s) => s !== P77_SPEC).map((s) => [s, sharedReadersOf(readSpec(s))] as const).filter(([, r]) => r.length));
  const readers = [...reads.keys()];
  const none = { seed: false, readers, close: false, both: false, visit: false, seat2: false };
  if (!readers.length) return { ...none, why: 'no spec of the shard reads the shared state' };
  const p77 = (env.P72_PHASE || 'a') === 'a' && names.includes(P77_SPEC);
  const early = p77 ? readers.filter((s) => s < P77_SPEC) : readers;
  if (!early.length) return { ...none, why: 'the shard holds p77 a, which makes the shared order itself' };
  const all = early.flatMap((s) => reads.get(s)!);
  const wantsClosed = all.includes('sharedClosedOrder'), both = wantsClosed && all.includes('sharedOpenOrder');
  const close = wantsClosed && !both;
  const why = p77 ? `${early.length} spec(s) read the shared state before p77 a makes it` : `${readers.length} spec(s) read the shared state and the shard holds no p77 a`;
  return { seed: true, why, readers: early, close, both, visit: all.includes('sharedVisit'), seat2: all.includes('sharedSeatClient') };
}

/** Pure: the suffix p77 a takes (the last 6 digits of the clock), so the seeded names look like p77 a's. */
export const seedSuffix = (now: Date): string => String(now.getTime()).slice(-6);

/** Pure: what p77 a types for the client, the car and the contractor, for a suffix (ntwalk-p77.spec.ts phase a). */
export function seedPeople(sfx: string) {
  return {
    client: { lastName: `Апк${sfx}`, firstName: '', phone: `+7900${sfx.padStart(7, '1')}` },
    car: { licensePlate: `А${sfx.slice(0, 3)}ВВ77`, year: '2020', brand: 'Toyota', model: 'Camry' },
    contractor: { firstName: `Подр${sfx}`, lastName: '', phone: `+7901${sfx.padStart(7, '2')}`, kopecks: 150_000 },
    service: /Мойка/,
  };
}

/** Pure: p77-state.json as p77 a writes it (client, contractor, oid, closedBy null); a seed that closed the order names itself, one that made a second, closed order names it. */
export function seedState(sfx: string, oid: string, closedBy: string | null = null, closedOid: string | null = null): Record<string, string | null> {
  const people = seedPeople(sfx);
  return { client: people.client.lastName, contractor: people.contractor.firstName, oid, closedBy, closedOid };
}

/** The stand API the seed calls: scripts/stand-fill/api.mjs makeApi (sign-in on the staging auth, a worker call in a studio). */
export type StandApi = {
  signIn: (email: string, password: string) => Promise<string>;
  call: (token: string, studioId: string | undefined, method: string, route: string, body?: unknown) => Promise<any>;
};

export type SeedReport = { seed: boolean; why: string; readers: string[]; dry?: boolean; state?: Record<string, string | null>; stand?: Record<string, unknown> };

/**
 * The seed of one shard, called by the runners before the shard's playwright run. No seed needed: nothing written. A dry
 * run: the state with a placeholder order id, no network (the dry run proves the walk starts with the state). Else the
 * client, car, contractor and order made on the stand as the shard's owner (accountsDir/ntowner2.json), then the state.
 * Writes <outDir>/p77-state.json (the walks' shared state) and <outDir>/p77-seed.json (what the seed did).
 */
export async function seedShard(o: {
  specs: string[]; readSpec: (spec: string) => string; outDir: string; accountsDir: string;
  env?: Record<string, string | undefined>; dry?: boolean; api?: () => StandApi | Promise<StandApi>; now?: Date;
}): Promise<SeedReport> {
  const plan = seedPlan(o.specs, o.readSpec, o.env ?? {});
  if (!plan.seed) return { seed: false, why: plan.why, readers: plan.readers };
  const sfx = seedSuffix(o.now ?? new Date());
  const sfx2 = String((Number(sfx) + 1) % 1_000_000).padStart(6, '0'); // the people of the second, closed order
  let report: SeedReport;
  if (o.dry) {
    report = { ...plan, dry: true, state: seedState(sfx, `dry-seed-${sfx}`, plan.close ? 'seed' : null, plan.both ? `dry-seed-${sfx2}` : null) };
  } else {
    if (!o.api) throw new Error('seed: no stand API given for a shard that needs the seed');
    const login = (name: string) => withStandPassword(JSON.parse(fs.readFileSync(path.join(o.accountsDir, `${name}.json`), 'utf8')), o.env as NodeJS.ProcessEnv | undefined);
    const account = login('ntowner2');
    const seat2 = plan.seat2 ? login('seat2-cred') : undefined;
    const stand = await (async () => {
      const api = await o.api!();
      const first = await seedOnStand(api, account, sfx, { close: plan.close, visit: plan.visit, seat2 });
      return { ...first, second: plan.both ? await seedOnStand(api, account, sfx2, { close: true }) : null };
    })().catch((err) => {
      // the runner prints this reason: on the new stand the address is one of the logins ledger's
      const names = [[account.email, 'the owner'], [account.password, '(password)'], ...(seat2 ? [[seat2.email, 'seat 2'], [seat2.password, '(password)']] : [])] as [string, string][];
      throw standOnVm(o.env as NodeJS.ProcessEnv | undefined) ? new Error(hidden(err, names)) : err;
    });
    report = { ...plan, state: seedState(sfx, stand.oid, stand.closed ? 'seed' : null, stand.second?.oid ?? null), stand };
  }
  fs.mkdirSync(o.outDir, { recursive: true });
  fs.writeFileSync(path.join(o.outDir, SHARED_ORDER_FILE), JSON.stringify(report.state, null, 1));
  fs.writeFileSync(path.join(o.outDir, SEED_REPORT_FILE), JSON.stringify(report, null, 1));
  return report;
}

/** Pure: the runner's line for a shard's seed. */
export function seedLine(prefix: string, r: SeedReport): string {
  if (!r.seed) return `${prefix}: no seed (${r.why})`;
  const s = r.state ?? {};
  const contract = r.stand ? `, contract ${String(r.stand.contract)}` : '';
  return `${prefix}: seeded${r.dry ? ' (dry, no stand)' : ''}: oid ${s.oid}, client ${s.client}, closedBy ${s.closedBy ?? 'none'}${s.closedOid ? `, closed one ${s.closedOid}` : ''}${contract}; for ${r.readers.length} reader(s)`;
}

/** The line a walk prints when it reads the shared state (standPass.ts noteShared): the runner reads them back. */
export const SHARED_READ_LINE = /^KIT SHARED (\S+) (\w+)=(\S*) \(([^)]+)\)$/gm;
export const sharedReadsOf = (output: string) =>
  [...String(output ?? '').matchAll(SHARED_READ_LINE)].map((m) => ({ walk: m[1], field: m[2], value: m[3], from: m[4] }));

/**
 * The stand part: the steps p77 a takes, as the app's commands. The client with its car (push-batch, as the client form
 * pushes it), the contractor (team/employees, as «+ Подрядчик» does), the order with the first «Мойка» service built by the
 * app's own assembler (scripts/stand-fill/orders.mjs), the contractor on its work stages for 1 500 ₽ (stage/assign), and the
 * contract signed as p77 a signs it (no advance; the app's own PDF, scripts/stand-fill/docs.mjs). A contract the app refuses
 * to print is named in the report, not a stop: the walks that read only the client and the order still get them.
 */
/** The contract step of the seed: the app's own PDF in a headless page, then create, upload, print, sign (the fill's step). */
async function signWithDocPage(api: StandApi, token: string, studioId: string, ctx: Record<string, unknown>): Promise<void> {
  const { openDocPage } = await import('../../scripts/stand-fill/appBrowser.mjs');
  const { signContract } = await import('../../scripts/stand-fill/docs.mjs');
  const doc = await openDocPage();
  try { await signContract(api, token, studioId, doc.page, ctx); } finally { await doc.close(); }
}

export async function seedOnStand(
  api: StandApi, account: { email: string; password: string; studioId?: string }, sfx: string,
  { close = false, visit = false, seat2, sign = signWithDocPage }: { close?: boolean; visit?: boolean; seat2?: { email: string; password: string }; sign?: typeof signWithDocPage } = {},
) {
  const { buildOrder, draftInspection, pushOrder, pullLib } = await import('../../scripts/stand-fill/orders.mjs');
  const { loadAppCore } = await import('../../scripts/stand-fill/appCore.mjs');
  const { orderDates, visitAt } = await import('../../scripts/stand-fill/standDates.mjs');
  const { fakeVin } = await import('../../scripts/stand-fill/docs.mjs');
  const { seatOf } = await import('../../scripts/stand-fill/studioSeat.mjs');
  const F = await import('../../scripts/stand-fill/flow.mjs');
  const people = seedPeople(sfx);
  const op = () => randomUUID() + randomUUID();

  const token = await api.signIn(account.email, account.password);
  const me = await api.call(token, undefined, 'GET', '/api/v1/studio/me');
  const studios: { studioId: string }[] = me?.studios ?? [];
  const studioId = account.studioId ?? (studios.length === 1 ? studios[0].studioId : null);
  if (!studioId) throw new Error(`seed: the account file names no studio and the owner holds ${studios.length} studios`);
  const seat = seatOf(me, studioId);
  const lib = await pullLib(api, token, studioId);
  const service = lib.services.find((s: any) => people.service.test(String(s.name)) && !s.isBundle);
  if (!service) throw new Error(`seed: the studio ${studioId} has no «Мойка» service (the one p77 a picks)`);
  const settings = (await api.call(token, studioId, 'GET', '/api/v1/settings'))?.settings;

  const now = new Date().toISOString();
  // no car class: p77 a's client form leaves it unset. A VIN: the app prints no contract without it (p77 a types a frame number instead)
  const car = { id: randomUUID(), ...people.car, vin: fakeVin(Number(sfx)) };
  const client = { id: randomUUID(), studioId, ...people.client, cars: [car], createdByEmployeeId: seat.employeeId, createdAt: now, updatedAt: now };
  const pushed = await api.call(token, studioId, 'POST', '/api/v1/sync/push-batch', { items: [{ entityType: 'client', entity: client, opId: randomUUID(), baseVersion: -1 }] });
  const bad = (pushed?.results ?? []).filter((r: any) => r.status !== 'applied');
  if (bad.length) throw new Error(`seed: the client push was refused: ${JSON.stringify(bad).slice(0, 300)}`);

  const { kopecks, ...contractorProfile } = people.contractor;
  const made = await api.call(token, studioId, 'POST', '/api/v1/team/employees', { type: 'contractor', ...contractorProfile, opId: op() });
  const contractorId = made?.employee?.id;
  if (!contractorId) throw new Error(`seed: no contractor id in ${JSON.stringify(made).slice(0, 300)}`);

  const kit = await loadAppCore();
  const { startAt, endAt } = orderDates(kit, seat.timezone, 0);
  const orders = (await api.call(token, studioId, 'POST', '/api/v1/sync/pull', { entities: ['orders'] }))?.orders ?? [];
  const orderNumber = `${startAt.slice(0, 4)}-${String(orders.length + 1).padStart(4, '0')}`;
  const built = await buildOrder(lib, studioId, { client, car, services: [service], createdByEmployeeId: seat.employeeId, orderNumber, startAt, endAt, settings });
  built.order.inspection = draftInspection(); // the list walk waits for the refusal of a stage past the inspection
  await pushOrder(api, token, studioId, built);
  const oid: string = built.order.id;
  const work = built.stages.filter((s: any) => s.type === 'work');
  if (work.length) {
    await api.call(token, studioId, 'POST', '/api/v1/stage/assign', {
      orderId: oid, opId: op(), assignments: work.map((s: any) => ({ stageInstanceId: s.id, employeeId: contractorId, contractorAmountKopecks: kopecks })),
    });
  }

  // seat 2 sees only the clients of its own orders: it gets the first stage that is not the contractor's, and its own pull proves it
  if (seat2) {
    const seatToken = await api.signIn(seat2.email, seat2.password);
    const seat2Id = seatOf(await api.call(seatToken, undefined, 'GET', '/api/v1/studio/me'), studioId).employeeId;
    const own = built.stages.find((s: any) => s.type !== 'work') ?? built.stages[0];
    await api.call(token, studioId, 'POST', '/api/v1/stage/assign', { orderId: oid, opId: op(), assignments: [{ stageInstanceId: own.id, employeeId: seat2Id }] });
    const seen = (await api.call(seatToken, studioId, 'POST', '/api/v1/sync/pull', { entities: ['clients'] }))?.clients ?? [];
    if (!seen.some((c: any) => (c.data ?? c).id === client.id)) throw new Error(`seed: seat 2 does not see the client of its own order (${seen.length} client(s) in its pull)`);
  }

  if (visit) {
    const booking = {
      id: randomUUID(), studioId, clientId: client.id, clientSnapshot: { fullName: people.client.lastName, phone: people.client.phone },
      carId: car.id, carSnapshot: { brand: car.brand, model: car.model, licensePlate: car.licensePlate, year: car.year },
      plannedAt: visitAt(kit, seat.timezone, ['planned', 1, 12]), durationMin: 60, status: 'planned', statusChangedAt: now,
      services: [{ serviceId: service.id, name: service.name, price: service.defaultPrice ?? 0, durationMin: 60 }], serviceHint: service.name,
      createdByEmployeeId: seat.employeeId, createdAt: now, updatedAt: now,
    };
    const res = await api.call(token, studioId, 'POST', '/api/v1/sync/push-batch', { items: [{ entityType: 'booking', entity: booking, opId: randomUUID(), baseVersion: -1 }] });
    const refused = (res?.results ?? []).filter((r: any) => r.status !== 'applied');
    if (refused.length || !(res?.results ?? []).length) throw new Error(`seed: the visit push was refused: ${JSON.stringify(refused).slice(0, 300)}`);
  }

  let contract = 'signed';
  try {
    await sign(api, token, studioId, { order: built.order, rows: built.serviceRows, settings, tz: seat.timezone });
  } catch (e: any) {
    contract = `not signed: ${String(e?.message ?? e).slice(0, 200)}`;
  }
  let closed = false;
  if (close) {
    if (contract !== 'signed') await F.contractNotNeeded(api, token, studioId, oid);
    await F.runToHandover(api, token, studioId, oid);
    closed = true;
  }
  return { studioId, oid, clientId: client.id, carId: car.id, contractorId, work: work.length, contract, closed };
}
