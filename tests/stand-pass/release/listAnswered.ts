// A screen that reads the document list is judged when the list has ANSWERED, not after a fixed pause: a pause long enough for the slowest
// machine was a third of these walks. `f` counts the reads the walk's own door let in (listReads) and let out (listDone).
export type ListDoor = { listReads: number; listDone: number };
/** The delay a walk puts on the list to see the screen while it waits: longer than the first look, far under the 15 s of the app. */
export const LIST_SLOW_MS = 4000;
/** A screen that asks nothing in this time draws from what the device holds. */
const NO_READ_MS = 3000;
const CAP_MS = 25_000;

/** Waits until every read since `from` is answered, then `rest` for the screen to draw. Returns the ms it took. */
export async function listAnswered(f: ListDoor, from: number, wait: (ms: number) => Promise<unknown>, rest = 1500): Promise<number> {
  let spent = 0;
  while (spent < CAP_MS && !(f.listReads > from ? f.listDone >= f.listReads : spent >= NO_READ_MS)) { await wait(250); spent += 250; }
  await wait(rest);
  return spent + rest;
}
