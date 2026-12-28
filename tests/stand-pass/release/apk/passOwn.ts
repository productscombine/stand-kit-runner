// release/apk (2): r14-7. The OWN act has landed (printed; signed), and the completion screen and the files drawer are
// opened again at once, after 1 minute and after 6 minutes (inside and past the 5 min life of this device's own server
// answers), with the document list slowed 12 s, not slowed and failing: never «ждёт отправки» for a landed act. Two orders:
// A keeps its act printed, B's act is signed; their rounds run on their own clocks.
import { type Page } from '@playwright/test';
import { test } from '../shard';
import { openApp, setRun, out, save, chk, txt, go, shot, part, F, healAll, seen, since, story, makeOrder, contractSigned, pickFile, waitDoc, liveDocs, brief, toActButton, pressAct } from './common';

const WAIT = /ждёт отправки/i;
const READY = /Документы готовы!/;

async function round(p: Page, oid: string, state: 'printed' | 'signed', when: string, landedAt: number) {
  for (const mode of ['list slowed 12 s', 'list not slowed', 'list read failing'] as const) {
    if (mode === 'list read failing' && when === 'after 6 min') continue;
    const slow = mode === 'list slowed 12 s';
    const key = `${state}-${when.replace(/\W+/g, '_')}-${mode.replace(/\W+/g, '_')}`;
    const age = () => `${((Date.now() - landedAt) / 1000).toFixed(0)} s after it landed`;
    const server = await liveDocs(oid, 'annex');
    const landed = server.length === 1 && server[0].status === state;
    for (const screen of ['completion screen', 'files drawer'] as const) {
      const done = screen === 'completion screen';
      await go(p, `/orders/${oid}`, 1500);
      F.slowList = slow ? 12000 : 0; F.failList = mode === 'list read failing';
      const from = seen.length; const reads = F.listReads; const at = age();
      await go(p, done ? `/orders/${oid}/inspection/complete` : `/orders/${oid}/documents`, 1500);
      const early = await txt(p); await shot(p, `${key}-${done ? 'done' : 'drawer'}-early`);
      await p.waitForTimeout(slow ? 13000 : 3000);
      const late = await txt(p); await shot(p, `${key}-${done ? 'done' : 'drawer'}-late`);
      const l = since(from);
      // a sample whose top is the order card is the card the walk is leaving (the address changes before the screen): the card
      // has its own walk (passCard.ts)
      const waited = l.some((s) => (s.flags.includes('own') || s.flags.includes('wait')) && !/top «К списку заказов/.test(s.says ?? '')) || WAIT.test(early + late);
      // over a failing list the drawer has no server rows: only the waiting line is judged there
      const good = done ? READY.test(late) : mode === 'list read failing' || /Акт осмотра/.test(late);
      F.slowList = 0; F.failList = false;
      chk(`r14-7 own act ${state}, reopened ${when}, ${mode}, ${screen}: never «ждёт отправки»${done ? ', «Документы готовы!»' : ''}`, !landed ? 'CNC' : !waited && good,
        `order ${oid} | ${at} | server ${brief(server)} | list reads ${F.listReads - reads} | early «${early.slice(0, 150)}» | late «${late.slice(0, done ? 150 : 300)}» | ${story(l)} | said ${JSON.stringify(l.filter((s) => s.says).map((s) => `${(s.at / 1000).toFixed(1)} ${s.says}`).slice(0, 2))}`);
    }
  }
}

const till = async (p: Page, at: number) => { const ms = at - Date.now(); if (ms > 0) await p.waitForTimeout(ms); };

test('b7 r14-7', { tag: ['@screens-orders', '@app-order-documents'] }, async () => {
  setRun(process.env.P14_TAG ? 'own-' + process.env.P14_TAG : 'own');
  const { p } = await openApp();
  await part(p, 'own', async () => {
    const inspect = async (oid: string) => {
      await pressAct(p, await toActButton(p, oid));
      const d = await waitDoc(p, oid, 'annex', 'printed');
      if (d.length !== 1 || d[0].status !== 'printed') throw new Error('act not printed: ' + brief(d));
    };
    const b = await makeOrder(p); await contractSigned(p, b); await inspect(b);
    const a = await makeOrder(p); await contractSigned(p, a); await inspect(a);
    const ta = Date.now(); await p.waitForTimeout(4000);
    await round(p, a, 'printed', 'at once', ta);
    await go(p, `/orders/${b}/documents/annex`, 4000);
    const picked = await pickFile(p, 'annex', 30000);
    const s = await waitDoc(p, b, 'annex', 'signed');
    const tb = Date.now();
    if (!picked.given || !s.some((x) => x.status === 'signed')) throw new Error('act not signed: ' + brief(s));
    await p.waitForTimeout(4000);
    await round(p, b, 'signed', 'at once', tb);
    await till(p, ta + 60_000); await round(p, a, 'printed', 'after 1 min', ta);
    await till(p, tb + 60_000); await round(p, b, 'signed', 'after 1 min', tb);
    await till(p, ta + 370_000); await round(p, a, 'printed', 'after 6 min', ta);
    await till(p, tb + 370_000); await round(p, b, 'signed', 'after 6 min', tb);
  });
  healAll();
  out.endedAt = new Date().toISOString(); save();
});
