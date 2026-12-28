// SET-INS-003E (part 11, nativelead 356): the owner edits a template of its own (`T11-14 Чек-лист`). With no points the
// switch «По умолчанию» is off and idle; an unnamed point gives «Есть пункты без имени.» and a repeated name «У чек-пойнтов
// совпадают имена.», each with «Сохранить и закрыть» idle (departure: the case expects the error toasts, which an idle button
// never reaches); «Доп. проверка» shows «Добавить инструкцию»; «Ниже» swaps two points; «Удалить» takes one out; the save
// stores the points in their order. The template is deleted from the list after; «По умолчанию» is never switched on.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT, type Walk } from './ordersWalk';
import { headingShown, labelShown, toastSeen } from './settingsWalk';
import { BASIS_P11, tag11, settingsOf, settingWhen } from './tailWalk';

const NAME = tag11(14, 'Чек-лист');
const LIST = '/settings/inspections/templates';
const SAVE = 'Сохранить и закрыть';
const POINT = 'Название пункта';
const templates = async (w: Walk) => {
  const s = await settingsOf(w.p);
  return (Array.isArray(s.inspectionTemplates) ? s.inspectionTemplates : []) as Array<Record<string, any>>;
};
const rowMenu = (w: Walk, name: string) =>
  w.p.getByText(name, { exact: true }).first().locator('xpath=ancestor::*[.//button[@aria-label="Действия"]][1]').getByRole('button', { name: 'Действия' });

/** Every template named `T11-14…`, or a stub «Новый чек-лист» with no points this walk made, is deleted; returns how many went. */
async function removeTemplates(w: Walk, stubId?: string): Promise<number> {
  let n = 0;
  for (const t of (await templates(w)).filter((x) => String(x.name).startsWith('T11-14') || (stubId && x.id === stubId))) {
    await go(w.p, LIST, 3000, 'Чек-листы осмотра');
    await rowMenu(w, String(t.name)).click({ timeout: 10_000 }).catch(() => {});
    await w.p.getByRole('menuitem', { name: 'Удалить' }).click({ timeout: 5000 }).catch(() => {});
    await w.p.getByRole('alertdialog').getByRole('button', { name: 'Удалить', exact: true }).click({ timeout: 5000 }).catch(() => {});
    if (await toastSeen(w.p, `Шаблон «${t.name}» удалён`)) n++;
  }
  return n;
}

test('set-ins-tpl-edit web', async ({ app: p }) => {
  test.setTimeout(360_000);
  await orderWalk(p, 'set-ins-tpl-edit', pairOwner(), async (w) => {
    await go(p, LIST, 3000, 'Чек-листы осмотра');
    const left = await removeTemplates(w);
    if (left) w.note('leftover of an earlier run', `${left} T11-14 template(s) removed first`);
    const before = (await templates(w)).length;
    let stubId: string | undefined;
    try {
      await go(p, LIST, 3000, 'Чек-листы осмотра');
      await p.getByRole('button', { name: 'Добавить чек-лист' }).click(); await p.waitForTimeout(2500);
      stubId = new URL(p.url()).pathname.split('/').pop();
      await w.ok('header «Шаблон осмотра»', await headingShown(p, 'Шаблон осмотра'));
      await p.getByPlaceholder('Например, Осмотр кузова').fill(NAME);
      // the switch has no accessible name (a Radix Switch beside a text div): reach it from its row (tester 2053 timeout)
      const def = p.getByText('По умолчанию', { exact: true }).first()
        .locator('xpath=ancestor::div[.//button[@role="switch"]][1]').getByRole('switch').first();
      await w.ok('with no points «По умолчанию» is off and idle', (await def.getAttribute('aria-checked')) !== 'true' && await def.isDisabled().catch(() => false));
      const save = p.getByRole('button', { name: SAVE });
      await p.getByRole('button', { name: 'Чек-пойнт' }).click(); await p.waitForTimeout(400);
      await p.getByRole('button', { name: 'Чек-пойнт' }).click(); await p.waitForTimeout(400);
      await w.ok('unnamed points: «Есть пункты без имени.» and the save idle', await labelShown(p, 'Есть пункты без имени.') && await save.isDisabled());
      await p.getByPlaceholder(POINT).nth(0).fill('T11 Капот');
      await p.getByPlaceholder(POINT).nth(1).fill('T11 Капот');
      await w.ok('a repeated name: «У чек-пойнтов совпадают имена.» and the save idle', await labelShown(p, 'У чек-пойнтов совпадают имена.') && await save.isDisabled());
      // On Android the driver's second fill of a field may lay its text before the old one («T11 Крыша Капот», run 52004683838): it is filled again.
      for (let k = 0; k < 3 && (await p.getByPlaceholder(POINT).nth(1).inputValue()) !== 'T11 Крыша'; k += 1) { await p.getByPlaceholder(POINT).nth(1).fill('T11 Крыша'); await p.waitForTimeout(400); }
      await p.getByRole('button', { name: 'Чек-пойнт' }).click(); await p.waitForTimeout(400);
      await p.getByPlaceholder(POINT).nth(2).fill('T11 Лишний');
      for (const sw of await p.getByRole('switch', { name: 'Фото' }).all()) if ((await sw.getAttribute('aria-checked')) !== 'true') await sw.click();
      await p.getByRole('switch', { name: 'Доп. проверка' }).first().click(); await p.waitForTimeout(400);
      await w.ok('«Доп. проверка» shows «Добавить инструкцию»', await p.getByText('Добавить инструкцию').first().isVisible().catch(() => false));
      await p.getByRole('switch', { name: 'Доп. проверка' }).first().click(); await p.waitForTimeout(400);
      await p.getByRole('button', { name: 'Ниже' }).first().click(); await p.waitForTimeout(400);
      const order = await p.getByPlaceholder(POINT).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
      await w.ok('«Ниже» swaps the first two points', order[0] === 'T11 Крыша' && order[1] === 'T11 Капот', order.join(' | '));
      await p.getByRole('button', { name: 'Удалить', exact: true }).nth(2).click(); await p.waitForTimeout(400);
      await w.ok('«Удалить» takes the third point out', (await p.getByPlaceholder(POINT).count()) === 2);
      await w.shot('filled');
      await save.click();
      await w.ok('toast «Шаблон сохранён»', await toastSeen(p, 'Шаблон сохранён'));
      const saved = await settingWhen(p, (s) => (s.inspectionTemplates ?? []).find((t: any) => t.name === NAME), (t) => !!t);
      const names = (saved?.checkpoints ?? []).map((c: any) => c.name ?? c.title);
      await w.ok('stored with the two points in their order', names.join('|') === 'T11 Крыша|T11 Капот', names.join(' | '));
      await w.ok('stored not default', saved?.isDefault !== true);
      await p.reload(); await p.waitForTimeout(6000);
      await go(p, `${LIST}/${stubId}`, 3000, 'Шаблон осмотра');
      await w.ok('after a reload the editor shows the saved name', (await p.getByPlaceholder('Например, Осмотр кузова').inputValue().catch(() => '')) === NAME);
      const t = await w.text();
      await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    } finally {
      const gone = await removeTemplates(w, stubId).catch(() => 0);
      // the persist write is debounced: wait for the count to come back before reading it
      const after = await settingWhen(p, (s) => (Array.isArray(s.inspectionTemplates) ? s.inspectionTemplates.length : 0), (n: number) => n === before);
      await w.ok('the walk left no template of its own: the count is back', after === before, `before ${before}, after ${after}, removed ${gone}`);
    }
  }, BASIS_P11);
});
