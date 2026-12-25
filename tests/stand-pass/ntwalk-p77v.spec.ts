// p77v (APK inspection: checklist, checkpoint, record a video) on the walk's OWN order (lead round 2 of
// screen-cases-android-on-1612, Q1 «A»), as the sh-doc walks do: the screen-cases runner walks this case alone on a fresh
// emulator, where no «p77 a» ran before it and any full pass has closed the shared order (p77 b3). So the walk reads no
// p77-state.json: it takes a live client with a car from the app's own store (a «p77 a» client first), presses «Заказ» on
// its card, makes an order of «Мойка» and removes it in finally (one order on the pair studio per run, never kept).
// It ends through p77Verdict (tests-parallel-walks-tail-2312): a build with no video button or no saved video is red.
// The card's «+ Добавить заказ» and the list search of ordersWalk newOrderOf/openClientCard are gone since the clients
// section of #4832, so the order is made here, on the card of today.
import { type Page } from '@playwright/test';
import { test } from './kit';
import fs from 'node:fs';
import { standAccount, evidence } from './standPass';
import { signInNative, dismissNotices } from './android';
import { go, type Walk } from './ordersWalk';
import { dropOwnOrder } from './shellWalk';
import { p77Check, p77Verdict, type P77Result } from './p77Verdict';
const raw: any = { steps: [] };
const txt = async (p: Page) => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const btns = (p: Page) => p.getByRole('button').evaluateAll((e) => e.map((x) => (x.getAttribute('aria-label') || x.textContent || '').trim().slice(0, 30)).filter(Boolean)).catch(() => []);
const save = () => fs.writeFileSync(evidence('p77v.json'), JSON.stringify(raw, null, 1));

/**
 * A live client of the studio with a live car, from the persisted store (IndexedDB carbase-store-db, the one ordersWalk
 * persistedState reads), a «p77 a» client («Апк…») first; null = none yet. Picked IN the page: only the id and the name
 * cross CDP, never the whole store (megabytes on the pair studio, over the adb forward of an emulator).
 */
async function storeClient(p: Page): Promise<{ id: string; name: string } | null> {
  return p.evaluate(async () => {
    try {
      const db: IDBDatabase = await new Promise((res, rej) => { const r = indexedDB.open('carbase-store-db'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      const v: any = await new Promise((res) => { const r = db.transaction('store').objectStore('store').get('carbase-store'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); });
      db.close();
      const raw0: any = v && typeof v === 'object' && 'value' in v ? v.value : v;
      const s = typeof raw0 === 'string' ? JSON.parse(raw0) : raw0;
      const live = ((s?.state?.clients ?? []) as any[]).filter((c) => c?.id && !c.deletedAt && !c.blacklisted && (c.cars ?? []).some((x: any) => x && !x.deletedAt));
      const c = live.find((x) => /^Апк/.test(String(x.lastName ?? ''))) ?? live[0];
      return c ? { id: String(c.id), name: `${c.lastName ?? ''} ${c.firstName ?? ''}`.trim() } : null;
    } catch { return null; }
  }).catch(() => null);
}

test('p77v video', async ({ app: p }) => {
  const OW = standAccount('ntowner2'); // read in the test, so listing the kit needs no account file
  test.setTimeout(600_000);
  const si = await signInNative(p, OW.email, OW.password); raw.signin = si; save(); if (!si.ok) throw new Error('signin');
  await p.waitForTimeout(8000); await dismissNotices(p);
  const snap = async (n: string) => { raw.steps.push({ n, url: p.url(), t: (await txt(p)).slice(0, 300), b: (await btns(p)).slice(0, 30) }); save(); await p.screenshot({ path: evidence(`w-p77v-${n}.png`) }).catch(() => {}); };
  /** A precondition of the stand: unmet = the walk stops red, naming it, with the screen in the evidence. */
  const need = async (name: string, met: boolean, note?: string) => {
    if (met) return;
    raw.need = { name, note }; await snap('need');
    throw new Error(`p77v: precondition «${name}» not met on the stand${note ? ': ' + note : ''}`);
  };
  // dropOwnOrder takes a Walk: this one records into p77v.json
  const w: Walk = {
    p, need,
    ok: async (name, pass, note) => { raw.steps.push({ n: name, verdict: pass ? 'PASS' : 'FAIL', note }); save(); },
    note: (name, note) => { raw.steps.push({ n: name, note }); save(); },
    skipped: (part, why) => { raw.steps.push({ n: `not exercised: ${part}`, note: why }); save(); },
    shot: (n) => snap(n),
    text: () => txt(p),
  };

  let client: { id: string; name: string } | null = null;
  for (let i = 0; i < 15 && !client; i++) { client = await storeClient(p); if (!client) await p.waitForTimeout(2000); }
  await need('a live client with a car in the pair studio', !!client, 'the persisted store holds none 30 s after sign-in');
  raw.client = client; save();
  await go(p, `/clients/${client!.id}`, 3000);
  await p.getByRole('group', { name: 'Действия с клиентом' }).getByRole('button', { name: 'Заказ', exact: true }).click({ timeout: 30_000 });
  const svc = p.getByPlaceholder('Найти услугу или комплекс');
  await need('the order wizard opens on the service step', await svc.waitFor({ timeout: 30_000 }).then(() => true, () => false), (await txt(p)).slice(0, 300));
  await svc.click(); await svc.fill('Мойка');
  await p.getByRole('button', { name: /Мойка.*₽/ }).first().click({ timeout: 15_000 });
  await p.getByText('Услуги в заказе').waitFor({ timeout: 10_000 });
  const create = p.getByRole('button', { name: 'Создать заказ' });
  for (let i = 0; i < 9 && !(await create.isVisible().catch(() => false)); i++) { await p.getByRole('button', { name: 'Далее' }).click(); await p.waitForTimeout(1200); }
  await need('the wizard reaches «Создать заказ»', await create.isVisible().catch(() => false), (await txt(p)).slice(0, 300));
  await create.click();
  let own = '';
  for (let i = 0; i < 40 && !own; i++) { const m = new URL(p.url()).pathname.match(/^\/orders\/([^/]+)$/); if (m && m[1] !== 'create') own = m[1]; else await p.waitForTimeout(1000); }
  await need('the new order opened at /orders/<id>', !!own, p.url());
  raw.ownOrder = own;
  const checks: P77Result[] = raw.checks = []; save();
  try {
    await go(p, '/orders/' + own, 4000);
    await p.getByRole('button', { name: /Перейти к осмотру/ }).first().click({ timeout: 60_000 }); await p.waitForTimeout(4000); await snap('start');
    await p.getByRole('button', { name: 'К чек-листу' }).first().click({ timeout: 15000 }); await p.waitForTimeout(3000); await snap('list');
    const vc = p.getByText('Видео-обзор').first();
    const listed = await vc.waitFor({ timeout: 15_000 }).then(() => true, () => false);
    checks.push(p77Check('the checklist shows «Видео-обзор»', listed, (await txt(p)).slice(0, 300))); save();
    if (listed) { await vc.click(); await p.waitForTimeout(3000); await snap('vcp'); }
    const v = p.getByRole('button', { name: 'Снять видео' });
    const canShoot = await v.waitFor({ timeout: 15_000 }).then(() => true, () => false);
    checks.push(p77Check('the button «Снять видео» is there', canShoot, (await txt(p)).slice(0, 300))); save();
    const held = 'the checkpoint holds a video after the second press of the shutter';
    if (!canShoot) checks.push({ name: held, result: 'NOT EXERCISED', note: 'no «Снять видео» to press' });
    else {
      await v.click(); await p.waitForTimeout(20000); await snap('cam');
      const vp = await p.evaluate(() => [window.innerWidth, window.innerHeight]);
      await p.mouse.click(vp[0] * 0.5, vp[1] * 0.9); await p.waitForTimeout(6000); await snap('rec');
      await p.mouse.click(vp[0] * 0.5, vp[1] * 0.9); await p.waitForTimeout(10000); await snap('stop');
      // the tile of a saved video (OrderInspectionCheckpoint.tsx PhotoThumb); it has no such button while its file is on the way
      const saved = await p.getByRole('button', { name: 'Открыть видео', exact: true }).first().waitFor({ timeout: 90_000 }).then(() => true, () => false);
      await snap('held');
      checks.push(p77Check(held, saved, saved ? undefined : `no «Открыть видео» on ${new URL(p.url()).pathname}: ${(await btns(p)).join(' | ').slice(0, 300)}`));
    }
    save();
  } finally {
    // a miss here is not the case: the order stays on the pair studio, named in the evidence for a hand removal
    raw.ownOrderRemoved = await dropOwnOrder(w, own).catch(() => false); save();
    if (!raw.ownOrderRemoved) console.log('NOTE p77v: own order', own, 'was not removed');
  }
  p77Verdict(checks, 'p77v');
});
