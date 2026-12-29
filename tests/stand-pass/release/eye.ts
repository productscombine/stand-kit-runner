// release: THE RECORDER of every step (kit-pictures-every-step-2712). It lies under the walks and no walk calls it: kitFetch.ts and the
// two configs of the kit load it into each process of playwright, where it wraps the acting methods of Playwright (Locator, Page, its
// keyboard, mouse and touchscreen); ios/page.ts puts the same recorder around the shim of the iPhone.
// An act is whatever may change the screen, not a method alone. The walks also move by a script in the page (pushState), press by the wire
// of the browser (CDP), by adb and by a word of the iPhone's driver: each of them passes here too (pageAct, wireAct, adbAct, COMMANDS).
// It is on only when KIT_EYE names a folder (ci/stand-runner/runner/runShard.mjs does, by the input «eye» of the workflow). Off = nothing
// is wrapped and nothing is loaded.
//
// WHAT IT KEEPS: <KIT_EYE>/<unit>/steps.jsonl, one row per act, and beside it the pictures <n>.jpg (<n>.png of a phone: the job makes
// them smaller, runner/eye.mjs). A row: { n, at, lane, unit, step, width, act, name, from, walk, url, picture, same, why, threw, ms }.
//
// WHEN: a picture shows the screen an act LEFT. It is taken just before the next act, or when the page is closed and at the end of a
// test: never right after a press. Less than LEAVE_MS between two acts: no picture and no question to the page, the row says «quick»,
// so nothing of the recorder stands between the two presses of a double press. Acts that go at the same time (two tabs) keep the
// distance they came with. No picture is waited for longer than WAIT_MS, and what goes wrong is a word in the row: nothing is thrown,
// said or counted in the walk. An act by adb waits for nothing (it is a sync call), so the picture before it is a sync one too. A unit whose
// recorder spent LIMIT_MS takes no more pictures.
//
// SECRETS: the text typed is written, but for a password, a one-time code and a card number, of which only the length is; a field that
// could not be looked at counts as one. What was typed into such a field is taken out of every later row too.
import { AsyncLocalStorage } from 'node:async_hooks';
import childProcess from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { adbPath } from '../standPass.ts';

export const LEAVE_MS = 400;
export const WAIT_MS = 3000;
export const LIMIT_MS = 60_000;
/** A look at an element is worth less than its picture: past this the row goes without the name. */
const LOOK_MS = 500;
/** So many pictures in a row that did not come in time: the screen gives none, and the walk stops waiting for them. */
const HUNG_MAX = 3;
/** The recorder's own calls of adb: taken before the module is wrapped. */
const { execFile, execFileSync } = childProcess;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

export type Seen = { name?: string; type?: string; auto?: string; id?: string; max?: number };
/** One screen an act is made on. `look` reads the element of the act (null = none there); `shootNow` is for the end of the process. */
export type Screen = {
  key: object;
  url: () => string;
  width: () => string | number;
  shoot: () => Promise<Buffer>;
  shootNow?: () => Buffer;
};
export type Act = {
  screen: Screen;
  verb: string;
  /** The locator or the place, in words. */
  on?: string;
  /** What was typed: written, or its length. */
  text?: string;
  look?: () => Promise<Seen | null>;
  /** A press held down and its release are one press: nothing comes between them. */
  hold?: 'down' | 'move' | 'up';
};
export type Row = {
  n: number; at: string; lane: string; unit: string; step: string; width: string | number; act: string; name?: string; from: string; walk?: string;
  url: string; picture: string | null; same?: true; why?: string; threw?: true; ms: number;
};
type Unit = { dir: string; name: string; n: number; spent: number; hung: number; hash: string; picture: string };
type Pending = { row: Row; screen: Screen; unit: Unit };
type Running = { came: number; go: number | null; gone: Promise<void> };
export type EyeOptions = {
  dir: string; lane: string;
  /** The unit and the step an act belongs to, asked at each act. */
  where: () => { unit: string; step: string };
  now?: () => number;
};

/** The words of a field that holds a secret, in its type, its names and the words around it. */
const SECRET = /passw|парол|one.?time|\botp\b|\bpin\b|(?:^|[^а-яё])код(?:$|[^а-яё])|\bcvc\b|\bcvv\b|\bcc-|card.?num|номер.{0,8}карт|current-password|new-password/i;
/** Pure: 13 to 19 digits that pass the check of a card number. */
export function isCard(text: string): boolean {
  const d = text.replace(/[\s-]/g, '');
  if (!/^\d{13,19}$/.test(d)) return false;
  return [...d].reverse().reduce((sum, c, i) => { const x = Number(c) * (i % 2 ? 2 : 1); return sum + (x > 9 ? x - 9 : x); }, 0) % 10 === 0;
}
/** Pure: may the text typed here stand in a row? A field nobody could look at says no. */
export function mayWrite(text: string, seen: Seen | null, on = ''): boolean {
  if (!seen || seen.max === 1) return false; // a box for one sign is a box of a code
  return !isCard(text) && ![seen.type, seen.auto, seen.id, seen.name, on].some((w) => w && SECRET.test(w));
}
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);
/** Pure: an address as a row holds it, with no query and no fragment. */
export const bare = (url: string): string => cut(String(url).replace(/[?#].*$/s, ''), 300);

/** What the page says of an element, as a body of a function with `e`: transpilers never touch a string, and the iPhone's driver takes one. */
export const LOOK = `if (!e || !e.getAttribute) return null;
  var a = function (n) { return e.getAttribute(n) || ''; };
  var words = function (s) { return String(s || '').replace(/\\s+/g, ' ').trim().slice(0, 80); };
  var field = /^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName), label = '';
  if (field && e.labels) for (var i = 0; i < e.labels.length; i++) label += ' ' + e.labels[i].textContent;
  return { name: words(a('aria-label') || (field ? label || a('placeholder') || a('title') || a('name') : e.textContent) || a('title')),
    type: field ? String(e.type || '') : '', auto: a('autocomplete'), max: e.maxLength > 0 ? e.maxLength : undefined,
    id: words([e.id, a('name'), a('placeholder'), label].join(' ')) };`;
const ofAll = new Function('els', `var e = els[0]; ${LOOK}`) as (els: any[]) => Seen | null;
const atPoint = new Function('at', `var e = document.elementFromPoint(at[0], at[1]); e = e && (e.closest('button,a,input,label,[role]') || e); ${LOOK}`) as (at: number[]) => Seen | null;
const inFocus = new Function(`var e = document.activeElement; if (!e || e === document.body || e.tagName === 'IFRAME') return null; ${LOOK}`) as () => Seen | null;

const OWN_FRAME = /[\\/](?:eye|kitFetch)\.ts|[\\/]ios[\\/]page\.ts|[\\/]node_modules[\\/]|node:|^\s*at (?:async )?(?:Promise|new Promise|native)/;
/** The frames of the walk that asked, nearest first, as «tests/stand-pass/x.ts:12», and their raw lines. */
function askedBy(): { from: string; walk?: string; lines: string[] } {
  const was = Error.stackTraceLimit;
  Error.stackTraceLimit = 50;
  const stack = String(new Error('asked').stack);
  Error.stackTraceLimit = was;
  const lines = stack.split('\n').slice(1).filter((l) => !OWN_FRAME.test(l) && /:\d+:\d+\)?$/.test(l));
  const places = lines.map((l) => {
    const [, file, line] = /\(?((?:file:\/\/)?[^()]+?):(\d+):\d+\)?$/.exec(l.trim().replace(/^at (?:async )?(?=[/f]|[A-Z]:)/, '')) ?? [];
    const full = !file ? '' : file.startsWith('file://') ? fileURLToPath(file) : file;
    const own = file ? path.relative(ROOT, full).split(path.sep).join('/') : '';
    return file ? `${/^\.\.|:/.test(own) ? path.basename(full) : own}:${line}` : '';
  }).filter(Boolean);
  const [from = '', walk] = [places[0], places.at(-1)];
  return { from, ...(walk && walk.replace(/:\d+$/, '') !== from.replace(/:\d+$/, '') ? { walk } : {}), lines };
}

/** The error of an act as the walk would have got it with no recorder: its own frames, and none of this file. */
function asBefore(e: unknown, lines: string[]): unknown {
  try {
    if (e instanceof Error && typeof e.stack === 'string') {
      const kept = e.stack.split('\n').filter((l) => !/^\s*at .*[\\/]release[\\/]eye\.ts:/.test(l));
      const has = kept.some((l) => /^\s*at /.test(l) && !OWN_FRAME.test(l));
      e.stack = [...kept, ...(has ? [] : lines)].join('\n');
    }
  } catch { /* a frozen error goes as it is */ }
  return e;
}

/** The first of the two: the work, or a word after `ms`. The late work is left alone and its error is heard by nobody. */
async function within<T>(ms: number, work: () => Promise<T>): Promise<{ got: T } | { why: string; late?: true }> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<{ why: string; late: true }>((r) => { timer = setTimeout(() => r({ why: `none in ${ms / 1000} s`, late: true }), ms); });
  const done = (async () => { try { return { got: await work() }; } catch (e) { return { why: reason(e) }; } })();
  try { return await Promise.race([done, late]); } finally { clearTimeout(timer); }
}
/** One line of an error, with no address in it. */
const reason = (e: unknown): string => cut(String((e as Error)?.message ?? e).split('\n')[0].replace(/https?:\/\/\S+/g, '<address>').replace(/\s+/g, ' ').trim() || 'no reason', 160);
const isPng = (b: Buffer) => b[0] === 0x89 && b[1] === 0x50;

export type Eye = ReturnType<typeof makeEye>;
export function makeEye({ dir, lane, where, now = () => performance.now() }: EyeOptions) {
  const units = new Map<string, Unit>();
  const inside = new AsyncLocalStorage<true>();
  const running = new Set<Running>();
  const secrets = new Set<string>();
  const clean = (s: string) => { let out = s; for (const x of secrets) out = out.replaceAll(x, '***'); return out; };
  let pending: Pending | null = null;
  let last = -Infinity;
  let held: object | null = null;

  /** The folder of a unit. The next process of the same unit goes on where the last one ended, its killed act included. */
  function unitOf(name: string): Unit {
    const own = name.replace(/[^\w.@-]+/g, '-').replace(/\.+$/, '') || 'none'; // «..» is no folder of a unit
    const was = units.get(own);
    if (was) return was;
    const at = path.join(dir, own);
    fs.mkdirSync(at, { recursive: true });
    const { rows, open } = rowsOf(at);
    if (open) { rows.push(open); fs.appendFileSync(path.join(at, STEPS), `${JSON.stringify(open)}\n`); }
    // the highest number, not the last one written: of two acts side by side the first may end last. A picture with no row counts too.
    const n = Math.max(0, ...rows.map((r) => r.n), ...fs.readdirSync(at).map((f) => Number(/^(\d+)\.(?:jpg|png)$/.exec(f)?.[1] ?? 0)));
    const u: Unit = { dir: at, name: own, n, spent: rows.reduce((s, r) => s + (r.ms || 0), 0), hung: 0, hash: '', picture: '' };
    units.set(own, u);
    return u;
  }

  function write(p: Pending, bytes: Buffer | null, why = ''): void {
    const { row, unit } = p;
    try { row.url = clean(bare(p.screen.url())); } catch { /* the page is gone: the address of its act stays */ }
    if (why) row.why = why;
    if (bytes?.length) {
      const hash = crypto.createHash('sha1').update(bytes).digest('hex');
      if (hash === unit.hash) { row.picture = unit.picture; row.same = true; } else {
        const name = `${row.n}.${isPng(bytes) ? 'png' : 'jpg'}`;
        fs.writeFileSync(path.join(unit.dir, name), bytes);
        Object.assign(unit, { hash, picture: name }); row.picture = name;
      }
    }
    row.ms = Math.round(row.ms * 10) / 10;
    fs.appendFileSync(path.join(unit.dir, STEPS), `${JSON.stringify(row)}\n`);
  }

  const stopped = (unit: Unit): string => (unit.spent >= LIMIT_MS ? `stopped: the recorder spent ${LIMIT_MS / 1000} s of this unit`
    : unit.hung >= HUNG_MAX ? `stopped: ${HUNG_MAX} pictures in a row did not come` : '');
  /** The row of the act that waits is closed: with a picture when `shoot`, else with the reason there is none. */
  async function close(p: Pending, why: string): Promise<void> {
    if (pending === p) pending = null;
    const { unit, screen } = p;
    let bytes: Buffer | null = null;
    let said = why || stopped(unit);
    if (!said) {
      const from = now();
      const r = await within(WAIT_MS, () => inside.run(true, screen.shoot));
      const took = now() - from; p.row.ms += took; unit.spent += took;
      if ('got' in r) { bytes = r.got; unit.hung = 0; } else { said = `no picture: ${r.why}`; if (r.late) unit.hung += 1; }
    }
    try { write(p, bytes, said); } catch { /* a full disk is no matter of the walk */ }
  }
  /** The same with nothing waited for: a picture only where one can be had at once (the phone's own). */
  function closeNow(p: Pending, none: string): void {
    if (pending === p) pending = null;
    const { unit, screen } = p;
    let bytes: Buffer | null = null; let said = stopped(unit) || (screen.shootNow ? '' : none);
    if (!said) {
      const from = now();
      try { bytes = inside.run(true, screen.shootNow!); } catch (e) { said = `no picture: ${reason(e)}`; }
      const took = now() - from; p.row.ms += took; unit.spent += took;
      unit.hung = bytes || took < WAIT_MS ? 0 : unit.hung + 1;
    }
    try { write(p, bytes, said); } catch { /* as above */ }
  }
  const quickly = (p: Pending, why = 'quick') => { if (pending === p) pending = null; try { write(p, null, why); } catch { /* as above */ } };

  /** The number, the time and the place of an act, as it is asked for. */
  function begin(): { asked: ReturnType<typeof askedBy>; row: Row; unit: Unit } {
    const asked = askedBy();
    const { unit: name, step } = where();
    const unit = unitOf(name);
    return { asked, unit, row: { n: (unit.n += 1), at: new Date().toISOString(), lane, unit: unit.name, step, width: '', act: '', from: asked.from, walk: asked.walk, url: '', picture: null, ms: 0 } };
  }
  function words(a: Act, row: Row, seen: Seen | null): void {
    let said = a.verb + (a.on ? ` ${a.on}` : '');
    if (a.text !== undefined) {
      if (mayWrite(a.text, seen, a.on)) said += ` = «${cut(a.text, 200)}»`;
      else { said += ` (${[...a.text].length} chars)`; if (a.text.length >= 4 && (seen || SECRET.test(a.on ?? ''))) secrets.add(a.text); }
    }
    row.act = clean(said);
    if (seen?.name && !(a.on ?? '').includes(seen.name)) row.name = clean(seen.name);
    row.width = a.screen.width();
  }
  /** An act is over: its row waits for the picture of what it left. */
  function ended(a: Act, row: Row, unit: Unit, seen: Seen | null, threw: boolean): void {
    try {
      if (threw) row.threw = true;
      words(a, row, seen);
      row.url = clean(bare(a.screen.url()));
      if (pending) quickly(pending); // another act went beside this one and ended first
      pending = { row, screen: a.screen, unit };
      fs.writeFileSync(path.join(unit.dir, LAST), JSON.stringify(row));
    } catch { /* the act is over, its row is not worth the walk */ }
  }

  /** An act that is a sync call (adb): it can wait for nobody, so the picture before it is had at once or not at all. */
  function actNow<T>(a: Act, run: () => T): T {
    if (inside.getStore()) return run();
    let made: ReturnType<typeof begin>;
    try { made = begin(); } catch { return run(); }
    if (pending) { if (running.size || now() - last < LEAVE_MS) quickly(pending); else closeNow(pending, 'no picture: the next act waits for nothing'); }
    let threw = true;
    try { const v = inside.run(true, run); threw = false; return v; } finally { last = now(); ended(a, made.row, made.unit, null, threw); }
  }

  function act<T>(a: Act, run: () => Promise<T>): Promise<T> {
    if (inside.getStore()) return run(); // a method of Playwright that is made of others is one act
    if (a.hold === 'move' && held === a.screen.key) { last = now(); return run(); }
    const came = now();
    let made: ReturnType<typeof begin>;
    try { made = begin(); } catch { return run(); }
    const { asked, row, unit } = made;
    const mine: Running = { came, go: null, gone: Promise.resolve() };
    // the one that came last before this one, when it is close or has not gone yet: it goes first whatever its picture costs
    const beside = [...running].reverse().find((r) => r.go === null || came - r.came < LEAVE_MS);
    const between = a.hold === 'up' && held === a.screen.key;
    const quick = Boolean(beside) || between || came - last < LEAVE_MS;
    const before = pending;
    let seen: Seen | null = null;
    const look = async (): Promise<void> => {
      if (!a.look) return;
      const from = now(); const r = await within(LOOK_MS, () => inside.run(true, a.look!)); const took = now() - from;
      row.ms += took; unit.spent += took;
      if ('got' in r && r.got) seen = r.got;
    };
    const go = (): Promise<T> => {
      mine.go = now();
      if (a.hold === 'down') held = a.screen.key;
      running.add(mine);
      const end = (threw: boolean) => {
        running.delete(mine); last = now();
        if (a.hold === 'up' && held === a.screen.key) held = null;
        ended(a, row, unit, seen, threw);
      };
      // a text whose field was not there yet is looked at now that it is: with no look only its length may stand in the row
      const late = a.text !== undefined && a.look && !seen ? look : null;
      let out: Promise<T>;
      try { out = inside.run(true, run); } catch (e) { end(true); throw asBefore(e, asked.lines); }
      return out.then(
        (v) => { if (!late) { end(false); return v; } return late().then(() => { end(false); return v; }); },
        (e) => { end(true); throw asBefore(e, asked.lines); },
      );
    };
    if (beside) {
      // both came together: this one leaves as long after the other as it came after it
      const wait = async () => {
        running.add(mine);
        await beside.gone;
        const left = (beside.go ?? came) + (came - beside.came) - now();
        if (left > 0) await new Promise((r) => setTimeout(r, left));
        // it came long enough after: the screen the other left is taken, as before any act
        if (came - beside.came >= LEAVE_MS && pending && now() - last >= LEAVE_MS) await close(pending, '');
      };
      if (beside.go !== null && beside.go - beside.came < 1) return go();
      const waited = wait(); mine.gone = waited.then(() => { mine.go ??= now(); });
      return waited.then(go);
    }
    if (quick) {
      if (before) quickly(before, between ? 'held' : 'quick');
      // a field is looked at even here: it is no press, and its text may be written only after a look
      if (a.text === undefined || !a.look || a.text.length <= 1) return go();
      running.add(mine); const looked = look(); mine.gone = looked;
      return looked.then(go);
    }
    running.add(mine);
    const ready = Promise.all([before ? close(before, '') : null, look()]).then(() => {});
    mine.gone = ready;
    return ready.then(go);
  }

  return {
    act,
    actNow,
    /** A page, a context or a browser is about to go: the screen its last act left is taken first, by the same law of 400 ms. */
    async leave(goes: (key: object) => boolean): Promise<void> {
      const p = pending;
      try { if (!p || inside.getStore() || running.size || !goes(p.screen.key)) return; } catch { return; }
      if (now() - last < LEAVE_MS) quickly(p); else await close(p, '');
    },
    /** The end of a test: the last screen, LEAVE_MS after its act at the earliest. */
    async end(): Promise<void> {
      const p = pending;
      if (!p || running.size) return;
      const left = LEAVE_MS - (now() - last);
      if (left > 0) await new Promise((r) => setTimeout(r, left));
      if (pending === p) await close(p, '');
      held = null;
    },
    /** The process ends: the row is written now, with a picture only where one can be had at once. */
    endNow(): void {
      if (pending) closeNow(pending, 'the process ended');
    },
  };
}

const STEPS = 'steps.jsonl';
const LAST = 'last-act';
/** The rows of a unit's folder as they were written, and the act whose process was killed before its row was closed: it stands in LAST alone. */
function rowsOf(dir: string): { rows: Row[]; open: Row | null } {
  const parse = (l: string): Row[] => { try { const r = JSON.parse(l); return Number.isInteger(r?.n) ? [r] : []; } catch { return []; } };
  const read = (f: string) => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch { return ''; } };
  const rows = read(STEPS).split('\n').flatMap(parse);
  const [open] = parse(read(LAST));
  return { rows, open: open && !rows.some((r) => r.n === open.n) ? { ...open, why: 'the process was killed' } : null };
}
/** All of them in the order the acts were asked for: of two side by side the first may end, and be written, last. */
export function readRows(dir: string): Row[] {
  const { rows, open } = rowsOf(dir);
  return [...rows, ...(open ? [open] : [])].sort((a, b) => a.n - b.n);
}

// ---------------------------------------------------------------- the classes of Playwright
type Any = Record<PropertyKey, any>;
const nameOf = (v: unknown): string => (typeof v === 'string' ? v : v && typeof v === 'object' ? path.basename(String((v as Any).name ?? '')) : '');
const files = (v: unknown): string => [v].flat().map((f) => path.basename(nameOf(f)) || 'a file').join(', ');
const choice = (v: unknown): string => cut(JSON.stringify(v) ?? '', 80);
const TYPED = new Set(['fill', 'type', 'pressSequentially', 'insertText']);
/** One sign pressed may be a sign of a code; a named key (Enter) is no secret. */
const signs = (key: string) => [...key].length === 1;
/** What the second (or first) argument of a method adds to its words. */
function detail(verb: string, v: unknown): { text?: string; more?: string } {
  if (TYPED.has(verb)) return { text: String(v ?? '') };
  if (verb === 'press') return signs(String(v)) ? { text: String(v) } : { more: ` ${String(v)}` };
  if (verb === 'setInputFiles') return { more: ` ${files(v)}` };
  if (verb === 'selectOption') return { more: ` ${choice(v)}` };
  if (verb === 'dispatchEvent') return { more: ` ${String(v)}` };
  return {};
}
const ACTS = ['click', 'dblclick', 'tap', 'fill', 'type', 'press', 'pressSequentially', 'check', 'uncheck', 'setChecked', 'selectOption', 'setInputFiles', 'clear', 'hover', 'dispatchEvent', 'dragTo', 'focus', 'blur', 'scrollIntoViewIfNeeded'];
/** A script given to the page. */
const SCRIPTS = ['evaluate', 'evaluateHandle', 'evaluateAll', '$eval', '$$eval', 'waitForFunction', 'addScriptTag'];
const MOVES = ['goto', 'reload', 'goBack', 'goForward'];
const MARK = Symbol.for('izzi.eye.wrapped');

/** A script that opens another screen, and one that presses, types or scrolls: the words of it that say so. */
const GOES = /\b(pushState|replaceState)\b|\bhistory\s*(?:\?\.|\.)\s*(back|forward|go)\b|\blocation\s*(?:\?\.|\.)\s*(assign|replace|reload)\b|\b(location)(?:\s*\.\s*(?:href|hash|search|pathname))?\s*=(?![=>])|\bwindow\s*\.\s*(open)\b/g;
const DOES = /\.\s*(click|submit|requestSubmit|focus|blur|scrollIntoView|scrollTo|scrollBy|scroll)\s*(?:\?\.\s*)?\(|\b(dispatchEvent)\b|\.\s*(scrollTop|scrollLeft|value|checked|innerHTML)\s*=(?![=>])|\b(classList)\s*\.\s*(?:add|remove|toggle)\b/g;
/** What cannot be read is no act, and no error of the walk. */
const words = <T>(ask: () => T): T | null => { try { return ask(); } catch { return null; } };
const asAddress = (v: unknown): string => (typeof v === 'string' && /^(?:\/|https?:)/.test(v) ? bare(v) : '');
/**
 * Pure: a script for the page in words, or '' when it only reads. Only words of the two lists above and an address are written: the rest of
 * a script, and what was handed to it, may be a password.
 */
export function pageAct(script: unknown, arg?: unknown): string {
  const own = typeof script === 'object' && script ? (script as Any).content ?? '' : String(script);
  const text = /\beval\b|\bFunction\s*\(/.test(own) ? `${own} ${JSON.stringify(arg) ?? ''}` : String(own); // a script whose argument is the script
  const said = (list: RegExp) => [...text.matchAll(list)].map((m) => m.slice(1).find(Boolean)!);
  const goes = said(GOES);
  const all = [...new Set([...goes, ...said(DOES)])];
  if (!all.length) return '';
  const first = () => { const from = text.search(GOES); return [...text.slice(from, from + 300).matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((m) => asAddress(m[2])).find(Boolean); };
  const to = goes.length ? [arg, ...(arg && typeof arg === 'object' ? Object.values(arg) : [])].map(asAddress).find(Boolean) ?? first() : '';
  return `${all.slice(0, 3).join(', ')}${to ? ` ${to}` : ''}`;
}

/** Pure: a word of the browser's own wire (CDP) that presses, types, opens or resizes, as an act; null when it does none of it. */
export function wireAct(method: string, o: Any = {}): Pick<Act, 'verb' | 'on' | 'text' | 'hold'> & { at?: number[] } | null {
  const verb = `wire ${method.split('.')[1]}`;
  const { x, y } = o.touchPoints?.[0] ?? o;
  const at = Number.isFinite(x) && Number.isFinite(y) ? [Number(x), Number(y)] : undefined;
  const on = at?.map(Math.round).join(',');
  if (method === 'Input.dispatchTouchEvent' || method === 'Input.dispatchMouseEvent') {
    const hold = /Start|Pressed/.test(o.type) ? 'down' : /Move/.test(o.type) ? 'move' : /End|Cancel|Released/.test(o.type) ? 'up' : undefined;
    return { verb: `wire ${o.type}`, on, hold, ...(hold === 'down' ? { at } : {}) };
  }
  if (method === 'Input.insertText') return { verb, text: String(o.text ?? '') };
  if (method === 'Input.dispatchKeyEvent') return String(o.key ?? '').length > 1 ? { verb: `wire ${o.type}`, on: String(o.key) } : { verb: `wire ${o.type}`, text: String(o.text ?? o.key ?? '') };
  if (/^Input\.(?!set|cancel)/.test(method)) return { verb, on };
  if (method === 'Page.navigate') return { verb, on: bare(String(o.url)) };
  if (/^Page\.(?:reload|navigateToHistoryEntry|setDocumentContent|bringToFront)$|^Network\.(?:emulateNetworkConditions|overrideNetworkState)|^Emulation\.(?:(?:set|clear)DeviceMetricsOverride|setEmulatedMedia|setPageScaleFactor)$/.test(method)) return { verb, on: o.width ? `${o.width}x${o.height}` : 'offline' in o ? `offline ${Boolean(o.offline)}` : undefined };
  const script = /^Runtime\.(?:evaluate|callFunctionOn)$/.test(method) ? pageAct(o.expression ?? o.functionDeclaration) : '';
  return script ? { verb: 'in the page:', on: script } : null;
}

/** What the phone may be told that changes its screen, whole or by its first words; anything else adb is asked only reads. */
const ADB_WHOLE = /^(?:input \S|svc \w+ \w|cmd connectivity airplane-mode \w|cmd (?:uimode|statusbar) \S|wm (?:size|density|user-rotation) \S|settings (?:put|delete) \S)/;
const ADB_WORDS = /^(?:am (?:start|force-stop|kill|broadcast)|pm (?:clear|enable|disable|install|uninstall)|monkey|reboot|install|uninstall)(?=[\s-]|$)\S*/;
/** Pure: a call of adb as an act, or null: it only reads, or is another program. With no `args` the first word is a line of a shell. */
export function adbAct(file: string, args?: string[]): Pick<Act, 'verb' | 'on' | 'text'> | null {
  const base = (f: string) => f.split(/[\\/]/).at(-1)!;
  const line = args ? [base(file), ...args].join(' ') : file.trim().replace(/^(?:"([^"]+)"|\S+)/, (all, quoted) => base(quoted ?? all));
  const [, told] = /^adb(?:\.exe)? (?:-[sPHt] \S+ |-[de] )*(.*)$/is.exec(line.replace(/\s+/g, ' ')) ?? [];
  for (const part of (told ?? '').replace(/^(?:shell|exec-out) /, '').split(/[;&|]+/)) {
    const said = part.replace(/['"]/g, '').trim().replace(/^(?:su \S+ |sh -c )+/, '');
    // the text a keyboard is sent has no field anybody looked at: its length alone
    const text = /^input (?:\w+ )?text (.*)$/.exec(said);
    if (text) return { verb: 'adb', on: 'input text', text: text[1] };
    const on = ADB_WHOLE.test(said) ? cut(said, 80) : ADB_WORDS.exec(said)?.[0];
    if (on) return { verb: 'adb', on };
  }
  return null;
}

/**
 * The call of the old method, from a text with no source map. Playwright names an act in its errors after the frame of its own method, and
 * its source maps give that frame the word that stands at the place of the call: `was.apply(...)` here made «locator.apply: Timeout» of a click.
 */
const through = new Function('was', 'self', 'args', `return was.apply(self, args);\n//# sourceURL=${path.join(path.dirname(fileURLToPath(import.meta.url)), 'eye.ts:act')}`) as (was: any, self: any, args: any[]) => any;

/** `proto[name]` becomes `make(this, args, the old one)`, once; a member the class has not got is left. */
function wrap(proto: Any | null | undefined, name: string, make: (self: any, args: any[], run: () => any) => any): void {
  const was = proto?.[name];
  if (typeof was !== 'function' || was[MARK]) return;
  const own = function (this: any, ...args: any[]) { return make(this, args, () => through(was, this, args)); };
  Object.defineProperty(own, 'name', { value: name }); (own as Any)[MARK] = true;
  Object.defineProperty(proto, name, { value: own, writable: true, configurable: true, enumerable: Object.prototype.propertyIsEnumerable.call(proto, name) });
}
const protoOf = (o: unknown): Any | null => (o ? Object.getPrototypeOf(o) : null);

export type PlaywrightWorld = {
  /** The width the walk was given, for a page that names none (a WebView). */
  width?: string;
  /** Is this page the screen of the phone? Then its picture is the phone's own. */
  phone?: (page: any) => boolean;
  adb?: Phone;
};
/** The phone: its own pictures, and the page of it that was seen last. */
export type Phone = { shoot: () => Promise<Buffer>; shootNow: () => Buffer; page?: Screen };

/**
 * Every call of adb a walk makes passes the module of node, whatever file made it: Back, a tap, the app stopped and started. The six ways
 * to start a program are wrapped there, once.
 */
export function wrapAdb(eye: Pick<Eye, 'actNow'>, phone: Phone, width = 'own', made: Any = childProcess): void {
  const alone: Screen = { key: phone, url: () => '', width: () => width, shoot: phone.shoot, shootNow: phone.shootNow };
  for (const name of ['execFileSync', 'spawnSync', 'execSync', 'execFile', 'spawn', 'exec']) {
    const was = made[name];
    if (typeof was !== 'function' || was[MARK]) continue;
    const by = (call: (...args: any[]) => any) => function (this: any, ...args: any[]) {
      const run = () => call.apply(this, args);
      const a = words(() => adbAct(String(args[0]), Array.isArray(args[1]) ? args[1].map(String) : undefined));
      return a ? eye.actNow({ screen: phone.page ?? alone, ...a }, run) : run();
    };
    const own = by(was) as Any;
    Object.defineProperty(own, 'name', { value: name }); own[MARK] = true;
    if (was[promisify.custom]) Object.defineProperty(own, promisify.custom, { value: by(was[promisify.custom]) });
    made[name] = own;
  }
  if (made === childProcess) syncBuiltinESMExports(); // the names an import took are live, and follow
}

/** Put the recorder around the classes of one Playwright. They are learned from its first browser: the package exports none of them. */
export function wrapPlaywright(eye: Eye, types: any[], world: PlaywrightWorld = {}): void {
  const screens = new WeakMap<object, Screen>();
  const screenOf = (page: any): Screen => {
    const was = screens.get(page); if (was) return was;
    const phone = Boolean(world.adb && world.phone?.(page));
    const s: Screen = {
      key: page,
      url: () => page.url(),
      width: () => (phone ? undefined : page.viewportSize()?.width) ?? world.width ?? 'own',
      // no caret is hidden and no animation is stopped: that would be a change in the page of the walk
      shoot: phone ? world.adb!.shoot : () => page.screenshot({ type: 'jpeg', quality: 60, scale: 'css', caret: 'initial', animations: 'allow', timeout: WAIT_MS }),
      ...(phone ? { shootNow: world.adb!.shootNow } : {}),
    };
    screens.set(page, s); if (phone && world.adb) world.adb.page = s; return s;
  };
  /** A script for the page: an act when it may change the screen, else the old call as it was. */
  const script = (page: any, on: string, fn: unknown, arg: unknown, run: () => any) => {
    const does = words(() => pageAct(fn, arg));
    if (does) return eye.act({ screen: screenOf(page), verb: 'in the page:', on: `${does}${on}` }, run);
    return asked(run);
  };
  /** The old call, its error with no frame of this file. */
  const asked = (run: () => any) => { const out = run(); return typeof out?.then === 'function' ? out.then(undefined, (e: unknown) => { throw asBefore(e, []); }) : out; };
  const place = (x: unknown, y: unknown) => `${Math.round(Number(x))},${Math.round(Number(y))}`;

  function learnPage(page: any): void {
    const P = protoOf(page); if (!P || P[MARK]) return;
    Object.defineProperty(P, MARK, { value: true });
    // a Frame is left alone: Playwright names an act in its errors by the frames of its own that lie together, and one of ours between them would
    // rename every act of a walk. No walk acts on a Frame (a test of scripts/kitEye.test.mjs holds it).
    for (const verb of MOVES) wrap(P, verb, (p, [url], run) => eye.act({ screen: screenOf(p), verb, ...(verb === 'goto' ? { on: bare(String(url)) } : {}) }, run));
    for (const verb of ACTS) wrap(P, verb, (p, [css, v], run) => {
      const { text, more = '' } = detail(verb, v);
      return eye.act({ screen: screenOf(p), verb, on: `${String(css)}${more}`, text, look: () => p.locator(css).evaluateAll(ofAll) }, run);
    });
    for (const verb of SCRIPTS) wrap(P, verb, (p, args, run) => { const [fn, arg] = verb.startsWith('$') ? args.slice(1) : args; return script(p, '', fn, arg, run); });
    wrap(P, 'dragAndDrop', (p, [a, b], run) => eye.act({ screen: screenOf(p), verb: 'drag', on: `${a} to ${b}` }, run));
    wrap(P, 'setContent', (p, _a, run) => eye.act({ screen: screenOf(p), verb: 'setContent' }, run));
    wrap(P, 'setViewportSize', (p, [size], run) => eye.act({ screen: screenOf(p), verb: 'setViewportSize', on: `${size?.width}x${size?.height}` }, run));
    wrap(P, 'emulateMedia', (p, [o], run) => eye.act({ screen: screenOf(p), verb: 'emulateMedia', on: choice(o) }, run));
    wrap(P, 'bringToFront', (p, _a, run) => eye.act({ screen: screenOf(p), verb: 'bringToFront' }, run));
    wrap(P, 'close', (p, _a, run) => eye.leave((k) => k === p).then(run));

    const L = protoOf(page.locator('body'));
    for (const verb of ACTS) wrap(L, verb, (l, args, run) => {
      const { text, more = '' } = detail(verb, args[0]);
      return eye.act({ screen: screenOf(l.page()), verb, on: `${String(l)}${verb === 'dragTo' ? ` to ${String(args[0])}` : more}`, text, look: () => l.evaluateAll(ofAll) }, run);
    });

    for (const verb of SCRIPTS) wrap(L, verb, (l, [fn, arg], run) => script(l.page(), ` on ${String(l)}`, fn, arg, run));

    const pageOf = (hand: any) => hand._page;
    for (const verb of ['press', 'type', 'insertText', 'down', 'up']) wrap(protoOf(page.keyboard), verb, (k, [v], run) => {
      const { text, more = '' } = detail(verb === 'down' || verb === 'up' ? 'press' : verb, v);
      const p = pageOf(k); if (!p) return run();
      return eye.act({ screen: screenOf(p), verb: `keyboard ${verb}${more}`, text, ...(text === undefined ? {} : { look: () => p.evaluate(inFocus) }) }, run);
    });
    for (const verb of ['click', 'dblclick', 'move', 'down', 'up', 'wheel']) wrap(protoOf(page.mouse), verb, (m, [x, y], run) => {
      const p = pageOf(m); if (!p) return run();
      const at = verb === 'down' || verb === 'up' ? undefined : place(x, y);
      return eye.act({ screen: screenOf(p), verb: `mouse ${verb}`, on: at, ...(/^(down|move|up)$/.test(verb) ? { hold: verb as 'down' } : {}), ...(/click/.test(verb) ? { look: () => p.evaluate(atPoint, [x, y]) } : {}) }, run);
    });
    wrap(protoOf(page.touchscreen), 'tap', (t, [x, y], run) => {
      const p = pageOf(t); return p ? eye.act({ screen: screenOf(p), verb: 'touch tap', on: place(x, y), look: () => p.evaluate(atPoint, [x, y]) }, run) : run();
    });
    // a file given to the window of the system: the chooser is a class of its own
    wrap(P, 'waitForEvent', (p, [event], run) => (event !== 'filechooser' ? run() : run().then((c: any) => {
      wrap(protoOf(c), 'setFiles', (f, [v], go) => eye.act({ screen: screenOf(f.page()), verb: 'choose files', on: files(v) }, go));
      return c;
    })));
  }
  const wires = new WeakMap<object, any>();
  const sent = (s: any, [method, o]: any[], run: () => any) => {
    const a = words(() => wireAct(String(method), o ?? {})); const p = wires.get(s);
    if (!a || !p) return asked(run);
    const { at, ...rest } = a;
    return eye.act({ screen: screenOf(p), ...rest, ...(rest.text !== undefined ? { look: () => p.evaluate(inFocus) } : at ? { look: () => p.evaluate(atPoint, at) } : {}) }, run);
  };
  function learnContext(ctx: any): void {
    if (!ctx) return;
    for (const p of ctx.pages()) learnPage(p);
    const C = protoOf(ctx);
    wrap(C, 'newPage', (_c, _a, run) => run().then((p: any) => { learnPage(p); return p; }));
    // the line of the app is cut or given back: a word of the whole window, and its screen tells it
    wrap(C, 'setOffline', (c, [off], run) => { const p = c.pages().at(-1); return p ? eye.act({ screen: screenOf(p), verb: 'setOffline', on: String(off) }, run) : run(); });
    wrap(C, 'newCDPSession', (_c, [target], run) => run().then((s: any) => { wires.set(s, typeof target.page === 'function' ? target.page() : target); wrap(protoOf(s), 'send', sent); return s; }));
    wrap(C, 'close', (c, _a, run) => eye.leave((k: any) => k.context() === c).then(run));
  }
  function learnBrowser(b: any): void {
    const B = protoOf(b);
    for (const ctx of b.contexts()) learnContext(ctx);
    wrap(B, 'newContext', (_b, _a, run) => run().then((c: any) => { learnContext(c); return c; }));
    wrap(B, 'newPage', (_b, _a, run) => run().then((p: any) => { learnContext(p.context()); learnPage(p); return p; }));
    wrap(B, 'close', (own, _a, run) => eye.leave((k: any) => k.context().browser() === own).then(run));
  }
  const safely = (learn: (x: any) => void) => (x: any) => { try { learn(x); } catch { /* another Playwright than the one known: no pictures */ } return x; };
  for (const type of types) {
    const T = protoOf(type);
    wrap(T, 'launch', (_t, _a, run) => run().then(safely(learnBrowser)));
    wrap(T, 'connect', (_t, _a, run) => run().then(safely(learnBrowser)));
    wrap(T, 'connectOverCDP', (_t, _a, run) => run().then((b: any) => { overCdp.add(b); return safely(learnBrowser)(b); }));
    wrap(T, 'launchPersistentContext', (_t, _a, run) => run().then(safely(learnContext)));
  }
}
const overCdp = new WeakSet<object>();

/** The picture of the phone itself: a screenshot over CDP drops the emulated width. */
const adbShots = (): Phone => {
  const args = ['exec-out', 'screencap', '-p']; const o = { timeout: WAIT_MS, maxBuffer: 1e8, encoding: 'buffer' as const };
  const whole = (b: Buffer) => { if (!isPng(b)) throw new Error('the phone gave no picture'); return b; };
  return {
    shoot: () => new Promise<Buffer>((ok, no) => { execFile(adbPath(), args, o, (e, out) => { try { if (e) throw new Error('adb gave no picture'); ok(whole(out)); } catch (x) { no(x); } }); }),
    shootNow: () => { try { return whole(execFileSync(adbPath(), args, { ...o, stdio: ['ignore', 'pipe', 'ignore'] })); } catch { throw new Error('adb gave no picture'); } },
  };
};

// ---------------------------------------------------------------- the shim of the iPhone (ios/page.ts)
type Shim = { driver: Any; url: () => string; viewport?: { width: number } | null };
const iosScreens = new WeakMap<object, Screen>();
/** `bare` is the driver under the recorder: its picture and its look are no commands of the walk. */
function iosScreen(p: Shim): Screen {
  const was = iosScreens.get(p); if (was) return was;
  const s: Screen = { key: p, url: () => p.url(), width: () => p.viewport?.width ?? 'own', shoot: async () => Buffer.from(String(await p.driver.takeScreenshot()), 'base64') };
  iosScreens.set(p, s); return s;
}
const COMMANDS: Record<string, string> = {
  navigateTo: 'goto', refresh: 'reload', back: 'goBack', elementClick: 'click', elementClear: 'clear', elementSendKeys: 'type', performActions: 'touch',
  activateApp: 'activateApp', terminateApp: 'terminateApp', launchApp: 'launchApp', closeApp: 'closeApp', background: 'background',
};
/** A word of the driver of the phone that only reads or keeps («mobile: source»); any other «mobile: …» is an act. */
const MOBILE_READS = /^mobile:\s*(?:get|list|query|is[A-Z]|active|device|viewport|source|battery|permission|pull|push|start|stop|perf|calibrate)/;
/** The words of a script of the driver that is an act, or ''. Its arguments may hold a typed text: only a place is written. */
export function mobileAct(script: unknown, args: unknown): string {
  const [, word] = /^mobile:\s*(\w+)/.exec(String(script)) ?? [];
  if (!word || MOBILE_READS.test(String(script))) return '';
  const { x, y } = ((args as Any[] | undefined)?.[0] ?? {}) as Any;
  return `${word}${Number.isFinite(x) && Number.isFinite(y) ? ` ${Math.round(x)},${Math.round(y)}` : ''}`;
}
const iosPages = new WeakMap<object, object>();
/**
 * One page of the iPhone: its keyboard, its finger, and each acting command of the driver. The driver itself is wrapped, not only the way to
 * it over the page: the app is stopped and started by the driver a walk holds beside its page (ios/appium.ts).
 */
export function eyeIosPage<P extends object>(page: P, on: Eye | null = theEye()): void {
  if (!on) return;
  const p = page as unknown as Shim & Any;
  for (const verb of ['press']) wrap(p.keyboard, verb, (_k, [v], run) => { const { text, more = '' } = detail('press', v); return on.act({ screen: iosScreen(p), verb: `keyboard press${more}`, text }, run); });
  for (const verb of ['click', 'move', 'down', 'up']) wrap(p.mouse, verb, (_m, [x, y], run) => on.act({ screen: iosScreen(p), verb: `mouse ${verb}`, on: verb === 'click' || verb === 'move' ? `${Math.round(x)},${Math.round(y)}` : undefined, ...(verb === 'click' ? {} : { hold: verb as 'down' }) }, run));
  const { driver } = p;
  iosPages.set(driver, p); // a driver lives over many walks, each with a page of its own: the last one is on the screen
  const screen = () => iosScreen(iosPages.get(driver) as Shim);
  try {
    // the text of a bare command has no field anybody looked at: its length alone
    for (const [name, verb] of Object.entries(COMMANDS)) wrap(driver, name, (_d, args, run) => on.act({ screen: screen(), verb: `driver ${verb}`, ...(name === 'navigateTo' ? { on: bare(String(args[0])) } : name === 'elementSendKeys' ? { text: String(args[1]) } : {}) }, run));
    wrap(driver, 'executeScript', (_d, [script, args], run) => { const does = words(() => mobileAct(script, args)); return does ? on.act({ screen: screen(), verb: 'driver', on: does }, run) : run(); });
  } catch { /* a driver that lets nothing be put on it: the acts of the page are still seen */ }
}
/** The classes of the shim, once, where they are made. `look` runs LOOK on the element of a locator. */
export function eyeIos({ Page, Locator, look }: { Page: any; Locator: any; look: (l: any) => Promise<Seen | null> }, on: Eye | null = theEye()): void {
  if (!on) return;
  for (const verb of MOVES) wrap(Page.prototype, verb, (p, [url], run) => on.act({ screen: iosScreen(p), verb, ...(verb === 'goto' ? { on: bare(String(url)) } : {}) }, run));
  for (const verb of ACTS) wrap(Locator.prototype, verb, (l, args, run) => {
    const { text, more = '' } = detail(verb, args[0]);
    return on.act({ screen: iosScreen(l.page), verb, on: `${iosWords(l.steps)}${more}`, text, look: () => look(l) }, run);
  });
  const script = (p: Shim, where: string, [fn, arg]: any[], run: () => any) => { const does = words(() => pageAct(fn, arg)); return does ? on.act({ screen: iosScreen(p), verb: 'in the page:', on: `${does}${where}` }, run) : run(); };
  for (const verb of SCRIPTS) {
    wrap(Page.prototype, verb, (p, args, run) => script(p, '', args, run));
    wrap(Locator.prototype, verb, (l, args, run) => script(l.page, ` on ${iosWords(l.steps)}`, args, run));
  }
}
/** Pure: the steps of a locator of the shim, in the words of Playwright. */
export function iosWords(steps: Any[]): string {
  const pat = (p: Any | undefined) => (!p ? '' : p.re !== undefined ? `/${p.re}/${p.f}` : `'${p.s}'`);
  return steps.map((s) => {
    if (s.k === 'role') return `getByRole('${s.role}'${s.name ? `, { name: ${pat(s.name)} }` : ''})`;
    if (s.k === 'css' || s.k === 'xpath') return `locator('${s.s}')`;
    if (s.k === 'nth') return s.n === 0 ? 'first()' : s.n === -1 ? 'last()' : `nth(${s.n})`;
    if (s.k === 'has' || s.k === 'or') return `${s.k}(${iosWords(s.steps)})`;
    if (s.k === 'testid') return `getByTestId('${s.t}')`;
    if (/^has/.test(s.k)) return `filter({ ${s.k}: ${pat(s.t)} })`;
    return `getBy${s.k[0].toUpperCase()}${s.k.slice(1)}(${pat(s.t)})`;
  }).join('.');
}

// ---------------------------------------------------------------- one recorder of a process
const ONE = Symbol.for('izzi.eye');
const shared = globalThis as unknown as Record<symbol, Eye | null | undefined>;
/** The recorder of this process, or null when KIT_EYE names no folder. The first call puts it around Playwright. */
export function theEye(env = process.env): Eye | null {
  if (shared[ONE] !== undefined) return shared[ONE]!;
  if (!env.KIT_EYE) return null;
  try {
    // the walks' own instance of the package; a process that walks nothing never gets here
    const { chromium, webkit, test } = createRequire(path.join(ROOT, 'package.json'))('@playwright/test');
    const info = () => { try { return test.info(); } catch { return null; } };
    const beside = () => (Number(env.TEST_PARALLEL_INDEX ?? 0) > 0 ? `@w${env.TEST_PARALLEL_INDEX}` : ''); // two workers never write one folder
    const eye = makeEye({
      dir: env.KIT_EYE, lane: env.KIT_EYE_LANE || 'hand',
      where: () => { const t = info(); const spec = t?.file ? path.basename(t.file).replace(/^ntwalk-|(?:\.spec)?\.ts$/g, '') : 'start'; return { unit: `${env.KIT_EYE_UNIT || spec}${beside()}`, step: [env.KIT_EYE_STEP, env.KIT_EYE_UNIT && !env.KIT_EYE_STEP?.endsWith(`:${spec}`) ? spec : '', t?.title].filter(Boolean).join(' ') }; },
    });
    const onPhone = /app$/.test(env.KIT_EYE_LANE ?? '') && !env.P58_CDP_URL;
    const adb = onPhone ? adbShots() : undefined; const width = env.KIT_WIDTH?.replace(/^w/, '') || undefined;
    if (adb) wrapAdb(eye, adb, width);
    wrapPlaywright(eye, [chromium, webkit], { width, ...(adb ? { adb, phone: (p: any) => overCdp.has(p.context().browser()) } : {}) });
    process.on('exit', () => eye.endNow());
    shared[ONE] = eye;
  } catch { shared[ONE] = null; }
  return shared[ONE]!;
}
/** The end of a test of the kit (kit.ts): a page the next walk goes on with is closed by nobody. */
export const eyeEnd = async (): Promise<void> => { await shared[ONE]?.end(); };

theEye();
