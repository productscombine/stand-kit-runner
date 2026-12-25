// Part 58 (letter 1894): the helper of the Android stand-APK walk. The app's WebView is driven as a Playwright Page over CDP (adb forward to webview_devtools_remote_<pid>).
// No uiautomator for typing or taps (Parts 2-10: it drops and typing does not register); the page is clicked and filled by Playwright (Input.dispatchMouseEvent / Input.insertText), as in Part 10.
// READ-ONLY by hand: sign-in and sign-out through the app's own forms are the only state changes (the account switch of the real user path, Part 12 A5).
import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { adbPath } from './standPass';

const ADB = adbPath();
export const PKG = 'pw.izzi.crm.staging';
export const ACTIVITY = 'pw.izzi.crm.MainActivity';
const PORT = Number(process.env.P58_PORT || 9223);
export const adb = (...a: string[]) => execFileSync(ADB, a, { encoding: 'utf8', maxBuffer: 1e8, timeout: 90_000 });

/** The pages openWebView gave: the app WebView (or its dry-run stand-in). The walk helpers ask isNative, never the project name. */
const NATIVE_PAGES = new WeakSet<Page>();
export const isNative = (p: Page): boolean => NATIVE_PAGES.has(p);
/** A dry run (P58_CDP_URL): no adb, no device; a desktop Chrome stands in for the WebView. */
export const isDry = (env = process.env): boolean => Boolean(env.P58_CDP_URL);

/** Is a device there to walk on? A dry run counts as one; adb missing or no device in `adb devices` = none. */
export function deviceThere(env = process.env): boolean {
  if (isDry(env)) return true;
  try { return /\n\S+\s+device\b/.test(adb('devices')); } catch { return false; }
}

/**
 * The runtime permissions the walks need, granted by adb before a walk (kit-android-target-2112): the camera and the mic of
 * the inspection photo and video, and notifications. An OS permission dialog is native, so it is answered here, not tapped.
 * A dry run has no device: nothing to grant. A refusal (an older API without POST_NOTIFICATIONS) is left as it is.
 */
export function grantAppPermissions(env = process.env): string[] {
  if (isDry(env)) return [];
  const got: string[] = [];
  for (const perm of ['android.permission.CAMERA', 'android.permission.RECORD_AUDIO', 'android.permission.POST_NOTIFICATIONS']) {
    try { adb('shell', 'pm', 'grant', PKG, perm); got.push(perm); } catch { /* not on this API level */ }
  }
  return got;
}

// P58_CDP_URL (+ P58_DRY_URL) = a DRY RUN of the specs without the emulator: a throwaway desktop Chrome started with --remote-debugging-port, opened on P58_DRY_URL. Never used for a result.
export async function openWebView(): Promise<{ browser: Browser; ctx: BrowserContext; p: Page }> {
  let url = `http://127.0.0.1:${PORT}`;
  if (process.env.P58_CDP_URL) url = process.env.P58_CDP_URL;
  else {
    const pid = adb('shell', `pidof ${PKG}`).trim().split(/\s+/)[0];
    if (!pid) throw new Error('NO-PROCESS: ' + PKG + ' is not running (start it: adb shell am start -n ' + PKG + '/' + ACTIVITY + ')');
    adb('forward', `tcp:${PORT}`, `localabstract:webview_devtools_remote_${pid}`);
  }
  // noDefaults: Playwright leaves the WebView's own settings (downloads, focus, media emulation) alone
  const browser = await chromium.connectOverCDP(url, { noDefaults: true, timeout: 60_000 });
  const ctx = browser.contexts()[0];
  if (!ctx) throw new Error('no default context on the WebView endpoint');
  // the real WebView always has the app's page; the dry run opens a page of its own each time (kit shards share one
  // throwaway Chrome, so a page found there may be another shard's)
  const p = process.env.P58_DRY_URL ? await ctx.newPage() : ctx.pages().find((x) => !/^devtools:/.test(x.url())) ?? await ctx.waitForEvent('page', { timeout: 30_000 });
  if (process.env.P58_DRY_URL) { await p.goto(process.env.P58_DRY_URL, { timeout: 60_000 }); await p.evaluate(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch { /* none */ } }); await p.reload(); }
  NATIVE_PAGES.add(p);
  return { browser, ctx, p };
}

/** the whole screen as the device draws it (status bar, navigation bar, keyboard, native dialogs), not the web content only: adb exec-out screencap. Returns false when adb fails. */
export function devShot(file: string): boolean {
  try { const out = execFileSync(ADB, ['exec-out', 'screencap', '-p'], { maxBuffer: 1e8, timeout: 60_000 }); fs.writeFileSync(file, out); return out.length > 1000; } catch { return false; }
}

/** device and app facts read from adb (no state change) */
export function adbFacts() {
  const g = (k: string) => { try { return adb('shell', 'getprop', k).trim(); } catch { return ''; } };
  const sh = (c: string) => { try { return adb('shell', c); } catch { return ''; } };
  const pk = sh(`dumpsys package ${PKG}`);
  const wv = sh('dumpsys webviewupdate').match(/Current WebView package \(name, version\):\s*\(([^)]*)\)/)?.[1] ?? '';
  return {
    avd: g('ro.boot.qemu.avd_name') || g('ro.kernel.qemu.avd_name'), model: g('ro.product.model'), android: g('ro.build.version.release'), sdk: g('ro.build.version.sdk'), abi: g('ro.product.cpu.abi'),
    tz: g('persist.sys.timezone'), locale: g('persist.sys.locale') || g('ro.product.locale'), webview: wv,
    size: sh('wm size').trim().replace(/\s+/g, ' '), density: sh('wm density').trim().replace(/\s+/g, ' '),
    app: { versionName: pk.match(/versionName=(\S+)/)?.[1] ?? '', versionCode: pk.match(/versionCode=(\d+)/)?.[1] ?? '', firstInstall: pk.match(/firstInstallTime=([^\n]+)/)?.[1] ?? '', lastUpdate: pk.match(/lastUpdateTime=([^\n]+)/)?.[1] ?? '' },
  };
}

/** what the page itself says about the device (viewport, pixel ratio, touch, locale, time zone, the safe-area insets from env()) */
export async function pageFacts(p: Page) {
  return p.evaluate(() => {
    const probe = document.createElement('div'); probe.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.appendChild(probe); const cs = getComputedStyle(probe); const insets = [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft]; probe.remove();
    return { ua: navigator.userAgent, inner: [window.innerWidth, window.innerHeight], screen: [screen.width, screen.height], dpr: window.devicePixelRatio, vv: window.visualViewport ? [Math.round(window.visualViewport.width), Math.round(window.visualViewport.height)] : null, touch: navigator.maxTouchPoints, lang: navigator.language, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, intlLocale: Intl.DateTimeFormat().resolvedOptions().locale, insets, origin: location.origin, path: location.pathname, standalone: matchMedia('(display-mode: standalone)').matches };
  });
}

/** the e-mail of the stored session (IndexedDB carbase-store-db / store / carbase-auth), or null when there is none */
export async function sessionEmail(p: Page): Promise<string | null> {
  return p.evaluate(async () => {
    try {
      const db: IDBDatabase = await new Promise((res, rej) => { const r = indexedDB.open('carbase-store-db'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      const v: any = await new Promise((res) => { const r = db.transaction('store').objectStore('store').get('carbase-auth'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); });
      db.close();
      const raw0: any = v && typeof v === 'object' && 'value' in v ? v.value : v; // the row is {key, value} (nativedev 6499, letter 1914): read .value before JSON.parse
      const s = typeof raw0 === 'string' ? JSON.parse(raw0) : raw0;
      return (s?.user?.email ?? s?.currentSession?.user?.email ?? null) as string | null;
    } catch { return null; }
  }).catch(() => null);
}

export const dismissNotices = async (p: Page) => { for (const n of ['Позже', 'Понятно', 'Не сейчас']) { const b = p.getByRole('button', { name: n }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); } };

/** the one-time intro a master sees at the first sign-in on a device (EmployeeOnboarding.tsx: «Твои задачи», 4 slides; the seen mark is localStorage only, no server write). It is a full-screen dialog that
 *  intercepts every click (the first dry run could not press «Выйти из аккаунта» under it). Returns the slide text it covered, or null when there was none; «Пропустить» is the X of the dialog. */
export async function skipIntro(p: Page): Promise<string | null> {
  const dlg = p.getByRole('dialog').filter({ hasText: 'Твои задачи' }).first();
  if (!(await dlg.isVisible().catch(() => false))) return null;
  const text = (await dlg.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160);
  await p.getByRole('button', { name: 'Пропустить' }).first().click().catch(() => {}); await p.waitForTimeout(700);
  return text;
}

/** the app's own sign-out: Настройки, «Выйти из аккаунта», the warning dialog «Выйти всё равно» when it shows (Part 12). Returns what was seen. */
export async function signOutNative(p: Page): Promise<{ ok: boolean; dialog: boolean; note: string }> {
  await p.evaluate((u) => { window.history.pushState({}, '', u); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, '/settings');
  await p.waitForTimeout(2500); await dismissNotices(p); await skipIntro(p);
  const btn = p.getByRole('button', { name: /Выйти из аккаунта/ }).first();
  if (!(await btn.isVisible().catch(() => false))) { await btn.scrollIntoViewIfNeeded().catch(() => {}); }
  if (!(await btn.isVisible().catch(() => false))) return { ok: false, dialog: false, note: 'no «Выйти из аккаунта» button on /settings: ' + (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200) };
  await btn.click(); await p.waitForTimeout(1200);
  const yes = p.getByRole('button', { name: /Выйти всё равно/ }).first(); let dialog = false;
  if (await yes.isVisible().catch(() => false)) { dialog = true; await yes.click(); }
  else { const alt = p.getByRole('button', { name: /^Выйти$/ }).first(); if (await alt.isVisible().catch(() => false)) { dialog = true; await alt.click(); } }
  const out = await p.getByPlaceholder('Логин').waitFor({ state: 'visible', timeout: 60_000 }).then(() => true).catch(() => false);
  return { ok: out, dialog, note: out ? 'login screen' : 'login field never appeared: ' + (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200) };
}

/** sign in as <email> through the app's own form; signs another account out first. The login screen is where the app starts when no session is stored. */
type SignInResult = { ok: boolean; how: string; note?: string; stored?: { email: string | null; afterMs: number | null }; attempts?: { n: number; navs: number; screen?: string; err?: string }[]; held?: string | null; wrongAccount?: { round: number; held: string | null }[] };
async function signInOnce(p: Page, email: string, pw: string): Promise<SignInResult> {
  const cur = await sessionEmail(p);
  if (cur === email) return { ok: true, how: 'already signed in' };
  const loginField = p.getByPlaceholder('Логин');
  let how = 'form';
  // not on the login screen = somebody is signed in. The UI decides, not the stored session: the app flushes its IndexedDB lazily (the first dry run read null 4 s after a sign-in, Part 58).
  const onLogin = await loginField.waitFor({ state: 'visible', timeout: 8000 }).then(() => true).catch(() => false);
  if (!onLogin) { const o = await signOutNative(p); how = `signed out ${cur ?? '(stored session not readable)'} (dialog ${o.dialog}), then form`; if (!o.ok) return { ok: false, how, note: o.note }; }
  // up to 3 attempts: in dry run 4 the page loaded /login three times after the click and the sign-in never left it (a retry on the same page signed in at once). Each failed attempt keeps what the screen said and how many loads it saw.
  const attempts: { n: number; navs: number; screen?: string; err?: string }[] = [];
  let navs = 0; const onNav = (f: unknown) => { if (f === p.mainFrame()) navs++; }; p.on('framenavigated', onNav);
  let t0 = Date.now(); let left = false; let studioResolved: Promise<unknown> = Promise.resolve(); let pullDone: Promise<unknown> = Promise.resolve();
  for (let n = 1; n <= 3 && !left; n++) {
    try {
      await loginField.waitFor({ state: 'visible', timeout: 90_000 }); await dismissNotices(p);
      await loginField.fill(email); await p.getByPlaceholder('Пароль').fill(pw);
      studioResolved = p.waitForResponse((r) => r.url().includes('/api/v1/studio/me') && r.ok(), { timeout: 120_000 }).catch(() => null);
      pullDone = p.waitForResponse((r) => r.url().includes('/api/v1/sync/pull') && r.ok(), { timeout: 120_000 }).catch(() => null);
      navs = 0; await p.getByRole('button', { name: 'Войти' }).click(); t0 = Date.now();
      left = await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: n < 3 ? 45_000 : 60_000 }).then(() => true).catch(() => false);
      if (!left) attempts.push({ n, navs, screen: (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 220) });
    } catch (e) { attempts.push({ n, navs, err: String(e).slice(0, 200) }); }
  }
  p.off('framenavigated', onNav);
  if (!left) return { ok: false, how, note: 'still on /login after 3 attempts', attempts };
  await studioResolved; await pullDone;
  // how long the stored session takes to appear (the session-loss lesson of Part 12 depends on it); up to 25 s
  let stored: string | null = null; let afterMs: number | null = null;
  for (let i = 0; i < 25 && stored !== email; i++) { stored = await sessionEmail(p); if (stored === email) afterMs = Date.now() - t0; else await p.waitForTimeout(1000); }
  return { ok: true, how, stored: { email: stored, afterMs }, ...(attempts.length ? { attempts } : {}) };
}

/** the account the app holds right now: the login of the last successful sign-in (Login.tsx writes izzi.lastLogin; the walk of account v in Part 58 ended on account t's data while the helper said «signed in as v») */
export const heldAccount = (p: Page) => p.evaluate(() => { try { return localStorage.getItem('izzi.lastLogin'); } catch { return null; } }).catch(() => null) as Promise<string | null>;

/** sign in as <email> and CHECK which account the app holds 10 s later; another account (the one signed out before came back) = sign out and sign in again, up to 3 rounds. Every wrong round is recorded in `wrongAccount`. */
export async function signInNative(p: Page, email: string, pw: string): Promise<SignInResult> {
  const wrong: { round: number; held: string | null }[] = []; let last: SignInResult = { ok: false, how: 'not run' };
  for (let round = 1; round <= 3; round++) {
    if (round > 1) { const o = await signOutNative(p); if (!o.ok) return { ...last, ok: false, note: 'sign-out before round ' + round + ' failed: ' + o.note, wrongAccount: wrong }; }
    last = await signInOnce(p, email, pw); if (!last.ok) return { ...last, ...(wrong.length ? { wrongAccount: wrong } : {}) };
    let held: string | null = null; for (let i = 0; i < 10; i++) { held = await heldAccount(p); if (held === email) break; await p.waitForTimeout(1000); }
    if (held === email) return { ...last, held, ...(wrong.length ? { wrongAccount: wrong } : {}) };
    wrong.push({ round, held });
  }
  return { ...last, ok: false, note: 'the app holds another account after 3 sign-ins as ' + email, wrongAccount: wrong };
}
