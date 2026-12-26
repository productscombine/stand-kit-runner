// A step of a walk that takes a photo closes its browser at its end, and the photo waits on that browser alone until it is sent. The next
// step opens another browser: there the act of the inspection waits for a photo that never comes. So the step ends when the server holds it.
import type { Page } from '@playwright/test';

type Seat = Record<string, string>;
export type Rows = { photos?: Row[] };
type Row = { data?: { storedAt?: string | null; path?: string } };

/** The headers the app itself sends to the server: read from its own requests, so no second sign-in. Call it before the page is used. */
export function seatOf(p: Page, api: string): () => Seat | null {
  let seat: Seat | null = null;
  p.on('request', (r) => {
    if (!r.url().startsWith(api)) return;
    const h = r.headers(); if (h['authorization'] && h['x-studio-id']) seat = { Authorization: h['authorization'], 'X-Studio-Id': h['x-studio-id'] };
  });
  return () => seat;
}

/** Held by the server AND named by its address there: the mark comes first, the address by the app's next push. Until then the row says `local/…`,
 *  and another browser reads «the file is on another phone»: the act is refused with «Фото осмотра ещё загружаются» (build 8, 26.12). */
export const storedOf = (rows: Rows): number => (rows.photos ?? []).filter((x) => !!x.data?.storedAt && !!x.data.path && !x.data.path.startsWith('local/')).length;

/** Waits until the server holds a photo of the order; throws in words when it does not. Returns how long it took, in seconds. */
export async function photoStored(read: () => Promise<Rows>, wait: (ms: number) => Promise<void>, tries = 40): Promise<number> {
  let last = '';
  for (let i = 0; i < tries; i += 1) {
    try { const rows = await read(); if (storedOf(rows) > 0) return i * 3; last = `${rows.photos?.length ?? 0} photo row(s), none stored under an address of the server`; } catch (e) { last = String((e as Error)?.message ?? e).slice(0, 120); }
    await wait(3000);
  }
  throw new Error(`the photo of the inspection did not reach the server in ${tries * 3} s: ${last}`);
}

/** The read of the photos of an order by the seat of the page. */
export const photosOf = (api: string, oid: string, seat: () => Seat | null) => async (): Promise<Rows> => {
  const h = seat(); if (!h) throw new Error('the page sent no request of its own yet');
  const r = await fetch(`${api}/order/${oid}/photos`, { headers: h }); if (!r.ok) throw new Error(`photos of the order: ${r.status}`);
  return (await r.json()) as Rows;
};
