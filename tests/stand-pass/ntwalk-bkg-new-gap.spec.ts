// BKG-NEW-002E (part 9, nativelead 2974): a visit opened with no client goes through the client step, and with its date
// cleared it cannot be saved. Nothing is saved: the walk leaves by «Назад».
import { test } from './kit';
import { sharedClient } from './standPass';
import { orderWalk, pairOwner, go, persistedState, RAW_TEXT } from './ordersWalk';
import { BASIS_P9, storedVisits } from './clientsWalk';

test('bkg-new-gap web', async ({ app: p }) => {
  test.setTimeout(300_000);
  const client = sharedClient('bkg-new-gap');
  await orderWalk(p, 'bkg-new-gap', pairOwner(), async (w) => {
    await w.need('p77 a left the name of its client', !!client, 'p77-state.json has no «client»: rerun «p77 a»');
    const before = (await storedVisits(w)).length;
    const draftsBefore = ((await persistedState(p))?.drafts ?? []).length;
    await go(p, '/bookings/new', 3000, 'Новый визит');
    let t = await w.text();
    await w.ok('the client step: «Выберите клиента для записи.»', t.includes('Выберите клиента для записи.'), t.slice(0, 200));
    const search = p.getByPlaceholder('Имя или телефон').first();
    await search.fill('Яяя' + Date.now()); await p.waitForTimeout(1500);
    await w.ok('a name no client has: «Клиенты не найдены»', (await w.text()).includes('Клиенты не найдены'));
    await search.fill(client!); await p.waitForTimeout(1500);
    const pick = p.getByRole('button', { name: new RegExp(client!) }).first();
    await w.need(`the client step finds «${client}»`, await pick.isVisible().catch(() => false), (await w.text()).slice(0, 300));
    await pick.click(); await p.waitForTimeout(2500);
    const date = p.locator('#plannedAt');
    await w.ok('after the pick the form with «Дата и время *»', await date.isVisible().catch(() => false));
    await date.fill(''); await p.waitForTimeout(800);
    const save = p.getByRole('button', { name: 'Сохранить и закрыть' }).first();
    await w.ok('an empty date: «Сохранить и закрыть» is disabled', await save.isDisabled().catch(() => false));
    t = await w.text();
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('no-date');
    await p.getByRole('button', { name: 'Назад' }).first().click(); await p.waitForTimeout(5000);
    await w.ok('no visit was added', (await storedVisits(w)).length === before, `${before} -> ${(await storedVisits(w)).length}`);
    w.note('drafts in the store (a shared visit draft may stay)', `${draftsBefore} -> ${((await persistedState(p))?.drafts ?? []).length}`);
  }, BASIS_P9);
});
