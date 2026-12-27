// A shift on ONE phone (releaselead 28.12, build 12): two workers take turns on a device while the owner changes the same check on the
// site. The hand gives what no press can: an order with a checklist, a third login, and the word of the owner from another device.
import { loadConfig, makeApi } from '../../scripts/stand-fill/api.mjs';
import { masterCreateBody } from '../../scripts/stand-fill/standPeople.mjs';
import { buildOrder, pullLib, pushOrder } from '../../scripts/stand-fill/orders.mjs';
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
  if (!CHECKS.includes(check)) return null;
  if (state === undefined) return { check, state: null, comment: null };
  return Object.hasOwn(STATES, state) ? { check, state, comment: rest.join('|') || null } : null;
}

/** An order of a client of its own; its first stage of work holds the three checks. */
export async function makeShift(): Promise<string> {
  const account = pairOwner(); const own = await ownClient(account, 'Сменов'); const { api, token, me, call } = own.server;
  const lib = await pullLib(api, token, account.studioId); const now = new Date().toISOString();
  const b = await buildOrder(lib, account.studioId, {
    client: own.client, car: own.client.cars[0], services: [lib.services[0]], createdByEmployeeId: me.employeeId, orderNumber: `S${now.slice(11, 19).replace(/:/g, '')}`,
    startAt: now, endAt: new Date(Date.now() + 864e5).toISOString(), createdAt: now, settings: (await call('GET', '/settings')).settings, priority: 'normal',
  });
  const stage = b.stages.find((s: any) => !['inspection', 'qc', 'handover'].includes(s.systemKind));
  if (!stage) throw new Error('the first service of the studio has no stage of work');
  const items = CHECKS.map((text) => ({ id: crypto.randomUUID(), text }));
  stage.checklist = items.map((i) => ({ ...i, photo: 'none', video: 'none', comment: true, isMandatory: false }));
  await pushOrder(api, token, account.studioId, b);
  made = { stageId: stage.id, orderId: b.order.id, items };
  return `an order of the client ${own.lastName} (Toyota Camry) stands in the studio; its stage «${stage.stageName ?? stage.name}» has three checks: ${CHECKS.join(', ')}. Load the lists again if you do not see it`;
}

/** The owner on the site, on a device of his own: reads the checks, or changes one of them. */
export async function onSite(text: string): Promise<string> {
  const w = siteWord(text); if (!w || !made) return made ? 'site "<check>" or site "<check>|done, na or pending|<words>"' : 'make the order first: scene shift';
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
