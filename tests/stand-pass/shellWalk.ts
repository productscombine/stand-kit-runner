// The part 12 helpers (test-speed-2411, nativelead 2996, 2997): the walks of the 22 routes left outside every case
// (ops-pack/nativetester/part12-cases.md, tester 2049): sign-in side, shell root and wildcards, onboarding, notifications,
// order documents, the studio hub redirects, settings of the account, studio and app. The Expected is read from the code
// at e6f3add3c by the tester; the TZ sections are template drafts (R27): a FAIL is a finding, not a fix target.
// Part 12 walks write nothing studio-wide: where a case asks for a write the pair cannot undo (a point, a password, a cancel
// of a contracted order) the walk says «case not exercised» (Walk.skipped) and CONTRACT.md lists the part.
import fs from 'node:fs';
import { type Page } from '@playwright/test';
import { bodyText, buttons, go, nativeStop, type Check, type Walk } from './ordersWalk';
import { signOutNative } from './android';
import { appGoto, isNative, NativeOnlyStop, webFrame } from './kit';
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

/**
 * The app shows the login form at once and up to 3 s later loads the page anew at /login (AuthContext reloadToLogin): a page opened
 * in between is taken away again. A mark on the window goes with that load; no load in 8 s = it came before the mark.
 */
export async function afterSignOut(p: Page, tries = 16): Promise<string> {
  await p.evaluate(() => { (window as any).__standOut = 1; }).catch(() => {});
  for (let i = 0; i < tries; i++) {
    await p.waitForTimeout(500);
    if ((await p.evaluate(() => (window as any).__standOut === 1).catch(() => true)) === false) {
      await p.getByPlaceholder('Логин').waitFor({ timeout: 20_000 }).catch(() => {});
      return 'loaded anew';
    }
  }
  return 'no new load seen';
}

/**
 * One SIGNED-OUT walk (invite, recovery, the outer wildcard): the recorder of orderWalk with no sign-in. Same evidence
 * (<out>/<id>.json, w-<id>-*.png), same verdicts: FAIL or NEED ends it red, and a walk that checked nothing is red.
 * On the app WebView (kit.ts isNative) its size and storage are the app's, left as they are, and a held session is signed
 * out first by the app's own form. `native` is kept for a caller that knows it walks the WebView.
 */
export async function outWalk(p: Page, id: string, body: (w: Walk) => Promise<void>, basis: string = BASIS_P12, opts: { native?: boolean } = {}): Promise<void> {
  const out: any = { walk: id, basis, account: null, signedOut: true, startedAt: new Date().toISOString(), checks: [] as Check[], pageErrors: [] as string[] };
  const save = () => fs.writeFileSync(evidence(`${id}.json`), JSON.stringify(out, null, 1));
  const shot = async (n: string): Promise<void> => { await p.screenshot({ path: evidence(`w-${id}-${n}.png`) }).catch(() => {}); };
  const rec = (c: Omit<Check, 'at'>) => { out.checks.push({ ...c, at: new Date().toISOString() }); save(); console.log('CHECK', id, c.verdict, c.name, c.note ?? ''); };
  const w: Walk = {
    p,
    ok: async (name, pass, note) => { rec({ name, verdict: pass ? 'PASS' : 'FAIL', note }); if (!pass) await shot('fail-' + out.checks.length); },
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
    if (isNative(p) && !(await p.getByPlaceholder('Логин').isVisible().catch(() => false))) {
      const o = await signOutNative(p);
      if (!o.ok) throw new Error(`${id}: the walk starts signed out, the sign-out did not end: ${o.note}`);
      w.note('the app held a session: signed out first', o.note);
      w.note('the page of the sign-out', await afterSignOut(p));
    }
    await body(w);
  } catch (e) {
    if (e instanceof NativeOnlyStop) nativeStop(w, out, e);
    else { err = e; out.error = String((e as Error)?.message ?? e).slice(0, 500); await shot('error'); }
  }
  out.endedAt = new Date().toISOString(); save();
  if (err) throw err;
  const bad = out.checks.filter((c: Check) => c.verdict === 'FAIL');
  if (bad.length) throw new Error(`${id}: ${bad.length} check(s) failed: ${bad.map((c: Check) => c.name).join('; ')}`);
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

/** The ⋮ menu of the order card (OrderDetails: a Radix trigger, so aria-haspopup="menu"); returns whether it opened. */
async function orderMenu(w: Walk, orderId: string): Promise<boolean> {
  const p = w.p;
  if (here(p) !== `/orders/${orderId}`) await go(p, `/orders/${orderId}`, 3000);
  const t = p.locator('button[aria-haspopup="menu"]').first();
  if (!(await t.waitFor({ timeout: 15_000 }).then(() => true, () => false))) return false; // the card draws its menu after the order is read
  for (let i = 0; i < 2; i++) { // a press on a card still being drawn opens nothing: once more
    await t.click().catch(() => {});
    if (await p.getByRole('menuitem').first().waitFor({ timeout: 4000 }).then(() => true, () => false)) return true;
  }
  return false;
}

/**
 * Cancels the walk's OWN order as «Клиент отменил» (never the shared p77 order): the cancel dialog of OrderDetails. '' = cancelled,
 * else where it stopped, with the app's own words. A refusal is a toast and leaves the dialog open (OrderDetails doCancel), so the
 * press is made once more, as a person does. «no word of the app» = the press got no answer at all: a hang, not a refusal.
 */
export async function cancelOwnOrder(w: Walk, orderId: string): Promise<string> {
  const p = w.p;
  if (!(await orderMenu(w, orderId))) return 'the menu of the order did not open';
  const item = p.getByRole('menuitem', { name: 'Отменить заказ' }).first();
  if (!(await item.isVisible().catch(() => false))) return 'no «Отменить заказ» in the menu';
  await item.click(); await p.waitForTimeout(800);
  const kind = p.getByTestId('cancel-kind').getByRole('button', { name: 'Клиент отменил' }).first();
  if (await kind.isVisible().catch(() => false)) await kind.click();
  await p.getByPlaceholder('Причина отмены (необязательно)').fill('T12 walk').catch(() => {});
  const dialog = p.getByRole('alertdialog').first();
  const toast = p.locator('[data-sonner-toast]').filter({ hasNotText: 'Заказ отменён' }).first();
  const said: string[] = [];
  for (let press = 0; press < 2; press++) {
    await toast.waitFor({ state: 'hidden', timeout: 10_000 }).catch(() => {}); // the word of an earlier act is not the answer to this press
    await dialog.getByRole('button', { name: 'Отменить заказ' }).click({ timeout: 10_000 }).catch(() => {});
    // the server's word closes the dialog and may take longer than a fixed pause: a page opened before it still shows a live order
    let word = '';
    for (let i = 0; i < 60 && !word; i++) {
      if (!(await dialog.isVisible().catch(() => false))) return '';
      word = await toast.innerText({ timeout: 100 }).catch(() => '');
      await p.waitForTimeout(500);
    }
    // The order is new and its row (or an older command of it) is still on its way: the cancel waits in the app's queue and goes by
    // itself, though the words of the toast deny it (for 1.6). A second press would only stand behind it, so the card is watched.
    if (word.includes('queued_behind')) {
      await dialog.getByRole('button', { name: 'Назад' }).click({ timeout: 10_000 }).catch(() => {});
      for (let i = 0; i < 90; i++) { if ((await w.text()).includes('Заказ отменён')) return ''; await p.waitForTimeout(1000); }
      return `the app put the cancel in its queue and the order is not cancelled after 90 s: ${word}`;
    }
    said.push(word || 'no word of the app in 30 s');
  }
  return `the dialog stayed open after two presses: ${said.join(' | ')}`;
}

/** Removes the walk's OWN order («Удалить заказ», «Удалить»): a red run's order too, so the pair keeps no T12 order. */
export async function dropOwnOrder(w: Walk, orderId: string): Promise<boolean> {
  const p = w.p;
  if (!(await orderMenu(w, orderId))) return false;
  const item = p.getByRole('menuitem', { name: 'Удалить заказ' }).first();
  if (!(await item.isVisible().catch(() => false))) return false;
  await item.click(); await p.waitForTimeout(600);
  await p.getByRole('alertdialog').getByRole('button', { name: 'Удалить', exact: true }).click().catch(() => {});
  const gone = await landedOn(p, (x) => !x.startsWith(`/orders/${orderId}`), 15_000);
  return !gone.startsWith(`/orders/${orderId}`);
}
