// release/apk (r14-10, r14-11): a paper the server already printed or signed never reads «Ждёт отправки» on the order card,
// the files drawer, the paper's own step and the completion screen, with the document list slowed 4 s, failing and fast, for the
// contract, the act and the handover, printed and signed, each round within 5 minutes of the landing. And an own act REFUSED by the
// server (create 400, print 400) says «Акт не отправлен. Повторите отправку в настройках синхронизации.» on the completion screen
// over a slowed, failing and fast list, never «Документы готовы!».
import { type Page } from '@playwright/test';
import { test } from '../shard';
import { LIST_SLOW_MS, listAnswered } from '../listAnswered';
import { openApp, setRun, out, save, chk, txt, go, shot, part, F, healAll, seen, since, story, makeOrder, fillContract, pressPrint, pickFile, contractSigned, waitDoc, liveDocs, brief, toActButton, pressAct, toPreview, ready } from './common';

const WAIT = /ждёт отправки/i;
const READY = /Документы готовы!/;
const FAILED = /Акт не отправлен\. Повторите отправку в настройках синхронизации\./;
const OLD = /Акт осмотра \((с|без) подпис(ью|и)\)/;
const printed = (d: any[]) => d.some((x) => x.status === 'printed' || x.status === 'signed');

type Kind = 'contract' | 'annex' | 'handover';
const KIND: Record<Kind, string> = { contract: 'contract', annex: 'act', handover: 'handover' };

/** one round: every screen of the order that tells about the paper, for the three list states */
async function round(p: Page, oid: string, kind: Kind, state: 'printed' | 'signed', landedAt: number) {
  const screens: [string, string][] = [
    ['order card', `/orders/${oid}`],
    ['files drawer', `/orders/${oid}/documents`],
    [`${KIND[kind]} step`, `/orders/${oid}/documents/${kind}`],
  ];
  if (kind === 'annex') screens.push(['completion screen', `/orders/${oid}/inspection/complete`]);
  for (const mode of ['list read failing', 'list slowed 4 s', 'list not slowed'] as const) {
    const slow = mode === 'list slowed 4 s';
    for (const [name, path] of screens) {
      const server = await liveDocs(oid, kind);
      const landed = server.length === 1 && server[0].status === state;
      await go(p, '/clients', 700);
      F.slowList = slow ? LIST_SLOW_MS : 0; F.failList = mode === 'list read failing';
      const from = seen.length; const reads = F.listReads; const age = ((Date.now() - landedAt) / 1000).toFixed(0);
      await go(p, path, 1500); const early = await txt(p);
      await shot(p, `landed-${kind}-${state}-${mode.replace(/\W+/g, '_')}-${name.replace(/\W+/g, '_')}-early`);
      await listAnswered(F, reads, (ms) => p.waitForTimeout(ms)); const late = await txt(p);
      F.slowList = 0; F.failList = false;
      const l = since(from).filter((s) => s.path === path);
      const waited = l.some((s) => s.flags.includes('wait') || s.flags.includes('own')) || WAIT.test(early + late);
      const compose = l.some((s) => s.flags.includes('compose') || s.flags.includes('cant'));
      chk(`r14-10 ${KIND[kind]} ${state}, ${name}, ${mode}: never «Ждёт отправки»${name.endsWith('step') ? ', never the compose form' : ''}`,
        !landed ? 'CNC' : !waited && !compose && !(name === 'completion screen' && !READY.test(late)),
        `order ${oid} | ${age} s after it landed | server ${brief(server)} | list reads ${F.listReads - reads} | early «${early.slice(0, 200)}» | late «${late.slice(0, 200)}» | ${story(l)}`);
    }
  }
}

async function sign(p: Page, oid: string, kind: Kind) {
  await go(p, `/orders/${oid}/documents/${kind}`, 4500);
  const picked = await pickFile(p, kind, 30000);
  const s = await waitDoc(p, oid, kind, 'signed');
  if (!picked.given || !s.some((x) => x.status === 'signed')) throw new Error(`${kind} not signed: ` + brief(s));
  await p.waitForTimeout(3000);
  return Date.now();
}

test('b7 landed', { tag: ['@screens-orders', '@app-order-documents'] }, async () => {
  setRun('landed');
  const { p } = await openApp();
  await part(p, 'contract', async () => {
    const oid = await makeOrder(p); await go(p, '/orders/' + oid, 2500);
    const pr = await fillContract(p, oid); await pressPrint(p, pr);
    const d = await waitDoc(p, oid, 'contract', 'printed'); if (!d.some((x) => x.status === 'printed')) throw new Error('contract not printed: ' + brief(d));
    const t0 = Date.now(); await p.waitForTimeout(3000);
    await round(p, oid, 'contract', 'printed', t0);
    const t1 = await sign(p, oid, 'contract');
    await round(p, oid, 'contract', 'signed', t1);
  });
  await part(p, 'act', async () => {
    const oid = await makeOrder(p); await contractSigned(p, oid);
    await pressAct(p, await toActButton(p, oid));
    const d = await waitDoc(p, oid, 'annex', 'printed'); if (d.length !== 1 || d[0].status !== 'printed') throw new Error('act not printed: ' + brief(d));
    const t0 = Date.now(); await p.waitForTimeout(3000);
    await round(p, oid, 'annex', 'printed', t0);
    const t1 = await sign(p, oid, 'annex');
    await round(p, oid, 'annex', 'signed', t1);
  });
  await part(p, 'handover', async () => {
    const oid = await makeOrder(p); await contractSigned(p, oid);
    await go(p, `/orders/${oid}/documents/handover`, 4000); await toPreview(p, 'handover');
    await p.getByRole('button', { name: 'Составить акт' }).click();
    await ready(p).waitFor({ timeout: 30000 }); await ready(p).click();
    const d = await waitDoc(p, oid, 'handover', 'printed'); if (!d.some((x) => x.status === 'printed')) throw new Error('handover not printed: ' + brief(d));
    const t0 = Date.now(); await p.waitForTimeout(3000);
    await round(p, oid, 'handover', 'printed', t0);
    const t1 = await sign(p, oid, 'handover');
    await round(p, oid, 'handover', 'signed', t1);
  });
  out.endedAt = new Date().toISOString(); save();
});

/** an own act the server REFUSES (create 400, or print 400): the failed line on the completion screen, the three list states */
async function refused(p: Page, how: 'create' | 'print') {
  const n = `r14-11 own act refused (${how} 400)`;
  const oid = await makeOrder(p); await contractSigned(p, oid);
  const act = await toActButton(p, oid);
  if (how === 'create') F.refuseCreate = true; else F.refusePrint = true;
  const before = F.failedPrints;
  await pressAct(p, act);
  await p.waitForTimeout(10000);
  for (const mode of ['list slowed 4 s', 'list read failing', 'list not slowed'] as const) {
    const slow = mode === 'list slowed 4 s';
    await go(p, `/orders/${oid}`, 1500); F.slowList = slow ? LIST_SLOW_MS : 0; F.failList = mode === 'list read failing';
    const from = seen.length; const reads = F.listReads;
    await go(p, `/orders/${oid}/inspection/complete`, 2000); const early = await txt(p); await shot(p, `refused-${how}-${mode.replace(/\W+/g, '_')}-2s`);
    await listAnswered(F, reads, (ms) => p.waitForTimeout(ms)); const late = await txt(p); await shot(p, `refused-${how}-${mode.replace(/\W+/g, '_')}-late`);
    F.slowList = 0; F.failList = false;
    const srv = await liveDocs(oid, 'annex');
    // r14-10 ruling (r14-8-states): a refused CREATE with the list READ offers composing again, not the failed line
    // The slowed list has answered by the late look (listAnswered), so the same ruling holds there; the failed line may still stand when
    // the screen reads the list once more.
    const compose = how === 'create' && mode !== 'list read failing';
    const offers = /Акт осмотра ещё не составлен/.test(late) && /Составить акт/.test(late);
    const said = compose ? offers || (slow && FAILED.test(late)) : FAILED.test(late);
    chk(`${n}, completion screen, ${mode}: ${compose ? '«ещё не составлен» with «Составить акт»' : 'the failed line'}, never «Документы готовы!»`, !printed(srv) && said && !READY.test(early + late) && !WAIT.test(early + late) && !OLD.test(early + late),
      `failed line ${FAILED.test(late)}, compose ${offers}, ready ${READY.test(early + late)}, wait ${WAIT.test(early + late)}, old ${OLD.test(early + late)} | order ${oid} | refused ${F.failedPrints - before} | server ${brief(srv)} | 2 s «${early.slice(0, 170)}» | late «${late.slice(0, 170)}» | ${story(since(from))}`);
  }
  F.refuseCreate = false; F.refusePrint = false;
}

test('b7 refused', { tag: ['@screens-orders', '@app-order-documents'] }, async () => {
  setRun('refused');
  const { p } = await openApp();
  for (const how of ['create', 'print'] as const) await part(p, `refused-${how}`, async () => { try { await refused(p, how); } finally { healAll(); } });
  out.endedAt = new Date().toISOString(); save();
});
