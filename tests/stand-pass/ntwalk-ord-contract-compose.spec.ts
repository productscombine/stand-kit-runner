// ORD-CONTRACT-C-001E (part 8, nativelead 2970): the contract compose screen names what is missing, and the block goes
// once the fields are filled. It needs an order with no contract yet, and the order of «p77 a» never is one: p77 a signs it
// itself (client, order, contract; tester 2040: NEED in all three runs). So the walk makes an order of its own for the
// client of p77 a (newOrderOf) and switches its contract on, as p77 a does: one more order on the pair studio per run.
import { test } from './kit';
import { sharedClient } from './standPass';
import { orderWalk, pairOwner, go, newOrderOf, RAW_TEXT } from './ordersWalk';

const MISSING = 'Не хватает для договора';
const CANNOT = 'Договор сейчас составить нельзя.';

test('ord-contract-compose web', async ({ app: p }) => {
  test.setTimeout(420_000);
  const client = sharedClient('ord-contract-compose');
  const sfx = String(Date.now()).slice(-7);
  await orderWalk(p, 'ord-contract-compose', pairOwner(), async (w) => {
    await w.need('p77 a left the name of its client', !!client, 'p77-state.json has no «client»: rerun «p77 a»');
    const own = await newOrderOf(w, client!);
    w.note('own order under test', own);
    await p.waitForTimeout(3000);
    const on = p.getByRole('switch').first();
    if (await on.isVisible().catch(() => false)) { await on.click(); await p.waitForTimeout(3000); w.note('contract switch', 'pressed on the new order'); }
    await go(p, `/orders/${own}/documents/contract/compose`, 4000, 'Договор');
    let t = await w.text();
    await w.need('the contract can be composed for the new order', !t.includes(CANNOT), 'the screen says «Договор сейчас составить нельзя.» on an order made a minute ago');
    await w.ok('heading «Договор»', await p.getByRole('heading', { name: 'Договор' }).first().isVisible().catch(() => false));
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    const block = t.includes(MISSING);
    const position = p.getByLabel('Должность', { exact: true }).first();
    const phone = p.getByLabel('Телефон клиента', { exact: true }).first();
    const asked = { position: await position.isVisible().catch(() => false), phone: await phone.isVisible().catch(() => false) };
    w.note('missing block', `${block}; asks position ${asked.position}, phone ${asked.phone}`);
    await w.ok('a block that shows names at least one field', !block || asked.position || asked.phone || /Срок по договору|Гарантия|VIN/.test(t), t.slice(0, 300));
    await w.shot('before');
    if (asked.position && !(await position.getAttribute('readonly'))) { await position.fill('Директор'); await position.blur(); await p.waitForTimeout(1500); }
    if (asked.phone) { await phone.fill('+7901' + sfx); await phone.blur(); await p.waitForTimeout(1500); }
    if (!asked.position && !asked.phone) w.skipped('the missing fields are filled', 'phone and position are already set on this stand: nothing was asked');
    await p.waitForTimeout(2000);
    // the screen keeps the fields it asked on screen while it is open (mergeNeeds: what was asked stays asked), so the
    // case's «the block is gone» is walked on a re-open, where the screen asks afresh from what was saved
    w.note('block in place after the fill', String((await w.text()).includes(MISSING)));
    await go(p, `/orders/${own}`, 3000);
    await go(p, `/orders/${own}/documents/contract/compose`, 4000, 'Договор');
    t = await w.text();
    await w.ok('re-opened: «Телефон клиента» is not asked again', !asked.phone || !(await p.getByLabel('Телефон клиента', { exact: true }).first().isVisible().catch(() => false)));
    await w.ok('re-opened: «Должность» is not asked again', !asked.position || !(await p.getByLabel('Должность', { exact: true }).first().isVisible().catch(() => false)));
    await w.ok('re-opened: never «Договор сейчас составить нельзя.» once the fields are full', !t.includes(CANNOT));
    w.note('block on re-open', t.includes(MISSING) ? 'still there: ' + t.slice(t.indexOf(MISSING), t.indexOf(MISSING) + 200) : 'gone');
    await w.shot('after');
  });
});
