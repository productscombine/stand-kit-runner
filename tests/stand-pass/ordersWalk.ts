// The frame of the part 8 walks (test-speed-2411, nativelead 2970): the ten orders cases of the tester's prep
// (ops-pack/nativetester/part8-orders-cases.md, one spec each). A walk signs in as a pair account, opens its route, and
// records each check of the case with a verdict. Two outcomes stop it red, each named in the evidence file:
//   FAIL  the screen shows what the case says must not appear, or misses what it must show;
//   NEED  the stand lacks the state the case starts from (a precondition), so the walk proves nothing either way.
// A walk that only noted things and checked nothing is red too: a green must have checked something.
// The Expected of every case was OBSERVED on the app 26.11; the TZ section screens-orders is a draft, and the TZ is the
// truth, not the app (R27, nativelead 2971). So a FAIL is a finding to report, never a target to fix the app to; when
// screens-orders is approved, each Expected is checked against it again.
export const BASIS = 'Expected observed on the app 26.11 (part8-orders-cases.md); TZ screens-orders draft: a FAIL is a finding, not a fix target';
import { type Locator, type Page } from '@playwright/test';
import fs from 'node:fs';
import { evidence, standAccount, type StandAccount } from './standPass';
import { leaveField, NativeOnlyStop, signIn, webFrame } from './kit';
import { CARD_ORDER, LIST_NO_ACCESS, LIST_SEARCH } from './clientAnchors';
import { pickService } from './pickService';

export type Check = { name: string; verdict: 'PASS' | 'FAIL' | 'NEED' | 'NOTE'; note?: string; /** a FAIL: the path and the short text it saw */ saw?: string; at: string };

/** The account of a part 8 walk: the pair owner or the pair seat 2 (STAND_PASS_SECRETS names the pair folder). */
export const pairOwner = (): StandAccount => standAccount('ntowner2');
export const pairSeat2 = (): StandAccount => standAccount('seat2-cred');

export const bodyText = async (p: Page): Promise<string> => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
export const buttons = (p: Page): Promise<string[]> =>
  p.getByRole('button').evaluateAll((e) => e.map((x) => (x.getAttribute('aria-label') || x.textContent || '').trim().slice(0, 40)).filter(Boolean)).catch(() => []);
/**
 * The one-time intro an employee sees at the first sign-in on a device (EmployeeOnboarding.tsx: 4 slides, «Дальше», the X
 * «Пропустить»; the seen mark is localStorage only, so every fresh walk context gets it again). It covers the whole screen:
 * a seat 2 walk read the list under it (nativelead 2980, rewalk 2043: buttons «Пропустить | Дальше», the client of p77 a
 * not found). Pressed only when «Дальше» or «Понятно, к работе» stands with it, so another «Пропустить» is never hit.
 * Returns the text it covered, or null when there was none.
 */
export async function skipTour(p: Page): Promise<string | null> {
  const x = p.getByRole('button', { name: 'Пропустить', exact: true }).first();
  if (!(await x.isVisible().catch(() => false))) return null;
  const step = p.getByRole('button', { name: /^(Дальше|Понятно, к работе)$/ }).first();
  if (!(await step.isVisible().catch(() => false))) return null;
  const text = (await bodyText(p)).slice(0, 160);
  await x.click().catch(() => {}); await p.waitForTimeout(700);
  return text;
}
/** The notices of a fresh sign-in, and the employee intro (skipTour): every move of go() and the sign-in of orderWalk run it. */
export const dismissNotices = async (p: Page): Promise<string | null> => {
  const tour = await skipTour(p);
  for (const n of ['Позже', 'Понятно', 'Не сейчас']) { const b = p.getByRole('button', { name: n }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); }
  return tour;
};

/**
 * An in-app move (pushState + popstate), the same on the web and in the APK WebView: no full reload, the store stays.
 * `ready` = the heading of the target screen: the walk waits for it (up to 45 s) before it reads anything. A lazy route keeps
 * the OLD screen on view until its code is loaded, and on a cold emulator that took longer than the settle (tester 2040 run 1:
 * ord-docs read the order card 500 ms after the move to /documents). Without it only the fixed settle holds the read back.
 */
export async function go(p: Page, to: string, settleMs = 3000, ready?: string): Promise<void> {
  await p.evaluate((u) => { window.history.pushState({}, '', u); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, to);
  if (ready) await p.getByRole('heading', { name: ready }).first().waitFor({ timeout: 45_000 }).catch(() => {});
  await p.waitForTimeout(settleMs); await dismissNotices(p);
}

/** The persisted store of the app (IndexedDB carbase-store-db / store / carbase-store), or null while it is not written. */
export async function persistedState(p: Page): Promise<Record<string, any> | null> {
  return p.evaluate(async () => {
    try {
      const db: IDBDatabase = await new Promise((res, rej) => { const r = indexedDB.open('carbase-store-db'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      const v: any = await new Promise((res) => { const r = db.transaction('store').objectStore('store').get('carbase-store'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); });
      db.close();
      const raw0: any = v && typeof v === 'object' && 'value' in v ? v.value : v;
      const s = typeof raw0 === 'string' ? JSON.parse(raw0) : raw0;
      return (s?.state ?? null) as Record<string, any> | null;
    } catch { return null; }
  }).catch(() => null);
}

/**
 * Opens the client list and waits up to 45 s for its search field: the anchor that the list is on screen. The main list
 * has no heading since the December redesign (epic client-card-0312), and the bottom bar names «Клиенты» on every screen,
 * so that word proves nothing. True when the field came; the settle and the notices follow either way. A seat with no
 * clients right gets the no-access screen (clientsNoAccess) at once: the wait ends on it too, and the answer stays false.
 */
export async function openClientList(p: Page, settleMs = 1500): Promise<boolean> {
  await go(p, '/clients', 0);
  const list = p.getByPlaceholder(LIST_SEARCH).first();
  await list.or(clientsNoAccess(p)).first().waitFor({ timeout: 45_000 }).catch(() => {});
  const shown = await list.isVisible().catch(() => false);
  await p.waitForTimeout(settleMs); await dismissNotices(p);
  return shown;
}

/** The screen /clients shows a seat with no clients right (clientAnchors LIST_NO_ACCESS), in place of the list. */
export function clientsNoAccess(p: Page) {
  return p.getByRole('heading', { name: LIST_NO_ACCESS }).first();
}

/** Opens the card of `client` through the list search (p77 keeps the client's name, not its id); NEED when not found. Returns the id. */
export async function openClientCard(w: Walk, client: string): Promise<string> {
  const p = w.p;
  await w.need('the client list opened (its search field)', await openClientList(p), (await w.text()).slice(0, 300));
  await p.getByPlaceholder(LIST_SEARCH).first().fill(client); await p.waitForTimeout(2000); await leaveField(p);
  const row = p.getByText(client).first();
  await w.need(`the client of p77 a is found by the search («${client}»)`, await row.isVisible().catch(() => false), (await w.text()).slice(0, 300));
  await row.click(); await p.waitForTimeout(3500); await dismissNotices(p);
  const m = new URL(p.url()).pathname.match(/^\/clients\/([^/]+)$/);
  await w.need('the card opened at /clients/<id>', !!m && m[1] !== 'create', p.url());
  return m![1];
}

/**
 * A new order of `client` from its card (the round action CARD_ORDER of clientAnchors): the service «Мойка», «Далее» to «Создать заказ», the same steps
 * as the order of «p77 a» but no performer is added. A walk that needs an order of its own (ord-contract-compose: the order of
 * p77 a is already signed by p77 a itself) makes it here. NEED, with the screen, when a step does not come. Returns the id.
 */
export async function newOrderOf(w: Walk, client: string): Promise<string> {
  const p = w.p;
  await openClientCard(w, client);
  await p.getByRole('button', { name: CARD_ORDER, exact: true }).first().click({ timeout: 20_000 });
  const s = p.getByPlaceholder('Найти услугу или комплекс');
  await w.need('the order wizard opens on the service step', await s.waitFor({ timeout: 30_000 }).then(() => true, () => false), (await w.text()).slice(0, 300));
  await s.click(); await s.fill('Мойка'); await leaveField(p);
  await pickService(p);
  const create = p.getByRole('button', { name: 'Создать заказ' });
  for (let i = 0; i < 9 && !(await create.isVisible().catch(() => false)); i++) { await p.getByRole('button', { name: 'Далее' }).click(); await p.waitForTimeout(1200); }
  await w.need('the wizard reaches «Создать заказ» with no performer added', await create.isVisible().catch(() => false), (await w.text()).slice(0, 300));
  await create.click();
  await p.waitForURL((u) => /^\/orders\/[^/]+$/.test(u.pathname) && !u.pathname.endsWith('/create'), { timeout: 40_000 }).catch(() => {});
  const m = new URL(p.url()).pathname.match(/^\/orders\/([^/]+)$/);
  await w.need('the new order opened at /orders/<id>', !!m && m[1] !== 'create', p.url());
  return m![1];
}

/**
 * What a failed check saw: the address path and its note, or the text of the screen when it carries none. It goes into the
 * line the walk ends with, up to 200 characters a check: the evidence file stays on the machine that walked.
 */
export async function sawNow(p: Page, note?: string): Promise<string> {
  let at = '';
  try { at = new URL(p.url()).pathname; } catch { at = p.url(); }
  return `${at}: ${(note?.trim() || (await bodyText(p))).replace(/\s+/g, ' ')}`.slice(0, 200);
}
/** The line a walk with failed checks ends with: each by name, with what it saw. */
export const failedLine = (id: string, bad: readonly Pick<Check, 'name' | 'saw'>[]): string =>
  `${id}: ${bad.length} check(s) failed: ${bad.map((c) => (c.saw ? `${c.name} [saw ${c.saw}]` : c.name)).join('; ')}`;

/**
 * A walk that broke off says where, at the head of its error: the cloud keeps one line of 200 characters and no picture. The last thing
 * it recorded, the windows open over the screen, the path; then the error itself. A precondition names itself and stays as it is.
 */
export async function brokeAt(p: Page, id: string, e: unknown, checks: readonly Pick<Check, 'name'>[]): Promise<Error> {
  const err = e instanceof Error ? e : new Error(String(e));
  if (err.message.startsWith(`${id}: `)) return err;
  let windows = 'not read';
  let at = '';
  try {
    const open = await p.locator('[role="dialog"], [role="alertdialog"]').evaluateAll((all) =>
      all.map((el) => (el.getAttribute('aria-label') || el.textContent || 'no words').replace(/\s+/g, ' ').trim().slice(0, 30)));
    windows = open.join(' | ').slice(0, 60) || 'none';
    at = new URL(p.url()).pathname;
  } catch { /* the page is gone: the error itself is what matters */ }
  err.message = `after «${(checks.at(-1)?.name ?? 'the sign-in').slice(0, 60)}» at ${at || '?'}, windows: ${windows}: ${err.message}`;
  return err;
}

/** A step of a helper whose press did not land: said by name with the screen it left, and the helper answers false. */
export async function missed(w: Walk, step: string): Promise<false> {
  w.note(`did not land: ${step}`, await sawNow(w.p));
  return false;
}
/** Presses `l`; false, said by `missed`, when the press itself fails. */
export async function press(w: Walk, l: Locator, step: string, ms = 10_000): Promise<boolean> {
  return l.click({ timeout: ms }).then(() => true, () => missed(w, step));
}

/** Raw ids, `undefined`, `NaN` or `[object Object]` drawn as text: what no screen of a case may show. */
export const RAW_TEXT = /\bundefined\b|\bNaN\b|\[object Object\]/;

/**
 * One walk: viewport, install bypass, sign-in, then `body` with a recorder. Evidence: <out>/<id>.json and w-<id>-*.png.
 * The test fails when a check is FAIL or NEED, or when no check ran. `basis` names where the Expected came from (part 9: BASIS_P9).
 */
export async function orderWalk(p: Page, id: string, account: StandAccount, body: (w: Walk) => Promise<void>, basis: string = BASIS): Promise<void> {
  const out: any = { walk: id, basis, account: account.email, startedAt: new Date().toISOString(), checks: [] as Check[], pageErrors: [] as string[] };
  const save = () => fs.writeFileSync(evidence(`${id}.json`), JSON.stringify(out, null, 1));
  const shot = async (n: string): Promise<void> => { await p.screenshot({ path: evidence(`w-${id}-${n}.png`) }).catch(() => {}); };
  const rec = (c: Omit<Check, 'at'>) => { out.checks.push({ ...c, at: new Date().toISOString() }); save(); console.log('CHECK', id, c.verdict, c.name, c.note ?? c.saw ?? ''); };
  const w: Walk = {
    p,
    ok: async (name, pass, note) => { const saw = pass ? undefined : await sawNow(p, note); rec({ name, verdict: pass ? 'PASS' : 'FAIL', note, saw }); if (!pass) await shot('fail-' + out.checks.length); },
    need: async (name, met, note) => {
      if (met) return;
      rec({ name, verdict: 'NEED', note }); await shot('need'); out.screen = (await bodyText(p)).slice(0, 800); out.buttons = (await buttons(p)).slice(0, 60); save();
      throw new Error(`${id}: precondition «${name}» not met on the stand: ${note ?? ''}`);
    },
    note: (name, note) => rec({ name, verdict: 'NOTE', note }),
    skipped: (part, why) => { (out.notExercised ??= []).push(part); rec({ name: `case not exercised: ${part}`, verdict: 'NOTE', note: why }); },
    shot,
    text: () => bodyText(p),
  };
  p.on('pageerror', (e) => { out.pageErrors.push(String(e).slice(0, 200)); });
  // the phone frame on the web; the app WebView keeps its own (kit.ts webFrame)
  await webFrame(p);
  save();
  let err: unknown = null;
  try {
    // the web login form, or the app's own form in the WebView (kit.ts signIn)
    await signIn(p, account.email, account.password);
    await p.waitForTimeout(8000);
    const tour = await dismissNotices(p);
    if (tour) w.note('the employee intro was on the screen after sign-in and was skipped', tour);
    await body(w);
  } catch (e) {
    if (e instanceof NativeOnlyStop) nativeStop(w, out, e);
    else { err = await brokeAt(p, id, e, out.checks); out.error = String((err as Error).message).slice(0, 500); await shot('error'); }
  }
  out.endedAt = new Date().toISOString(); save();
  if (err) throw err;
  const bad = out.checks.filter((c: Check) => c.verdict === 'FAIL');
  if (bad.length) throw new Error(failedLine(id, bad));
  if (!out.checks.some((c: Check) => c.verdict === 'PASS')) throw new Error(`${id}: no check ran; a green must have checked something`);
}

/**
 * A walk on the app WebView reached a step only the native shell can take (kit.ts nativeOnlyStep): the rest of the walk is
 * «case not exercised on android», a NOTE with the reason and the android step it lacks, listed in `notExercised` and in
 * `nativeOnly` of the evidence. The checks made before it keep their verdicts.
 */
export function nativeStop(w: Walk, out: Record<string, any>, e: NativeOnlyStop): void {
  (out.nativeOnly ??= []).push({ kind: e.kind, step: e.step });
  w.skipped(`on android from ${e.step} on (${e.kind})`, e.message);
}

export type Walk = {
  p: Page;
  /** A check of the case: false = FAIL (the walk ends red, the rest still runs). */
  ok: (name: string, pass: boolean, note?: string) => Promise<void>;
  /** A precondition: false = NEED, and the walk stops here, red, naming what the stand lacks. */
  need: (name: string, met: boolean, note?: string) => Promise<void>;
  /** What was seen, with no verdict. */
  note: (name: string, note: string) => void;
  /**
   * A part of the case the stand gave nothing to walk (nativelead 2979): a NOTE «case not exercised: <part>», listed in
   * the evidence as `notExercised`. A green with it checked the screen, not that part. CONTRACT.md lists the parts.
   */
  skipped: (part: string, why: string) => void;
  shot: (name: string) => Promise<void>;
  text: () => Promise<string>;
};
