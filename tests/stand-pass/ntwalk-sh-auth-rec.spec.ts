// AUTH-REC-001E (part 12, nativelead 2996): password recovery opened with no live mail link: the stale-link state. A real
// reset changes the login of a pair account, so the form, the 7/8 rule, the success and the offline save are not walked.
import { appGoto, test } from './kit';
import { outWalk, shown } from './shellWalk';

test('sh-auth-rec web', async ({ app: p }) => {
  test.setTimeout(120_000);
  await outWalk(p, 'sh-auth-rec', async (w) => {
    // The app, signed out, may load /login anew within some seconds of its start and take the page away: opened once more then.
    for (let i = 0; i < 2; i++) {
      await appGoto(p, '/auth/recovery').catch(() => {});
      await p.waitForTimeout(4000);
      if (new URL(p.url()).pathname === '/auth/recovery') break;
    }
    await w.ok('title «Смена пароля»', await shown(p, 'Смена пароля', 20_000));
    await w.ok('stale link: «Ссылка недействительна или истекла»', await shown(p, /Ссылка недействительна или истекла/, 20_000));
    await w.ok('stale link: no new password field', !(await p.getByPlaceholder('Новый пароль (минимум 8 символов)').isVisible().catch(() => false)));
    await w.shot('stale');
    w.skipped('mail link, 7 and 8 chars, success, offline save', 'a real reset changes the login of a pair account');
  });
});
