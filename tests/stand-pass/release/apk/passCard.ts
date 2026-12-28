// release/apk (2), the neighbour of r14-7: the order CARD's «Документы» block of an order whose own act has landed,
// opened with the document list slowed 12 s, not slowed and failing: never «Ждёт отправки» for a landed act. At once and
// after 1 minute for the printed and the signed act, after 6 minutes (past the 5 min life of the own server answers) for the signed.
import { type Page } from '@playwright/test';
import { test } from '../shard';
import { openApp, setRun, out, save, chk, txt, go, shot, part, F, healAll, seen, since, story, makeOrder, contractSigned, pickFile, waitDoc, liveDocs, brief, toActButton, pressAct } from './common';

const WAIT = /ждёт отправки/i;
/** the «Документы» block of the card, up to the next block */
const block = (t: string) => t.match(/Документы Договор.*?(?=Услуги \(|$)/)?.[0]?.slice(0, 160) ?? t.slice(0, 160);

async function look(p: Page, oid: string, state: 'printed' | 'signed', when: string, landedAt: number) {
  for (const mode of ['list slowed 12 s', 'list not slowed', 'list read failing'] as const) {
    const slow = mode === 'list slowed 12 s';
    const key = `card-${state}-${when.replace(/\W+/g, '_')}-${mode.replace(/\W+/g, '_')}`;
    const server = await liveDocs(oid, 'annex');
    await go(p, '/clients', 800);
    F.slowList = slow ? 12000 : 0; F.failList = mode === 'list read failing';
    const from = seen.length; const reads = F.listReads; const age = ((Date.now() - landedAt) / 1000).toFixed(0);
    await go(p, `/orders/${oid}`, 2000); const early = await txt(p); await shot(p, `${key}-early`);
    await p.waitForTimeout(slow ? 13000 : 3000); const late = await txt(p); await shot(p, `${key}-late`);
    F.slowList = 0; F.failList = false;
    const l = since(from);
    const waited = l.some((s) => s.flags.includes('wait') || s.flags.includes('own')) || WAIT.test(early + late);
    chk(`r14-7 neighbour, order card, own act ${state}, opened ${when}, ${mode}: never «Ждёт отправки»`, !(server.length === 1 && server[0].status === state) ? 'CNC' : !waited,
      `order ${oid} | ${age} s after it landed | server ${brief(server)} | list reads ${F.listReads - reads} | early «${block(early)}» | late «${block(late)}» | ${story(l)}`);
  }
}

const till = async (p: Page, at: number) => { const ms = at - Date.now(); if (ms > 0) await p.waitForTimeout(ms); };

test('b7 card', { tag: ['@screens-orders', '@app-order-documents'] }, async () => {
  setRun('card');
  const { p } = await openApp();
  await part(p, 'card', async () => {
    const oid = await makeOrder(p); await contractSigned(p, oid);
    await pressAct(p, await toActButton(p, oid));
    const d = await waitDoc(p, oid, 'annex', 'printed');
    if (d.length !== 1 || d[0].status !== 'printed') throw new Error('act not printed: ' + brief(d));
    const tp = Date.now(); await p.waitForTimeout(4000);
    await look(p, oid, 'printed', 'at once', tp);
    await till(p, tp + 60_000); await look(p, oid, 'printed', 'after 1 min', tp);
    await go(p, `/orders/${oid}/documents/annex`, 4000);
    const picked = await pickFile(p, 'annex', 30000);
    const s = await waitDoc(p, oid, 'annex', 'signed');
    const ts = Date.now();
    if (!picked.given || !s.some((x) => x.status === 'signed')) throw new Error('act not signed: ' + brief(s));
    await p.waitForTimeout(4000);
    await look(p, oid, 'signed', 'at once', ts);
    await till(p, ts + 60_000); await look(p, oid, 'signed', 'after 1 min', ts);
    await till(p, ts + 370_000); await look(p, oid, 'signed', 'after 6 min', ts);
  });
  healAll();
  out.endedAt = new Date().toISOString(); save();
});
