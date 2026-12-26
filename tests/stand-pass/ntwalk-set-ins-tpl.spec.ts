// SET-INS-002E (part 11, nativelead 356): the owner works the template list. «Добавить чек-лист» makes a stub and opens the
// editor; the walk names it `T11-13 Чек-лист`, gives it one point with a photo, saves («Шаблон сохранён»); the list shows it
// with «Пунктов: 1»; the row menu «Действия» hides it (tag «скрыт») and shows it again; «Удалить» asks «Удалить чек-лист?» and
// removes it with its toast. The walk never touches «Сделать по умолчанию» (a studio-wide choice). The template count is the
// same before and after.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT, type Walk } from './ordersWalk';
import { headingShown, toastSeen } from './settingsWalk';
import { BASIS_P11, tag11, settingsOf, settingWhen } from './tailWalk';

const NAME = tag11(13, 'Чек-лист');
const LIST = '/settings/inspections/templates';
const templates = async (w: Walk) => {
  const s = await settingsOf(w.p);
  return (Array.isArray(s.inspectionTemplates) ? s.inspectionTemplates : []) as Array<Record<string, any>>;
};
/** The «Действия» menu of the row that shows `name`. */
const rowMenu = (w: Walk, name: string) =>
  w.p.getByText(name, { exact: true }).first().locator('xpath=ancestor::*[.//button[@aria-label="Действия"]][1]').getByRole('button', { name: 'Действия' });

/** Every template named `T11-13…` is deleted from the list; returns how many went. */
async function removeTemplates(w: Walk): Promise<number> {
  let n = 0;
  for (const t of (await templates(w)).filter((x) => String(x.name).startsWith('T11-13'))) {
    await go(w.p, LIST, 3000, 'Чек-листы осмотра');
    await rowMenu(w, String(t.name)).click({ timeout: 10_000 }).catch(() => {});
    await w.p.getByRole('menuitem', { name: 'Удалить' }).click({ timeout: 5000 }).catch(() => {});
    await w.p.getByRole('alertdialog').getByRole('button', { name: 'Удалить', exact: true }).click({ timeout: 5000 }).catch(() => {});
    if (await toastSeen(w.p, `Шаблон «${t.name}» удалён`)) n++;
  }
  return n;
}

test('set-ins-tpl web', async ({ app: p }) => {
  test.setTimeout(360_000);
  await orderWalk(p, 'set-ins-tpl', pairOwner(), async (w) => {
    await go(p, LIST, 3000, 'Чек-листы осмотра');
    const left = await removeTemplates(w);
    if (left) w.note('leftover of an earlier run', `${left} T11-13 template(s) removed first`);
    const before = (await templates(w)).length;
    await go(p, LIST, 3000, 'Чек-листы осмотра');
    await w.ok('header «Чек-листы осмотра»', await headingShown(p, 'Чек-листы осмотра'));
    try {
      await p.getByRole('button', { name: 'Добавить чек-лист' }).click(); await p.waitForTimeout(2500);
      await w.ok('«Добавить чек-лист» opens the editor of a new stub', /\/settings\/inspections\/templates\/[^/]+$/.test(new URL(p.url()).pathname)
        && await headingShown(p, 'Шаблон осмотра'), p.url());
      await w.ok('the stub is named «Новый чек-лист»', (await p.getByPlaceholder('Например, Осмотр кузова').inputValue().catch(() => '')) === 'Новый чек-лист');
      await p.getByPlaceholder('Например, Осмотр кузова').fill(NAME);
      await p.getByRole('button', { name: 'Чек-пойнт' }).click(); await p.waitForTimeout(500);
      await p.getByPlaceholder('Название пункта').last().fill('T11 Капот');
      const photo = p.getByRole('switch', { name: 'Фото' }).last();
      if ((await photo.getAttribute('aria-checked')) !== 'true') await photo.click();
      await p.getByRole('button', { name: 'Сохранить и закрыть' }).click();
      await w.ok('toast «Шаблон сохранён»', await toastSeen(p, 'Шаблон сохранён'));
      const saved = await settingWhen(p, (s) => (s.inspectionTemplates ?? []).find((t: any) => t.name === NAME), (t) => !!t);
      await w.ok('the template is stored with its one point', !!saved && saved.checkpoints?.length === 1, String(saved?.checkpoints?.length));
      await go(p, LIST, 3000, 'Чек-листы осмотра');
      await w.ok('the list shows it with «Пунктов: 1»', (await rowMenu(w, NAME).locator('xpath=ancestor::*[1]').innerText().catch(() => '')).includes('Пунктов: 1')
        || (await w.text()).includes('Пунктов: 1'));
      await rowMenu(w, NAME).click(); await p.getByRole('menuitem', { name: 'Скрыть' }).click(); await p.waitForTimeout(1500);
      const hidden = await settingWhen(p, (s) => (s.inspectionTemplates ?? []).find((t: any) => t.name === NAME)?.isVisible, (v) => v === false);
      await w.ok('«Скрыть»: stored hidden, the tag «скрыт» on view', hidden === false && (await w.text()).includes('скрыт'));
      await rowMenu(w, NAME).click(); await p.getByRole('menuitem', { name: 'Показать' }).click(); await p.waitForTimeout(1500);
      const shown = await settingWhen(p, (s) => (s.inspectionTemplates ?? []).find((t: any) => t.name === NAME)?.isVisible, (v) => v === true);
      await w.ok('«Показать»: stored visible again', shown === true);
      await rowMenu(w, NAME).click(); await p.getByRole('menuitem', { name: 'Удалить' }).click(); await p.waitForTimeout(600);
      await w.ok('«Удалить» asks «Удалить чек-лист?»', await p.getByRole('alertdialog').getByText('Удалить чек-лист?').isVisible().catch(() => false));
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
