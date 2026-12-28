// A shift on ONE phone (releaselead 28.12, build 12): two workers take turns on a device while the owner changes the same check on the
// site. The hand gives what no press can: an order with a checklist, a third login, and the word of the owner from another device.
import { loadConfig, makeApi } from '../../scripts/stand-fill/api.mjs';
import { masterCreateBody } from '../../scripts/stand-fill/standPeople.mjs';
import { buildOrder, pullLib, pushOrder } from '../../scripts/stand-fill/orders.mjs';
import * as F from '../../scripts/stand-fill/flow.mjs';
import { ownClient, serverOf } from './phoneHand';
import { pairOwner, pairSeat2 } from './ordersWalk';

/** The checks of the order made for the shift: short, unlike each other, each with a field for words. */
export const CHECKS = Object.freeze(['Кузов', 'Стёкла', 'Диски']);
const STATES = Object.freeze({ done: 'done', na: 'na', pending: 'pending' });
let made: { stageId: string; orderId: string; items: { id: string; text: string }[] } | null = null;
let third: { email: string; password: string } | null = null;

/** Pure: `<check>` reads what the site shows, `<check>|<done|na|pending>|<words>` is the owner's change there; else null. */
export function siteWord(text: string): { check: string; state: string | null; comment: string | null } | null {
  const [check, state, ...rest] = String(text ?? '').split('|').map((x) => x.trim());
  if (check === '' && state === undefined) return { check: '', state: null, comment: null };
  if (check === 'зарплата' && state === undefined) return { check, state: null, comment: null };
  if ((check === 'ставки' && state === undefined) || (['скрыть', 'показать', 'ставка'].includes(check) && state)) return { check, state, comment: rest.join('|') || null };
  if (!CHECKS.includes(check)) return null;
  if (state === undefined) return { check, state: null, comment: null };
  return Object.hasOwn(STATES, state) ? { check, state, comment: rest.join('|') || null } : null;
}

type Made = { built: any; api: any; token: string; studioId: string; lastName: string; move: (stageId: string, status: string, what: string) => Promise<void> };
const passed = (r: any, what: string) => { if (r?.status !== 'applied') throw new Error(`${what} was answered ${JSON.stringify(r).slice(0, 160)}`); };
/** A car taken in: an order of a client of its own, no contract, the inspection skipped, as the wizard and scripts/stand-fill/waitingOrders.mjs do it. */
async function carIn(name: string, services: (all: any[]) => any[], shape: (built: any) => void = () => {}): Promise<Made> {
  const account = pairOwner(); const studioId = account.studioId!; const own = await ownClient(account, name); const { api, token, me, call } = own.server;
  const lib = await pullLib(api, token, studioId); const now = new Date().toISOString();
  const built = await buildOrder(lib, studioId, {
    client: own.client, car: own.client.cars[0], services: services(lib.services), createdByEmployeeId: me.employeeId, orderNumber: `S${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
    startAt: now, endAt: new Date(Date.now() + 864e5).toISOString(), createdAt: now, settings: (await call('GET', '/settings')).settings, priority: 'normal',
  });
  (built.order as any).inspection = { status: 'draft', clientWaiting: true, noInspection: true, checkpoints: [], startedAt: now };
  shape(built); await pushOrder(api, token, studioId, built);
  passed(await F.contractNotNeeded(api, token, studioId, built.order.id), 'no contract');
  const move = async (id: string, status: string, what: string) => passed(await F.transition(api, token, studioId, built.order.id, [{ stageInstanceId: id, status }]), `${what} to ${status}`);
  const look = (await F.stagesOf(api, token, studioId, built.order.id)).find((s: any) => s.systemKind === 'inspection');
  if (look) await move(look.id, 'skipped', 'the inspection');
  return { built, api, token, studioId, lastName: own.lastName, move };
}

/** An order whose first stage of work is begun and holds the three checks. */
export async function makeShift(): Promise<string> {
  const items = CHECKS.map((text) => ({ id: crypto.randomUUID(), text })); let stage: any = null;
  const car = await carIn('Сменов', (all) => [all[0]], (b) => {
    stage = b.stages.find((s: any) => !['inspection', 'qc', 'handover'].includes(s.systemKind));
    if (!stage) throw new Error('the first service of the studio has no stage of work');
    stage.checklist = items.map((i) => ({ ...i, photo: 'none', video: 'none', comment: true, isMandatory: false }));
  });
  await car.move(stage.id, 'in_progress', stage.stageName);
  made = { stageId: stage.id, orderId: car.built.order.id, items };
  return `an order of the client ${car.lastName} (Toyota Camry) stands in the studio, the car is taken in, its stage «${stage.stageName}» is in work and has three checks: ${CHECKS.join(', ')}. Load the lists again if you do not see it`;
}

const TEAM = Object.freeze([{ slug: 'pay-b', firstName: 'Борис', lastName: 'Второв', phone: '+7 (900) 555-09-81' }, { slug: 'pay-c', firstName: 'Семён', lastName: 'Третьев', phone: '+7 (900) 555-09-82' }]);
const roubles = (k: number) => `${(k / 100).toLocaleString('ru-RU')} ₽`;
let payNames: Map<string, string> | null = null;

/** What the server holds of every worker's money: the reading of the owner on the site. */
export async function owed(): Promise<string> {
  if (!payNames) return 'make the jobs first: scene pay';
  const { call } = await serverOf(pairOwner()); const lines: any[] = (await call('GET', '/payouts')).lines ?? [];
  const sum = (id: string, st: string[]) => { const l = lines.filter((x) => x.employeeId === id && st.includes(x.status)); return `${roubles(l.reduce((n, x) => n + x.amountKopecks, 0))} in ${l.length} line(s)`; };
  return `the server holds: ${[...payNames].map(([id, name]) => `${name}: to pay ${sum(id, ['done', 'payable'])}, paid ${sum(id, ['paid'])}`).join('; ')}`;
}

/** Pay day: three workers with two done jobs each; the first one asks about one of his lines, so the server holds that line back. */
export async function makePay(): Promise<string> {
  const owner = pairOwner(), seat2 = pairSeat2(); const studioId = owner.studioId!; const { api, token, live } = await serverOf(owner);
  const roles = (await live('roles')).map((r: any) => ({ id: r.id, name: r.name })); const role = roles.find((r: any) => r.name === 'Мастер');
  const own = (await api.call(await api.signIn(seat2.email, seat2.password), undefined, 'GET', '/api/v1/studio/me')).employeeId; const team = [own];
  for (const p of TEAM) team.push((await api.call(token, studioId, 'POST', '/api/v1/team/employees', masterCreateBody(p, role.id, `person-${p.slug}-${studioId}`))).employee.id);
  const lib = await pullLib(api, token, studioId); const skillPay = lib.categories.map((c: any) => ({ skillId: c.id, mode: 'percent', percentBasisPoints: 3500 }));
  for (const id of team) await api.call(token, studioId, 'PATCH', `/api/v1/team/employees/${id}/pay`, { pay: [], skillPay });
  for (const [n, id] of team.entries()) for (const k of [0, 1]) await oneJob(id, (all) => [all[(n * 2 + k) % all.length]], `Зарплатов${n + 1}${k + 1}`); // one after another: the money of a studio has one lock
  const all = (await live('employees')).filter((e: any) => team.includes(e.id)); payNames = new Map(all.map((e: any) => [e.id, `${e.firstName} ${e.lastName}`]));
  const line = ((await api.call(token, studioId, 'GET', '/api/v1/payouts')).lines ?? []).find((l: any) => l.employeeId === own && l.status === 'payable' && l.amountKopecks > 0);
  if (!line) throw new Error('the jobs are done and the first worker has no line to pay');
  passed(await api.call(token, studioId, 'POST', '/api/v1/payout/request-clarification', { lineId: line.id, comment: 'Проверьте сумму' }), 'the question about a line');
  return `three workers did two jobs each today. ${payNames.get(own)} is the one who leaves; one of his lines (${roubles(line.amountKopecks)}) holds an open question «Проверьте сумму». ${await owed()}`;
}

/** One car from the door to the hand-over, all its work by one worker. */
async function oneJob(employeeId: string, services: (all: any[]) => any[], name: string): Promise<void> {
  const { built, api, token, studioId, move } = await carIn(name, services); const id = built.order.id;
  const stages = (await F.stagesOf(api, token, studioId, id)).filter((s: any) => s.systemKind !== 'inspection');
  for (const s of stages.filter((x: any) => x.type === 'work')) await F.assignStage(api, token, studioId, id, s.id, employeeId);
  for (const s of stages.filter((x: any) => !['qc', 'handover'].includes(x.systemKind))) {
    await move(s.id, 'in_progress', s.stageName); await F.passChecklist(api, token, studioId, id, s); await move(s.id, 'done', s.stageName);
  }
  const qc = stages.find((s: any) => s.systemKind === 'qc');
  if (qc) { await F.passChecklist(api, token, studioId, id, qc); await F.acceptQc(api, token, studioId, id, qc.id); }
  await F.handoverClose(api, token, studioId, id);
}

/** The owner on the site, on a device of his own: reads the checks, or changes one of them. */
export async function onSite(text: string): Promise<string> {
  if (text === 'зарплата') return await owed();
  const w = siteWord(text); if (w && ['ставки', 'скрыть', 'показать', 'ставка'].includes(w.check)) return await colleague(w.check, w.state ?? '', w.comment);
  if (!w || !made) return made ? 'site "<check>" or site "<check>|done, na or pending|<words>"' : 'make the order first: scene shift';
  const m = made; const account = pairOwner(); const server = await serverOf(account);
  const held = async () => ((await server.live('orderStageInstances')).find((s: any) => s.id === m.stageId)?.checklistResults ?? {}) as Record<string, any>;
  if (w.state) {
    const item = m.items.find((i) => i.text === w.check)!; const old = (await held())[item.id] ?? {};
    const r = await server.call('POST', '/stage/checklist', { orderId: m.orderId, stageInstanceId: m.stageId, opId: crypto.randomUUID(),
      results: { [item.id]: { ...old, state: w.state, comment: w.comment ?? undefined, byUserId: account.userId, at: new Date().toISOString() } } });
    if (r?.error) return `the site refused it: ${r.error}`;
  }
  const now = await held();
  return `the site shows: ${m.items.map((i) => `${i.text}: ${now[i.id]?.state ?? 'pending'}, words «${now[i.id]?.comment ?? ''}»`).join('; ')}`;
}

/** The login of the second worker of the shift, made at the first need: a seat of the same studio with the role of the desk. */
export async function thirdLogin(roleName: string): Promise<{ email: string; password: string }> {
  if (third) return third;
  const api = makeApi(loadConfig(process.env)); const owner = pairOwner(), seat2 = pairSeat2(); const token = await api.signIn(owner.email, owner.password);
  const call = (route: string, body: unknown) => api.call(token, owner.studioId, 'POST', route, body);
  const role = ((await call('/api/v1/sync/pull', { entities: ['roles'] })).roles ?? []).map((r: any) => ({ id: r.id ?? r.data?.id, name: r.data?.name ?? r.name })).find((r: any) => r.name === roleName);
  if (!role) throw new Error(`the studio has no role «${roleName}»`);
  const email = seat2.email.replace('@', '-shift@'); const person = { slug: 'shift', firstName: 'Денис', lastName: 'Сменщиков', roleName, phone: '+7 (900) 555-09-91' };
  const made3 = await call('/api/v1/team/employees', masterCreateBody(person, role.id, `person-shift-${owner.studioId}`));
  await call(`/api/v1/team/employees/${made3.employee.id}/credentials`, { login: email, password: seat2.password });
  third = { email, password: seat2.password }; return third;
}

/** Two stages no section shares its name with: such a skill loses its chip when a colleague hides the stage. */
export async function makeRate(): Promise<string> {
  const { live, call } = await serverOf(pairOwner()); const like = (await live('stageDefinitions')).find((d: any) => d.type === 'common' && !d.systemKind); const now = new Date().toISOString(); const names = ['Сушка', 'Чернение шин'];
  const items = names.map((name, i) => ({ opId: crypto.randomUUID(), baseVersion: null, entityType: 'stageDefinition', entity: { ...like, id: crypto.randomUUID(), name, position: 60 + i, bakedIn: false, disabled: false, createdAt: now, updatedAt: now } }));
  const r = await call('POST', '/sync/push-batch', { items }); const bad = (r.results ?? []).filter((x: any) => x.status !== 'applied'); if (bad.length || !r.results?.length) throw new Error(`the stages were not taken: ${JSON.stringify(r).slice(0, 200)}`);
  return `the studio has two more stages, ${names.join(' and ')}. ${await colleague('ставка', 'Сушка', '500')}`;
}

/** A colleague on another device: hides or shows a stage of the library, sets a rate of the worker, or reads what the server holds of his pay. */
async function colleague(what: string, stage: string, value: string | null): Promise<string> {
  const owner = pairOwner(), seat2 = pairSeat2(); const { api, token, live, call } = await serverOf(owner); const defs = (await live('stageDefinitions')).filter((d: any) => d.type === 'common' && !d.systemKind);
  const own = (await api.call(await api.signIn(seat2.email, seat2.password), undefined, 'GET', '/api/v1/studio/me')).employeeId;
  const def = defs.find((d: any) => d.name === stage); if (what !== 'ставки' && !def) return `no such stage; the stages: ${defs.map((d: any) => d.name).join(', ')}`;
  if (what === 'скрыть' || what === 'показать') {
    const row = ((await call('POST', '/sync/pull', { entities: ['stageDefinitions'] })).stageDefinitions ?? []).find((x: any) => (x.id ?? x.data?.id) === def.id);
    const r = await call('POST', '/sync/push-batch', { items: [{ opId: crypto.randomUUID(), baseVersion: row.row_version, entityType: 'stageDefinition', entity: { ...def, disabled: what === 'скрыть', updatedAt: new Date().toISOString() } }] });
    if (r.results?.[0]?.status !== 'applied') return `the server refused it: ${JSON.stringify(r).slice(0, 200)}`;
  }
  if (what === 'ставка') await api.call(token, owner.studioId, 'PATCH', `/api/v1/team/employees/${own}/pay`, { pay: [], skillPayPatch: [{ skillId: def.id, mode: 'fixed', valueKopecks: Number(value) * 100 }] });
  const now = (await live('stageDefinitions')).filter((d: any) => d.type === 'common' && !d.systemKind); const man = (await live('employees')).find((e: any) => e.id === own);
  const nameOf = (id: string) => now.find((d: any) => d.id === id)?.name ?? id; const said = (p: any) => (p.mode === 'percent' ? `${p.percentBasisPoints / 100} %` : `${p.valueKopecks / 100} ₽`);
  return `the server holds of ${man.firstName} ${man.lastName}: skills ${(man.skills ?? []).map(nameOf).join(', ') || 'none'}; rates ${(man.skillPay ?? []).map((p: any) => `${nameOf(p.skillId)} ${said(p)}`).join(', ') || 'none'}. Stages: ${now.map((d: any) => `${d.name}${d.disabled ? ' (hidden)' : ''}`).join(', ')}`;
}
