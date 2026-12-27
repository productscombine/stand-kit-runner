// SET-SUP-001E, seat 2 (part 11, nativelead 356): support is open to every seat. Seat 2 opens «Поддержка» by link: the header,
// «Мы на связи в Telegram» and «Написать в поддержку» are there. The walk does not press it (no code minted, nothing sent);
// whether seat 2 sees the owner's «Бот подключился?» line is a NOTE.
import { test } from './kit';
import { orderWalk, pairSeat2, go, RAW_TEXT } from './ordersWalk';
import { headingShown } from './settingsWalk';
import { BASIS_P11 } from './tailWalk';

test('set-sup-seat2 web', async ({ app: p }) => {
  test.setTimeout(180_000);
  await orderWalk(p, 'set-sup-seat2', pairSeat2(), async (w) => {
    await go(p, '/settings/support', 4000, 'Поддержка');
    await w.ok('header «Поддержка»', await headingShown(p, 'Поддержка'));
    const t = await w.text();
    await w.ok('the line «Мы на связи в Telegram»', t.includes('Мы на связи в Telegram'));
    await w.ok('«Написать в поддержку» on view', await p.getByRole('button', { name: 'Написать в поддержку' }).isVisible().catch(() => false));
    w.note('«Бот подключился?» for seat 2', t.includes('Бот подключился?') ? 'on view' : 'not on view');
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('seat2');
  }, BASIS_P11);
});
