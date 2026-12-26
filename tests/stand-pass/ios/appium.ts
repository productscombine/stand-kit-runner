// The `app` of the iOS project (kit-ios-target-2112): the iOS app WebView of a booted simulator, as the shim page.ts, over an
// Appium XCUITest session opened by the WebdriverIO client (`remote`), in the app's WEBVIEW context. The session is one per
// playwright worker (the kit runs one worker) and stays open across the walks of a shard.
// Env, all from the runner (tests/stand-pass/ios/MACOS-JOB.md), never a key:
//   IOS_UDID        the simulator to walk on (scripts/screen-cases-ios.mjs --udid)
//   APPIUM_URL      the Appium server, default http://127.0.0.1:4723
//   IOS_BUNDLE_ID   the app, default pw.izzi.crm (the Debug simulator build, like the sim walk job)
//   IOS_APP         optional: the path of App.app; Appium installs it when given
// DRY RUN (IOS_DRY_WEBDRIVER_URL + IOS_DRY_URL): a throwaway chromedriver and headless Chrome stand in for Appium and the
// simulator, through the fetch client webdriver.ts; it proves a spec starts on the ios project and drives the shim, never a result.
import path from 'node:path';
import type { TestInfo } from '@playwright/test';
import { IosPage, type WebDriverClient } from './page';
import { onLogin, signOutIos } from './signin';
import { w3cSession } from './webdriver';

export const DEFAULT_BUNDLE_ID = 'pw.izzi.crm';
export const DEFAULT_APPIUM_URL = 'http://127.0.0.1:4723';
/** The address of the app's own page: Capacitor's scheme on iOS. */
export const APP_PAGE = 'capacitor://localhost';
/** The executable a desktop browser of the ios project would launch: none. A spec that asks for `page` fails here, loudly. */
export const NO_DESKTOP_BROWSER = '/ios-project-has-no-desktop-browser--the-spec-must-take-app-from-the-kit';

export const isDryIos = (env: NodeJS.ProcessEnv = process.env): boolean => Boolean(env.IOS_DRY_WEBDRIVER_URL);

/** Pure: the Appium capabilities of a walk on the simulator `IOS_UDID`. Throws when no udid is named. */
export function iosCapabilities(env: NodeJS.ProcessEnv = process.env): Record<string, unknown> {
  if (!env.IOS_UDID) throw new Error('ios: IOS_UDID is not set (node scripts/screen-cases-ios.mjs --udid <simulator udid>)');
  return {
    platformName: 'iOS',
    'appium:automationName': 'XCUITest',
    'appium:udid': env.IOS_UDID,
    'appium:bundleId': env.IOS_BUNDLE_ID || DEFAULT_BUNDLE_ID,
    ...(env.IOS_APP ? { 'appium:app': env.IOS_APP } : {}),
    'appium:noReset': true,
    'appium:newCommandTimeout': 900,
    'appium:simulatorStartupTimeout': 300_000, // the same five: a boot went past the 2 minutes the driver gives by default
    'appium:wdaLaunchTimeout': 600_000, // five simulators at once: a cold start of the driver took over seven minutes
    'appium:webviewConnectTimeout': 60_000,
    'appium:includeSafariInWebviews': false,
    // The simulator names the app to the web inspector by its process («process-App»), not by its bundle id: without this the driver
    // drops the app's own page. Every app is listed, so each context comes with its address and webviewContext takes ours by it.
    'appium:additionalWebviewBundleIds': ['*'],
    'appium:fullContextList': true,
    'appium:autoAcceptAlerts': true,
    'wdio:enforceWebDriverClassic': true,
  };
}

/** Pure: the dry run's capabilities: headless Chrome at a phone size, never the stand. */
export const dryCapabilities = (): Record<string, unknown> => ({
  browserName: 'chrome',
  'goog:chromeOptions': { args: ['--headless=new', '--no-sandbox', '--window-size=390,844'], ...(process.env.IOS_DRY_CHROME ? { binary: process.env.IOS_DRY_CHROME } : {}) },
});

/** Pure: an Appium server URL as WebdriverIO `remote` options. */
export function appiumOptions(url: string): { protocol: string; hostname: string; port: number; path: string } {
  const u = new URL(url);
  return { protocol: u.protocol.replace(':', ''), hostname: u.hostname, port: Number(u.port || (u.protocol === 'https:' ? 443 : 80)), path: u.pathname === '' ? '/' : u.pathname };
}

type Session = { driver: WebDriverClient & { getContexts?(): Promise<unknown>; switchContext?(name: string): Promise<unknown> }; close(): Promise<unknown> };

type Context = { id: string; url?: string };

/** Pure: the context of the app's own page. Another app's page is never it; a list of bare names carries no address, so the first WEBVIEW is taken. */
export function appContext(list: Context[]): string | null {
  const web = list.filter((c) => /^WEBVIEW/.test(c.id));
  return (web.find((c) => c.url === APP_PAGE || c.url?.startsWith(`${APP_PAGE}/`)) ?? web.find((c) => c.url === undefined))?.id ?? null;
}

/** Switch to the app's WEBVIEW context: Appium lists it once the WKWebView is inspectable (a Debug build). */
export async function webviewContext(driver: Session['driver'], { timeoutMs = 90_000, sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)), now = Date.now } = {}): Promise<string> {
  if (!driver.getContexts || !driver.switchContext) throw new Error('ios: the WebDriver client has no getContexts/switchContext (an Appium session is needed)');
  const end = now() + timeoutMs;
  for (;;) {
    const list = ((await driver.getContexts()) as Array<string | Context>).map((c) => (typeof c === 'string' ? { id: c } : c));
    const web = appContext(list);
    if (web) { await driver.switchContext(web); return web; }
    if (now() >= end) throw new Error(`ios: no WEBVIEW context after ${timeoutMs} ms (contexts: ${list.map((c) => [c.id, c.url].filter(Boolean).join(' ')).join(', ') || 'none'}); a Debug build makes the WKWebView inspectable`);
    await sleep(1000);
  }
}

let shared: Promise<Session> | null = null;

/** The one session of this worker: Appium through WebdriverIO, or the dry run's chromedriver through webdriver.ts. */
export function session(env: NodeJS.ProcessEnv = process.env): Promise<Session> {
  shared ??= (async (): Promise<Session> => {
    if (isDryIos(env)) {
      const d = await w3cSession(env.IOS_DRY_WEBDRIVER_URL!, dryCapabilities());
      return { driver: d, close: () => d.deleteSession() };
    }
    const name = 'webdriverio';
    let wdio: { remote: (o: Record<string, unknown>) => Promise<any> };
    try { wdio = await import(name); } catch { throw new Error('ios: the WebdriverIO client is not installed on this runner (npm i --no-save webdriverio@9, MACOS-JOB.md does it)'); }
    const b = await wdio.remote({ ...appiumOptions(env.APPIUM_URL || DEFAULT_APPIUM_URL), capabilities: iosCapabilities(env), logLevel: 'warn', connectionRetryTimeout: 720_000, connectionRetryCount: 0 });
    await b.setTimeouts(undefined, undefined, 120_000);
    await webviewContext(b);
    return { driver: b as Session['driver'], close: () => b.deleteSession() };
  })();
  return shared;
}

process.once('beforeExit', () => { if (shared) void shared.then((s) => s.close()).catch(() => {}); shared = null; });

/**
 * What a walk that found the app stuck leaves behind: which database of the device answers, a new one and each of the app's own by
 * name (opened, and one row read; the app's start waits for its own with no bound), and a fresh page for the walks after it.
 */
export async function storeLook(p: IosPage): Promise<string> {
  const said = await p.evaluate(async () => {
    const bound = (what: string, work: (done: (s: string) => void) => void) => new Promise<string>((ok) => {
      setTimeout(() => ok(`${what} no answer in 5 s`), 5000);
      try { work((s) => ok(`${what} ${s}`)); } catch (e) { ok(`${what} threw ${(e as Error).name}`); }
    });
    const look = (name: string) => bound(name, (done) => {
      const r = indexedDB.open(name);
      r.onerror = () => done(`refuses: ${r.error?.name}`);
      r.onblocked = () => done('is blocked');
      r.onsuccess = () => {
        const db = r.result, stores = [...db.objectStoreNames];
        if (!stores.length) { db.close(); done('opens'); return; }
        const n = db.transaction(stores[0], 'readonly').objectStore(stores[0]).count();
        n.onsuccess = () => { db.close(); done(`reads, ${n.result} rows`); };
        n.onerror = () => { db.close(); done(`does not read: ${n.error?.name}`); };
      };
    });
    const own = await Promise.race([indexedDB.databases().then((l) => l.map((d) => d.name ?? '')), new Promise<null>((ok) => { setTimeout(() => ok(null), 5000); })]);
    const lines = await Promise.all(['izzi-stand-pass-look', ...(own ?? []).filter((n) => n && n !== 'izzi-stand-pass-look')].map(look));
    const names = (s: Storage) => Object.keys(s).sort().join(', ') || 'nothing'; // names alone: a value may be a session
    return `${own ? '' : 'the list of databases does not come; '}${lines.join('; ')}; at ${location.pathname}; localStorage holds ${names(localStorage)}; sessionStorage ${names(sessionStorage)}`;
  }).catch((e) => `could not ask: ${String((e as Error)?.message ?? e).slice(0, 80)}`);
  await p.reload().catch(() => {});
  return `IndexedDB: ${said}. The page is loaded anew for the next walk`;
}

/**
 * The `app` of the ios project (kit.ts IOS_USE, beside ANDROID_USE; ios/playwright.config.ts). Each walk starts on the login form: a session an earlier walk
 * left is signed out through the app's own form (signin.ts), so the walk's own sign-in runs as on the other targets.
 * Prints `KIT START <spec> ios`, the line scripts/screen-cases-ios.mjs counts.
 */
// eslint-disable-next-line no-empty-pattern -- Playwright reads a fixture's dependencies from this pattern: none
export async function iosApp({}, use: (p: IosPage) => Promise<void>, info: TestInfo): Promise<void> {
  const env = process.env;
  const s = await session(env);
  const p = new IosPage(s.driver, { origin: env.IOS_DRY_URL || 'capacitor://localhost/' });
  if (isDryIos(env)) await p.goto(env.IOS_DRY_URL || 'about:blank');
  else {
    await webviewContext(s.driver);
    await p.start();
    if (!(await onLogin(p))) { const o = await signOutIos(p); if (!o.ok) throw new Error(`ios: the session of an earlier walk could not be signed out: ${o.note} | ${await storeLook(p)}`); }
  }
  console.log(`KIT START ${path.basename(info.file)} ios ${isDryIos(env) ? 'dry' : 'simulator'} ${p.url()}`);
  await use(p);
}
