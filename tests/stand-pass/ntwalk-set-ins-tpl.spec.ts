// SET-INS-002E (part 11, nativelead 356): the owner works the template list. «Добавить чек-лист» makes a stub and opens the
// editor; the walk names it `T11-13 Чек-лист`, gives it one point with a photo, saves («Шаблон сохранён»); the list shows it
// with «Пунктов: 1» in its own row; the row menu «Действия» hides it (tag «скрыт») and shows it again; «Удалить» asks «Удалить чек-лист?» and
// removes it with its toast. The walk never touches «Сделать по умолчанию» (a studio-wide choice). The template count is the
// same before and after.
import { leaveField, test } from './kit';
import { missed, orderWalk, pairOwner, go, press, RAW_TEXT, type Walk } from './ordersWalk';
import { headingShown, toastSeen } from './settingsWalk';
import { BASIS_P11, tag11, settingsOf, settingWhen } from './tailWalk';
import { TPL_ADD, TPL_DELETE, TPL_DELETE_ASK, TPL_HEADING, TPL_HIDDEN_TAG, TPL_HIDE, TPL_MENU, TPL_SHOW, tplPoints } from './settingsAnchors';

const NAME = tag11(13, 'Чек-лист');
const LIST = '/settings/inspections/templates';
const templates = async (w: Walk) => {
  const s = await settingsOf(w.p);
  return (Array.isArray(s.inspectionTemplates) ? s.inspectionTemplates : []) as Array<Record<string, any>>;
};
/** The row that shows `name`: the nearest box of the name that holds the menu button. */
const rowOf = (w: Walk, name: string) =>
  w.p.getByText(name, { exact: true }).first().locator(`xpath=ancestor::*[.//button[@aria-label="${TPL_MENU}"]][1]`);
/** The «Действия» menu of that row. */
const rowMenu = (w: Walk, name: string) => rowOf(w, name).getByRole('button', { name: TPL_MENU });

/** Every template named `T11-13…` is deleted from the list; returns how many went. */
async function removeTemplates(w: Walk): Promise<number> {
  let n = 0;
  for (const t of (await templates(w)).filter((x) => String(x.name).startsWith('T11-13'))) {
    await go(w.p, LIST, 3000, TPL_HEADING);
    const pressed = await press(w, rowMenu(w, String(t.name)), `the menu of «${t.name}»`)
      && await press(w, w.p.getByRole('menuitem', { name: TPL_DELETE }), `«${TPL_DELETE}» of the menu`, 5000)
      && await press(w, w.p.getByRole('alertdialog').getByRole('button', { name: TPL_DELETE, exact: true }), `«${TPL_DELETE}» of the dialog`, 5000);
    if (pressed && (await toastSeen(w.p, `Шаблон «${t.name}» удалён`) || await missed(w, `the toast of the removal of «${t.name}»`))) n++;
  }
  return n;
}

test('set-ins-tpl web', async ({ app: p }) => {
  test.setTimeout(360_000);
  await orderWalk(p, 'set-ins-tpl', pairOwner(), async (w) => {
    await go(p, LIST, 3000, TPL_HEADING);
    const left = await removeTemplates(w);
    if (left) w.note('leftover of an earlier run', `${left} T11-13 template(s) removed first`);
    const before = (await templates(w)).length;
    await go(p, LIST, 3000, TPL_HEADING);
    await w.ok('header «Чек-листы осмотра»', await headingShown(p, TPL_HEADING));
    try {
      await p.getByRole('button', { name: TPL_ADD }).click(); await p.waitForTimeout(2500);
      await w.ok('«Добавить чек-лист» opens the editor of a new stub', /\/settings\/inspections\/templates\/[^/]+$/.test(new URL(p.url()).pathname)
        && await headingShown(p, 'Шаблон осмотра'), p.url());
      await w.ok('the stub is named «Новый чек-лист»', (await p.getByPlaceholder('Например, Осмотр кузова').inputValue().catch(() => '')) === 'Новый чек-лист');
      await p.getByPlaceholder('Например, Осмотр кузова').fill(NAME); await leaveField(p);
      await p.getByRole('button', { name: 'Чек-пойнт' }).click(); await p.waitForTimeout(500);
      await p.getByPlaceholder('Название пункта').last().fill('T11 Капот'); await leaveField(p);
      const photo = p.getByRole('switch', { name: 'Фото' }).last();
      if ((await photo.getAttribute('aria-checked')) !== 'true') await photo.click();
      await p.getByRole('button', { name: 'Сохранить и закрыть' }).click();
      await w.ok('toast «Шаблон сохранён»', await toastSeen(p, 'Шаблон сохранён'));
      const saved = await settingWhen(p, (s) => (s.inspectionTemplates ?? []).find((t: any) => t.name === NAME), (t) => !!t);
      await w.ok('the template is stored with its one point', !!saved && saved.checkpoints?.length === 1, String(saved?.checkpoints?.length));
      await go(p, LIST, 3000, TPL_HEADING);
      const row = (await rowOf(w, NAME).innerText().catch(() => '')).replace(/\s+/g, ' ');
      await w.ok(`the list shows it with «${tplPoints(1)}»`, new RegExp(`${tplPoints(1)}(?!\\d)`).test(row), row || 'no row of the template');
      await rowMenu(w, NAME).click(); await p.getByRole('menuitem', { name: TPL_HIDE }).click(); await p.waitForTimeout(1500);
      const hidden = await settingWhen(p, (s) => (s.inspectionTemplates ?? []).find((t: any) => t.name === NAME)?.isVisible, (v) => v === false);
      await w.ok('«Скрыть»: stored hidden, the tag «скрыт» on view', hidden === false && (await w.text()).includes(TPL_HIDDEN_TAG));
      await rowMenu(w, NAME).click(); await p.getByRole('menuitem', { name: TPL_SHOW }).click(); await p.waitForTimeout(1500);
      const shown = await settingWhen(p, (s) => (s.inspectionTemplates ?? []).find((t: any) => t.name === NAME)?.isVisible, (v) => v === true);
      await w.ok('«Показать»: stored visible again', shown === true);
      await rowMenu(w, NAME).click(); await p.getByRole('menuitem', { name: TPL_DELETE }).click(); await p.waitForTimeout(600);
      await w.ok('«Удалить» asks «Удалить чек-лист?»', await p.getByRole('alertdialog').getByText(TPL_DELETE_ASK).isVisible().catch(() => false));
      await w.shot('confirm');
      await p.getByRole('alertdialog').getByRole('button', { name: 'Удалить', exact: true }).click();
      await w.ok(`toast «Шаблон «${NAME}» удалён»`, await toastSeen(p, `Шаблон «${NAME}» удалён`));
      const t = await w.text();
      await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    } finally {
      const gone = await removeTemplates(w).catch(() => 0);
      const after = (await templates(w)).length;
      await w.ok('the walk left no template of its own: the count is back', after === before, `before ${before}, after ${after}, removed in finally ${gone}`);
    }
  }, BASIS_P11);
});
