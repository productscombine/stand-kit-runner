// SET-SVC-002E (part 10, nativelead 348): the owner adds a service `T10-1 Мойка`, 1500, in a section of the studio. It is in
// the catalog once, with its price, after a reload too; then the walk removes it from its edit screen (the pair studio only).
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { BASIS_P10, tagged, rowsNamed, toastSeen, removeTagged } from './settingsWalk';

const NAME = tagged(1, 'Мойка');
const edit = (id: string) => `/settings/services/${id}`;

test('set-svc-new web', async ({ app: p }) => {
  test.setTimeout(300_000);
  await orderWalk(p, 'set-svc-new', pairOwner(), async (w) => {
    await go(p, '/settings/services', 3000, 'Каталог услуг');
    const left = await removeTagged(w, 'services', NAME, edit, 'Удалить услугу', 'Удалить', 'Услуга удалена');
    if (left) w.note('leftover of an earlier run', `${left} «${NAME}» removed first`);
    await go(p, '/settings/services/new', 3000, 'Новая услуга');
    await w.need('the studio has a section to put a service in', new URL(p.url()).pathname === '/settings/services/new', p.url());
    await p.getByPlaceholder('Полировка кузова').first().fill(NAME);
    const trigger = p.getByRole('combobox').filter({ hasText: 'Выберите категорию' }).first();
    if (await trigger.isVisible().catch(() => false)) {
      await trigger.click(); await p.waitForTimeout(800);
      const opt = p.getByRole('option').filter({ hasNotText: /Создать раздел|Комплексы/ }).first();
      await w.need('a section that is not «Комплексы»', await opt.isVisible().catch(() => false));
      await opt.click(); await p.waitForTimeout(800);
    } else w.note('section', 'no empty section select: the form came with a section chosen');
    await p.getByPlaceholder('0').first().fill('1500');
    await w.shot('filled');
    await p.getByRole('button', { name: 'Добавить услугу' }).first().click();
    await w.ok('toast «Услуга добавлена»', await toastSeen(p, 'Услуга добавлена'));
    await p.waitForTimeout(2000);
    await w.ok('back on the catalog', new URL(p.url()).pathname === '/settings/services', p.url());
    let rows = await rowsNamed(p, 'services', NAME, (n) => n === 1);
    await w.ok('the service is stored once', rows.length === 1, `rows ${rows.length}`);
    await w.ok('its price is 1500', rows[0]?.defaultPrice === 1500, `defaultPrice ${rows[0]?.defaultPrice}`);
    await w.ok('it has a section', typeof rows[0]?.categoryId === 'string' && rows[0].categoryId.length > 0);
    let t = await w.text();
    await w.ok('the catalog lists it', t.includes(NAME));
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await p.reload(); await p.waitForTimeout(8000);
    t = await w.text();
    rows = await rowsNamed(p, 'services', NAME);
    await w.ok('after reload still once, still listed', rows.length === 1 && t.includes(NAME), `rows ${rows.length}`);
    await w.shot('listed');
    const gone = await removeTagged(w, 'services', NAME, edit, 'Удалить услугу', 'Удалить', 'Услуга удалена');
    rows = await rowsNamed(p, 'services', NAME, (n) => n === 0);
    await w.ok('the walk removed its service', gone === 1 && rows.length === 0, `removed ${gone}, left ${rows.length}`);
  }, BASIS_P10);
});
