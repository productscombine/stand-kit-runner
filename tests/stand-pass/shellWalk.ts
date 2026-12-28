// The part 12 helpers (test-speed-2411, nativelead 2996, 2997): the walks of the 22 routes left outside every case
// (ops-pack/nativetester/part12-cases.md, tester 2049): sign-in side, shell root and wildcards, onboarding, notifications,
// order documents, the studio hub redirects, settings of the account, studio and app. The Expected is read from the code
// at e6f3add3c by the tester; the TZ sections are template drafts (R27): a FAIL is a finding, not a fix target.
// Part 12 walks write nothing studio-wide: where a case asks for a write the pair cannot undo (a point, a password, a cancel
// of a contracted order) the walk says «case not exercised» (Walk.skipped) and CONTRACT.md lists the part.
import fs from 'node:fs';
import { type Locator, type Page } from '@playwright/test';
import { bodyText, buttons, failedLine, go, missed, nativeStop, press, sawNow, type Check, type Walk } from './ordersWalk';
import { sessionEmail, signOutNative } from './android';
import { appGoto, isNative, leaveField, NativeOnlyStop, webFrame } from './kit';
import { evidence } from './standPass';

export const BASIS_P12 = 'Expected read from the code at e6f3add3c (part12-cases.md, tester 2049); TZ auth, onboarding, notifications, studio, settings sections are drafts: a FAIL is a finding, not a fix target';

/** The path and query the app stands on now. */
export const here = (p: Page): string => { const u = new URL(p.url()); return u.pathname + u.search; };

/** Waits up to `ms` for the app to stand on a path that `want` accepts; returns where it stands. */
export async function landedOn(p: Page, want: (path: string) => boolean, ms = 20_000): Promise<string> {
  const until = Date.now() + ms;
  for (;;) {
    const at = here(p);
    if (want(at) || Date.now() > until) return at;
    await p.waitForTimeout(500);
  }
}

/** Some text is on view (DOM text, not innerText: see settingsWalk labelShown). */
export const shown = async (p: Page, text: string | RegExp, ms = 0): Promise<boolean> => {
  const l = p.getByText(text).first();
  if (ms) return l.waitFor({ timeout: ms }).then(() => true, () => false);
  return l.isVisible().catch(() => false);
};

const SIGN_OUT_ENDED = 'the sign-out before the walk ended: the sign-in form is seen and no session is stored';

/**
 * The app is signed out and at rest: the sign-in form is seen, no session is stored, and the page has not been loaded anew
 * for 5 s. The sign-out shows the form first, then clears the device and jumps to /login by a full load; a page opened
 * before that jump was thrown off its address («Navigation … is interrupted by another navigation to /login»).
 */
export async function signedOut(p: Page, ms = 60_000): Promise<{ ok: boolean; note: string }> {
  const o = await signOutNative(p);
  if (!o.ok) return { ok: false, note: o.note };
  const still = (put: boolean) => p.evaluate((x) => { const g = window as any; const was = g.__walkStill === true; if (x) g.__walkStill = true; return was; }, put).catch(() => false);
  let form = false; let held: string | null = null;
  for (const end = Date.now() + ms; Date.now() < end;) {
    await still(true);
    await p.waitForTimeout(5000);
    form = await p.getByPlaceholder('Логин').isVisible().catch(() => false);
    held = form ? await sessionEmail(p) : null;
    if ((await still(false)) && form && !held) return { ok: true, note: o.note };
  }
  return { ok: false, note: `${here(p)}: the form ${form ? 'is seen' : 'is not seen'}, ${held ? 'a session is stored' : 'no session is stored'}, ${ms / 1000} s after the sign-out` };
}

/**
 * One SIGNED-OUT walk (invite, recovery, the outer wildcard): the recorder of orderWalk with no sign-in. Same evidence
 * (<out>/<id>.json, w-<id>-*.png), same verdicts: FAIL or NEED ends it red, and a walk that checked nothing is red.
 * On the app WebView (kit.ts isNative) its size and storage are the app's, left as they are, and a held session is signed
 * out first by the app's own form; a sign-out that did not end is a FAIL (signedOut). `native` is kept for a caller that knows it walks the WebView.
 */
export async function outWalk(p: Page, id: string, body: (w: Walk) => Promise<void>, basis: string = BASIS_P12, opts: { native?: boolean } = {}): Promise<void> {
  const out: any = { walk: id, basis, account: null, signedOut: true, startedAt: new Date().toISOString(), checks: [] as Check[], pageErrors: [] as string[] };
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
  if (!opts.native) await webFrame(p);
  save();
  let err: unknown = null;
  try {
    // signed out is the walk's start: the app WebView may hold the account of an earlier walk, so it signs out by its own form
    if (isNative(p)) {
      const o = await signedOut(p);
      if (!o.ok) { rec({ name: SIGN_OUT_ENDED, verdict: 'FAIL', note: o.note }); throw new Error(`${id}: 1 check(s) failed: ${SIGN_OUT_ENDED} [saw ${o.note}]`); }
      w.note('signed out before the walk', o.note);
    }
    await body(w);
  } catch (e) {
    if (e instanceof NativeOnlyStop) nativeStop(w, out, e);
    else { err = e; out.error = String((e as Error)?.message ?? e).slice(0, 500); await shot('error'); }
  }
  out.endedAt = new Date().toISOString(); save();
  if (err) throw err;
  const bad = out.checks.filter((c: Check) => c.verdict === 'FAIL');
  if (bad.length) throw new Error(failedLine(id, bad));
  if (!out.checks.some((c: Check) => c.verdict === 'PASS')) throw new Error(`${id}: no check ran; a green must have checked something`);
}

/** The invite token the lead issued for a pair studio (STAND_PASS_INVITE), or null: the walk never creates one. */
export const issuedInvite = (env = process.env): string | null => (env.STAND_PASS_INVITE ?? '').trim() || null;

/** Opens a page of a signed-out app and stays on it: the app that has just found no session loads /login anew over any page opened
 *  meanwhile (AuthContext reloadToLogin), so a page that was taken away is opened again. Returns the path it ended on. */
export async function openSignedOut(p: Page, to: string, tries = 3): Promise<string> {
  const path = to.split('?')[0];
  for (let i = 0; i < tries; i++) {
    await appGoto(p, to);
    let held = true;
    for (let k = 0; held && k < 8; k++) { await p.waitForTimeout(500); held = here(p).split('?')[0] === path; } // the load over it comes within 3 s
    if (held) break;
  }
  return here(p);
}

/** A press: '' = it was made, else why it was not (the caller says it with the step). */
const pressed = (l: Locator, ms = 10_000): Promise<string> => l.click({ timeout: ms }).then(() => '', (e) => String(e?.message ?? e).split('\n')[0].slice(0, 80));

/** Opens the ⋮ menu of the order card (OrderDetails: a Radix trigger, so aria-haspopup="menu") and presses its `item`: '' = it asks before it acts, else the step that did not land. */
async function orderMenu(w: Walk, orderId: string, item: string): Promise<string> {
  const p = w.p;
  if (here(p) !== `/orders/${orderId}`) await go(p, `/orders/${orderId}`, 3000);
  const t = p.locator('button[aria-haspopup="menu"]').first();
  if (!(await t.waitFor({ timeout: 15_000 }).then(() => true, () => false))) return 'the ⋮ menu of the order is on the card'; // the card draws its menu after the order is read
  let open = false; let why = '';
  for (let i = 0; i < 2 && !open; i++) { // a press on a card still being drawn opens nothing: once more
    why = await pressed(t);
    open = await p.getByRole('menuitem').first().waitFor({ timeout: 4000 }).then(() => true, () => false);
  }
  if (!open) return `the ⋮ menu of the order opened${why && ` (${why})`}`;
  const row = p.getByRole('menuitem', { name: item }).first();
  if (!(await row.waitFor({ timeout: 5000 }).then(() => true, () => false))) return `the ⋮ menu holds «${item}»`;
  why = await pressed(row);
  const asked = await p.getByRole('alertdialog').first().waitFor({ timeout: 5000 }).then(() => true, () => false);
  return asked ? '' : `«${item}» asks before it acts${why && ` (${why})`}`;
}

/** The line of a cancelled order on its screen, with its date (OrderDetails.tsx): the toast of the same words has none. */
const ORDER_CANCELLED = /Заказ отменён · \d/;

/**
 * Cancels the walk's OWN order as «Клиент отменил» (never the shared p77 order): the cancel dialog of OrderDetails. '' only when the
 * order screen shows the order cancelled, else the step that did not land, with the app's own words and the screen. A refusal is a
 * toast and leaves the dialog open (OrderDetails doCancel), so the press is made once more, as a person does. «no word of the app» =
 * the press got no answer at all: a hang, not a refusal.
 */
export async function cancelOwnOrder(w: Walk, orderId: string): Promise<string> {
  const p = w.p;
  const stopped = async (step: string) => `did not land: ${step}: ${await sawNow(p)}`;
  const menu = await orderMenu(w, orderId, 'Отменить заказ');
  if (menu) return stopped(menu);
  const kind = p.getByTestId('cancel-kind').getByRole('button', { name: 'Клиент отменил' }).first();
  if (await kind.isVisible().catch(() => false)) {
    const why = await pressed(kind);
    if (why || (await kind.getAttribute('aria-pressed').catch(() => null)) !== 'true') return stopped(`«Клиент отменил» is chosen${why && ` (${why})`}`);
  }
  await p.getByPlaceholder('Причина отмены (необязательно)').fill('T12 walk').catch(() => {});
  await leaveField(p);
  const dialog = p.getByRole('alertdialog').first();
  const toast = p.locator('[data-sonner-toast]').filter({ hasNotText: 'Заказ отменён' }).first();
  const said: string[] = [];
  for (let n = 0; n < 2; n++) {
    await toast.waitFor({ state: 'hidden', timeout: 10_000 }).catch(() => {}); // the word of an earlier act is not the answer to this press
    const why = await pressed(dialog.getByRole('button', { name: 'Отменить заказ' }));
    // the server's word closes the dialog and may take longer than a fixed pause: a page opened before it still shows a live order
    let word = ''; let closed = false;
    for (let i = 0; i < 60 && !word && !closed; i++) {
      closed = !(await dialog.isVisible().catch(() => false));
      if (closed) break;
      word = await toast.innerText({ timeout: 100 }).catch(() => '');
      await p.waitForTimeout(500);
    }
    if (closed) {
      // the app leaves the order after a cancel; the order's own screen says whether it is cancelled
      await landedOn(p, (x) => x !== `/orders/${orderId}`, 15_000);
      await go(p, `/orders/${orderId}`, 2000);
      return (await shown(p, ORDER_CANCELLED, 15_000)) ? '' : stopped('the order screen shows the order cancelled');
    }
    // The order is new and its row (or an older command of it) is still on its way: the cancel waits in the app's queue and goes by
    // itself, though the words of the toast deny it (for 1.6). A second press would only stand behind it, so the card is watched.
    if (word.includes('queued_behind')) {
      const back = await pressed(dialog.getByRole('button', { name: 'Назад' }));
      for (let i = 0; i < 90; i++) { if (await shown(p, ORDER_CANCELLED)) return ''; await p.waitForTimeout(1000); }
      return stopped(`the app put the cancel in its queue and the order is not cancelled after 90 s${back && ` («Назад»: ${back})`}: ${word}`);
    }
    said.push(word || (why ? `the press was not made: ${why}` : 'no word of the app in 30 s'));
  }
  return stopped(`the dialog stayed open after two presses: ${said.join(' | ')}`);
}

/** Removes the walk's OWN order («Удалить заказ», «Удалить»): a red run's order too, so the pair keeps no T12 order. */
export async function dropOwnOrder(w: Walk, orderId: string): Promise<boolean> {
  const p = w.p;
  const menu = await orderMenu(w, orderId, 'Удалить заказ');
  if (menu) return missed(w, menu);
  if (!(await press(w, p.getByRole('alertdialog').getByRole('button', { name: 'Удалить', exact: true }), '«Удалить» of the dialog'))) return false;
  const gone = await landedOn(p, (x) => !x.startsWith(`/orders/${orderId}`), 15_000);
  return !gone.startsWith(`/orders/${orderId}`) || missed(w, 'the removed order leaves its screen');
}
