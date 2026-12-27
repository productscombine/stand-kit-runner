// The part 11 helpers (test-speed-2411, nativelead letters 356, 357): the settings data and tail routes walks
// (ops-pack/nativetester/part11-cases.md, tester 2048). The Expected of each case was READ FROM THE CODE of the screens
// (#4680 e6f3add3c) by the tester and checked against the code by nativedev3; where the case and the code differ the walk
// follows the code and the PR names it. The TZ is silent on 16 of the 17 screens (gaps g44, g45 filed): a FAIL is a
// finding, never a fix target (R27).
export const BASIS_P11 = 'Expected read from the screens code (part11-cases.md, tester 2048), departures from the code named in the PR; TZ silent on 16 of 17 (gaps g44, g45): a FAIL is a finding, not a fix target';
import { type Page } from '@playwright/test';
import * as XLSX from 'xlsx';
import fs from 'node:fs';
import { go, missed, persistedState, press, type Walk } from './ordersWalk';
import { nativeOnlyStep } from './kit';
import { storedRows, toastSeen, removeByForm, removeListRows } from './settingsWalk';

/**
 * The run tag of part 11: every row a write walk makes carries `T11-<n>`, so the walk finds and removes its own rows, a
 * leftover of a red run included. Write walks run only as the pair owner (pairOwner).
 */
export const tag11 = (n: number, name: string): string => `T11-${n} ${name}`;
/** A part of a name that differs per run: imported people are matched by name, and an archived one keeps its name. */
export const runMark = (): string => Date.now().toString(36).slice(-5);

/** The studio settings as persisted (a diff: a field the studio never touched is absent and the screen shows its default). */
export async function settingsOf(p: Page): Promise<Record<string, any>> {
  return ((await persistedState(p))?.companySettings ?? {}) as Record<string, any>;
}

/** Waits up to `ms` until `pick(settings)` satisfies `want` (the persist write is debounced), then returns the pick. */
export async function settingWhen<T>(p: Page, pick: (s: Record<string, any>) => T, want: (v: T) => boolean, ms = 15_000): Promise<T> {
  const until = Date.now() + ms;
  for (;;) {
    const v = pick(await settingsOf(p));
    if (want(v) || Date.now() > until) return v;
    await p.waitForTimeout(1000);
  }
}

/** An .xlsx built in the walk: first row the header, the rest the rows (a file the walk owns, never a template with sample people). */
export function xlsxFile(name: string, sheet: string, rows: string[][]): { name: string; mimeType: string; buffer: Buffer } {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), sheet);
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  return { name, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer };
}

/** A file is given to the screen's hidden file input (web; a native shell file picker is not reached this way). */
export async function giveFile(p: Page, file: { name: string; mimeType: string; buffer: Buffer }): Promise<void> {
  nativeOnlyStep(p, 'file-pick', `the file pick of ${file.name}`);
  await p.locator('input[type="file"]').first().setInputFiles(file);
  await p.waitForTimeout(2500);
}

/**
 * Presses `press` and reads the file the page downloads: its name, the rows of every sheet of an .xlsx, the text of any
 * other file. null when nothing came.
 */
export async function downloaded(p: Page, press: () => Promise<void>, ms = 30_000): Promise<{ name: string; sheets: Record<string, string[][]>; text: string } | null> {
  nativeOnlyStep(p, 'download', 'a download');
  const wait = p.waitForEvent('download', { timeout: ms }).catch(() => null);
  await press();
  const d = await wait;
  if (!d) return null;
  const path = await d.path().catch(() => null);
  if (!path) return { name: d.suggestedFilename(), sheets: {}, text: '' };
  if (!/\.xlsx$/i.test(d.suggestedFilename())) return { name: d.suggestedFilename(), sheets: {}, text: fs.readFileSync(path, 'utf8') };
  // read from bytes: the ESM build of sheetjs has no fs of its own (readFile needs set_fs)
  const wb = XLSX.read(fs.readFileSync(path), { type: 'buffer' });
  const sheets: Record<string, string[][]> = {};
  for (const n of wb.SheetNames) sheets[n] = XLSX.utils.sheet_to_json<string[]>(wb.Sheets[n], { header: 1, defval: '' }).map((r) => r.map((c) => String(c)));
  return { name: d.suggestedFilename(), sheets, text: '' };
}

/** The full name of a client or employee row as the store keeps it. */
export const fullName = (r: Record<string, any>): string => [r.lastName, r.firstName, r.patronymic].filter(Boolean).join(' ');

/** Live clients whose name carries the part 11 tag (`T11-`): a red run's leftovers and this run's rows. */
export async function taggedClients(p: Page): Promise<Array<Record<string, any>>> {
  return (await storedRows(p, 'clients')).filter((c) => fullName(c).includes('T11-'));
}

/**
 * A client is removed from its card: the menu of the header (the one button with the vertical dots), «Удалить клиента», the
 * dialog «Удалить». The client goes to «Удалённые» (a soft delete, the only removal the app has). True when the store has it
 * deleted after.
 */
export async function removeClient(w: Walk, id: string): Promise<boolean> {
  const p = w.p;
  await go(p, `/clients/${id}`, 3500);
  const menu = p.locator('button:has(svg[class*="vertical"])').first();
  if (!(await press(w, menu, 'the menu of the client card'))) return false;
  if (!(await press(w, p.getByRole('menuitem', { name: 'Удалить клиента' }).first(), 'the menu item «Удалить клиента»'))) return false;
  if (!(await press(w, p.getByRole('alertdialog').getByRole('button', { name: 'Удалить', exact: true }), '«Удалить» of the dialog'))) return false;
  for (let i = 0; i < 15; i++) {
    if (!(await storedRows(p, 'clients')).some((c) => c.id === id)) return true;
    await p.waitForTimeout(1000);
  }
  return missed(w, 'the removed client leaves the store');
}

/** Live (active) employees whose name carries the part 11 tag. */
export async function taggedEmployees(p: Page): Promise<Array<Record<string, any>>> {
  return (await storedRows(p, 'employees')).filter((e) => e.status === 'active' && fullName(e).includes('T11-'));
}

/**
 * An employee is archived from the form: «Архивировать», «В архив» (this point only), the toast. The app has no delete for an
 * employee: the archive is its only removal, and the archived row keeps its name (so imported names differ per run, runMark).
 */
export async function archiveEmployee(w: Walk, id: string): Promise<boolean> {
  const p = w.p;
  await go(p, `/settings/employees/${id}`, 4000);
  const b = p.getByRole('button', { name: 'Архивировать' }).first();
  if (!(await press(w, b, '«Архивировать»'))) return false;
  if (!(await press(w, p.getByRole('button', { name: 'В архив', exact: true }).first(), '«В архив» of the dialog'))) return false;
  return (await toastSeen(p, 'Сотрудник в архиве, доступ отозван', 15_000)) || missed(w, 'the toast «Сотрудник в архиве, доступ отозван»');
}

export type Counts = { clients: number; services: number; categories: number; employees: number; names: Record<string, string[]> };

/** The counts the import walks compare before and after (lead 357: every row the file made is removed), with the names. */
export async function dataCounts(p: Page): Promise<Counts> {
  const s = await persistedState(p);
  const live = (k: string) => ((Array.isArray(s?.[k]) ? s![k] : []) as Array<Record<string, any>>).filter((r) => !r.deletedAt);
  const emp = live('employees').filter((e) => e.status === 'active');
  const nm = (r: Record<string, any>) => String(r.name ?? fullName(r)).trim();
  return {
    clients: live('clients').length,
    services: live('services').length,
    categories: live('categories').length,
    employees: emp.length,
    names: { services: live('services').map(nm), categories: live('categories').map(nm), employees: emp.map(nm) },
  };
}

/**
 * The counts once the store has settled: read every 3 s until two reads in a row agree (a read taken while the sign-in pull
 * still lands counted 13 active employees where there were 14: tester 2053). Up to `ms`.
 */
export async function settledCounts(p: Page, ms = 30_000): Promise<Counts> {
  const key = (c: Counts) => `${c.clients}|${c.services}|${c.categories}|${c.employees}`;
  let last = await dataCounts(p);
  const until = Date.now() + ms;
  while (Date.now() < until) {
    await p.waitForTimeout(3000);
    const now = await dataCounts(p);
    if (key(now) === key(last)) return now;
    last = now;
  }
  return last;
}

/** What came and what went between two reads, by name, so a count that did not return names its row. */
export function countDiff(before: Counts, after: Counts): string {
  const out: string[] = [];
  for (const k of Object.keys(before.names)) {
    const went = before.names[k].filter((n) => !after.names[k]?.includes(n));
    const came = (after.names[k] ?? []).filter((n) => !before.names[k].includes(n));
    if (went.length) out.push(`${k} went: ${went.join(', ')}`);
    if (came.length) out.push(`${k} came: ${came.join(', ')}`);
  }
  return out.join('; ') || 'no name differs';
}

/** The text of the error toasts on view (sonner). */
export const toastTexts = async (p: Page): Promise<string[]> =>
  p.locator('[data-sonner-toast]').allInnerTexts().catch(() => []);

/** Every toast that came up from now on until `stop` (a toast lives a few seconds, so a look at the end of a long wait misses it). */
export function watchToasts(p: Page, ms = 120_000): { stop: () => Promise<string> } {
  const seen = new Set<string>(); const end = Date.now() + ms; let on = true;
  const run = (async () => {
    while (on && Date.now() < end) {
      for (const t of await toastTexts(p)) if (t.trim()) seen.add(t.replace(/\s+/g, ' ').trim());
      await new Promise((r) => setTimeout(r, 500));
    }
  })();
  return { stop: async () => { on = false; await run; return [...seen].join(' | ') || 'none'; } };
}

/**
 * What the server answered on the requests whose address matches `re`, from now on: status and ms, a failure, or still open.
 * Never a body and never an address beyond its path. The events are read untyped: no iOS walk calls this (WebDriver has none).
 */
export function watchRequests(p: Page, re: RegExp): { open: () => number; said: () => string } {
  type Req = { url: () => string; failure: () => { errorText: string } | null };
  const rows = new Map<Req, { at: number; end?: string }>();
  const ms = (at: number) => `${Date.now() - at} ms`;
  const on = (event: string, f: (x: any) => void) => (p as unknown as { on: (e: string, h: (x: any) => void) => void }).on(event, f);
  const done = (r: Req, how: string) => { const row = rows.get(r); if (row && !row.end) row.end = `${how} in ${ms(row.at)}`; };
  on('request', (r: Req) => { if (re.test(new URL(r.url()).pathname)) rows.set(r, { at: Date.now() }); });
  on('response', (x: { status: () => number; request: () => Req }) => done(x.request(), String(x.status())));
  on('requestfailed', (r: Req) => done(r, `failed (${r.failure()?.errorText ?? 'no reason'})`));
  return {
    open: () => [...rows.values()].filter((x) => !x.end).length,
    said: () => [...rows.values()].map((x) => x.end ?? `no answer in ${ms(x.at)}`).join(', ') || 'no request was sent',
  };
}

/** Every live client tagged `T11-` is removed (a red run's leftovers and this run's rows); returns how many went. */
export async function removeT11Clients(w: Walk): Promise<number> {
  let n = 0;
  for (const c of await taggedClients(w.p)) if (await removeClient(w, String(c.id))) n++;
  return n;
}

/** Every active employee tagged `T11-` is archived; returns how many went. */
export async function archiveT11Employees(w: Walk): Promise<number> {
  let n = 0;
  for (const e of await taggedEmployees(w.p)) if (await archiveEmployee(w, String(e.id))) n++;
  return n;
}

/** Every live service named `T11-…` is removed from its own form; returns how many went. */
export async function removeT11Services(w: Walk): Promise<number> {
  let n = 0;
  for (const r of (await storedRows(w.p, 'services')).filter((s) => String(s.name ?? '').startsWith('T11-')))
    if (await removeByForm(w, `/settings/services/${r.id}`, 'Удалить услугу', 'Удалить', 'Услуга удалена')) n++;
  return n;
}

/** Every live category named `T11-…` is removed on «Категории каталога» (after its services: a section with services may refuse). */
export async function removeT11Categories(w: Walk): Promise<number> {
  let n = 0;
  for (const c of (await storedRows(w.p, 'categories')).filter((r) => String(r.name ?? '').startsWith('T11-'))) {
    await go(w.p, '/settings/categories', 3000, 'Категории каталога');
    n += await removeListRows(w, 'Название категории', String(c.name).trim(), 'Удалить');
  }
  return n;
}

/** A random phone of the walk (+7 999 …): never a real studio client's number by intent. */
export const walkPhone = (): string => `7999${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;

/** The number shown over a preview counter label («новых», «уже есть», «с ошибкой»), or -1. */
export async function counter(p: Page, label: string): Promise<number> {
  const box = p.getByText(label, { exact: true }).first().locator('xpath=..');
  const t = await box.innerText().catch(() => '');
  const m = t.match(/(\d+)/);
  return m ? Number(m[1]) : -1;
}
