// AUTH-INV-002E (part 12, nativelead 2996): an invite link opened while signed in. The screen names the account on this
// device and offers to sign out first; the walk never presses it. Wrong password and offline need a valid token.
import { test } from './kit';
import { go, orderWalk, pairOwner } from './ordersWalk';
import { BASIS_P12, shown } from './shellWalk';

test('sh-auth-inv-in web', async ({ app: p }) => {
  test.setTimeout(180_000);
  await orderWalk(p, 'sh-auth-inv-in', pairOwner(), async (w) => {
    await go(p, `/invite?token=t12-junk-${Date.now()}`, 3000);
    await w.ok('signed in: «На этом устройстве выполнен вход как»', await shown(p, /На этом устройстве выполнен вход как/, 20_000));
    const out = p.getByRole('button', { name: /^(Выйти и продолжить|Всё равно выйти)$/ }).first();
    await w.ok('signed in: «Выйти и продолжить» (or «Всё равно выйти» with files unsent)', await out.isVisible().catch(() => false));
    if (await shown(p, /Дайте им уехать/)) w.note('unsent files warning on view', 'Дайте им уехать');
    await w.ok('signed in: no invite form under it', !(await p.getByPlaceholder('Почта или телефон').isVisible().catch(() => false)));
    await w.shot('signed-in');
    w.skipped('registered login with a wrong password', 'needs a valid invite token');
    w.skipped('offline accept', 'needs a valid invite token');
    await go(p, '/clients', 1500);
  }, BASIS_P12);
});
