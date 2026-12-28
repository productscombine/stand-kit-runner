// SET-DOC-001E, seat 2 (part 11, nativelead 356): seat 2 opens the document templates by link. Without the right
// `documents.templates` the screen draws nothing (the component returns null), so nothing can be edited; with it the form is
// there (noted). Nothing is saved.
import { test } from './kit';
import { orderWalk, pairSeat2, go, RAW_TEXT } from './ordersWalk';
import { headingShown } from './settingsWalk';
import { BASIS_P11 } from './tailWalk';

test('set-doc-seat2 web', async ({ app: p }) => {
  test.setTimeout(240_000);
  await orderWalk(p, 'set-doc-seat2', pairSeat2(), async (w) => {
    await go(p, '/settings/document-templates', 4000);
    const shown = await headingShown(p, 'Шаблоны документов');
    const fields = await p.locator('#payment-line, [id^="terms-"]').count();
    w.note('seat 2 and the templates', shown ? `the form is shown (${fields} fields): seat 2 holds the right` : 'nothing drawn: seat 2 lacks the right');
    await w.ok('no template field without the screen', shown || fields === 0, `fields ${fields}`);
    await w.ok('no save button without the screen', shown || !(await p.getByRole('button', { name: 'Сохранить и закрыть' }).isVisible().catch(() => false)));
    const t = await w.text();
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('seat2');
  }, BASIS_P11);
});
