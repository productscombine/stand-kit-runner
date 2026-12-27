// release/apk (4) and (5): handover, contract, addendum and refusal with the document list slowed (never the compose form), and every
// documents case walked whole. P14_B5 = r144 | docs. The walks are the build 4 ones (pass-1-4-apk-b4/passDocs.ts).
import { type Page } from '@playwright/test';
import { test } from '../shard';
import { openApp, setRun, out, save, chk, txt, go, shot, part, BAD, F, holdPut, release, healAll, seen, since, has, story, makeOrder, fillContract, pressPrint, pickFile, contractSigned, waitDoc, leaveSystem, liveDocs, allDocs, brief, toActButton, pressAct, toPreview, ready, cancelOrder, fillRefusal } from './common';

const WHAT = process.env.P14_B5 || 'docs';

// ================= r14-4 =================
async function r144(p: Page) {
  for (const variant of ['upload held', 'natural']) {
    const v = variant === 'natural' ? 'n' : 'h';
    await part(p, `handover-${v}`, async () => {
      const oid = await makeOrder(p); await contractSigned(p, oid);
      await go(p, `/orders/${oid}/documents/handover`, 4000); await toPreview(p, 'handover');
      if (v === 'h') holdPut();
      await p.getByRole('button', { name: 'Составить акт' }).click();
      await ready(p).waitFor({ timeout: 30000 });
      F.slowList = 12000; const reads = F.listReads;
      const from = seen.length; await ready(p).click();
      await p.waitForTimeout(3000); await shot(p, `ho-${v}-3s`);
      const t3 = await txt(p);
      const picked = await pickFile(p, 'handover');
      await p.waitForTimeout(11000); const t14 = await txt(p); await shot(p, `ho-${v}-14s`);
      release(); const d = await waitDoc(p, oid, 'handover', 'signed'); await p.waitForTimeout(16000);
      const l = since(from);
      chk(`r14-4 handover (${variant}), list slowed 12 s: after «Готово» never the compose form`, !has(l, 'compose'), `order ${oid} | list reads held ${F.listReads - reads} | ${story(l)}`);
      chk(`r14-4 handover (${variant}): the screen keeps «Ждёт отправки» while the list is read`, v === 'h' ? /Ждёт отправки/.test(t3) && /Ждёт отправки/.test(t14) : /Ждёт отправки|Напечатан|Оформлен/.test(t3), `at 3 s «${t3.slice(0, 120)}» | at 14 s «${t14.slice(0, 120)}»`);
      const end = await txt(p);
      chk(`r14-3 handover (${variant}): photo given in the slow window is taken, act signed on server and «Оформлен»`, picked.given && !has(l, 'refused') && d.length === 1 && d[0].status === 'signed' && /Оформлен/.test(end), `input ${picked.given}, «Выбрать файл» ${picked.button} | server ${brief(d)} | ${end.slice(0, 140)}`);
    });
  }
  for (const variant of ['upload held', 'natural']) {
    const v = variant === 'natural' ? 'n' : 'h';
    await part(p, `contract-${v}`, async () => {
      const oid = await makeOrder(p); await go(p, '/orders/' + oid, 2500);
      const pr = await fillContract(p, oid);
      if (v === 'h') holdPut();
      F.slowList = 12000; const from = seen.length; const reads = F.listReads;
      await pressPrint(p, pr);
      await go(p, `/orders/${oid}/documents/contract`, 2500);
      const t3 = await txt(p); await shot(p, `ct-${v}-3s`);
      await p.waitForTimeout(12000); const t15 = await txt(p); await shot(p, `ct-${v}-15s`);
      release(); const d = await waitDoc(p, oid, 'contract', 'printed'); await p.waitForTimeout(16000);
      const l = since(from);
      const idx = l.findIndex((s) => s.path === `/orders/${oid}/documents/contract`);
      const after = idx >= 0 ? l.slice(idx) : [];
      chk(`r14-4 contract (${variant}), list slowed 12 s: the contract screen never jumps to compose, never «составить нельзя»`, idx >= 0 && !after.some((s) => s.path.endsWith('/contract/compose')) && !has(l, 'cant'), `order ${oid} | list reads held ${F.listReads - reads} | ${story(after)}`);
      const end = await txt(p);
      chk(`r14-4 contract (${variant}): waits, then shows the printed paper with its photo step`, /Ждёт отправки|Загружаем|Напечатан|Сфотографир/.test(t3) && (v === 'n' || /Ждёт отправки/.test(t15)) && d.some((x) => x.status === 'printed') && /Сфотографир|Напечатан/.test(end), `3 s «${t3.slice(0, 100)}» | 15 s «${t15.slice(0, 100)}» | server ${brief(d)} | end «${end.slice(0, 100)}»`);
    });
  }
}

// ---- addendum and refusal: the upload held, the list slowed, the screen entered again while the paper waits ----
async function stays(p: Page, kind: 'addendum' | 'refusal') {
  await part(p, `${kind}-h`, async () => {
    const oid = await makeOrder(p); await contractSigned(p, oid);
    const route = `/orders/${oid}/documents/${kind}`;
    if (kind === 'refusal') { await cancelOrder(p, oid); await go(p, route, 5000); await fillRefusal(p); }
    else {
      await go(p, route, 5000);
      await p.getByRole('radio', { name: 'Аванс суммой' }).first().check();
      const am = p.getByRole('textbox', { name: 'Сумма аванса' }).first(); await am.fill('500'); await am.blur(); await p.waitForTimeout(1000);
      const where = p.getByRole('radiogroup', { name: 'Где клиент' }).getByRole('radio').first(); if (await where.isVisible().catch(() => false)) await where.check();
    }
    await toPreview(p, kind);
    holdPut();
    await p.getByRole('button', { name: kind === 'addendum' ? 'Составить соглашение' : 'Составить акт' }).click();
    await ready(p).waitFor({ timeout: 40000 });
    F.slowList = 12000; const reads = F.listReads; const from = seen.length;
    await ready(p).click(); await p.waitForTimeout(3000); const t3 = await txt(p);
    await p.waitForTimeout(11000); const t14 = await txt(p); await shot(p, `${kind}-h-14s`);
    await go(p, `/orders/${oid}`, 1500); await go(p, route, 3000); const a3 = await txt(p); await shot(p, `${kind}-h-again-3s`);
    await p.waitForTimeout(12000); const a15 = await txt(p); await shot(p, `${kind}-h-again-15s`);
    const server = await liveDocs(oid, kind);
    release(); const d = await waitDoc(p, oid, kind, 'printed'); await p.waitForTimeout(8000);
    const l = since(from);
    chk(`r14-4 ${kind} (upload held, list slowed 12 s), after «Готово», on re-entry and after landing: never the compose form`, !has(l, 'compose') && d.length === 1 && d[0].status === 'printed', `order ${oid} | list reads held ${F.listReads - reads} | server while held ${brief(server)}, then ${brief(d)} | 3 s «${t3.slice(0, 80)}» | 14 s «${t14.slice(0, 80)}» | again 3 s «${a3.slice(0, 80)}» | again 15 s «${a15.slice(0, 120)}» | ${story(l)}`);
  });
}

// ================= documents, every case whole =================
async function docsOrder(p: Page, i: number) {
  const n = `docs order ${i}`;
  const slow = i === 2;
  let oid = '';
  await part(p, `contract${i}`, async () => {
    oid = await makeOrder(p, { noWait: i === 2 }); const pr = await fillContract(p, oid);
    const body = await txt(p);
    chk(`${n} contract compose: screen filled, no error text`, !BAD.test(body), body.match(BAD)?.[0] ?? body.slice(0, 200));
    // the app gives a request 15 s (syncService FETCH_TIMEOUT_MS): the held time leaves the busy phone its own ten
    if (slow) { F.slowPut = 10000; F.slowPrint = 5000; } else F.failPrint = 2;
    const failedBefore = F.failedPrints;
    await pressPrint(p, pr); await shot(p, `${i}-ct-printed`);
    await go(p, `/orders/${oid}/documents/contract`, 2500);
    const w = await txt(p); await shot(p, `${i}-ct-wait`);
    const server0 = await liveDocs(oid, 'contract');
    chk(`${n} contract print ${slow ? 'on a slow network' : 'failing with 500'}: screen says «Ждёт отправки», no compose, no error`, /Ждёт отправки/.test(w) && !server0.some((x) => x.status === 'printed') && !BAD.test(w), `server ${brief(server0)} | ${w.slice(0, 220)}`);
    await go(p, '/settings/sync', 2500); const sy = await txt(p); await shot(p, `${i}-ct-sync`);
    chk(`${n} contract print: the sync screen shows the paper waiting, nothing lost`, /Документ|Договор|ждёт|Ожида|очеред/i.test(sy) && !/Что-то пошло не так/.test(sy), sy.slice(0, 300));
    const d = await waitDoc(p, oid, 'contract', 'printed');
    await go(p, `/orders/${oid}/documents/contract`, 4000);
    // the server has the paper before the phone has its answer (the network is held slow): the photo step comes with the answer
    let t = await txt(p); for (let k = 0; k < 15 && !/Сфотографир/.test(t); k++) { await p.waitForTimeout(2000); t = await txt(p); }
    chk(`${n} contract print ${slow ? 'slow' : 'retry after 500'}: goes through by itself, one printed contract, photo step`, d.length === 1 && d[0].status === 'printed' && /Напечатан/.test(t) && /Сфотографир/.test(t) && (slow || F.failedPrints - failedBefore === 2), `500s served ${F.failedPrints - failedBefore} | server ${brief(d)} | ${t.slice(0, 180)}`);
    healAll();
    const picked = await pickFile(p, 'contract', 10000);
    const s = await waitDoc(p, oid, 'contract', 'signed'); await p.waitForTimeout(2500);
    await go(p, `/orders/${oid}`, 1500); await go(p, `/orders/${oid}/documents/contract`, 4000); const t2 = await txt(p); await shot(p, `${i}-ct-signed`);
    chk(`${n} contract sign: photo taken, «Подписан», server signed`, picked.button && picked.given && s.length === 1 && s[0].status === 'signed' && /Подписан/.test(t2) && !BAD.test(t2), `button ${picked.button} | server ${brief(s)} | ${t2.slice(0, 240)}`);
  });
  if (!oid) return;
  await part(p, `addendum${i}`, async () => {
    const route = `/orders/${oid}/documents/addendum`;
    await go(p, route, 5000); await shot(p, `${i}-ad-open`);
    await p.getByRole('radio', { name: 'Аванс суммой' }).first().check();
    const am = p.getByRole('textbox', { name: 'Сумма аванса' }).first(); await am.fill('500'); await am.blur(); await p.waitForTimeout(1000);
    const where = p.getByRole('radiogroup', { name: 'Где клиент' }).getByRole('radio').first(); if (await where.isVisible().catch(() => false)) await where.check();
    await toPreview(p, 'addendum');
    chk(`${n} addendum compose: preview «Проверьте соглашение» with the advance 500`, /Проверьте соглашение/.test(await txt(p)) && /500/.test(await p.getByTestId('addendum-preview').innerText()), (await txt(p)).slice(0, 180));
    if (slow) { F.slowPut = 10000; F.slowList = 12000; } else F.failPrint = 1;
    const from = seen.length;
    await p.getByRole('button', { name: 'Составить соглашение' }).click();
    await ready(p).click({ timeout: 40000 }); await p.waitForTimeout(3000);
    const w = await txt(p); await shot(p, `${i}-ad-step`);
    chk(`${n} addendum paper step: waits or printed, never the compose form${slow ? ' (list slowed 12 s)' : ' (print 500 once)'}`, /Ждёт отправки|Напечатан/.test(w) && !has(since(from), 'compose') && !BAD.test(w), `${story(since(from))} | ${w.slice(0, 180)}`);
    const picked = await pickFile(p, 'addendum', 30000);
    const s = await waitDoc(p, oid, 'addendum', 'signed'); healAll(); await p.waitForTimeout(3000);
    await go(p, `/orders/${oid}`, 1500); await go(p, route, 5000); const t = await txt(p); await shot(p, `${i}-ad-signed`);
    // a signed addendum is listed as a row (number, date, «Открыть PDF») without a status word
    const listed = s.length === 1 && await p.getByTestId(`addendum-signed-${s[0].id}`).isVisible().catch(() => false);
    chk(`${n} addendum sign: photo taken, server signed, screen lists it among the signed`, picked.button && picked.given && s.length === 1 && s[0].status === 'signed' && listed && !has(since(from), 'refused'), `button ${picked.button} | server ${brief(s)} | signed row ${listed} | ${t.slice(0, 240)}`);
  });
  await part(p, `inspection${i}`, async () => {
    const act = await toActButton(p, oid);
    chk(`${n} inspection act compose: «Сформировать акт» on the checklist, no error text`, !BAD.test(await txt(p)), (await txt(p)).slice(0, 180));
    if (slow) { F.slowPut = 10000; F.slowPrint = 5000; } else F.failPrint = 2;
    const from = seen.length;
    await pressAct(p, act);
    // a busy phone composes the act for longer than the walk looks, and the app moves on only once the share sheet is closed: a sheet that
    // came after pressAct is closed here, the screen after the inspection is what is judged
    let t0 = await txt(p); for (let k = 0; k < 10 && !/ждёт отправки|Документы готовы|на другом устройстве/.test(t0); k++) { await leaveSystem(p, 2); t0 = await txt(p); }
    await shot(p, `${i}-insp-done0`);
    const s0 = await liveDocs(oid, 'annex'); const landed = s0.some((x) => x.status === 'printed'); // landed before the look: no waiting state left to judge
    chk(`${n} inspection completion while the act is ${slow ? 'slow' : 'failing with 500'}: own act on its way, no «Документы готовы!», no «другое устройство»`, /на другом устройстве/.test(t0) ? false : landed ? 'CNC' : /Акт осмотра ждёт отправки/.test(t0) && !/Документы готовы/.test(t0), `server ${brief(s0)} | ${t0.slice(0, 240)}`);
    await go(p, `/orders/${oid}/documents`, 2500); const dr = await txt(p); await shot(p, `${i}-drawer-pending`);
    const stillPending = !(await liveDocs(oid, 'annex')).some((x) => x.status === 'printed');
    chk(`${n} files drawer while the act waits: row «Акт осмотра ждёт отправки», never «другое устройство»`, /на другом устройстве/.test(dr) ? false : stillPending ? /Акт осмотра ждёт отправки/.test(dr) : 'CNC', `still pending ${stillPending} | ${dr.slice(0, 320)}`);
    const d = await waitDoc(p, oid, 'annex', 'printed');
    await go(p, `/orders/${oid}/inspection/complete`, 9000); const t1 = await txt(p); await shot(p, `${i}-insp-done1`);
    chk(`${n} annex print ${slow ? 'slow' : 'retry after 500'}: act printed by itself, completion says «Документы готовы!»`, d.length === 1 && d[0].status === 'printed' && /Документы готовы/.test(t1) && !has(since(from), 'other'), `server ${brief(d)} | ${t1.slice(0, 220)}`);
    healAll();
    await go(p, `/orders/${oid}/documents/annex`, 4000);
    const picked = await pickFile(p, 'annex', 30000);
    const s = await waitDoc(p, oid, 'annex', 'signed'); await p.waitForTimeout(3000);
    await go(p, `/orders/${oid}`, 1500); await go(p, `/orders/${oid}/documents/annex`, 4500); const t2 = await txt(p); await shot(p, `${i}-annex-signed`);
    chk(`${n} annex sign: photo taken, «Подписан», server signed`, picked.button && picked.given && s.length === 1 && s[0].status === 'signed' && /Подписан/.test(t2) && !BAD.test(t2), `button ${picked.button} | server ${brief(s)} | ${t2.slice(0, 220)}`);
  });
  await part(p, `handover${i}`, async () => {
    const route = `/orders/${oid}/documents/handover`;
    await go(p, route, 5000); await toPreview(p, 'handover');
    if (slow) { F.slowPut = 10000; F.slowList = 12000; } else F.failPrint = 2;
    const from = seen.length;
    await p.getByRole('button', { name: 'Составить акт' }).click();
    await ready(p).click({ timeout: 40000 }); await p.waitForTimeout(3000);
    const w = await txt(p); await shot(p, `${i}-ho-wait`);
    chk(`${n} handover paper step ${slow ? '(slow network, list 12 s)' : '(print 500 twice)'}: «Ждёт отправки», never the compose form`, /Ждёт отправки/.test(w) && !has(since(from), 'compose') && !BAD.test(w), `${story(since(from))} | ${w.slice(0, 180)}`);
    const d = await waitDoc(p, oid, 'handover', 'printed'); healAll();
    await go(p, `/orders/${oid}`, 1500); await go(p, route, 4500); const t = await txt(p);
    chk(`${n} handover print ${slow ? 'slow' : 'retry after 500'}: printed by itself, one act`, d.length === 1 && d[0].status === 'printed' && /Напечатан/.test(t), `server ${brief(d)} | ${t.slice(0, 180)}`);
    const picked = await pickFile(p, 'handover', 15000);
    const s = await waitDoc(p, oid, 'handover', 'signed'); await p.waitForTimeout(3000);
    await go(p, `/orders/${oid}`, 1500); await go(p, route, 4500); const t2 = await txt(p); await shot(p, `${i}-ho-signed`);
    chk(`${n} handover sign: photo taken, «Оформлен», server signed`, picked.button && picked.given && s.length === 1 && s[0].status === 'signed' && /Оформлен/.test(t2) && !BAD.test(t2), `button ${picked.button} | server ${brief(s)} | ${t2.slice(0, 220)}`);
  });
  await part(p, `drawer${i}`, async () => {
    await go(p, `/orders/${oid}/documents`, 6000); const t = await txt(p); await shot(p, `${i}-drawer`);
    const d = (await allDocs(oid)).filter((x) => x.status !== 'void');
    const names: Record<string, RegExp> = { contract: /Договор/, addendum: /соглашение/i, annex: /Акт осмотра/, handover: /Акт выдачи/ };
    const missing = Object.entries(names).filter(([, r]) => !r.test(t)).map(([k]) => k);
    chk(`${n} files drawer: rows of contract, addendum, inspection act, handover act; no pending or error line`, !missing.length && d.length === 4 && d.every((x) => x.status === 'signed') && !/ждёт отправки|на другом устройстве/i.test(t) && !BAD.test(t), `server ${brief(d)} | missing ${missing} | ${t.slice(0, 380)}`);
  });
}
async function docsRefusal(p: Page, i: number) {
  const n = `docs order ${i} (refusal)`;
  const slow = i % 2 === 0;
  await part(p, `refusal${i}`, async () => {
    const oid = await makeOrder(p); await contractSigned(p, oid);
    await cancelOrder(p, oid); const route = `/orders/${oid}/documents/refusal`;
    await go(p, route, 5000); await fillRefusal(p); await toPreview(p, 'refusal');
    chk(`${n} compose: preview of the refusal act`, !BAD.test(await txt(p)), (await txt(p)).slice(0, 180));
    if (slow) { F.slowPut = 10000; F.slowList = 12000; } else F.failPrint = 2;
    const from = seen.length;
    await p.getByRole('button', { name: 'Составить акт' }).click();
    await ready(p).click({ timeout: 40000 }); await p.waitForTimeout(3000);
    const w = await txt(p); await shot(p, `${i}-rf-wait`);
    chk(`${n} paper step ${slow ? '(slow network, list 12 s)' : '(print 500 twice)'}: «Ждёт отправки», never the compose form`, /Ждёт отправки/.test(w) && !has(since(from), 'compose') && !BAD.test(w), `${story(since(from))} | ${w.slice(0, 180)}`);
    const d = await waitDoc(p, oid, 'refusal', 'printed'); healAll();
    await go(p, `/orders/${oid}`, 1500); await go(p, route, 4500);
    chk(`${n} print ${slow ? 'slow' : 'retry after 500'}: printed by itself`, d.length === 1 && d[0].status === 'printed', `server ${brief(d)} | ${(await txt(p)).slice(0, 180)}`);
    const picked = await pickFile(p, 'refusal', 15000);
    const s = await waitDoc(p, oid, 'refusal', 'signed'); await p.waitForTimeout(3000);
    await go(p, `/orders/${oid}`, 1500); await go(p, route, 4500); const t = await txt(p); await shot(p, `${i}-rf-signed`);
    chk(`${n} sign: photo taken, server signed, screen says so`, picked.button && picked.given && s.length === 1 && s[0].status === 'signed' && /Оформлен|Подписан|Фото подписи: [1-9]/.test(t) && !BAD.test(t), `button ${picked.button} | server ${brief(s)} | ${t.slice(0, 240)}`);
    await go(p, `/orders/${oid}/documents`, 5000); const dr = await txt(p); await shot(p, `${i}-rf-drawer`);
    chk(`${n} files drawer: the refusal act row, no pending line`, /об отказе/i.test(dr) && !/ждёт отправки|на другом устройстве/i.test(dr), dr.slice(0, 280));
  });
}

test('b7 docs ' + WHAT, { tag: ['@screens-orders', '@app-order-documents'] }, async () => {
  setRun(WHAT + (process.env.P14_TAG ? '-' + process.env.P14_TAG : ''));
  const { p } = await openApp();
  // r144 = handover and contract never fall back to compose (r14-6 itself is passAct.ts)
  if (WHAT === 'r144') { await r144(p); await stays(p, 'addendum'); await stays(p, 'refusal'); }
  // every documents case whole on ONE order: order 2 = the client does not wait, slow network, list slowed 12 s; the refusal act needs a cancelled order of its own
  if (WHAT === 'docs') { await docsOrder(p, 2); await docsRefusal(p, 4); }
  out.endedAt = new Date().toISOString(); save();
});
