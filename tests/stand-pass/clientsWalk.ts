// The part 9 helpers (test-speed-2411, nativelead 2974): the clients and bookings walks
// (ops-pack/nativedev/part9-cases.md) reach the client of «p77 a» through the list search: p77 keeps its name, not its id.
// The Expected of each case was READ FROM THE CODE of the screens 27.11 and is confirmed on the stand by the dry run; the
// TZ sections screens-clients and screens-bookings are drafts, the TZ is the truth (R27): a FAIL is a finding, not a fix target.
export const BASIS_P9 = 'Expected read from the screens code 27.11 (part9-cases.md), confirmed by the dry run; TZ screens-clients, screens-bookings draft: a FAIL is a finding, not a fix target';
import { persistedState, type Walk } from './ordersWalk';
// the list and the card are opened by ordersWalk's openClientList and openClientCard (part 8 ord-contract-compose uses them
// too); re-exported for the part 9 walks. What they press and read on the client screens lives in clientAnchors.ts, which
// src/app/components/clients/standWalkAnchors.test.tsx checks against the real screens (stand-walks-client-card-1912).
export { openClientCard, openClientList } from './ordersWalk';

/** The live visits of a client in the persisted store (not deleted). */
export async function storedVisits(w: Walk, clientId?: string): Promise<Array<Record<string, any>>> {
  const s = await persistedState(w.p);
  const all = (Array.isArray(s?.bookings) ? s!.bookings : []) as Array<Record<string, any>>;
  return all.filter((b) => !b.deletedAt && (!clientId || b.clientId === clientId));
}
