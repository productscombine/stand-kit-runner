// The part 10 helpers (test-speed-2411, nativelead letter 348): the settings walks of the catalog and team routes
// (ops-pack/nativetester/part10-settings-cases.md, tester 2044). The Expected of each case was READ FROM THE CODE of the
// screens 27.11 by the tester and checked line by line against the code by nativedev3; where the two differ the walk
// follows the code and the PR names the departure. The TZ settings sections are drafts, the TZ is the truth (R27): a FAIL
// is a finding, not a fix target.
export const BASIS_P10 = 'Expected read from the screens code 27.11 (part10-settings-cases.md), departures from the code named in the PR; TZ settings draft: a FAIL is a finding, not a fix target';
import { type Locator, type Page } from '@playwright/test';
import { go, persistedState, type Walk } from './ordersWalk';

/**
 * The run tag: every row a write walk makes is named `T10-<n> …`, so the walk finds and removes its own rows, a leftover
 * of a red run included. Write walks run only as the pair owner (pairOwner), never on the accounts a person tests with by hand.
 */
export const tagged = (n: number, name: string): string => `T10-${n} ${name}`;

/** The live rows of a domain array in the persisted store (not deleted). */
export async function storedRows(p: Page, key: string): Promise<Array<Record<string, any>>> {
  const s = await persistedState(p);
  const all = (Array.isArray(s?.[key]) ? s![key] : []) as Array<Record<string, any>>;
  return all.filter((r) => !r.deletedAt);
}

/** The live rows named `name` (the persist write is debounced: waits up to `ms` until `want` holds, then returns what is there). */
export async function rowsNamed(p: Page, key: string, name: string, want?: (n: number) => boolean, ms = 15_000): Promise<Array<Record<string, any>>> {
  const until = Date.now() + ms;
  for (;;) {
    const rows = (await storedRows(p, key)).filter((r) => typeof r.name === 'string' && r.name.trim() === name);
    if (!want || want(rows.length) || Date.now() > until) return rows;
    await p.waitForTimeout(1000);
  }
}

/**
 * A NEW toast with this text came up (sonner keeps each a few seconds). A toast counts once: the one seen is marked
 * `data-walk-seen` and never matches again, so a second save of the same text cannot pass on the first save's toast
 * still on screen (nativelead 3004/3005: sh-set-acc passed its restore on a stale «Пароль изменён» and left seat 2 on the
 * walk password). Every toast check of the walks goes through here.
 */
export const toastSeen = async (p: Page, text: string | RegExp, ms = 8000): Promise<boolean> => {
  const fresh = p.locator('[data-sonner-toast]:not([data-walk-seen])').filter({ hasText: text }).first();
  if (!(await fresh.waitFor({ timeout: ms }).then(() => true, () => false))) return false;
  await fresh.evaluate((e) => e.setAttribute('data-walk-seen', '1')).catch(() => {});
  return true;
};

/**
 * A label is on view. Read from the DOM text (getByText), never from innerText: innerText gives the text as CSS draws it,
 * and the employee form labels are `uppercase` («ИМЯ»), so a bodyText check for «Имя» failed on a label that was there
 * (rewalk 2047, nativelead 353). Every part 10 label check goes through here.
 */
export const labelShown = async (p: Page, text: string): Promise<boolean> =>
  p.getByText(text, { exact: true }).first().isVisible().catch(() => false);

/** The heading of the screen is on view. */
export const headingShown = async (p: Page, name: string): Promise<boolean> =>
  p.getByRole('heading', { name }).first().isVisible().catch(() => false);

/**
 * On a list editor (the stage library, the categories): the rows whose name input holds `name`, each with its own
 * «Удалить», are removed, then «Сохранить». `placeholder` names the row input. A row with no «Удалить» (a locked stage)
 * is left. Returns how many were removed. `confirm` answers a removal dialog when one comes up.
 */
export async function removeListRows(w: Walk, placeholder: string, name: string, confirm?: string): Promise<number> {
  const p = w.p;
  let removed = 0;
  for (let guard = 0; guard < 10; guard++) {
    const values = await p.getByPlaceholder(placeholder).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value.trim()));
    const at = values.indexOf(name);
    if (at < 0) break;
    const input = p.getByPlaceholder(placeholder).nth(at);
    const del = input.locator('xpath=..').getByRole('button', { name: 'Удалить' });
    // the row is checked right before its «Удалить»: its own input still holds the walk's name and the row has ONE delete
    if ((await input.inputValue().catch(() => '')).trim() !== name || (await del.count()) !== 1 || !(await del.isVisible().catch(() => false))) break;
    await del.click(); await p.waitForTimeout(800);
    // the row confirm is looked for INSIDE a dialog only, and pressed only when the dialog names the walk's row and no
    // other: unscoped, «Удалить» with no dialog up matched the first row's own «Удалить» (tester 2053, nativelead 359)
    if (confirm) {
      const dlg = p.locator('[role="alertdialog"], [role="dialog"]').first();
      if (await dlg.isVisible().catch(() => false)) {
        if (!(await dialogNamesOnly(w, dlg, name, 'the row removal dialog'))) break;
        await dlg.getByRole('button', { name: confirm, exact: true }).first().click(); await p.waitForTimeout(800);
      }
    }
    removed++;
  }
  if (removed) {
    await p.getByRole('button', { name: 'Сохранить', exact: true }).last().click({ timeout: 15_000 }).catch(() => {});
    await p.waitForTimeout(1500);
    // the save asks «Удалить вместе с услугами?» and names every section the draft lost: confirmed blind, it took «Мойка»
    // and its services with the walk's own row (tester 2053 -> 2056, nativelead 363). Pressed only when it names the
    // walk's row alone; else «Отмена», the draft is left unsaved and the walk fails with the dialog text.
    const dlg = p.getByRole('alertdialog').first();
    if (await dlg.isVisible().catch(() => false)) {
      if (await dialogNamesOnly(w, dlg, name, 'the save dialog')) {
        await dlg.getByRole('button', { name: 'Удалить', exact: true }).click(); await p.waitForTimeout(1500);
      } else return 0;
    }
  }
  return removed;
}

/**
 * A removal dialog names only the walk's row: every «…» name and every name of a «(a, b)» list in its text is `name`, and
 * `name` is there. Otherwise «Отмена» is pressed and a FAIL names the dialog text (the walk never confirms a foreign row).
 */
async function dialogNamesOnly(w: Walk, dlg: Locator, name: string, what: string): Promise<boolean> {
  const t = (await dlg.innerText().catch(() => '')).replace(/\s+/g, ' ');
  const quoted = [...t.matchAll(/«([^»]+)»/g)].map((m) => m[1].trim());
  const listed = [...t.matchAll(/\(([^)]+)\)/g)].flatMap((m) => m[1].split(',').map((x) => x.trim()));
  const named = [...quoted, ...listed];
  const only = named.includes(name) && named.every((n) => n === name);
  if (!only) {
    await dlg.getByRole('button', { name: 'Отмена' }).first().click().catch(() => {});
    await w.ok(`${what} names only the walk's row «${name}» (else it is not confirmed)`, false, t.slice(0, 300));
  }
  return only;
}

/**
 * A row made by a form screen is removed from its own edit screen: `route` (/settings/<kind>/<id>), the button `del`, the
 * confirm `confirm` (a dialog or an inline pair: the last visible one is the confirm), then the toast `toast`.
 */
export async function removeByForm(w: Walk, route: string, del: string, confirm: string, toast: string): Promise<boolean> {
  const p = w.p;
  await go(p, route, 3000);
  const b = p.getByRole('button', { name: del }).first();
  if (!(await b.isVisible().catch(() => false))) return false;
  await b.click(); await p.waitForTimeout(800);
  await p.getByRole('button', { name: confirm, exact: true }).last().click({ timeout: 10_000 }).catch(() => {});
  return toastSeen(p, toast);
}

/** Every live row named `name` of `key` is removed by removeByForm (the leftovers of a red run first, then the walk's own). */
export async function removeTagged(w: Walk, key: string, name: string, routeOf: (id: string) => string, del: string, confirm: string, toast: string): Promise<number> {
  let n = 0;
  for (const r of await rowsNamed(w.p, key, name)) if (await removeByForm(w, routeOf(r.id), del, confirm, toast)) n++;
  return n;
}

/** The first active employee of the studio that is not the owner (the pair seat 2 when it is there), or null. */
export async function aTeamMember(p: Page, preferUserId?: string): Promise<Record<string, any> | null> {
  const s = await persistedState(p);
  // the owner seat lives on currentStudio (store/orderCrudSlice reads it there), not on the employee row
  const owner = s?.currentStudio?.ownerEmployeeId ?? null;
  const rows = ((Array.isArray(s?.employees) ? s!.employees : []) as Array<Record<string, any>>)
    .filter((e) => !e.deletedAt && e.status === 'active' && e.id !== owner);
  return rows.find((e) => preferUserId && e.authUserId === preferUserId) ?? rows[0] ?? null;
}
