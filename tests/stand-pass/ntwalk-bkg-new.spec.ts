// BKG-NEW-001E (part 9, nativelead 2974): a visit for the client of «p77 a» from its card. The one write of part 9: one
// visit on the pair studio of the stand, its note «p9 <stamp>» names the run. The card is read through clientAnchors.ts
// (stand-walks-client-card-1912): the round action «Визит», and the planned visit row «Визит d MMMM, HH:mm» after the save.
import { test } from './kit';
import { sharedClient } from './standPass';
import { orderWalk, pairOwner, RAW_TEXT } from './ordersWalk';
import { BASIS_P9, openClientCard, storedVisits } from './clientsWalk';
import { CARD_ACTIONS, CARD_PLANNED_VISIT, CARD_VISIT } from './clientAnchors';

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
/** «2026-12-23T10:00» -> «Визит 23 декабря, 10:00»: the row the card draws for this visit (studio wall clock). */
const rowName = (local: string): string | null => {
  const m = local.match(/^\d{4}-(\d{2})-(\d{2})T(\d{2}:\d{2})$/);
  return m ? `Визит ${Number(m[2])} ${MONTHS[Number(m[1]) - 1]}, ${m[3]}` : null;
};

test('bkg-new web', async ({ app: p }) => {
  test.setTimeout(300_000);
  const client = sharedClient('bkg-new');
  await orderWalk(p, 'bkg-new', pairOwner(), async (w) => {
    await w.need('p77 a left the name of its client', !!client, 'p77-state.json has no «client»: rerun «p77 a»');
    const id = await openClientCard(w, client!);
    await p.getByRole('group', { name: CARD_ACTIONS }).getByRole('button', { name: CARD_VISIT, exact: true }).first().click({ timeout: 20_000 }); await p.waitForTimeout(3000);
    let t = await w.text();
    await w.ok('heading «Новый визит»', await p.getByRole('heading', { name: 'Новый визит' }).first().isVisible().catch(() => false));
    await w.ok('from the card there is no client step', !t.includes('Выберите клиента для записи.'));
    const when = await p.locator('#plannedAt').inputValue().catch(() => '');
    await w.ok('«Дата и время *» is prefilled at 10:00', /T10:00$/.test(when), when);
    const stamp = 'p9 ' + new Date().toISOString().slice(0, 16);
    await p.getByPlaceholder('Комментарий к визиту').fill(stamp);
    await w.shot('form');
    await p.getByRole('button', { name: 'Сохранить и закрыть' }).first().click();
    const toast = await p.getByText('Визит запланирован').first().waitFor({ timeout: 15_000 }).then(() => true).catch(() => false);
    await w.ok('toast «Визит запланирован»', toast);
    await p.waitForTimeout(3000);
    await w.ok('back on the card /clients/<id>', new URL(p.url()).pathname === `/clients/${id}`, p.url());
    t = await w.text();
    // the row of THIS visit: its day and time as the form held them; any planned row when the form gave no date to read
    const mine = rowName(when);
    const row = p.getByRole('button', { name: mine ? new RegExp(`^${mine}`) : CARD_PLANNED_VISIT }).first();
    await w.ok(`the card shows the planned visit row «${mine ?? 'Визит d MMMM, HH:mm'}»`, await row.waitFor({ timeout: 15_000 }).then(() => true, () => false), t.slice(0, 300));
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await p.waitForTimeout(4000); // the store is written with a debounce
    const stored = (await storedVisits(w, id)).filter((b) => b.note === stamp);
    await w.ok('the store holds ONE visit of this client with the note of this run', stored.length === 1, `${stored.length} with «${stamp}»`);
    w.note('visit under test', String(stored[0]?.id ?? 'none'));
    await w.shot('card');
  }, BASIS_P9);
});
