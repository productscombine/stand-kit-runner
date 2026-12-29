// ORD-PHOTO-001E (build 9 of 1.5, find 68 of the person's walk): five photos of an inspection never left the iPhone, and no walk of
// the phone looked for them on the server. One photo is given to a point of an inspection, and the server is asked for its file. A
// photo that did not go is said with the word of the app's queue and of the phone's own uploader, so the two are told apart.
import { test } from './kit';
import { orderWalk, pairOwner, go, bodyText } from './ordersWalk';
import { ownClient, ownInspection, readHints } from './phoneHand';

const WAIT_S = 180;
/** Held by the storage and named by its address there, as release/photoStored.ts reads it. */
type Rows = { photos?: { data?: { storedAt?: string; path?: string } }[] };
const storedOf = (r: Rows): number => (r.photos ?? []).filter((x) => x.data?.storedAt && x.data.path && !x.data.path.startsWith('local/')).length;

test('photo-sent web', async ({ app: p }) => {
  test.setTimeout(600_000);
  const owner = pairOwner();
  const mine = await ownClient(owner, 'Снимок');
  const { orderId, checkpointId } = await ownInspection(owner, mine);
  await orderWalk(p, 'photo-sent', owner, async (w) => {
    await go(p, '/orders'); await go(p, `/orders/${orderId}`, 4000);
    await go(p, `/orders/${orderId}/inspection/checkpoint/${checkpointId}`, 4000); await readHints(p);
    // a machine has no camera or a painted one: the app is told «no camera» and shows its own way for a file
    await p.evaluate(() => {
      const none = () => Promise.reject(new DOMException('no camera on this machine', 'NotFoundError'));
      if (navigator.mediaDevices) Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: none });
    });
    const take = p.getByRole('button', { name: 'Сделать фото' }).first();
    await w.need('the point of the inspection offers «Сделать фото»', await take.waitFor({ timeout: 30_000 }).then(() => true, () => false), `${new URL(p.url()).pathname}: ${(await w.text()).slice(0, 160)}`);
    await take.click();
    const field = p.locator('input[type="file"][accept="image/*"]').last();
    await field.waitFor({ state: 'attached', timeout: 30_000 });
    // the picker of the phone belongs to the system; the page lays the file into the field, and from there on all is the app's own
    const bytes = await field.evaluate(async (el: HTMLInputElement) => {
      const c = document.createElement('canvas'); c.width = 1200; c.height = 900;
      const x = c.getContext('2d')!;
      for (let i = 0; i < 900; i++) { x.fillStyle = `hsl(${Math.random() * 360} 80% 50%)`; x.fillRect(Math.random() * 1200, Math.random() * 900, 60, 45); }
      const blob: Blob = await new Promise((ok) => { c.toBlob((b) => ok(b!), 'image/jpeg', 0.9); });
      const given = new DataTransfer(); given.items.add(new File([blob], 'walk.jpg', { type: 'image/jpeg' }));
      el.files = given.files; el.dispatchEvent(new Event('change', { bubbles: true }));
      return blob.size;
    });
    const began = Date.now(); const sec = () => Math.round((Date.now() - began) / 1000);
    w.note('the photo was given to the point', `${bytes} bytes`);

    const read = async () => (await mine.server.call('GET', `/order/${orderId}/photos`)) as Rows;
    let rows = await read(); const seen = new Set<string>();
    while (storedOf(rows) === 0 && sec() < WAIT_S) {
      await p.waitForTimeout(5000);
      const at = await p.evaluate(uploadWord).catch((e) => `the page did not answer: ${String(e).slice(0, 60)}`);
      if (!seen.has(at)) { seen.add(at); w.note(`upload at ${sec()} s`, at); }
      rows = await read().catch(() => rows);
    }
    await w.shot('point');
    if (storedOf(rows) === 0) {
      const badge = /(Отправляем файлы[^.]{0,24}|Фото не загружаются|Догружаем[^.]{0,24}|Материалы в пути: \d+)/.exec(await bodyText(p))?.[0] ?? 'no badge';
      throw new Error(`the photo is not on the server after ${sec()} s: ${[...seen].at(-1) ?? 'no word'}; rows ${rows.photos?.length ?? 0}, in the storage ${(rows.photos ?? []).filter((x) => x.data?.storedAt).length}; ${badge}`);
    }
    await w.ok('the file of the photo is on the server', true, `after ${sec()} s`);
  });
});

/** In the page: the row of the app's queue and the row of the phone's own uploader. No link and no name of a file is in either. */
async function uploadWord(): Promise<string> {
  const db: IDBDatabase = await new Promise((ok, no) => { const r = indexedDB.open('carbase-store-db'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const held: any = await new Promise((ok) => { const r = db.transaction('store').objectStore('store').get('upload-queue'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); });
  db.close();
  const raw = held && typeof held === 'object' && 'value' in held ? held.value : held;
  const queue = (typeof raw === 'string' ? JSON.parse(raw) : raw)?.state?.queue ?? [];
  const q = queue.at(-1);
  const app = q ? `queue ${q.status}, tries ${q.retryCount}${q.waits ? `, waits ${q.waits}` : ''}${q.error ? `, ${String(q.error).slice(0, 70)}` : ''}` : 'queue empty';
  const phone = (window as any).Capacitor?.isNativePlatform?.() ? (window as any).Capacitor.Plugins?.IzziBgUpload : null;
  if (!phone) return app;
  const j = (await phone.status().catch((e: any) => ({ jobs: [], why: String(e?.message ?? e).slice(0, 60) }))) as any;
  const row = (j.jobs ?? []).at(-1);
  return `${app}; phone ${row ? `${row.state}, tries ${row.attempts}, sent ${row.bytesSent}/${row.expectedBytes}, http ${row.lastStatus ?? '-'} ${row.s3Code ?? ''} ${String(row.reason ?? '').slice(0, 70)}` : `has no row${j.why ? `: ${j.why}` : ''}`}`;
}
