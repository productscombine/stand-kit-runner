// release: the ONE `test` of the release kit (kit-merge-1-4-2112). Every spec imports it from here and carries the screens
// it walks as tags: `test('<title>', { tag: ['@screens-orders'] }, ...)`, each a unit id of docs/project-map.json, so a run
// can pick only the touched screens (shards.ts --screens). One spec file = one shard, named <folder>:<file stem>.
// THE WIDTH LOOP (widths.ts, kit-merge-1-4-p3-2212): each `test(...)` of a spec is registered once per width of KIT_WIDTHS
// (default own,320,412) as `<title> [own|w320|w412]`. A loop width is set on every page the walk opens: android through
// the WebView viewport over CDP (Emulation.setDeviceMetricsOverride on each page of chromium.connectOverCDP), web through
// the page viewport (every newContext of the browser fixture and of chromium/webkit.launch, and launchPersistentContext of
// both). A walk opens a browser in no other way: scripts/releaseWalkGroups.test.mjs names one that does. Each width writes its
// evidence to its own folder (widths.ts widthDir); the specs read that folder when they load, so one process runs ONE
// width (shards.ts and apk-full/passRun.ts start one per width) and a process given several is stopped before it starts.
// Before the walk it prints «KIT START <shard> <screens> device <width>». A DRY RUN (P58_CDP_URL + P58_DRY_URL: a throwaway
// desktop Chrome) proves the spec loads and the stand-in page answers at each width, prints «KIT START <shard> <screens>
// dry <width> css <innerWidth> <url>» and skips the walk: the specs read the stand from node too, so a dry walk would reach
// it. The emulator proof runs on the laptop.
import { test as base, chromium, webkit, type Browser, type BrowserContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { outDir } from '../standPass.ts';
import { KIT_HEIGHT, openWidthDir, parseWidths, widthLabel } from './widths.ts';

const KIT = path.dirname(fileURLToPath(import.meta.url));
const MAP = path.resolve(KIT, '../../../docs/project-map.json');
let units: Set<string> | null = null;
/** The unit ids of the project map. */
export const mapUnits = (): Set<string> => (units ??= new Set((JSON.parse(fs.readFileSync(MAP, 'utf8')).entries as { id: string }[]).map((e) => e.id)));

/** The shard of a spec file: <folder>:<file stem> (apk:passCrawl, apk-full:passFlows). */
export const shardOf = (file: string): string => `${path.relative(KIT, path.dirname(file)).split(path.sep).join('/')}:${path.basename(file).replace(/\.ts$/, '')}`;
export const isDry = (env = process.env): boolean => Boolean(env.P58_CDP_URL);
/** An android shard drives the APK's WebView over CDP (apk, apk-full); every other one is a web browser. */
export const isAndroid = (file: string): boolean => /^apk/.test(shardOf(file));

const WIDTHS = parseWidths();
const OUT_BASE = (process.env.KIT_OUT_BASE ||= outDir());
if (WIDTHS.length > 1 && !isDry()) throw new Error(`release kit: KIT_WIDTHS names ${WIDTHS.length} widths for one process, and each width has its own evidence folder: run one width per process (node --experimental-strip-types tests/stand-pass/release/shards.ts lists the commands, KIT_WIDTHS=<own|320|412>)`);
// the evidence folder of this process's width, before the spec's own modules read it
if (WIDTHS.length === 1) process.env.STAND_PASS_OUT = openWidthDir(OUT_BASE, WIDTHS[0]);

/** The width of the running test (0 = its own) and how it is set (cdp for the WebView, viewport for a browser). */
let current = 0;
let android = false;
/** The width the next browsers are opened at, and whether the walk drives the WebView (then no web browser of it is sized). */
export function walkAt(w: number, overCdp: boolean): void { current = w; android = overCdp; }
/** The options of a context with the loop width as its viewport; the own width and an android walk keep theirs. */
const atWidth = <T extends object>(o: T): T => (current && !android ? { ...o, viewport: { width: current, height: KIT_HEIGHT[current] ?? 900 } } : o);
const sessions: unknown[] = []; // a CDP override lasts while its session lives: kept for the test
/**
 * A walk that sets the size of the DEVICE itself (`wm size`): the width emulated over CDP lies over the device's own and either holds
 * against it or falls off at the first screenshot. It is taken off, and no later page of this walk gets one.
 */
export async function deviceSizes(): Promise<void> {
  current = 0;
  for (const s of sessions.splice(0) as { send(m: string): Promise<unknown> }[]) await s.send('Emulation.clearDeviceMetricsOverride').catch(() => {});
}
/** Set a loop width on one page and give back its window.innerWidth. */
export async function sizePage(page: Page, w: number, overCdp: boolean): Promise<number> {
  if (w) {
    if (overCdp) {
      const s = await page.context().newCDPSession(page);
      await s.send('Emulation.setDeviceMetricsOverride', { width: w, height: KIT_HEIGHT[w] ?? 900, deviceScaleFactor: 0, mobile: true });
      sessions.push(s);
    } else await page.setViewportSize({ width: w, height: KIT_HEIGHT[w] ?? 900 });
  }
  return page.evaluate(() => window.innerWidth);
}

/**
 * A WebKit context with no profile on disk refuses a file in the app's own store («Error preparing Blob/File data to be stored
 * in object store»), so no walk could make a paper in it. Each new context of WebKit is therefore opened on a profile of its
 * own in a temp folder, as Safari on a phone keeps one; the browser that opened it closes it.
 */
export async function keptWebkit(open: (dir: string, o: object) => Promise<BrowserContext>, o: object): Promise<BrowserContext> {
  if ('storageState' in o && (o as { storageState?: unknown }).storageState) throw new Error('release kit: a WebKit walk opens on a profile of its own and takes no storageState: sign in by the screen');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-webkit-'));
  const ctx = await open(dir, o);
  const blank = ctx.pages()[0];
  const more = ctx.newPage.bind(ctx);
  let given = !blank;
  ctx.newPage = async () => { if (given) return more(); given = true; return blank; };
  ctx.on('close', () => { fs.rm(dir, { recursive: true, force: true, maxRetries: 3 }, () => {}); });
  return ctx;
}

const sized = new WeakSet<object>();
function sizeBrowser(b: Browser): Browser {
  if (sized.has(b)) return b;
  sized.add(b);
  const open = b.newContext.bind(b);
  const kept = new Set<BrowserContext>();
  b.newContext = (async (o: Parameters<Browser['newContext']>[0] = {}) => {
    if (b.browserType().name() !== 'webkit') return open(atWidth(o));
    const ctx = await keptWebkit((dir, opts) => webkit.launchPersistentContext(dir, opts), o); // it is sized there
    kept.add(ctx); ctx.on('close', () => kept.delete(ctx));
    return ctx;
  }) as Browser['newContext'];
  const close = b.close.bind(b);
  b.close = (async (...a: Parameters<Browser['close']>) => { for (const c of [...kept]) await c.close().catch(() => {}); await close(...a); }) as Browser['close'];
  return b;
}
for (const type of [chromium, webkit]) {
  const launch = type.launch.bind(type);
  type.launch = (async (...a: Parameters<typeof type.launch>) => sizeBrowser(await launch(...a))) as typeof type.launch;
  const persistent = type.launchPersistentContext.bind(type);
  type.launchPersistentContext = (async (dir: string, o: Parameters<typeof type.launchPersistentContext>[1] = {}) => persistent(dir, atWidth(o))) as typeof type.launchPersistentContext;
}
const connect = chromium.connectOverCDP.bind(chromium);
chromium.connectOverCDP = (async (...a: Parameters<typeof chromium.connectOverCDP>) => {
  const b = await connect(...a);
  if (!current || !android || isDry()) return b;
  for (const ctx of b.contexts()) {
    for (const p of ctx.pages()) await sizePage(p, current, true).catch(() => {});
    ctx.on('page', (p) => void sizePage(p, current, true).catch(() => {}));
  }
  return b;
}) as typeof chromium.connectOverCDP;

const kit = base.extend<{ shard: void }>({
  browser: [async ({ browser }, use) => {
    const b = sizeBrowser(browser);
    await use(b);
    if (b.browserType().name() === 'webkit') await b.close().catch(() => {}); // the kept profiles are processes of their own
  }, { scope: 'worker' }],
  shard: [async ({}, use, info) => {
    const screens = info.tags.map((t) => t.replace(/^@/, ''));
    const bad = screens.filter((s) => !mapUnits().has(s));
    if (!screens.length || bad.length) throw new Error(`release kit: ${shardOf(info.file)} needs screen tags that are unit ids of docs/project-map.json (has ${screens.join(',') || 'none'})`);
    walkAt(Number(info.annotations.find((a) => a.type === 'kit-width')?.description ?? 0), isAndroid(info.file));
    process.env.STAND_PASS_OUT = openWidthDir(OUT_BASE, current);
    if (isDry()) {
      const browser = await connect(process.env.P58_CDP_URL!);
      const p = await (browser.contexts()[0] ?? (await browser.newContext())).newPage();
      if (process.env.P58_DRY_URL) await p.goto(process.env.P58_DRY_URL, { timeout: 60_000 });
      const css = await sizePage(p, current, android);
      console.log(`KIT START ${shardOf(info.file)} ${screens.join(',')} dry ${widthLabel(current)} css ${css} ${p.url()}`);
      await p.close().catch(() => {});
      info.skip(true, 'dry run: the spec started on the stand-in page at this width; the walk itself runs on the emulator');
    }
    console.log(`KIT START ${shardOf(info.file)} ${screens.join(',')} device ${widthLabel(current)}`);
    await use();
    sessions.length = 0;
  }, { auto: true }],
});

type Details = { tag?: string | string[]; annotation?: { type: string; description?: string } | { type: string; description?: string }[] };
const register = (title: string, a: Details | ((...x: any[]) => any), b?: (...x: any[]) => any) => {
  const details: Details = typeof a === 'function' ? {} : a;
  const body = (typeof a === 'function' ? a : b)!;
  const notes = details.annotation ? [details.annotation].flat() : [];
  // playwright takes a test's file from the frame that called `test`: skip this one, so the spec stays the test's file
  const capture = Error.captureStackTrace;
  Error.captureStackTrace = (o: object) => capture(o, kit);
  try {
    for (const w of WIDTHS) kit(`${title} [${widthLabel(w)}]`, { ...details, annotation: [...notes, { type: 'kit-width', description: String(w) }] }, body);
  } finally { Error.captureStackTrace = capture; }
};
/** The kit's `test`: the playwright test, registered once per width of the loop. */
export const test = Object.assign(register, kit) as unknown as typeof kit;
export { expect } from '@playwright/test';
