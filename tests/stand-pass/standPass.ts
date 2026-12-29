// The one resolver of the stand-pass walks (test-speed-2411 part 1, CTO V1): where an account is read from and where a
// walk writes its evidence. No laptop path and no account value lives in this folder: the lock
// scripts/standPassLock.test.mjs is red on a drive-letter path or a password-shaped literal under tests/stand-pass.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WS } from '../../scripts/lib/workspacePaths.mjs';
import { standAccountPassword } from '../../scripts/lib/standAccountPassword.mjs';

/** This folder. The repo is ESM ("type": "module"): the CommonJS folder global does not exist here (tester 7013 on #4669). */
const HERE = path.dirname(fileURLToPath(import.meta.url));

/** The folder of the account files: STAND_PASS_SECRETS, or <secrets>/stand-pass of the workspace module. */
export const accountsDir = (env = process.env): string => env.STAND_PASS_SECRETS || `${WS.secrets}/stand-pass`;

export type StandAccount = { email: string; password: string; userId?: string; studioId?: string };

/**
 * What an account file holds, with the password that works on the stand the switch names: the file's on the old stand, the
 * logins ledger's on the new one (scripts/lib/standAccountPassword.mjs). Every other field is kept.
 */
export const withStandPassword = (a: StandAccount, env = process.env): StandAccount =>
  (a?.password ? { ...a, password: standAccountPassword({ email: a.email, id: a.userId, password: a.password }, { env }).password } : a);

/** An account by its file name (`ntowner2` reads <accountsDir>/ntowner2.json). A missing file names the path, never a value. */
export function standAccount(name: string, env = process.env): StandAccount {
  const file = path.join(accountsDir(env), `${name}.json`);
  if (!fs.existsSync(file)) throw new Error(`stand-pass: no account file ${file} (put it there or point STAND_PASS_SECRETS at its folder)`);
  const a = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!a?.email || !a?.password) throw new Error(`stand-pass: ${file} has no email or password field`);
  return withStandPassword(a, env);
}

/** The evidence folder: STAND_PASS_OUT, or test-results/stand-pass in the repo. Created on first use. */
export function outDir(env = process.env): string {
  const d = env.STAND_PASS_OUT || path.resolve(HERE, '../../test-results/stand-pass');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

/** A file in the evidence folder (walk results, screenshots, the state one walk leaves for the next). */
export const evidence = (name: string): string => path.join(outDir(), name);

/** adb: ADB, or platform-tools of ANDROID_HOME / ANDROID_SDK_ROOT, or `adb` on PATH. */
export function adbPath(env = process.env): string {
  if (env.ADB) return env.ADB;
  const sdk = env.ANDROID_HOME || env.ANDROID_SDK_ROOT;
  return sdk ? path.join(sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb') : 'adb';
}

/**
 * The walks that share one order (tester 2031 on #4673): p77 phase a makes it and writes its id here, the later phases of
 * p77 read it, and p77 b3 closes it (handover, salary, payout). The order of the walks is fixed by WALK_ORDER;
 * scripts/standPassLock.test.mjs holds it. The video walk p77v read it too until 16.12: as an android case of the
 * screen-cases runner it is walked ALONE, with no p77 a before it, so it makes and removes an order of its own (lead round
 * 2 of screen-cases-android-on-1612, Q1 «A»). It keeps its place before b3 in WALK_ORDER, which the lock still holds.
 */
export const SHARED_ORDER_FILE = 'p77-state.json';

/**
 * What the seed of a kit shard did (sharedSeed.ts, kit-shard-p77-seed-2212): a shard with a reader that runs before p77 a gets
 * the client, car and order of p77 a made through the stand API, and SHARED_ORDER_FILE written in p77 a's shape.
 */
export const SEED_REPORT_FILE = 'p77-seed.json';

/** The runner order of the walks: a walk id is the spec name without «ntwalk-», plus the P72_PHASE of p77. */
/**
 * The part 8 walks (nativelead 2970) read the same order: the list, the stage checklist, documents, media and the contract
 * compose (on an order of its own for the client of p77 a: p77 a signs the shared one itself) stand after p77 a, the addendum and the inspection completion after
 * p77 a2, and the handover act after p77 b3 closed the order.
 * ord-list (its new screens, orders-views-1312) reads the shared order before its inspection is done (p77 a2): the new board must refuse to move it.
 * The part 9 walks (nativelead 2974) read only the client of p77 a, so they stand after it; the visit walks keep their own
 * order: bkg-new-gap counts the visits before bkg-new adds one, and bkg-detail opens the visit bkg-new made.
 * The part 10 walks (nativelead 348) read no shared order; their write walks change the catalog and the stage library of the
 * pair studio (each removes its own T10 rows), so they stand after the whole p77 chain: no order of p77 is built on them.
 * The part 11 walks (nativelead 356, 357) read no shared order either; they change studio-wide settings (each put back in a
 * finally block) and import rows (each removed or archived after, tagged T11), so they stand after the part 10 walks.
 * The part 12 walks (nativelead 2996, sh-*) read only the client of p77 a (the two document walks make and remove an order
 * of their own) and put back every studio-wide value they change (name, Sunday hours, brand colour, logo, the seat 2
 * password), so they stand last, after the part 11 walks.
 * The iPhone rows of release 1.5 (cli-wizard, cli-touch, cli-offline-kill, photo-sent) make clients and orders of their own.
 * The walk by a person's eye (person) goes where its goal leads, so nothing stands after it.
 */
export const WALK_ORDER = [
  'p77 a', 'ord-list', 'ord-list-seat2', 'ord-stagechk', 'ord-stagechk-bad', 'ord-docs', 'ord-media', 'ord-contract-compose',
  'cli-list', 'cli-list-seat2', 'cli-detail', 'cli-detail-bad', 'bkg-new-gap', 'bkg-new', 'bkg-detail', 'bkg-detail-bad',
  'p77 a2', 'ord-addendum', 'ord-insp-complete', 'p77 b0', 'p77 b1', 'p77 b2', 'p77v', 'p77 b3', 'ord-handover',
  'p77m', 'p77o', 'p77s', 'p77t',
  'set-svc-list', 'set-svc-new', 'set-svc-bad', 'set-cat-list', 'set-cat-new', 'set-bay-list', 'set-bay-new', 'set-bay-bad',
  'set-mst-list', 'set-mst-new', 'set-mst-id', 'set-role-list', 'set-role-list-seat2', 'set-role-new', 'set-role-bad',
  'set-spec-list', 'set-spec-new', 'set-spec-bad', 'set-emp-new', 'set-emp-form', 'set-stg-lib',
  'set-fnl', 'set-cwk', 'set-omn', 'set-doc', 'set-doc-seat2', 'set-cls', 'set-exp', 'set-exp-seat2', 'set-imp',
  'set-imp-cli', 'set-imp-svc', 'set-imp-emp', 'set-ins', 'set-ins-tpl', 'set-ins-tpl-edit', 'set-ins-dmg', 'set-syn',
  'set-upl', 'set-sup', 'set-sup-seat2',
  'sh-auth-inv', 'sh-auth-inv-in', 'sh-auth-sel', 'sh-auth-rec', 'sh-shl-root', 'sh-shl-wild', 'sh-shl-wild-out',
  'sh-onb-ent', 'sh-onb-all', 'sh-onb-stp', 'sh-ntf-lst', 'sh-ntf-go', 'sh-doc-anx', 'sh-doc-ref',
  'sh-stu-red-an', 'sh-stu-red-pay', 'sh-stu-red-off', 'sh-set-acc', 'sh-set-stu', 'sh-set-stu-hours', 'sh-set-stu-pts',
  'sh-set-sec', 'sh-set-app',
  'cli-wizard', 'cli-touch', 'cli-offline-kill', 'photo-sent',
  'person'
];

/** The state the walks share. Missing = {}. */
export function sharedState(): Record<string, any> {
  try { return JSON.parse(fs.readFileSync(evidence(SHARED_ORDER_FILE), 'utf8')); } catch { return {}; }
}

/** Merges into the shared state (p77 writes the order id, b3 the mark that it closed the order). */
export function setSharedState(patch: Record<string, unknown>): void {
  fs.writeFileSync(evidence(SHARED_ORDER_FILE), JSON.stringify({ ...sharedState(), ...patch }, null, 1));
}

/**
 * A walk's read of the shared state, printed for the runner (sharedSeed.ts sharedReadsOf): which field, its value, and who
 * wrote it (the seed of the shard, or p77 a, which overwrites the seed's values when it runs). The dry run of a shard proves by these lines that its walk starts with the state.
 */
function noteShared(walk: string, field: string, value: unknown): void {
  let seeded: Record<string, unknown> | null = null;
  try { seeded = JSON.parse(fs.readFileSync(evidence(SEED_REPORT_FILE), 'utf8')).state ?? {}; } catch { /* no seed */ }
  const from = seeded && (seeded[field] ?? null) === (value ?? null) ? 'seed' : 'p77 a';
  console.log(`KIT SHARED ${walk} ${field}=${String(value ?? '').replace(/\s+/g, '_')} (${from})`);
}

/** No order = p77 a has not run; an order b3 closed = this walk ran after b3. Both are named failures, never a walk on the wrong order. */
function mustBeOpen(walk: string, oid: unknown, closedBy: unknown): string {
  if (!oid) throw new Error(`stand-pass: ${walk}: no shared order in ${SHARED_ORDER_FILE}; run «p77 a» first (WALK_ORDER)`);
  if (closedBy) throw new Error(`stand-pass: ${walk}: the shared order ${oid} was closed by «${closedBy}»; ${walk} runs before it (WALK_ORDER)`);
  noteShared(walk, 'oid', oid);
  return String(oid);
}

/** The shared order for a walk that needs it open. */
export function sharedOpenOrder(walk: string): string {
  const s = sharedState();
  return mustBeOpen(walk, s.oid, s.closedBy);
}

/** The shared order, open and with its contract SIGNED: the seed fails, with the reason, when it could not sign it. */
export function sharedSignedOrder(walk: string): string {
  const s = sharedState();
  return mustBeOpen(walk, s.oid, s.closedBy);
}

/**
 * The order for a walk that needs it closed (the handover act), its contract signed: the seed's second order when the shard
 * also holds walks of an open one, else the shared order, which p77 b3 or the seed must have closed. Both misses are named.
 */
export function sharedClosedOrder(walk: string): string {
  const s = sharedState();
  if (s.closedOid) { noteShared(walk, 'oid', s.closedOid); return s.closedOid; } // the seed made one of its own: walks of an open order stand beside
  if (!s.oid) throw new Error(`stand-pass: ${walk}: no shared order in ${SHARED_ORDER_FILE}; run «p77 a» first (WALK_ORDER)`);
  if (!s.closedBy) throw new Error(`stand-pass: ${walk}: the shared order ${s.oid} is still open; ${walk} runs after «p77 b3» (WALK_ORDER)`);
  noteShared(walk, 'oid', s.oid);
  return s.oid;
}

/** The client name p77 a (or the shard's seed) gave the shared order, or null (an older state file). */
export function sharedClient(walk = 'walk'): string | null {
  const c = sharedState().client;
  const client = typeof c === 'string' ? c : null;
  noteShared(walk, 'client', client);
  return client;
}

/** The same client for a walk of SEAT 2: a seat sees only the clients of its own orders, so the seed puts it on this one. */
export function sharedSeatClient(walk = 'walk'): string | null {
  const c = sharedState().client;
  const client = typeof c === 'string' ? c : null;
  noteShared(walk, 'client', client);
  return client;
}

/** The id of the client's planned visit the seed made, or null: outside a kit shard «bkg-new» plans it (WALK_ORDER). */
export function sharedVisit(walk = 'walk'): string | null {
  const v = sharedState().visit;
  const visit = typeof v === 'string' ? v : null;
  noteShared(walk, 'visit', visit);
  return visit;
}
