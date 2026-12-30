// ORD-PHOTO-001E (build 9 of 1.5, find 68 of the person's walk): five photos of an inspection never left the iPhone, and no walk of
// the phone looked for them on the server. One photo is given to a point of an inspection, and the server is asked for its file. A
// photo that did not go is said with the word of the app's queue and of the phone's own uploader, so the two are told apart.
// A trial, never merged: why no photo leaves the iPhone simulator (NSURLErrorDomain -1). SIGN = the app is signed ad hoc on the Mac
// before the walk; either way the log of the system's sender (nsurlsessiond) comes home by the closed door.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { relayOf, wayTo } from './personHand';
import { test } from './kit';
import { orderWalk, pairOwner, go, bodyText } from './ordersWalk';
import { ownClient, ownInspection, readHints } from './phoneHand';

const WAIT_S = 180;
/** Held by the storage and named by its address there, as release/photoStored.ts reads it. */
type Rows = { photos?: { data?: { storedAt?: string; path?: string } }[] };
const storedOf = (r: Rows): number => (r.photos ?? []).filter((x) => x.data?.storedAt && x.data.path && !x.data.path.startsWith('local/')).length;

const SIGN = process.env.TRIAL_SIGN ? true : false;
const sh = (cmd: string, args: string[], ms = 120_000): string => {
  try { return execFileSync(cmd, args, { encoding: 'utf8', timeout: ms, maxBuffer: 2e8, stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch (e) { return `ERR ${String((e as Error).message).slice(0, 300)} ${String((e as any).stderr ?? '').slice(-1500)} ${String((e as any).stdout ?? '').slice(-3000)}`; }
};
const said: Record<string, unknown> = {};
test.beforeAll(() => {
  test.setTimeout(400_000);
  const udid = process.env.IOS_UDID!; const id = process.env.IOS_BUNDLE_ID || 'pw.izzi.crm';
  const at = sh('xcrun', ['simctl', 'get_app_container', udid, id, 'app']); said.arch = sh('uname', ['-m']);
  said.before = sh('sh', ['-c', `codesign -dv --entitlements - "${at}" 2>&1; otool -l "${at}/App" | grep -c __entitlements`]);
  if (!SIGN) return;
  const box = fs.mkdtempSync(path.join(os.tmpdir(), 'sign-')); const app = path.join(box, 'App.app'); const ent = path.join(box, 'e.plist');
  fs.writeFileSync(ent, '<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>com.apple.security.get-task-allow</key><true/></dict></plist>');
  sh('cp', ['-R', at, app]);
  said.sign = sh('sh', ['-c', `find "${app}/Frameworks" -maxdepth 1 -name '*.framework' -o -maxdepth 1 -name '*.dylib' 2>/dev/null | while read f; do codesign --force --sign - "$f"; done; codesign --force --sign - --entitlements "${ent}" --generate-entitlement-der "${app}" 2>&1; codesign --verify --deep --verbose=2 "${app}" 2>&1`]);
  said.install = sh('xcrun', ['simctl', 'install', udid, app], 300_000);
  said.after = sh('sh', ['-c', `codesign -dv "$(xcrun simctl get_app_container ${udid} ${id} app)" 2>&1`]);
});
const sendLog = async (from: Date, end: string) => {
  const relay = relayOf(); if (!relay) return; const way = wayTo(relay);
  const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${d.toTimeString().slice(0, 8)}`;
  const text = sh('xcrun', ['simctl', 'spawn', process.env.IOS_UDID!, 'log', 'show', '--start', day(from), '--style', 'compact', '--info', '--debug', '--predicate',
    'process == "nsurlsessiond" OR subsystem == "pw.izzi.crm" OR (process == "App" AND (eventMessage CONTAINS[c] "background" OR eventMessage CONTAINS[c] "session" OR eventMessage CONTAINS[c] "error"))'], 280_000);
  const lines = text.split('\n').map((l) => l.replace(/https?:\/\/\S+/g, 'URL').slice(0, 420));
  const word = /error|fail|den(y|ied)|entitle|invalid|reject|sandbox|unable|cannot|not allowed|identifier|-1\b/i;
  await way.show(1, Buffer.from('none'), { kind: 'log', sign: SIGN, end, said, all: lines.length, hits: lines.filter((l) => word.test(l)).slice(0, 700), first: lines.slice(0, 250), tail: lines.slice(-250) }).catch(() => null);
};

test('person web', async ({ app: p }) => {
  test.setTimeout(1_200_000);
  const from = new Date(Date.now() - 5_000);
  const owner = pairOwner();
  const mine = await ownClient(owner, 'Снимок');
  const { orderId, checkpointId } = await ownInspection(owner, mine);
  let end = 'did not reach the end';
  try { await orderWalk(p, 'person', owner, async (w) => {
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
    end = `stored ${storedOf(rows)} after ${sec()} s; ${[...seen].join(' | ')}`;
    if (storedOf(rows) === 0) {
      const badge = /(Отправляем файлы[^.]{0,24}|Фото не загружаются|Догружаем[^.]{0,24}|Материалы в пути: \d+)/.exec(await bodyText(p))?.[0] ?? 'no badge';
      throw new Error(`the photo is not on the server after ${sec()} s: ${[...seen].at(-1) ?? 'no word'}; rows ${rows.photos?.length ?? 0}, in the storage ${(rows.photos ?? []).filter((x) => x.data?.storedAt).length}; ${badge}`);
    }
    await w.ok('the file of the photo is on the server', true, `after ${sec()} s`);
  }); } catch (e) { end += ` FELL ${String((e as Error)?.message ?? e).slice(0, 400)}`; throw e; } finally { await sendLog(from, end); }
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
