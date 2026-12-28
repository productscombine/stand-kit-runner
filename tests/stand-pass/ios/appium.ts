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

/** How long one ask for a session waits for the boot. On 26.12 a booted simulator was not seen as such in 5 minutes, and the next ask had its session at once. */
const BOOT_MS = 120_000;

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
    'appium:simulatorStartupTimeout': BOOT_MS,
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
export async function webviewContext(driver: Session['driver'], { timeoutMs = 300_000 /* an Intel Mac of GitHub showed no page after 90 s (run 52250080310) */, sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)), now = Date.now } = {}): Promise<string> {
  if (!driver.getContexts || !driver.switchContext) throw new Error('ios: the WebDriver client has no getContexts/switchContext (an Appium session is needed)');
  const from = now(), end = from + timeoutMs;
  for (;;) {
    const list = ((await driver.getContexts()) as Array<string | Context>).map((c) => (typeof c === 'string' ? { id: c } : c));
    const web = appContext(list);
    if (web) { await driver.switchContext(web); const took = Math.round((now() - from) / 1000); if (took >= 10) console.log(`ios: the page of the app came after ${took} s`); return web; }
    if (now() >= end) throw new Error(`ios: no WEBVIEW context after ${timeoutMs} ms (contexts: ${list.map((c) => [c.id, c.url].filter(Boolean).join(' ')).join(', ') || 'none'}); a Debug build makes the WKWebView inspectable`);
    await sleep(1000);
  }
}

/** A session; asked for one more time when the driver says the simulator did not boot, and only then. */
async function askSession<T>(ask: () => Promise<T>): Promise<T> {
  try { return await ask(); } catch (e) {
    if (!/did not finish booting/.test(String((e as Error)?.message ?? e))) throw e;
    console.log(`ios: the simulator did not finish booting in ${BOOT_MS / 1000} s, the session is asked for once more`);
    return ask();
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
    const b = await askSession(() => wdio.remote({ ...appiumOptions(env.APPIUM_URL || DEFAULT_APPIUM_URL), capabilities: iosCapabilities(env), logLevel: 'warn', connectionRetryTimeout: 720_000, connectionRetryCount: 0 }));
    await b.setTimeouts(undefined, undefined, 120_000);
    await webviewContext(b);
    return { driver: b as Session['driver'], close: () => b.deleteSession() };
  })();
  return shared;
}

process.once('beforeExit', () => { if (shared) void shared.then((s) => s.close()).catch(() => {}); shared = null; });

/**
 * What a walk that found the app stuck leaves behind: which database of the device answers, a new one and each of the app's own by
 * name (opened, and its rows counted; the app's start waits for its own with no bound). A base gets a minute: one that answers late is
 * another fault than one that never does.
 */
export async function storeLook(p: IosPage): Promise<string> {
  const said = await p.evaluate(async () => {
    const bound = (what: string, work: (done: (s: string) => void) => void) => new Promise<string>((ok) => {
      const at = Date.now();
      setTimeout(() => ok(`${what} no answer in 60 s`), 60_000);
      try { work((s) => { const n = Math.round((Date.now() - at) / 1000); ok(`${what} ${s}${n > 4 ? ` after ${n} s` : ''}`); }); } catch (e) { ok(`${what} threw ${(e as Error).name}`); }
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
  return `IndexedDB: ${said}`;
}

/** The app's process is stopped and started, as a person who swipes the app away and opens it. The page after it is a new one. */
export async function killAndOpen(p: IosPage, driver: Session['driver'], app: string = process.env.IOS_BUNDLE_ID || DEFAULT_BUNDLE_ID, wait?: Parameters<typeof webviewContext>[1]): Promise<void> {
  await driver.switchContext?.('NATIVE_APP'); // the page of the stopped app is gone, and a command sent into it hangs
  await driver.executeScript('mobile: terminateApp', [{ bundleId: app }]);
  await driver.executeScript('mobile: activateApp', [{ bundleId: app }]);
  await webviewContext(driver, wait);
  await p.start();
}

/**
 * The app stopped and started again, for the walks after a stuck one. The driver keeps a running app over its sessions (noReset), so
 * a stuck page met every later walk of the shard; loading the page anew did not cure it (26.12, build 4: three reds from one).
 * Says whether the new start came out of it and what each base then holds: that is the answer a person with a stuck app needs too.
 */
export async function relaunch(p: IosPage, driver: Session['driver'], app: string, wait?: Parameters<typeof webviewContext>[1]): Promise<string> {
  try {
    await killAndOpen(p, driver, app, wait);
    const held = await storeLook(p); // before the sign-out, which empties them
    if (await onLogin(p)) return `a new start of the app opens the login form (${held})`;
    const o = await signOutIos(p);
    return `${o.ok ? 'a new start of the app cures it, the account is signed out' : `a new start of the app does not cure it: ${o.note}`} (${held})`;
  } catch (e) { return `the app could not be started anew: ${String((e as Error)?.message ?? e).slice(0, 120)}`; }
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
    // the second walk after a hung one (IOS_APP_ANEW, runShard.mjs) meets no page of the first: the app is stopped and started
    if (env.IOS_APP_ANEW) await killAndOpen(p, s.driver, env.IOS_BUNDLE_ID || DEFAULT_BUNDLE_ID);
    else { await webviewContext(s.driver); await p.start(); }
    if (!(await onLogin(p))) { const o = await signOutIos(p); if (!o.ok) {
      // the walk stays red (a stuck app is never told as green), the ones after it get an app that was started anew
      const stuck = await storeLook(p);
      const after = await relaunch(p, s.driver, env.IOS_BUNDLE_ID || DEFAULT_BUNDLE_ID);
      // the public log shows 900 characters: the bases first, the page's words last
      throw new Error(`ios: the session of an earlier walk could not be signed out | stuck: ${stuck.split('; at /')[0]} | ${after.replace(/; at \/[^)]*/, '')} | ${o.note}`);
    } }
  }
  console.log(`KIT START ${path.basename(info.file)} ios ${isDryIos(env) ? 'dry' : 'simulator'} ${p.url()}`);
  await use(p);
}
