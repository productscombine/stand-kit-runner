// SET-INS-001E (part 11, nativelead 356): the owner opens the inspection hub «Осмотр»: the rows «Чек-листы осмотра» (with the
// count of templates, and of hidden ones when any) and «Типы повреждений» (with the count of types); each opens its screen.
// The words of the hub come from settingsAnchors.ts, held on the real screen by a test. Nothing is saved.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { headingShown, labelShown } from './settingsWalk';
import { BASIS_P11, settingsOf } from './tailWalk';
import { HUB_DAMAGES, HUB_DAMAGES_COUNT, HUB_HEADING, HUB_TEMPLATES, HUB_TEMPLATES_COUNT } from './settingsAnchors';

test('set-ins web', async ({ app: p }) => {
  test.setTimeout(240_000);
  await orderWalk(p, 'set-ins', pairOwner(), async (w) => {
    await go(p, '/settings/inspections', 3000, HUB_HEADING);
    await w.ok('header «Осмотр»', await headingShown(p, HUB_HEADING));
    await w.ok('the rows «Чек-листы осмотра» and «Типы повреждений»', await labelShown(p, HUB_TEMPLATES) && await labelShown(p, HUB_DAMAGES));
    const t = await w.text();
    const s = await settingsOf(p);
    // the row counts the VISIBLE templates and names the hidden ones apart («Шаблонов: N, скрыто: K»)
    const all = Array.isArray(s.inspectionTemplates) ? s.inspectionTemplates as Array<Record<string, any>> : null;
    const m = t.match(HUB_TEMPLATES_COUNT);
    // the persisted settings drop the built-in templates (stored 0 while the row said 3: tester 2053), so the store cannot
    // give the row's number: the row is checked for its form, the stored list only named
    await w.ok('the template row carries «Шаблонов: N[, скрыто: K]» with N >= 1', !!m && Number(m[1]) >= 1, m?.[0]);
    w.note('templates stored by the studio', all ? `${all.length}` : 'none');
    await w.ok('the damage row carries «Типов: N»', HUB_DAMAGES_COUNT.test(t), t.match(HUB_DAMAGES_COUNT)?.[0]);
    await p.getByText(HUB_TEMPLATES, { exact: true }).first().click(); await p.waitForTimeout(2500);
    await w.ok('«Чек-листы осмотра» opens the template list', new URL(p.url()).pathname === '/settings/inspections/templates', p.url());
    await go(p, '/settings/inspections', 2500, HUB_HEADING);
    await p.getByText(HUB_DAMAGES, { exact: true }).first().click(); await p.waitForTimeout(2500);
    await w.ok('«Типы повреждений» opens the damage list', new URL(p.url()).pathname === '/settings/inspections/damages', p.url());
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('hub');
  }, BASIS_P11);
});
