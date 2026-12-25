// Sign-in and sign-out on the iOS app through the app's own forms, the same steps as android.ts signInNative and
// signOutNative (Part 58/12), over the iOS shim (page.ts). READ-ONLY by hand: the two forms are the only state changes.
// The iOS fixture (appium.ts) signs a held session out before each walk, so the walk's own sign-in starts on the login form.
import type { IosPage } from './page';

const bodyText = async (p: IosPage): Promise<string> => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');

export const dismissNotices = async (p: IosPage): Promise<void> => {
  for (const n of ['Позже', 'Понятно', 'Не сейчас']) { const b = p.getByRole('button', { name: n }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); }
};

/** The one-time intro a master sees at the first sign-in on a device («Твои задачи»): «Пропустить», as android.ts skipIntro. */
export async function skipIntro(p: IosPage): Promise<boolean> {
  const dlg = p.getByRole('dialog').filter({ hasText: 'Твои задачи' }).first();
  if (!(await dlg.isVisible().catch(() => false))) return false;
  await p.getByRole('button', { name: 'Пропустить' }).first().click().catch(() => {}); await p.waitForTimeout(700);
  return true;
}

/** The login screen is on view (the app starts there when no session is stored). */
export const onLogin = (p: IosPage, ms = 8000): Promise<boolean> => p.getByPlaceholder('Логин').waitFor({ state: 'visible', timeout: ms }).then(() => true, () => false);

/** The app's own sign-out: Настройки, «Выйти из аккаунта», the warning «Выйти всё равно» when it shows. */
export async function signOutIos(p: IosPage): Promise<{ ok: boolean; dialog: boolean; note: string }> {
  await p.evaluate((u: string) => { window.history.pushState({}, '', u); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, '/settings');
  await p.waitForTimeout(2500); await dismissNotices(p); await skipIntro(p);
  const btn = p.getByRole('button', { name: /Выйти из аккаунта/ }).first();
  if (!(await btn.isVisible().catch(() => false))) await btn.scrollIntoViewIfNeeded().catch(() => {});
  if (!(await btn.isVisible().catch(() => false))) return { ok: false, dialog: false, note: `no «Выйти из аккаунта» on /settings: ${(await bodyText(p)).slice(0, 200)}` };
  await btn.click(); await p.waitForTimeout(1200);
  let dialog = false;
  const yes = p.getByRole('button', { name: /Выйти всё равно/ }).first();
  if (await yes.isVisible().catch(() => false)) { dialog = true; await yes.click(); }
  else { const alt = p.getByRole('button', { name: /^Выйти$/ }).first(); if (await alt.isVisible().catch(() => false)) { dialog = true; await alt.click(); } }
  const out = await onLogin(p, 60_000);
  return { ok: out, dialog, note: out ? 'login screen' : `the login field never appeared: ${(await bodyText(p)).slice(0, 200)}` };
}

/** The login of the last successful sign-in (Login.tsx writes izzi.lastLogin): which account the app holds. */
export const heldAccount = (p: IosPage): Promise<string | null> =>
  p.evaluate(() => { try { return localStorage.getItem('izzi.lastLogin'); } catch { return null; } }).catch(() => null) as Promise<string | null>;

/**
 * Sign in as <email> through the app's own form (another account is signed out first), then CHECK the app holds that
 * account (up to 3 rounds, as android.ts signInNative: the account signed out before once came back).
 */
export async function signInIos(p: IosPage, email: string, password: string): Promise<{ ok: boolean; how: string; note?: string }> {
  for (let round = 1; round <= 3; round++) {
    let how = 'form';
    if (!(await onLogin(p))) { const o = await signOutIos(p); how = `signed out (dialog ${o.dialog}), then form`; if (!o.ok) return { ok: false, how, note: o.note }; }
    let left = false;
    for (let n = 1; n <= 3 && !left; n++) {
      await p.getByPlaceholder('Логин').waitFor({ state: 'visible', timeout: 90_000 }); await dismissNotices(p);
      await p.getByPlaceholder('Логин').fill(email); await p.getByPlaceholder('Пароль').fill(password);
      await p.getByRole('button', { name: 'Войти' }).click();
      left = await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: n < 3 ? 45_000 : 60_000 }).then(() => true, () => false);
    }
    if (!left) return { ok: false, how, note: `still on /login after 3 attempts: ${(await bodyText(p)).slice(0, 200)}` };
    for (let i = 0; i < 10; i++) { if ((await heldAccount(p)) === email) return { ok: true, how: `${how}, round ${round}` }; await p.waitForTimeout(1000); }
  }
  return { ok: false, how: 'form', note: `the app holds another account after 3 sign-ins as ${email}` };
}
