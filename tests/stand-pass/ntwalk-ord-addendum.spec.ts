// ORD-ADDENDUM-001E (part 8, nativelead 2970): the advance of the addendum step takes only a valid amount, «Без аванса»
// clears it, and the preview «Проверьте соглашение» shows the chosen mode. The walk stops at the preview (nothing is
// composed or printed) and puts the advance back as the contract had it, so «p77 b3» meets no addendum it did not ask for.
import { leaveField, test } from './kit';
import { sharedSignedOrder } from './standPass';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';

const NO_CONTRACT = 'Договор не подписан';
const ADVANCE_BAD = 'Аванс: укажите сумму или «Без аванса»';

test('ord-addendum web', async ({ app: p }) => {
  test.setTimeout(480_000);
  const oid = sharedSignedOrder('ord-addendum');
  await orderWalk(p, 'ord-addendum', pairOwner(), async (w) => {
    await go(p, `/orders/${oid}`, 4000);
    await go(p, `/orders/${oid}/documents/addendum`, 6000);
    let t = await w.text();
    await w.need('the contract of the shared order is signed', !t.includes(NO_CONTRACT), 'the screen says the contract is not signed');
    const byAmount = p.getByRole('radio', { name: 'Аванс суммой' }).first();
    const none = p.getByRole('radio', { name: 'Без аванса' }).first();
    const amount = p.getByRole('textbox', { name: 'Сумма аванса' }).first();
    await w.need('the advance terms are on the screen', await byAmount.isVisible().catch(() => false), t.slice(0, 300));
    const was = { amount: await byAmount.isChecked(), rub: await amount.inputValue().catch(() => '') };
    w.note('advance before the walk', was.amount ? `amount ${was.rub}` : 'none');
    await w.shot('start');

    await byAmount.check(); await amount.fill('0'); await amount.blur(); await p.waitForTimeout(1500);
    t = await w.text();
    const zeroRejected = t.includes(ADVANCE_BAD);
    w.note('amount 0', zeroRejected ? 'rejected: «' + ADVANCE_BAD + '»' : 'accepted as typed: value ' + (await amount.inputValue()));
    await w.ok('amount 0: no NaN or negative amount drawn', !/NaN|-\s?\d+\s?₽/.test(t));

    await amount.fill('5000'); await amount.blur(); await p.waitForTimeout(1500);
    t = await w.text();
    await w.ok('amount 5000 is valid (no advance error)', !t.includes(ADVANCE_BAD), t.slice(0, 200));
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    const path = p.getByRole('radiogroup', { name: 'Где клиент' }).getByRole('radio').first();
    if (await path.isVisible().catch(() => false)) { await path.check(); await p.waitForTimeout(1000); w.note('client location', 'present (first choice)'); }
    const look = p.getByRole('button', { name: 'Посмотреть соглашение' }).first();
    await w.ok('«Посмотреть соглашение» is offered', await look.isVisible().catch(() => false), (await w.text()).slice(0, 300));
    if (await look.isEnabled().catch(() => false)) {
      await leaveField(p);
      await look.click(); await p.waitForTimeout(3000);
      const pt = await w.text();
      await w.ok('preview «Проверьте соглашение»', await p.getByRole('heading', { name: 'Проверьте соглашение' }).first().isVisible().catch(() => false), pt.slice(0, 200));
      await w.ok('preview: «В файле два экземпляра.»', pt.includes('В файле два экземпляра.'));
      const doc = await p.getByTestId('addendum-preview').innerText().catch(() => '');
      await w.ok('preview shows the chosen advance 5 000', /5[\s\u00a0]?000/.test(doc), doc.slice(0, 300));
      await w.shot('preview');
      await p.getByRole('button', { name: 'Изменить' }).first().click().catch(() => {}); await p.waitForTimeout(2000);
    }

    // back to what the contract had; «Без аванса» must clear the amount
    if (!was.amount) {
      await none.check(); await p.waitForTimeout(1500);
      await w.ok('«Без аванса» clears the amount', (await amount.inputValue().catch(() => '')) === '' && (await amount.isDisabled().catch(() => false)));
    } else {
      await none.check(); await p.waitForTimeout(1500);
      await w.ok('«Без аванса» clears the amount', (await amount.inputValue().catch(() => '')) === '' && (await amount.isDisabled().catch(() => false)));
      await byAmount.check(); await amount.fill(was.rub); await amount.blur(); await p.waitForTimeout(1500);
    }
    w.note('advance after the walk', (await byAmount.isChecked()) ? `amount ${await amount.inputValue()}` : 'none');
    await w.shot('restored');
  });
});
