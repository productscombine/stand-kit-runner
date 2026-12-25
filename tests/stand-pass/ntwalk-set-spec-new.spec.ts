// SET-SPEC-002E (part 10, nativelead 348): the owner makes a specialty `T10-5 Детейлер` with one skill: toast «Специальность
// создана», stored once with that skill and listed; then opened, «Удалить специальность», «Удалить»: toast «Специальность
// удалена» and it is gone (the pair studio only).
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { BASIS_P10, tagged, rowsNamed, toastSeen, removeTagged } from './settingsWalk';

const NAME = tagged(5, 'Детейлер');
const edit = (id: string) => `/settings/specialties/${id}`;

test('set-spec-new web', async ({ app: p }) => {
  test.setTimeout(300_000);
  await orderWalk(p, 'set-spec-new', pairOwner(), async (w) => {
    await go(p, '/settings/specialties', 3000, 'Специальности');
    const left = await removeTagged(w, 'specialties', NAME, edit, 'Удалить специальность', 'Удалить', 'Специальность удалена');
    if (left) w.note('leftover of an earlier run', `${left} «${NAME}» removed first`);
    await go(p, '/settings/specialties/new', 3000, 'Новая специальность');
    await p.getByPlaceholder('Например: Детейлер').first().fill(NAME);
    const chip = p.locator('xpath=//label[normalize-space()="Навыки"]/following-sibling::div[contains(@class,"flex-wrap")][1]//button').first();
    await w.need('the studio offers a skill', await chip.isVisible().catch(() => false), (await w.text()).includes('Нет доступных навыков') ? '«Нет доступных навыков»' : 'no skill chip');
    const skill = (await chip.textContent())?.trim() ?? '';
    await chip.click(); await p.waitForTimeout(500);
    await w.shot('filled');
    await p.getByRole('button', { name: 'Создать', exact: true }).first().click();
    await w.ok('toast «Специальность создана»', await toastSeen(p, 'Специальность создана'));
    await p.waitForTimeout(2000);
    await w.ok('back on «Специальности»', new URL(p.url()).pathname === '/settings/specialties', p.url());
    let rows = await rowsNamed(p, 'specialties', NAME, (n) => n === 1);
    await w.ok('the specialty is stored once', rows.length === 1, `rows ${rows.length}`);
    await w.ok('with one skill', Array.isArray(rows[0]?.skillIds) && rows[0].skillIds.length === 1, `skill «${skill}», skillIds ${rows[0]?.skillIds?.length}`);
    const t = await w.text();
    await w.ok('the list shows it with its skill', t.includes(NAME) && (!skill || t.includes(skill)));
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    const gone = await removeTagged(w, 'specialties', NAME, edit, 'Удалить специальность', 'Удалить', 'Специальность удалена');
    await w.ok('toast «Специальность удалена» on removal', gone === 1);
    rows = await rowsNamed(p, 'specialties', NAME, (n) => n === 0);
    await w.ok('it is gone', rows.length === 0 && !(await w.text()).includes(NAME), `left ${rows.length}`);
  }, BASIS_P10);
});
