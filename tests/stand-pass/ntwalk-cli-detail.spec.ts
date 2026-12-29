// CLI-DETAIL-001E (part 9, nativelead 2974): the card of the client of «p77 a». Since the December redesign (epic
// client-card-0312) the card is a read screen: h1 = the name, the round actions with «Визит» and «Заказ», the car,
// «История (N)»; the form opens by «Меню» -> «Изменить» at ?edit=1. Every anchor comes from clientAnchors.ts
// (stand-walks-client-card-1912). The walk opens the form and leaves it WITHOUT saving: the client stays as it was.
import { test } from './kit';
import { sharedClient } from './standPass';
import { orderWalk, pairOwner, persistedState, RAW_TEXT } from './ordersWalk';
import { BASIS_P9, openClientCard } from './clientsWalk';
import { CARD_ACTIONS, CARD_HISTORY, CARD_MENU, CARD_MENU_EDIT, CARD_NOT_FOUND, CARD_ORDER, CARD_VISIT, EDIT_QUERY, FORM_BACK, FORM_HEADING, FORM_SURNAME } from './clientAnchors';

test('cli-detail web', async ({ app: p }) => {
  test.setTimeout(300_000);
  const client = sharedClient('cli-detail');
  await orderWalk(p, 'cli-detail', pairOwner(), async (w) => {
    await w.need('p77 a left the name of its client', !!client, 'p77-state.json has no «client»: rerun «p77 a»');
    const id = await openClientCard(w, client!);
    const stored = async () => {
      const c = ((await persistedState(p))?.clients ?? []).find((x: Record<string, any>) => x.id === id);
      return c ? JSON.stringify({ lastName: c.lastName, cars: (c.cars ?? []).map((k: Record<string, any>) => [k.brand, k.model, k.licensePlate]) }) : null;
    };
    const before = await stored();
    w.note('the client in the store before the walk', String(before));
    const card = async (when: string) => {
      const t = await w.text();
      await w.ok(`${when}: not «${CARD_NOT_FOUND}»`, !t.includes(CARD_NOT_FOUND));
      await w.ok(`${when}: h1 = the name «${client}»`, await p.getByRole('heading', { level: 1, name: client!, exact: true }).first().isVisible().catch(() => false));
      const group = p.getByRole('group', { name: CARD_ACTIONS });
      await w.ok(`${when}: the group «${CARD_ACTIONS}»`, await group.first().isVisible().catch(() => false));
      await w.ok(`${when}: «${CARD_VISIT}» (a visit) is offered`, await group.getByRole('button', { name: CARD_VISIT, exact: true }).first().isVisible().catch(() => false));
      await w.ok(`${when}: «${CARD_ORDER}» (a new order) is offered`, await group.getByRole('button', { name: CARD_ORDER, exact: true }).first().isVisible().catch(() => false));
      await w.ok(`${when}: the block «История (N)»`, await p.getByRole('heading', { name: CARD_HISTORY }).first().isVisible().catch(() => false));
      await w.ok(`${when}: the car of p77 a (Toyota Camry)`, /Camry/.test(t), t.slice(0, 200));
      await w.ok(`${when}: the read card, not the form (no «${FORM_HEADING}»)`, !t.includes(FORM_HEADING));
      await w.ok(`${when}: no raw text`, !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    };
    await card('open');
    await w.shot('card');
    await p.reload(); await p.waitForTimeout(8000);
    await w.ok('after reload the same card', new URL(p.url()).pathname === `/clients/${id}`, p.url());
    await card('reload');

    // the form: «Меню» -> «Изменить» at ?edit=1, read, and left without saving
    await p.getByRole('button', { name: CARD_MENU, exact: true }).first().click({ timeout: 20_000 });
    await p.getByRole('menuitem', { name: CARD_MENU_EDIT }).first().click({ timeout: 10_000 });
    const form = await p.getByRole('heading', { name: FORM_HEADING }).first().waitFor({ timeout: 20_000 }).then(() => true, () => false);
    const u = new URL(p.url());
    await w.ok(`«${CARD_MENU}» -> «${CARD_MENU_EDIT}» opens the form at /clients/<id>?${EDIT_QUERY}`, u.pathname === `/clients/${id}` && u.search.includes(EDIT_QUERY), p.url());
    await w.ok(`the form: heading «${FORM_HEADING}»`, form);
    await w.ok(`the form: «Фамилия» holds «${client}»`, (await p.locator(FORM_SURNAME).inputValue().catch(() => '')) === client);
    const ft = await w.text();
    const values = await p.locator('input').evaluateAll((e) => e.map((x) => (x as HTMLInputElement).value).join(' ')).catch(() => '');
    await w.ok('the form: the car of p77 a (Toyota Camry)', /Camry/.test(ft) || /Camry/.test(values), ft.slice(0, 200));
    await w.ok('the form: no raw text', !RAW_TEXT.test(ft), ft.match(RAW_TEXT)?.[0]);
    await w.shot('form');
    // nothing typed: the back arrow leaves with no question, and nothing is saved
    await p.getByRole('button', { name: FORM_BACK }).first().click({ timeout: 10_000 });
    const back = await p.getByRole('group', { name: CARD_ACTIONS }).first().waitFor({ timeout: 20_000 }).then(() => true, () => false);
    await w.ok('the form left without saving: back on the read card', back && new URL(p.url()).pathname === `/clients/${id}` && !p.url().includes(EDIT_QUERY), p.url());
    await p.waitForTimeout(4000); // the store is written with a debounce
    const after = await stored();
    await w.ok('the client is unchanged: the same surname and car in the store', !!before && after === before, `${before} -> ${after}`);
  }, BASIS_P9);
});
