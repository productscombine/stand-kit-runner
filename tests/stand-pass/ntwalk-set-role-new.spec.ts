// SET-ROLE-002E (part 10, nativelead 348): the owner makes a role `T10-4 Приёмщик`. «С нуля — всё запрещено» with no right is
// refused (the role contract asks a name and one right); on another role as the base «Создать роль» stores it once, toast
// «Роль создана» (departure from the case: «Роль сохранена» is the edit toast). Then the walk removes it (the pair studio only).
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { BASIS_P10, tagged, rowsNamed, toastSeen, removeTagged } from './settingsWalk';

const NAME = tagged(4, 'Приёмщик');
const edit = (id: string) => `/settings/roles/${id}`;

test('set-role-new web', async ({ app: p }) => {
  test.setTimeout(300_000);
  await orderWalk(p, 'set-role-new', pairOwner(), async (w) => {
    await go(p, '/settings/roles', 3000, 'Роли и доступ');
    const left = await removeTagged(w, 'roles', NAME, edit, 'Удалить роль', 'Точно удалить', 'Роль удалена');
    if (left) w.note('leftover of an earlier run', `${left} «${NAME}» removed first`);
    await go(p, '/settings/roles/new', 3000, 'Новая роль');
    await p.getByPlaceholder('Например: Приёмщик').first().fill(NAME);
    const base = p.locator('select').first();
    const options = await base.locator('option').evaluateAll((els) => els.map((e) => ({ v: (e as HTMLOptionElement).value, t: (e.textContent || '').trim() })));
    await w.ok('«За основу взять» offers «С нуля — всё запрещено»', options.some((o) => o.v === '' && o.t === 'С нуля — всё запрещено'));
    await base.selectOption('');
    const create = p.getByRole('button', { name: 'Создать роль' }).first();
    await create.click(); await p.waitForTimeout(2000);
    await w.ok('from scratch with no right is refused', new URL(p.url()).pathname === '/settings/roles/new' && (await rowsNamed(p, 'roles', NAME)).length === 0, p.url());
    const copy = options.find((o) => o.v !== '');
    await w.need('a role to copy the rights from', !!copy, options.map((o) => o.t).join(' | '));
    await base.selectOption(copy!.v); await p.waitForTimeout(800);
    await w.shot('filled');
    await create.click();
    await w.ok('toast «Роль создана»', await toastSeen(p, 'Роль создана', 15_000));
    await p.waitForTimeout(2000);
    await w.ok('back on «Роли и доступ»', new URL(p.url()).pathname === '/settings/roles', p.url());
    let rows = await rowsNamed(p, 'roles', NAME, (n) => n === 1);
    await w.ok('the role is stored once', rows.length === 1, `rows ${rows.length}`);
    await w.ok('it carries rights', !!rows[0]?.toggles && Object.values(rows[0].toggles).some((v) => v === true || (typeof v === 'string' && v !== 'none')), `copied from «${copy!.t}»`);
    const t = await w.text();
    await w.ok('the list shows it', t.includes(NAME));
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    const gone = await removeTagged(w, 'roles', NAME, edit, 'Удалить роль', 'Точно удалить', 'Роль удалена');
    rows = await rowsNamed(p, 'roles', NAME, (n) => n === 0);
    await w.ok('the walk removed its role', gone === 1 && rows.length === 0, `removed ${gone}, left ${rows.length}`);
  }, BASIS_P10);
});
