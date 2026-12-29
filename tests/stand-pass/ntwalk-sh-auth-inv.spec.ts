// AUTH-INV-001E (part 12, nativelead 2996): the invite link, signed out. No token and a junk token always run: the server
// refuses a junk token before it makes any login (routes/teamAccess.ts, the invite lookup comes first). Used, expired and
// archived need tokens the walk never makes; a valid token comes only from STAND_PASS_INVITE and is never accepted.
import { leaveField, test } from './kit';
import { RAW_TEXT } from './ordersWalk';
import { issuedInvite, openSignedOut, outWalk, shown } from './shellWalk';

test('sh-auth-inv web', async ({ app: p }) => {
  test.setTimeout(300_000);
  await outWalk(p, 'sh-auth-inv', async (w) => {
    const accept = p.getByRole('button', { name: 'Принять приглашение' });
    const at = await openSignedOut(p, '/invite');
    await w.ok('no token: «Ссылка недействительна — нет токена»', await shown(p, /Ссылка недействительна — нет токена/, 20_000), `the page: ${at}`);
    await w.ok('no token: «Принять приглашение» cannot be pressed', await accept.isDisabled().catch(() => false));
    await openSignedOut(p, `/invite?token=t12-junk-${Date.now()}`);
    await w.ok('the form: title «Приглашение в IZZI»', await shown(p, 'Приглашение в IZZI', 20_000));
    await p.getByPlaceholder('Почта или телефон').fill(`stand-t12-junk-${Date.now()}@test.ru`);
    await p.getByPlaceholder('Пароль (минимум 8 символов)').fill(`T12-${Date.now()}-walk`);
    await leaveField(p);
    await accept.click();
    await w.ok('junk token: «Ссылка недействительна — попросите новую у владельца.»', await shown(p, 'Ссылка недействительна — попросите новую у владельца.', 20_000));
    await w.ok('junk token: no «Доступ активирован!»', !(await shown(p, 'Доступ активирован!')));
    const t = await w.text();
    await w.ok('no raw text or error code', !RAW_TEXT.test(t) && !/invite_not_found/.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('junk');
    for (const s of ['used token', 'expired token', 'archived employee']) w.skipped(s, 'needs a token in that state; the walk never issues or spends one');
    const token = issuedInvite();
    if (!token) { w.skipped('valid token form', 'STAND_PASS_INVITE not set: no token issued for a pair studio'); return; }
    await openSignedOut(p, `/invite?token=${encodeURIComponent(token)}`);
    await w.ok('valid token: «Укажите почту или телефон и придумайте пароль»', await shown(p, /Укажите почту или телефон и придумайте пароль/, 20_000));
    await w.ok('valid token: «Принять приглашение» can be pressed', await accept.isEnabled().catch(() => false));
    w.skipped('accept of a valid token', 'the accept binds a login to a pair employee; a walk does not undo it');
  });
});
