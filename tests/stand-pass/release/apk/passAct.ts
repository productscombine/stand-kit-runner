// release/apk (3): r14-6 again (#4983 as #4987), the five states of build 5, plus the act whose print is refused (failed line). «Сформировать акт» while the document list is unread or the act is
// still on its way: the completion screen never says «Документы готовы!» before the own act lands, says «Акт осмотра ждёт
// отправки», never offers the old act, and says ready after it lands; the files drawer act row in the same states. The server
// is read once a second from node beside the screen: a «ready» sample taken before the last «not printed» read is a FAIL.
// Then the neighbours: an order whose act is printed with nothing queued, and one whose act is signed, still say ready.
import { type Page } from '@playwright/test';
import { test } from '../shard';
import { listAnswered } from '../listAnswered';
import { openApp, setRun, out, save, chk, note, txt, go, shot, part, F, holdPut, release, healAll, seen, since, has, story, now, makeOrder, contractSigned, pickFile, waitDoc, liveDocs, brief, toActButton } from './common';

const OWN = /Акт осмотра ждёт отправки/;
const READY = /Документы готовы!/;
const OLD = /Акт осмотра \((с|без) подпис(ью|и)\)/;
const FAILED = /Акт не отправлен\. Повторите отправку в настройках синхронизации\./;
const printed = (d: any[]) => d.some((x) => x.status === 'printed' || x.status === 'signed');
/** the OLD act's row in the drawer: «Акт осмотра» that is neither the waiting row nor the own draft «(приложение)» */
const otherRow = (t: string) => /Акт осмотра(?! ждёт отправки| \(приложение\))/.test(t);

/** the server, once a second: when it was last seen without the printed act, when first with it (the clock of `seen`) */
function pollServer(oid: string) {
  const r = { lastNot: -1, firstPrinted: -1, stop: false, done: Promise.resolve() };
  r.done = (async () => {
    while (!r.stop) {
      const at = now(); const d = await liveDocs(oid, 'annex').catch(() => null);
      if (d) { if (!printed(d)) r.lastNot = at; else if (r.firstPrinted < 0) r.firstPrinted = at; }
      if (r.firstPrinted >= 0) break;
      await new Promise((x) => setTimeout(x, 700));
    }
  })();
  return r;
}

type Fault = { key: string; name: string; arm: () => void; heal: () => void; held: boolean };
const FAULTS: Fault[] = [
  { key: 'list12', name: 'list slowed 12 s', arm: () => { F.slowList = 12000; }, heal: () => {}, held: false },
  { key: 'heldlist', name: 'upload held + list slowed 12 s', arm: () => { holdPut(); F.slowList = 12000; }, heal: () => release(), held: true },
  { key: 'held', name: 'upload held', arm: () => holdPut(), heal: () => release(), held: true },
  { key: 'slownet', name: 'slow network, list not slowed', arm: () => { F.slowPut = 25000; F.slowPrint = 15000; }, heal: () => { F.slowPut = 0; F.slowPrint = 0; }, held: false },
  { key: 'print500', name: 'print answering 500', arm: () => { F.failPrint = 1000; }, heal: () => { F.failPrint = 0; }, held: true },
];

/** «Сформировать акт» until the completion screen is on */
async function finish(p: Page, act: ReturnType<Page['getByRole']>, n: string) {
  await act.click({ timeout: 20000 });
  const noPhoto = p.getByRole('button', { name: /Завершить без фото|Всё равно завершить/ }).first();
  // the «не все точки сняты» sheet may come late (heldlist, 20.12): watch for it until the completion screen is on
  const pressed = Date.now();
  while (!new URL(p.url()).pathname.endsWith('/inspection/complete') && Date.now() - pressed < 150_000) {
    if (await noPhoto.isVisible().catch(() => false)) await noPhoto.click().catch(() => {});
    await p.waitForTimeout(200);
  }
  if (!new URL(p.url()).pathname.endsWith('/inspection/complete')) throw new Error('no completion screen 150 s after «Сформировать акт»');
  note(`${n}: the completion screen opened ${((Date.now() - pressed) / 1000).toFixed(1)} s after the press (the button reads «Завершаем…» until then)`);
}

async function r146(p: Page, f: Fault) {
  const n = `r14-6 ${f.name}`;
  const oid = await makeOrder(p); await contractSigned(p, oid);
  const act = await toActButton(p, oid);
  const srv = pollServer(oid);
  f.arm();
  const from = seen.length; const failedBefore = F.failedPrints; const heldBefore = F.heldPuts; const reads = F.listReads;
  await finish(p, act, n);
  const samples: string[] = []; const screens: { at: number; t: string; printed: boolean; here: boolean }[] = [];
  const sample = async (label: string) => { // the address changes before the screen is drawn: its own title first
    if (p.url().endsWith('/inspection/complete')) await p.getByText('Завершение осмотра').first().waitFor({ timeout: 10_000 }).catch(() => {});
    const t = await txt(p); const pr = printed(await liveDocs(oid, 'annex')); screens.push({ at: now(), t, printed: pr, here: p.url().endsWith('/inspection/complete') }); samples.push(`${label} printed ${pr} «${t.slice(0, 110)}»`); await shot(p, `${f.key}-${label}`); };
  await sample('done-0s'); await p.waitForTimeout(5000); await sample('done-6s'); await p.waitForTimeout(11000); await sample('done-18s');

  // (3) the files drawer while the act waits
  await go(p, `/orders/${oid}/documents`, 2000);
  const d2 = await txt(p); const p2 = printed(await liveDocs(oid, 'annex')); await shot(p, `${f.key}-drawer-2s`);
  await p.waitForTimeout(12000);
  const d14 = await txt(p); const p14 = printed(await liveDocs(oid, 'annex')); await shot(p, `${f.key}-drawer-14s`);
  if (p2) note(`${n}: the act landed before the drawer was opened (${brief(await liveDocs(oid, 'annex'))}), no waiting state to judge there`);
  else chk(`${n}, files drawer while the act waits: the row «Акт осмотра ждёт отправки», no old act row, never «другое устройство»`,
    /на другом устройстве/.test(d2 + d14) ? false : p14 ? 'CNC' : OWN.test(d14) && !otherRow(d14) && !otherRow(d2),
    `order ${oid} | 2 s printed ${p2} «${d2.slice(0, 160)}» | 14 s printed ${p14} «${d14.slice(0, 220)}»`);

  // back on the completion screen while it still waits (the list is read anew)
  await go(p, `/orders/${oid}/inspection/complete`, 1500); await sample('again-1s'); await p.waitForTimeout(13000); await sample('again-15s');
  const injected = `prints answered 500: ${F.failedPrints - failedBefore} | uploads held ${F.heldPuts - heldBefore} | list reads ${F.listReads - reads}`;
  f.heal(); F.slowList = 0;
  const d = await waitDoc(p, oid, 'annex', 'printed', 240); await p.waitForTimeout(8000);
  srv.stop = true; await srv.done;
  const live = await txt(p); const stayed = READY.test(live);
  await shot(p, `${f.key}-end-stayed`);
  await go(p, `/orders/${oid}/inspection/complete`, 6000); const end = await txt(p); await shot(p, `${f.key}-end`);
  await go(p, `/orders/${oid}/documents`, 5000); const dr = await txt(p); await shot(p, `${f.key}-drawer-end`);

  const all = since(from).filter((s) => s.path.endsWith('/inspection/complete'));
  const early = all.filter((s) => s.flags.includes('ready') && (srv.firstPrinted < 0 || s.at < srv.lastNot));
  const pendingShots = screens.filter((s) => !s.printed && s.here); // a slow phone may still stand on the inspection itself
  const waited = srv.lastNot - (all[0]?.at ?? srv.lastNot);
  const where = `order ${oid} | server without the printed act for ${(waited / 1000).toFixed(1)} s on the screen | ${injected}`;
  chk(`${n}: never «Документы готовы!» before the own act lands`, pendingShots.length === 0 ? 'CNC' : !early.length && pendingShots.every((s) => !READY.test(s.t)), `${where} | early ${story(early)} | ${samples.join(' | ')}`);
  chk(`${n}: the screen shows the act waits to be sent`, pendingShots.length === 0 ? 'CNC' : pendingShots.every((s) => OWN.test(s.t)), `${pendingShots.filter((s) => !OWN.test(s.t)).map((s) => `at ${Math.round((s.at - (all[0]?.at ?? s.at)) / 1000)} s «${s.t.slice(0, 110)}»`).join(' ')} | ${where}`);
  chk(`${n}: never offers the old act beside it`, !has(all, 'oldact') && !screens.some((s) => OLD.test(s.t)) && !OLD.test(end), `${where} | ${story(all.filter((s) => s.flags.includes('oldact')))}`);
  chk(`${n}: never «на другом устройстве»`, !has(since(from), 'other'), `${where} | ${story(all)}`);
  chk(`${n}: after it lands «Документы готовы!», one printed act`, d.length === 1 && d[0].status === 'printed' && READY.test(end), `server ${brief(d)} | the open screen turned ready without re-entry ${stayed} | on re-entry «${end.slice(0, 180)}»`);
  chk(`${n}, files drawer after it lands: the act row, no waiting line`, /Акт осмотра/.test(dr) && !/ждёт отправки|на другом устройстве/i.test(dr), dr.slice(0, 280));
  note(`${n}: story ${story(all)}`);
}

/** completion screen of an order with nothing queued, the list read fast and slowed */
async function stillReady(p: Page, oid: string, what: string) {
  for (const slow of [0, 12000]) {
    await go(p, `/orders/${oid}`, 1500);
    F.slowList = slow; const reads = F.listReads;
    await go(p, `/orders/${oid}/inspection/complete`, 2000); const early = await txt(p); await shot(p, `ready-${what.replace(/\W+/g, '_')}-${slow}-2s`);
    await listAnswered(F, reads, (ms) => p.waitForTimeout(ms), 3000); const late = await txt(p);
    chk(`neighbour, ${what}, nothing queued${slow ? ', list slowed 12 s' : ''}: the completion screen still says «Документы готовы!»`, READY.test(early) && READY.test(late) && !OWN.test(early + late), `order ${oid} | server ${brief(await liveDocs(oid, 'annex'))} | 2 s «${early.slice(0, 160)}» | 15 s «${late.slice(0, 120)}»`);
    F.slowList = 0;
  }
}

/** the act whose print the server REFUSES (400, the queue keeps the command as failed): the failed line, never «ждёт отправки»,
 *  never «Документы готовы!», the old act never offered; list read fast and slowed 12 s, completion screen and drawer */
async function failedAct(p: Page) {
  const n = 'r14-6 act failed (print refused 400)';
  const oid = await makeOrder(p); await contractSigned(p, oid);
  const act = await toActButton(p, oid);
  F.refusePrint = true; const before = F.failedPrints;
  await finish(p, act, n);
  await p.waitForTimeout(8000);
  for (const slow of [0, 12000, -1]) {
    const how = slow < 0 ? 'list read failing' : slow ? 'list slowed 12 s' : 'list not slowed';
    await go(p, `/orders/${oid}`, 1500); F.slowList = Math.max(0, slow); F.failList = slow < 0; let reads = F.listReads;
    await go(p, `/orders/${oid}/inspection/complete`, 2000); const early = await txt(p); await shot(p, `failed-done-${slow}-2s`);
    await listAnswered(F, reads, (ms) => p.waitForTimeout(ms), 3000); const late = await txt(p); await shot(p, `failed-done-${slow}-15s`);
    const srv = await liveDocs(oid, 'annex');
    chk(`${n}, completion screen, ${how}: the failed line, never «Документы готовы!», never «ждёт отправки», no old act`, !printed(srv) && FAILED.test(late) && !READY.test(early + late) && !OWN.test(early + late) && !OLD.test(early + late), `order ${oid} | prints refused ${F.failedPrints - before} | server ${brief(srv)} | 2 s «${early.slice(0, 170)}» | 15 s «${late.slice(0, 200)}»`);
    reads = F.listReads; await go(p, `/orders/${oid}/documents`, 2000); const d2 = await txt(p); await listAnswered(F, reads, (ms) => p.waitForTimeout(ms), 3000); const d15 = await txt(p); await shot(p, `failed-drawer-${slow}`);
    chk(`${n}, files drawer, ${how}: the failed line on the act row, never «ждёт отправки», no old act row`, (slow < 0 || FAILED.test(d15)) && !OWN.test(d2 + d15) && !otherRow(d15) && !/на другом устройстве/.test(d2 + d15), `order ${oid} | 2 s «${d2.slice(0, 170)}» | 15 s «${d15.slice(0, 260)}»`);
    F.slowList = 0; F.failList = false;
  }
  F.refusePrint = false;
  await go(p, '/settings/sync', 3000); await shot(p, 'failed-sync');
  const again = p.getByRole('button', { name: /Повторить/ }).first();
  const offered = await again.isVisible().catch(() => false);
  if (offered) await again.click();
  const d = await waitDoc(p, oid, 'annex', 'printed', 120); await p.waitForTimeout(8000);
  await go(p, `/orders/${oid}/inspection/complete`, 6000); const end = await txt(p); await shot(p, 'failed-after-retry');
  chk(`${n}: after «Повторить» in sync settings the act lands, «Документы готовы!», no failed line`, offered && d.length === 1 && d[0].status === 'printed' && READY.test(end) && !FAILED.test(end), `button offered ${offered} | server ${brief(d)} | «${end.slice(0, 180)}»`);
}

test('b7 r14-6', { tag: ['@screens-orders', '@app-order-documents'] }, async () => {
  setRun(process.env.P14_TAG ? 'r146-' + process.env.P14_TAG : 'r146');
  const { p } = await openApp();
  for (const f of FAULTS) await part(p, f.key, async () => { try { await r146(p, f); } finally { release(); healAll(); } });
  await part(p, 'failed', async () => { try { await failedAct(p); } finally { healAll(); } });
  await part(p, 'ready', async () => {
    const oid = out.orders.at(-1)?.oid ?? process.env.P14_OID;
    await stillReady(p, oid, 'act printed');
    await go(p, `/orders/${oid}/documents/annex`, 4500);
    const picked = await pickFile(p, 'annex', 30000);
    const s = await waitDoc(p, oid, 'annex', 'signed'); await p.waitForTimeout(3000); save();
    if (!picked.given || !s.some((x) => x.status === 'signed')) throw new Error('act not signed: ' + brief(s));
    await stillReady(p, oid, 'act signed');
  });
  // the same neighbour over a list whose read FAILS: an act printed a moment ago, nothing queued
  await part(p, 'unread', async () => {
    const oid = await makeOrder(p); await contractSigned(p, oid);
    await finish(p, await toActButton(p, oid), 'unread');
    const d = await waitDoc(p, oid, 'annex', 'printed'); await p.waitForTimeout(20000);
    if (d.length !== 1 || d[0].status !== 'printed') throw new Error('act not printed: ' + brief(d));
    await go(p, `/orders/${oid}`, 1500);
    F.failList = true;
    await go(p, `/orders/${oid}/inspection/complete`, 3000); const early = await txt(p); await shot(p, 'unread-3s');
    await p.waitForTimeout(27000); const late = await txt(p); await shot(p, 'unread-30s');
    chk('neighbour, act printed, nothing queued, list read failing: the completion screen still says «Документы готовы!»', READY.test(early) && READY.test(late) && !OWN.test(early + late), `order ${oid} | server ${brief(d)} | 3 s «${early.slice(0, 160)}» | 30 s «${late.slice(0, 160)}»`);
    await go(p, `/orders/${oid}/documents`, 6000); const dr = await txt(p); await shot(p, 'unread-drawer');
    note(`unread: files drawer over the failing list, act printed: «${dr.slice(0, 300)}»`);
    F.failList = false;
  });
  out.endedAt = new Date().toISOString(); save();
});
