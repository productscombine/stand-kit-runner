// The end of the app's own sign-out, one for the Android and the iPhone kit (android.ts signOutNative, ios/signin.ts signOutIos).
// After «Выйти из аккаунта» the app first counts the changes and photos the server has not confirmed, and only then opens its
// warning or leaves. That count reads the device's database and has no fixed time, so nothing here looks once: until the login
// screen stands, a warning that comes is answered whenever it comes.

/** What both page objects give (Playwright's Page and ios/page.ts IosPage). */
interface Look { isVisible(): Promise<boolean>; click(): Promise<unknown> }
export interface LeavePage {
  getByRole(role: 'button', o: { name: RegExp }): { first(): Look };
  getByPlaceholder(text: string): { isVisible(): Promise<boolean> };
  waitForTimeout(ms: number): Promise<unknown>;
}

const WARNINGS = [/^Выйти всё равно$/, /^Выйти$/];

/** Waits for the login screen up to `ms` and answers every warning of the sign-out on the way. `dialog` = a warning was answered. */
export async function leaveAccount(p: LeavePage, ms = 60_000, now: () => number = Date.now): Promise<{ ok: boolean; dialog: boolean }> {
  const end = now() + ms;
  let dialog = false;
  for (;;) {
    if (await p.getByPlaceholder('Логин').isVisible().catch(() => false)) return { ok: true, dialog };
    for (const name of WARNINGS) {
      const b = p.getByRole('button', { name }).first();
      if (await b.isVisible().catch(() => false)) { dialog = true; await b.click().catch(() => {}); break; }
    }
    if (now() >= end) return { ok: false, dialog };
    await p.waitForTimeout(500);
  }
}
