// SET-ACC-001E (part 12, nativelead 2996): my profile. The owner reads it only (its password is never changed by a walk);
// seat 2 changes its password: 7 chars refused, then a new one accepted, then its file password set back (finally). The
// password is never printed: the notes carry lengths only.
import { isNative, NativeOnlyStop, test } from './kit';
import { loginViaUi } from '../e2e/helpers/loginViaUi';
import { go, orderWalk, pairOwner, pairSeat2 } from './ordersWalk';
import { BASIS_P12, shown } from './shellWalk';
import { toastSeen } from './settingsWalk';

const FIELD = 'Новый пароль (минимум 8 символов)';

test('sh-set-acc web', async ({ app: p }) => {
  test.setTimeout(180_000);
  await orderWalk(p, 'sh-set-acc', pairOwner(), async (w) => {
    await go(p, '/settings/account', 3000, 'Мой профиль');
    await w.ok('title «Мой профиль»', await shown(p, 'Мой профиль', 30_000));
    await w.ok('«Логин»', await shown(p, 'Логин'));
    await w.ok('«Сменить пароль»', await p.getByRole('button', { name: 'Сменить пароль' }).first().isVisible().catch(() => false));
    await w.shot('owner');
    w.skipped('owner password change', 'never on the pair owner: seat 2 walks it');
  }, BASIS_P12);
});

test('sh-set-acc web seat2', async ({ app: p }) => {
  test.setTimeout(240_000);
  const seat = pairSeat2();
  await orderWalk(p, 'sh-set-acc-seat2', seat, async (w) => {
    const setPassword = async (value: string): Promise<boolean> => {
      await go(p, '/settings/account', 3000, 'Мой профиль');
      const open = p.getByRole('button', { name: 'Сменить пароль' }).first();
      if (await open.isVisible().catch(() => false)) await open.click();
      await p.getByPlaceholder(FIELD).fill(value);
      await p.getByRole('button', { name: 'Сохранить пароль' }).click();
      // Saved = the form closes (UserProfile: only a success hides it) AND a NEW toast (toastSeen counts a toast once).
      const closed = await p.getByPlaceholder(FIELD).waitFor({ state: 'hidden', timeout: 15_000 }).then(() => true, () => false);
      return closed && toastSeen(p, 'Пароль изменён', 5000);
    };
    // The read-back: the password is what the server takes, by a sign-in in a fresh context (the walk's own session stays).
    const signsIn = async (pw: string): Promise<boolean | null> => {
      if (isNative(p)) return null; // the app WebView has one context (NATIVE_ONLY second-context)
      const ctx = await p.context().browser()?.newContext({ baseURL: new URL(p.url()).origin, viewport: { width: 375, height: 812 } }).catch(() => null);
      if (!ctx) return null;
      // The same bypass orderWalk sets, or the install screen stands before «Логин».
      await ctx.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch { /* none */ } });
      try { await loginViaUi(await ctx.newPage(), seat.email, pw); return true; } catch { return false; } finally { await ctx.close().catch(() => {}); }
    };
    const readBack = async (name: string, pw: string): Promise<void> => {
      const r = await signsIn(pw);
      if (r === null && isNative(p)) w.skipped(`${name} on android`, new NativeOnlyStop('second-context', name).message);
      else if (r === null) w.note(`${name}: read-back not run`, 'no fresh browser context on this runner');
      else await w.ok(name, r);
    };
    await w.ok('seat 2: title «Мой профиль»', await (go(p, '/settings/account', 3000, 'Мой профиль').then(() => shown(p, 'Мой профиль', 30_000))));
    await w.ok('7 chars: refused, no «Пароль изменён»', !(await setPassword('T12abcd')), 'length 7');
    await w.ok('7 chars: the field stays for a retry', await p.getByPlaceholder(FIELD).isVisible().catch(() => false));
    let changed = false;
    try {
      changed = await setPassword(`${seat.password}T12`);
      await w.ok('a new password of 8+ chars: «Пароль изменён»', changed, `length ${seat.password.length + 3}`);
      if (changed) await readBack('read-back: seat 2 signs in with the new password', `${seat.password}T12`);
      await w.ok('the password is not echoed on the screen', !(await w.text()).includes(seat.password));
    } finally {
      if (changed) {
        await w.ok('seat 2 password set back to its file value', await setPassword(seat.password));
        await readBack('read-back: seat 2 signs in with its file password', seat.password);
      }
    }
    await w.shot('seat2');
  }, BASIS_P12);
});
