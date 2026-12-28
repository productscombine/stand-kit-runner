// The other people of a studio for the walk by a person's eye (personHand.ts): the same way is gone on by a master or a manager. The second
// login of the shard's own studio takes the role, the app's own sign-out ends the old person, the app's own form lets the new one in.
import type { Page } from '@playwright/test';
import { isIos, signIn } from './kit';
import { signOutNative } from './android';
import { signOutIos } from './ios/signin';
import type { IosPage } from './ios/page';
import { pairOwner, pairSeat2 } from './ordersWalk';
import { thirdLogin } from './personShift';

/** The roles a walk may go as, and the name the studio gives each (src/app/constants/permissions.ts DEFAULT_ROLES). */
export const SEAT_ROLES: Readonly<Record<string, string | null>> = Object.freeze({ owner: null, manager: 'Управляющий', admin: 'Менеджер-Админ', admin2: 'Менеджер-Админ', master: 'Мастер' });

type Api = { signIn: (email: string, password: string) => Promise<string>; call: (token: string, studioId: string | undefined, method: string, route: string, body?: unknown) => Promise<any> };
const standApi = async (): Promise<Api> => {
  const { loadConfig, makeApi } = await import('../../scripts/stand-fill/api.mjs');
  return makeApi(loadConfig(process.env)) as Api;
};

/** The role of the second login becomes `name`: the owner of the studio gives it, as on the team screen. */
export async function giveRole(api: Api, owner: { email: string; password: string }, seat2: { email: string; password: string }, name: string): Promise<void> {
  const studios = (await api.call(await api.signIn(seat2.email, seat2.password), undefined, 'GET', '/api/v1/studio/me'))?.studios ?? [];
  if (studios.length !== 1) throw new Error(`the second login holds ${studios.length} studios`);
  const { studioId, employeeId } = studios[0];
  const token = await api.signIn(owner.email, owner.password);
  const got = await api.call(token, studioId, 'POST', '/api/v1/sync/pull', { entities: ['roles'] });
  const role = (got?.roles ?? []).map((r: any) => ({ id: r.id ?? r.data?.id, name: r.data?.name ?? r.name })).find((r: any) => r.name === name);
  if (!role) throw new Error(`the studio has no role «${name}»`);
  await api.call(token, studioId, 'PATCH', `/api/v1/team/employees/${employeeId}/permissions`, { roleId: role.id });
}

/** The next person takes the device. The word goes back to the eye; an error is its word too. */
export async function enterAs(p: Page, role: string): Promise<string> {
  const name = SEAT_ROLES[role];
  const next = role === 'admin2' ? await thirdLogin(name!) : name ? pairSeat2() : pairOwner(); // made while the old person still holds the device
  if (name && role !== 'admin2') await giveRole(await standApi(), pairOwner(), pairSeat2(), name);
  const out = isIos(p) ? await signOutIos(p as unknown as IosPage) : await signOutNative(p);
  if (!out.ok) throw new Error('the sign-out did not reach the sign-in form');
  await signIn(p, next.email, next.password);
  await p.waitForTimeout(6000);
  return name ? `you are now «${name}» of the same studio, signed in anew` : 'you are the owner of the studio again, signed in anew';
}
