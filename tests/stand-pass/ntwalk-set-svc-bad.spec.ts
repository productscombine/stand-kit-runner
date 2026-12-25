// SET-SVC-003E (part 10, nativelead 348): a service address with no service shows «Услуга не найдена» and the app goes on.
// Departure from the case: the screen has no back control of its own (ServiceForm), so the walk leaves by the app history.
import { back, test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { BASIS_P10, headingShown } from './settingsWalk';

test('set-svc-bad web', async ({ app: p }) => {
  test.setTimeout(240_000);
  await orderWalk(p, 'set-svc-bad', pairOwner(), async (w) => {
    await go(p, '/settings/services', 3000, 'Каталог услуг');
    await go(p, '/settings/services/zzz', 4000);
    const t = await w.text();
    await w.ok('«Услуга не найдена»', t.includes('Услуга не найдена'));
    await w.ok('no raw text, no crash', !RAW_TEXT.test(t) && !/Что-то пошло не так/.test(t), t.match(RAW_TEXT)?.[0]);
    w.note('a back control on the screen', String(await p.getByRole('button', { name: /Услуги|Назад|К списку/ }).first().isVisible().catch(() => false)));
    await w.shot('not-found');
    await back(p); await p.waitForTimeout(3000);
    await w.ok('back leads to the catalog', new URL(p.url()).pathname === '/settings/services' && await headingShown(p, 'Каталог услуг'), p.url());
  }, BASIS_P10);
});
