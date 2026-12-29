// The kit (kit-android-target-2112, CPO ruling cpo 859 tests-parallel-2112 step 1): ONE spec code, TWO targets. A walk asks
// for `app`, the page of the app, and never for a browser page by itself:
//   project «web»      app = the desktop browser page of the config (the walks as they ran before);
//   project «android»  app = the app WebView, android.ts openWebView (adb forward + connectOverCDP), signed in through
//                      the app's own form (android.ts signInNative), never a desktop page.
//   project «ios»      app = the iOS app WebView of a simulator through the WebDriver shim (ios/page.ts over Appium XCUITest,
//                      ios/appium.ts iosApp), signed in through the app's own form (ios/signin.ts signInIos); its config is
//                      ios/playwright.config.ts (IOS_USE), and what it may run is ios/targets.ts (kit-ios-target-2112).
// The android value is a fixture FUNCTION set in the project's `use` (playwright.config.ts ANDROID_USE): the web default
// asks for the browser page, the android one does not, so the android project never launches a desktop browser.
// What a target may run is the map's `targets` field (screen-cases.json, rules in scripts/lib/screenCasesQueue.mjs): a web
// `android-only` case is skipped on web WITH its reason; an android `native-only` step stops the walk as a named «case not
// exercised on android» (NativeOnlyStop below), never a silent skip.
import { test as base, type Page, type TestInfo } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NATIVE_ONLY, targetOf } from '../../scripts/lib/screenCasesQueue.mjs';
import { loginViaUi } from '../e2e/helpers/loginViaUi';
import { IOS_NEEDS } from '../../scripts/screen-cases-ios.mjs';
import { eyeEnd } from './release/eye.ts';
import { adb, deviceThere, grantAppPermissions, isDry, isNative as isAndroidWebView, openWebView, signInNative } from './android';
import { iosApp, isDryIos, NO_DESKTOP_BROWSER } from './ios/appium';
import type { IosPage } from './ios/page';
import { signInIos } from './ios/signin';
import { IOS_TARGETS } from './ios/targets';

/** The app page of the iOS project: the shim (ios/page.ts IosPage marks itself `isIos`), never a Playwright page. */
export const isIos = (p: unknown): boolean => (p as { isIos?: unknown } | null)?.isIos === true;
/** The page is an app WebView (android over CDP, or the iOS shim), not a browser page: the walk helpers take the app's steps. */
export const isNative = (p: Page): boolean => isAndroidWebView(p) || isIos(p);

const HERE = path.dirname(fileURLToPath(import.meta.url));
export type KitTarget = 'web' | 'android' | 'ios';
type Case = { id: string; spec: string; targets?: Record<string, string> };
let mapCache: Case[] | null = null;
const mapCases = (): Case[] => (mapCache ??= JSON.parse(fs.readFileSync(path.join(HERE, 'screen-cases.json'), 'utf8')).cases as Case[]);

/** The target of a test: its project's name (`web`, `android` or `ios`); any other project is the web one. */
export const targetOfTest = (info: TestInfo): KitTarget => (info.project.name === 'ios' ? 'ios' : info.project.name === 'android' ? 'android' : 'web');

/** The fixture pick: which page a target's `app` is. Pure, for the unit test (scripts/screenCasesAndroid.test.mjs). */
export const APP_FIXTURE: Record<KitTarget, string> = { web: 'the desktop browser page (Playwright page)', android: 'the app WebView (android.ts openWebView over CDP)', ios: 'the iOS app WebView through the WebDriver shim (ios/appium.ts iosApp over Appium XCUITest)' };

/** The android `app`: the app WebView, its runtime permissions granted by adb first. A dry run closes its stand-in page after. */
export async function androidApp({}, use: (p: Page) => Promise<void>, info: TestInfo): Promise<void> {
  grantAppPermissions();
  const { p } = await openWebView();
  console.log(`KIT START ${path.basename(info.file)} android ${isDry() ? 'dry' : 'device'} ${p.url()}`);
  await use(p);
  if (process.env.P58_DRY_URL) await p.close().catch(() => {});
}

/** The `use` of the android project in playwright.config.ts: `app` replaced by the WebView fixture. */
export const ANDROID_USE = { app: androidApp } as Record<string, unknown>;

/**
 * The `use` of the ios project in ios/playwright.config.ts: `app` replaced by the shim fixture (ios/appium.ts iosApp, which
 * asks for no fixture, like androidApp), and a desktop browser that cannot start (a spec on `page` fails named).
 */
export const IOS_USE = { app: iosApp, launchOptions: { executablePath: NO_DESKTOP_BROWSER } } as Record<string, unknown>;

/** Pure: may a spec run on ios? ios/targets.ts: true, or «needs: <kind> ...», the reason it is skipped with. */
export function iosTargetOf(spec: string, targets: { specs: Record<string, true | string> } = IOS_TARGETS as { specs: Record<string, true | string> }): { run: boolean; why: string | null } {
  const v = targets.specs[spec];
  if (v === true) return { run: true, why: null };
  return { run: false, why: typeof v === 'string' ? v : `${spec} has no entry in tests/stand-pass/ios/targets.ts (node scripts/screen-cases-ios.mjs targets --write)` };
}

/**
 * The start of the app under test has its own time: without it the first walk of a job pays for the start of the device out of its
 * own ceiling (the iPhone driver takes minutes). The android and ios functions of `use` inherit it; written in `use` it does nothing.
 */
export const APP_START_MS = 900_000;
export const test = base.extend<{ app: Page; kitGate: void }>({
  // the web default: the browser page of the project. An option, so the android project replaces it in its `use`.
  app: [async ({ page }, use, info) => { console.log(`KIT START ${path.basename(info.file)} web ${info.project.name}`); await use(page); }, { option: true, timeout: APP_START_MS }],
  // before any page: may this case run on this target? A web android-only case and an android run with no device are skipped
  // with their reason (the list reporter prints it); a spec with no case in the map is red, never run unmapped.
  kitGate: [async ({}, use, info) => {
    const target = targetOfTest(info);
    const spec = path.basename(info.file);
    const c = mapCases().find((x) => x.spec === spec);
    if (!c) throw new Error(`kit: ${spec} has no case in tests/stand-pass/screen-cases.json`);
    if (target === 'ios') {
      const t = iosTargetOf(spec);
      if (!t.run) info.skip(true, `ios: ${t.why}`);
      if (!process.env.IOS_UDID && !isDryIos()) info.skip(true, 'ios: no simulator (IOS_UDID is not set and no IOS_DRY_WEBDRIVER_URL): run scripts/screen-cases-ios.mjs --udid on the macOS runner');
      await use();
      await eyeEnd();
      return;
    }
    const t = targetOf(c, target);
    if (!t.run) info.skip(true, `${target}: ${t.why}`);
    if (target === 'android' && !deviceThere()) info.skip(true, 'android: no device (adb devices lists none and no P58_CDP_URL): run the android project on the box with the emulator');
    if (t.nativeOnly.length) info.annotations.push({ type: 'native-only', description: t.nativeOnly.join(', ') });
    await use();
    await eyeEnd(); // the last screen of the walk: the app of a phone is closed by nobody
  }, { auto: true }],
});
export { expect } from '@playwright/test';

/**
 * A step only the native shell can take on android (NATIVE_ONLY of screenCasesQueue.mjs): thrown on the app WebView, so
 * the walk stops there as «case not exercised on android: <kind>» (ordersWalk orderWalk, shellWalk outWalk), with the
 * reason and the android step it lacks. On ios it is thrown the same way, with the same kind and the iOS reason and missing
 * step of that kind (scripts/screen-cases-ios.mjs IOS_NEEDS). On the web it does nothing.
 */
export class NativeOnlyStop extends Error {
  constructor(readonly kind: keyof typeof NATIVE_ONLY, readonly step: string, readonly target: 'android' | 'ios' = 'android') {
    super(target === 'ios'
      ? `native-only on ios: ${step}: ${IOS_NEEDS[kind].why}; lacks: ${IOS_NEEDS[kind].missing}`
      : `native-only on android: ${step}: ${NATIVE_ONLY[kind].why}; lacks: ${NATIVE_ONLY[kind].lacks}`);
    this.name = 'NativeOnlyStop';
  }
}
export function nativeOnlyStep(p: Page, kind: keyof typeof NATIVE_ONLY, step: string): void {
  if (isNative(p)) throw new NativeOnlyStop(kind, step, isIos(p) ? 'ios' : 'android');
}

/** The web frame of a walk: the phone viewport and the install bypass. The app WebView keeps its own size and storage. */
export async function webFrame(p: Page): Promise<void> {
  if (isNative(p)) return;
  await p.setViewportSize({ width: 375, height: 812 });
  await p.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch { /* none */ } });
}

/**
 * Before a press that follows a fill on the phone: the field is left and the keyboard has time to go. With the keyboard still
 * open the screen moves under the finger and the press does not land (set-cls on Android, 25.12). Nothing on the web.
 */
export async function leaveField(p: Page): Promise<void> {
  if (!isNative(p)) return;
  await p.evaluate(() => { const a = document.activeElement; if (a instanceof HTMLElement) a.blur(); });
  await p.waitForTimeout(1200);
}

/** Sign-in on the target: the web login form (e2e loginViaUi), or the app's own form in the WebView (signInNative / signInIos, checked). */
export async function signIn(p: Page, email: string, password: string): Promise<void> {
  if (!isNative(p)) return loginViaUi(p, email, password);
  const r = isIos(p) ? await signInIos(p as unknown as IosPage, email, password) : await signInNative(p, email, password);
  if (!r.ok) throw new Error(`kit: the app sign-in as ${email} failed: ${r.how}${r.note ? `: ${r.note}` : ''}`);
}

/** A full load of a path of the app: against the baseURL on the web, against the WebView's own origin in the app (the iOS shim reads a path against it itself). */
export async function appGoto(p: Page, to: string): Promise<void> {
  if (!isNative(p) || isIos(p)) { await p.goto(to); return; }
  await p.goto(new URL(to, p.url()).href);
}

/**
 * Back: the browser's back on the web; on the device the hardware back button (adb KEYCODE_BACK, the android step of a
 * walk that goes back), which the app's back handler takes as the user's press. A dry run has no device: the page's back.
 * On ios (no back button) it is the WebDriver back of the shim (ios/page.ts goBack = the session's back command).
 */
export async function back(p: Page): Promise<void> {
  if (!isNative(p) || isIos(p) || isDry()) { await p.goBack().catch(() => {}); return; }
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
  await p.waitForTimeout(1500);
}
