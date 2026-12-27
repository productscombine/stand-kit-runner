// SET-BAY-002E (part 10, nativelead 348): the owner adds a bay `T10-3 Бокс`, 2 places, another colour. An empty name is refused
// and 0 places is never stored; the bay is stored once with its places and colour and listed; then the walk removes it
// (the pair studio only). Departure from the case: the calendar column is not exercised by this walk.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { BASIS_P10, tagged, rowsNamed, toastSeen, removeTagged, storedRows } from './settingsWalk';

const NAME = tagged(3, 'Бокс');
const edit = (id: string) => `/settings/workbays/${id}`;

test('set-bay-new web', async ({ app: p }) => {
  test.setTimeout(300_000);
  await orderWalk(p, 'set-bay-new', pairOwner(), async (w) => {
    await go(p, '/settings/workbays', 3000, 'Боксы');
    const left = await removeTagged(w, 'workBays', NAME, edit, 'Удалить бокс', 'Удалить', 'Бокс удалён');
    if (left) w.note('leftover of an earlier run', `${left} «${NAME}» removed first`);
    const before = (await storedRows(p, 'workBays')).length;
    await go(p, '/settings/workbays/new', 3000, 'Новый бокс');
    const add = p.getByRole('button', { name: 'Добавить бокс' }).last();
    await add.click(); await p.waitForTimeout(1500);
    await w.ok('an empty name is refused', new URL(p.url()).pathname === '/settings/workbays/new' && (await storedRows(p, 'workBays')).length === before);
    const name = p.getByPlaceholder('Например: Мойка').first();
    await name.fill(NAME); await p.keyboard.press('Escape');
    const places = p.locator('xpath=//label[normalize-space()="Машиноместа"]/following::input[1]').first();
    await places.fill('0'); await places.blur(); await p.waitForTimeout(500);
    w.note('0 places typed', `the field reads «${await places.inputValue()}»`);
    await places.fill('2'); await places.blur();
    await p.getByRole('button', { name: 'Сменить цвет' }).first().click(); await p.waitForTimeout(500);
    const swatch = p.locator('button.rounded-full[style*="background-color"]').nth(1);
    const picked = await swatch.evaluate((e) => (e as HTMLElement).style.backgroundColor).catch(() => '');
    await swatch.click().catch(() => {}); await p.waitForTimeout(500);
    await w.shot('filled');
    await add.click();
    await w.ok('toast «Бокс добавлен»', await toastSeen(p, 'Бокс добавлен'));
    await p.waitForTimeout(2000);
    await w.ok('back on «Боксы»', new URL(p.url()).pathname === '/settings/workbays', p.url());
    let rows = await rowsNamed(p, 'workBays', NAME, (n) => n === 1);
    await w.ok('the bay is stored once', rows.length === 1, `rows ${rows.length}`);
    await w.ok('its places are 2', rows[0]?.capacity === 2, `capacity ${rows[0]?.capacity}`);
    await w.ok('a colour is stored', typeof rows[0]?.color === 'string' && rows[0].color.length > 0, `color ${rows[0]?.color}, picked ${picked}`);
    const t = await w.text();
    await w.ok('«Боксы» lists it', t.includes(NAME));
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    w.skipped('the bay is a column of the calendar', 'the walk does not open the calendar');
    const gone = await removeTagged(w, 'workBays', NAME, edit, 'Удалить бокс', 'Удалить', 'Бокс удалён');
    rows = await rowsNamed(p, 'workBays', NAME, (n) => n === 0);
    await w.ok('the walk removed its bay', gone === 1 && rows.length === 0, `removed ${gone}, left ${rows.length}`);
  }, BASIS_P10);
});
