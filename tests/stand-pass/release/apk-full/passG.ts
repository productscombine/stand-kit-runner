// pass-1-4-b7-full-apk (G): #4995. P14_G = r148 | titles. r148: the inspection act that cannot go (print 500, offline,
// print refused 400, create refused 400), before and after an app restart, list slowed / failing / read, on the finish
// screen, the files drawer and the order card (expected: r14-8-states.md). titles: every row of r14-9-states.md at
// 360 px (wm density 480) and 412 px (density reset). P14_PARTS picks parts. Outputs: b7g-<what>.json in STAND_PASS_OUT.
import { test } from '../shard';
import { type Page } from '@playwright/test';
import fs from 'node:fs';
import { openApp, setRun, out, save, chk, note, txt, go, shot, part, F, healAll, seen, since, story, makeOrder, contractSigned, waitDoc, allDocs, brief, toActButton, newClientForm, DIR } from './gKit';
import { adb, dismissNotices } from './android';
import { freshCred } from './common';

const WHAT = process.env.P14_G || 'r148';
const PKG = 'pw.izzi.crm.staging';
const OWN = /Акт осмотра ждёт отправки/;
const WAITS = /ждёт отправки/i;
const READY = /Документы готовы!/;
const OLD = /Акт осмотра \((с|без) подпис(ью|и)\)/;
const FAILED = /Акт не отправлен\. Повторите отправку в настройках синхронизации\./;
const OTHER = /на другом устройстве/;
const NOTYET = /Акт осмотра ещё не составлен/;
const LOADING = /Загружаем/;
// b7: r14-8-states.md row «NO command: inspection finished offline from the start», ruled 21.12
const LATER = /Акт составится, когда появится связь/;
const annexes = async (oid: string) => (await allDocs(oid)).filter((d: any) => d.type === 'annex');
const air = (on: boolean) => adb('shell', 'cmd', 'connectivity', 'airplane-mode', on ? 'enable' : 'disable');
const net = () => { air(false); adb('shell', 'svc', 'wifi', 'enable'); adb('shell', 'svc', 'data', 'enable'); };

let app: Awaited<ReturnType<typeof openApp>>;
let p: Page;
const connect = async (who?: any) => { app = await openApp({ who }); p = app.p; };
/** the app killed and opened; offline = airplane mode on before the start, so the faults are armed before the queue runs */
async function restart(offline: boolean) {
  await app.browser.close().catch(() => {});
  if (offline) air(true);
  adb('shell', 'am', 'force-stop', PKG); await new Promise((r) => setTimeout(r, 2000));
  adb('shell', 'am', 'start', '-n', `${PKG}/pw.izzi.crm.MainActivity`); await new Promise((r) => setTimeout(r, 10_000));
  await connect();
}

type Kind = 'waiting' | 'failed' | 'nocreate' | 'offline-none';
type Mode = 'slow' | 'fail' | 'read' | 'offline';
const SCREENS = [['finish screen', (o: string) => `/orders/${o}/inspection/complete`], ['files drawer', (o: string) => `/orders/${o}/documents`], ['order card', (o: string) => `/orders/${o}`]] as const;

/** one state on the three screens: an early look (the list still loading when slowed) and a late one */
async function look(oid: string, kind: Kind, mode: Mode, n: string, pendingMark = false) {
  for (const [screen, url] of SCREENS) {
    if (process.env.P14_SCREENS && !process.env.P14_SCREENS.split(',').includes(screen)) continue;
    F.slowList = 0; F.failList = false;
    await go(p, '/orders', 1200);
    F.slowList = mode === 'slow' ? 12000 : 0; F.failList = mode === 'fail';
    const from = seen.length;
    await go(p, url(oid), 2000); const early = await txt(p);
    const key = `${n}-${mode}-${screen.split(' ')[0]}`;
    await shot(p, `${key}-early`);
    await p.waitForTimeout(mode === 'slow' ? 23_000 : mode === 'read' ? 4000 : 9000);
    const late = await txt(p); await shot(p, `${key}-late`);
    const buttons = (await p.getByRole('button').allInnerTexts().catch(() => [])).join(' | ');
    const flashes = since(from).filter((s) => s.flags.some((f) => f === 'ready' || f === 'oldact' || f === 'other'));
    // finished offline, network back, the list still unread: the mark has queued nothing yet (the «NO command» row)
    const unqueued = pendingMark && screen === 'finish screen' && mode === 'slow' && LATER.test(early) && !READY.test(early) && !WAITS.test(early);
    if (unqueued) note(`${n}, list ${mode}: no command yet while the list loads, the offline text and the old act stay`);
    const all = unqueued ? late : early + ' ' + late;
    const why: string[] = [];
    // offline with no command: a seat with the documents right keeps the old device act (decided 08.11)
    const oldOk = kind === 'offline-none';
    // the card with a refused create and the list read has no row in the table: noted, not judged
    // (a slowed list is a read list by the late look: the card is judged on its early look alone, while the list loads)
    const cardFree = kind === 'nocreate' && screen === 'order card' && (mode === 'read' || mode === 'slow');
    if (READY.test(all)) why.push('«Документы готовы!»');
    if (OLD.test(all) && !oldOk) why.push('old act');
    if (OTHER.test(all)) why.push('«на другом устройстве»');
    const bad = flashes.filter((s) => s.flags.some((f) => f === 'ready' || f === 'other' || (f === 'oldact' && !oldOk && !unqueued)));
    if (bad.length) why.push('flash: ' + story(bad));
    if (screen === 'order card' && /Отправить акт клиенту/.test(all)) { if (oldOk || (cardFree && !(mode === 'slow' && /Отправить акт клиенту/.test(early)))) note(`${n}, list ${mode}: the order card offers «Отправить акт клиенту» once the list is read (no expected state)`); else why.push('«Отправить акт клиенту»'); }
    if (cardFree && mode === 'slow' && !FAILED.test(early)) why.push('no «Акт не отправлен» line while the list loads');
    // the drawer and the card may show their own loading state while the list loads
    const loadingOk = screen !== 'finish screen' && LOADING.test(early);
    const lines = loadingOk || unqueued ? [late] : [early, late];
    const composeExpected = kind === 'nocreate' && (mode === 'read' || mode === 'slow');
    if (kind === 'offline-none') {
      if (WAITS.test(all.replace(/Фото[^.]*ждёт отправки/g, ''))) why.push('«ждёт отправки»');
      if (screen === 'finish screen' && !(LATER.test(late) && /Осмотр сохранён/.test(late))) why.push('no «Осмотр сохранён. Акт составится, когда появится связь.»');
    } else if (kind === 'waiting') {
      // the order card's send block words the same state «Акт ждёт отправки на сервер.» (AnnexSendCard)
      const says = (t: string) => OWN.test(t) || (screen === 'order card' && /Акт ждёт отправки на сервер/.test(t));
      if (!lines.every(says)) why.push('no «Акт осмотра ждёт отправки»');
      if (/Составить акт/.test(all + buttons)) why.push('«Составить акт» offered');
    } else if (kind === 'failed') {
      if (!lines.every((t) => FAILED.test(t))) why.push('no «Акт не отправлен» line');
      if (WAITS.test(all.replace(/Фото[^.]*ждёт отправки/g, ''))) why.push('«ждёт отправки»');
      if (/Составить акт/.test(all + buttons)) why.push('«Составить акт» offered');
    } else if (composeExpected) {
      if (screen === 'finish screen' && !(NOTYET.test(late) && /Составить акт/.test(late))) why.push('no «Акт осмотра ещё не составлен» with «Составить акт»');
      // r14-10: while the list is still loading, the failed line
      if (screen === 'finish screen' && mode === 'slow' && !FAILED.test(early)) why.push('no «Акт не отправлен» line while the list loads');
    } else if (!lines.every((t) => FAILED.test(t))) why.push('no «Акт не отправлен» line while the list is unread');
    const near = [...late.matchAll(/Акт |Договор|отправ|Документ/g)].map((m) => late.slice(Math.max(0, m.index! - 40), m.index! + 90));
    (out.texts ??= {})[key] = { early, late };
    if (screen === 'order card') console.log('CARD', key, JSON.stringify(near.slice(0, 7)));
    chk(`r14-8 ${n}, list ${mode}, ${screen}`, !why.length, `order ${oid} | ${why.join('; ')} | early «${early.slice(0, 260)}» | late «${late.slice(0, 300)}»`);
  }
  F.slowList = 0; F.failList = false;
}

async function start(label: string) {
  const oid = await makeOrder(p); await contractSigned(p, oid);
  const act = await toActButton(p, oid);
  note(`${label}: order ${oid}`);
  return { oid, act };
}
async function press(act: ReturnType<Page['getByRole']>) {
  await act.click({ timeout: 20000 });
  const noPhoto = p.getByRole('button', { name: /Завершить без фото|Всё равно завершить/ }).first();
  const t = Date.now();
  while (Date.now() - t < 60_000 && !new URL(p.url()).pathname.endsWith('/inspection/complete')) {
    if (await noPhoto.isVisible().catch(() => false)) await noPhoto.click().catch(() => {});
    await p.waitForTimeout(300);
  }
  await p.waitForTimeout(8000);
}
/** the end of each scenario: exactly one act on the server (none void beside it) */
async function oneAct(oid: string, n: string) {
  // after a row of failed prints the app itself rests up to 7.5 minutes before the next try (RETRY_DELAYS, last step 300 s + 50 %)
  const d = await waitDoc(p, oid, 'annex', 'printed', 540); await p.waitForTimeout(15000);
  const a = await annexes(oid);
  await go(p, `/orders/${oid}/inspection/complete`, 6000); const end = await txt(p); await shot(p, `${n}-end`);
  chk(`r14-8 ${n}: network back, exactly one act on the server, «Документы готовы!»`, a.length === 1 && a[0].status === 'printed' && READY.test(end) && !WAITS.test(end) && !FAILED.test(end), `order ${oid} | live ${brief(d)} | all annex ${brief(a)} | «${end.slice(0, 250)}»`);
}
async function retrySync() {
  await go(p, '/settings/sync', 3000);
  const again = p.getByRole('button', { name: /Повторить/ }).first();
  const offered = await again.isVisible().catch(() => false);
  if (offered) await again.click();
  note('sync settings «Повторить» offered ' + offered + ' | ' + (await txt(p)).slice(0, 200));
}

async function r148() {
  await part(p, 'wait500', async () => {
    const n = 'print cannot go (500)';
    const { oid, act } = await start(n); F.failPrint = 100000; await press(act);
    note(`${n}: server ${brief(await annexes(oid))}, prints answered 500: ${F.failedPrints}`);
    for (const m of ['slow', 'fail', 'read'] as Mode[]) await look(oid, 'waiting', m, `${n}, same run`);
    await restart(true); F.failPrint = 100000; net(); await p.waitForTimeout(5000);
    for (const m of ['slow', 'fail', 'read'] as Mode[]) await look(oid, 'waiting', m, `${n}, restarted`);
    chk(`r14-8 ${n}: while it cannot go the server holds one unprinted act`, (await annexes(oid)).length === 1 && (await annexes(oid))[0].status === 'draft', brief(await annexes(oid)));
    F.failPrint = 0; await oneAct(oid, n);
  });
  await part(p, 'offline', async () => {
    const n = 'finished offline';
    const { oid, act } = await start(n);
    air(true); await p.waitForTimeout(4000); await press(act);
    await look(oid, 'offline-none', 'offline', `${n}, same run`);
    await restart(true);
    await look(oid, 'offline-none', 'offline', `${n}, restarted offline`);
    chk(`r14-8 ${n}: nothing on the server while offline`, (await annexes(oid)).length === 0, brief(await annexes(oid)));
    F.failPrint = 100000; F.slowList = 12000; net();
    // the act is made only after the phone sees the network again: the states below begin when the server has it, unprinted
    for (let k = 0; k < 45 && !(await annexes(oid)).length; k++) await p.waitForTimeout(2000);
    await p.waitForTimeout(8000);
    for (const m of ['slow', 'fail'] as Mode[]) await look(oid, 'waiting', m, `${n}, network back, print 500`, true);
    F.failPrint = 0; await oneAct(oid, n);
  });
  // the drawer's «Составить акт» pressed while offline: still one act after the network is back
  await part(p, 'offbtn', async () => {
    const n = 'finished offline, «Составить акт» pressed offline';
    const { oid, act } = await start(n);
    air(true); await p.waitForTimeout(4000); await press(act);
    await go(p, `/orders/${oid}/documents`, 5000);
    const b = p.getByRole('button', { name: 'Составить акт' }).first();
    const offered = await b.isVisible().catch(() => false);
    if (offered) await b.click();
    await p.waitForTimeout(8000);
    const after = await txt(p); await shot(p, 'offbtn-pressed');
    note(`${n}: offered ${offered} | after the press «${after.slice(0, 400)}» | server ${brief(await annexes(oid))}`);
    net(); await oneAct(oid, n);
  });
  for (const [key, kind, n] of [['refprint', 'failed', 'print refused (400)'], ['refcreate', 'nocreate', 'create refused (400)']] as const) {
    await part(p, key, async () => {
      const arm = () => { if (key === 'refprint') F.refusePrint = true; else F.refuseCreate = true; };
      const { oid, act } = await start(n); arm(); await press(act);
      note(`${n}: server ${brief(await annexes(oid))}, refused prints ${F.failedPrints}, refused creates ${F.refusedCreates}`);
      for (const m of ['slow', 'fail', 'read'] as Mode[]) await look(oid, kind, m, `${n}, same run`);
      await restart(true); arm(); net(); await p.waitForTimeout(5000);
      for (const m of ['slow', 'fail', 'read'] as Mode[]) await look(oid, kind, m, `${n}, restarted`);
      F.refusePrint = false; F.refuseCreate = false;
      if (key === 'refprint') await retrySync();
      else {
        await go(p, `/orders/${oid}/inspection/complete`, 6000);
        const b = p.getByRole('button', { name: 'Составить акт' }).first();
        const offered = await b.isVisible().catch(() => false);
        if (offered) await b.click(); else await retrySync();
        await p.waitForTimeout(8000); note(`${n}: «Составить акт» offered ${offered} | ${(await txt(p)).slice(0, 250)}`);
        const print = p.getByRole('button', { name: /^(Печать|Составить акт|Посмотреть акт|Готово)$/ }).first();
        if ((await annexes(oid)).length === 0 && await print.isVisible().catch(() => false)) await print.click();
      }
      await oneAct(oid, n);
    });
  }
}

// ---------------- r14-9 titles ----------------
const stFile = `${DIR}/b7g-titles-state.json`;
const sfx = () => String(Date.now()).slice(-6);
async function addClient(last: string) {
  const s = sfx();
  await newClientForm(p);
  await p.getByPlaceholder('+7 (900) 123-45-67').fill('+7900' + s.padStart(7, '7'));
  await p.getByPlaceholder('Иванов', { exact: true }).fill(last);
  await p.getByPlaceholder('Иван', { exact: true }).fill('Александра-Виктория');
  await p.getByRole('button', { name: /Далее/ }).click(); await p.getByPlaceholder('2020').waitFor({ timeout: 15000 });
  await p.getByPlaceholder(/^[A-Za-zА-Яа-я]123[A-Za-zА-Яа-я]{2}77$/).fill('К' + s.slice(3, 6) + 'КК77'); await p.getByPlaceholder('2020').fill('2020'); await p.getByPlaceholder('Toyota').fill('Toyota'); await p.getByPlaceholder('Camry').fill('Camry');
  await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Шаг 3 из 4').waitFor({ timeout: 20000 });
  await p.getByRole('button', { name: /Далее/ }).click();
  await p.getByRole('button', { name: 'Сохранить', exact: true }).click(); await p.getByText('Клиент сохранён').waitFor({ timeout: 20000 });
  await p.getByRole('button', { name: 'Готово', exact: true }).click().catch(() => {});
  await go(p, '/clients', 1500); await p.getByPlaceholder('Имя, телефон, госномер').fill(last); await p.waitForTimeout(1500);
  await p.getByText(last).first().click(); await p.waitForURL(/\/clients\/[^/?]+$/, { timeout: 20000 });
  return new URL(p.url()).pathname.split('/').pop()!;
}
/** where the title's glyphs are: cut (ellipsis or clamp), outside the screen, under a button */
async function titleAt(text: string, first = '') {
  return p.evaluate(([want, firstWord]) => {
    const els = [...document.querySelectorAll<HTMLElement>('body *')].filter((e) => {
      if (!e.offsetParent && getComputedStyle(e).position !== 'fixed') return false;
      const own = (e.textContent || '').replace(/\s+/g, ' ').trim();
      return own.includes(want) && ![...e.children].some((c) => (c.textContent || '').includes(want));
    });
    // the screen's title is the biggest text that holds the words
    const el = els.sort((a, b) => parseFloat(getComputedStyle(b).fontSize) - parseFloat(getComputedStyle(a).fontSize))[0];
    if (!el) return null;
    const cs = getComputedStyle(el);
    const range = document.createRange(); range.selectNodeContents(el);
    const box = el.getBoundingClientRect();
    const clipped = cs.overflow !== 'visible' || cs.textOverflow === 'ellipsis' || cs.webkitLineClamp !== 'none';
    const rects = [...range.getClientRects()].filter((r) => r.width > 1).filter((r) => !clipped || (r.right <= box.right + 1 && r.bottom <= box.bottom + 1 && r.top >= box.top - 1));
    let firstWhole: boolean | null = null;
    if (firstWord) { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n: Node | null; while ((n = w.nextNode())) { const i = (n.textContent || '').indexOf(firstWord); if (i >= 0) { const r2 = document.createRange(); r2.setStart(n, i); r2.setEnd(n, i + firstWord.length); const q = r2.getBoundingClientRect(); firstWhole = q.right <= box.right + 1 && q.right <= innerWidth && q.width > 1; break; } } }
    const cut = el.scrollWidth > el.clientWidth + 1 && cs.overflow !== 'visible' || (cs.overflow !== 'visible' && el.scrollHeight > el.clientHeight + 2);
    const outside = rects.some((r) => r.left < -1 || r.right > innerWidth + 1);
    const over = [...document.querySelectorAll<HTMLElement>('button, a')].filter((b) => !b.contains(el) && !el.contains(b)).filter((b) => {
      const q = b.getBoundingClientRect(); if (!q.width) return false;
      return rects.some((r) => Math.min(r.right, q.right) - Math.max(r.left, q.left) > 2 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 2);
    }).map((b) => (b.getAttribute('aria-label') || b.textContent || '').trim().slice(0, 30));
    const lines = new Set(rects.map((r) => Math.round(r.top / 4))).size;
    return { firstWhole, inner: innerWidth, cut, outside, over, lines, ellipsis: cs.textOverflow, clamp: cs.webkitLineClamp, w: [el.scrollWidth, el.clientWidth], box: [Math.round(box.left), Math.round(box.right)], text: (el.textContent || '').trim().slice(0, 140) };
  }, [text, first] as [string, string]);
}
async function judge(row: string, url: string | null, title: string, width: string, mayCut = false, first = '') {
  if (url) await go(p, url, 3500);
  const t = await titleAt(title, first);
  await shot(p, `title-${row.split(' ')[0]}-${width}`);
  const ok = !!t && !t.outside && !t.over.length && (mayCut ? true : !t.cut) && (!first || t.firstWhole === true);
  chk(`r14-9 row ${row}, ${width} px`, ok, t ? JSON.stringify(t) : 'no title «' + title + '» | ' + (await txt(p)).slice(0, 250));
}

async function titles() {
  const long = 'Преображенская-Златоустовская';
  const cyr = (x: string) => x.replace(/\d/g, (d) => 'АБВГДЕЖЗИК'[Number(d)]);
  const st: any = fs.existsSync(stFile) ? JSON.parse(fs.readFileSync(stFile, 'utf8')) : {};
  if (!st.ids) {
    await part(p, 'data', async () => {
      const s = sfx();
      const names = { card: `${long}-А${cyr(s)}`, black: `${long}-Б${cyr(s)}`, gone: `${long}-В${cyr(s)}` };
      const card = await addClient(names.card);
      const black = await addClient(names.black);
      await go(p, `/clients/${black}?edit=1`, 3000);
      await p.getByRole('button', { name: 'В чёрный список' }).click(); await p.waitForTimeout(1200);
      // a client with no planned visit goes in without the dialog
      const sure = p.getByRole('button', { name: /^(Отменить и внести|Внести)$/ }).first(); if (await sure.isVisible().catch(() => false)) await sure.click(); await p.waitForTimeout(1500);
      await p.getByRole('button', { name: /Сохранить и закрыть/ }).click(); await p.waitForTimeout(4000);
      const gone = await addClient(names.gone);
      await p.locator('button:has(svg.lucide-ellipsis-vertical), button:has(svg.lucide-more-vertical), button[aria-haspopup="menu"]').first().click();
      await p.getByRole('menuitem', { name: 'Удалить клиента' }).click(); await p.getByRole('alertdialog').getByRole('button', { name: /Удалить/ }).last().click(); await p.waitForTimeout(3000);
      Object.assign(st, { ids: { card, black, gone }, names }); fs.writeFileSync(stFile, JSON.stringify(st));
    });
  }
  const widths = [['360', '480'], ['412', 'reset']] as const;
  if (!process.env.P14_EMPTY_ONLY) for (const [w, density] of widths) {
    await app.browser.close().catch(() => {});
    adb('shell', 'wm', 'density', density); await new Promise((r) => setTimeout(r, 4000));
    adb('shell', 'am', 'start', '-n', `${PKG}/pw.izzi.crm.MainActivity`); await new Promise((r) => setTimeout(r, 6000));
    await connect();
    await part(p, `rows-${w}`, async () => {
      const { ids, names } = st;
      await judge('1-2 deleted clients, rows: «Удалённые клиенты»', '/clients?deleted=1', 'Удалённые клиенты', w);
      chk(`r14-9 row 1-2, ${w} px: bell and back button in place`, await p.getByRole('button', { name: /Уведомления/ }).first().isVisible().catch(() => false) && await p.getByRole('button', { name: /Назад/ }).or(p.getByRole('link', { name: /Назад/ })).first().isVisible().catch(() => false), (await p.locator('button, a').evaluateAll((e) => e.map((x) => { const r = x.getBoundingClientRect(); return r.top < 130 && r.width ? (x.getAttribute('aria-label') || x.textContent || '?').trim() + '@' + Math.round(r.left) + '-' + Math.round(r.right) : ''; }).filter(Boolean))).join(' | '));
      await p.getByText(names.gone).first().click(); await p.waitForTimeout(3000);
      await judge('8 deleted client card, long name wraps', null, names.gone.slice(0, 20), w);
      await judge('4 blacklist, rows: «Чёрный список»', '/clients?blacklist=1', 'Чёрный список', w);
      await judge('6 client card edit: «Профиль клиента»', `/clients/${ids.card}?edit=1`, 'Профиль клиента', w);
      await judge('7 new client: «Новый клиент»', '/clients/create', 'Новый клиент', w);
      await judge('9 client card, long name', `/clients/${ids.card}`, names.card.slice(0, 20), w, true);
      await judge('10 client history, long name: «История» whole', `/clients/${ids.card}/history`, 'История', w, true, 'История');
    });
  }
  const empty = freshCred(JSON.parse(fs.readFileSync(`${DIR}/fresh.json`, 'utf8')).titles);
  for (const [w, density] of widths) {
    await app.browser.close().catch(() => {});
    adb('shell', 'wm', 'density', density); await new Promise((r) => setTimeout(r, 4000));
    adb('shell', 'pm', 'clear', PKG); for (const pm of ['CAMERA', 'RECORD_AUDIO', 'POST_NOTIFICATIONS']) adb('shell', 'pm', 'grant', PKG, 'android.permission.' + pm);
    adb('shell', 'am', 'start', '-n', `${PKG}/pw.izzi.crm.MainActivity`); await new Promise((r) => setTimeout(r, 12_000));
    await connect(empty);
    await part(p, `empty-${w}`, async () => {
      await dismissNotices(p);
      await judge('3 deleted clients, empty: «Удалённые клиенты»', '/clients?deleted=1', 'Удалённые клиенты', w);
      await judge('5 blacklist, empty: «Чёрный список»', '/clients?blacklist=1', 'Чёрный список', w);
    });
  }
}

test('b7g ' + WHAT, { tag: ['@screens-orders', '@app-order-documents', '@screens-clients'] }, async () => {
  // the states of r148 took over 30 minutes on a machine of GitHub (26.12)
  test.setTimeout(3_500_000);
  setRun(WHAT + (process.env.P14_TAG ? '-' + process.env.P14_TAG : ''));
  net();
  await connect();
  try { if (WHAT === 'titles') await titles(); else await r148(); }
  finally { healAll(); net(); if (WHAT === 'titles') adb('shell', 'wm', 'density', 'reset'); out.endedAt = new Date().toISOString(); save(); }
});
