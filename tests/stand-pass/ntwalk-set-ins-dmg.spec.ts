// SET-INS-004E (part 11, nativelead 356): the owner edits the damage types. «Повреждение» adds a row: empty, it gives «Есть
// пункты без названия.» with «Сохранить и закрыть» idle; `T11-15 Вмятина` twice gives «У пунктов совпадают названия.»; the
// second row is removed and the save stores the type («Справочник сохранён»); it is on the screen after a reload. The walk
// removes its type after and saves; the stored list is back to the count it had.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT, type Walk } from './ordersWalk';
import { headingShown, labelShown, toastSeen } from './settingsWalk';
import { BASIS_P11, tag11, settingsOf, settingWhen } from './tailWalk';

const NAME = tag11(15, 'Вмятина');
const ROUTE = '/settings/inspections/damages';
const ROW = 'Например, Скол';
const SAVE = 'Сохранить и закрыть';
const stored = async (w: Walk): Promise<string[]> => {
  const s = await settingsOf(w.p);
  return (Array.isArray(s.inspectionDamageTypes) ? s.inspectionDamageTypes : []).map((d: any) => String(d.name));
};

/** Every row named `T11-15…` is deleted on the screen and the list saved; returns how many went. */
async function removeDamages(w: Walk): Promise<number> {
  const p = w.p;
  await go(p, ROUTE, 3000, 'Типы повреждений');
  let n = 0;
  for (let i = 0; i < 10; i++) {
    const values = await p.getByPlaceholder(ROW).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value.trim()));
    const at = values.findIndex((v) => v.startsWith('T11-15'));
    if (at < 0) break;
    await p.getByPlaceholder(ROW).nth(at).locator('xpath=ancestor::*[.//button[@aria-label="Удалить"]][1]').getByRole('button', { name: 'Удалить' }).click();
    await p.waitForTimeout(500); n++;
  }
  if (n) { await p.getByRole('button', { name: SAVE }).click(); await toastSeen(p, 'Справочник сохранён'); }
  return n;
}

test('set-ins-dmg web', async ({ app: p }) => {
  test.setTimeout(300_000);
  await orderWalk(p, 'set-ins-dmg', pairOwner(), async (w) => {
    const left = await removeDamages(w);
    if (left) w.note('leftover of an earlier run', `${left} T11-15 row(s) removed first`);
    const before = await stored(w);
    w.note('damage types stored before', before.length ? `${before.length}` : 'none: the screen shows the built-in set');
    try {
      await go(p, ROUTE, 3000, 'Типы повреждений');
      await w.ok('header «Типы повреждений»', await headingShown(p, 'Типы повреждений'));
      const save = p.getByRole('button', { name: SAVE });
      await p.getByRole('button', { name: 'Повреждение' }).click(); await p.waitForTimeout(400);
      await w.ok('an empty row: «Есть пункты без названия.» and the save idle', await labelShown(p, 'Есть пункты без названия.') && await save.isDisabled());
      await p.getByPlaceholder(ROW).last().fill(NAME);
      await p.getByRole('button', { name: 'Повреждение' }).click(); await p.waitForTimeout(400);
      await p.getByPlaceholder(ROW).last().fill(NAME);
      await w.ok('a repeated name: «У пунктов совпадают названия.» and the save idle', await labelShown(p, 'У пунктов совпадают названия.') && await save.isDisabled());
      await p.getByPlaceholder(ROW).last().locator('xpath=ancestor::*[.//button[@aria-label="Удалить"]][1]').getByRole('button', { name: 'Удалить' }).click();
      await p.waitForTimeout(400);
      await w.shot('filled');
      await save.click();
      await w.ok('toast «Справочник сохранён»', await toastSeen(p, 'Справочник сохранён'));
      const names = await settingWhen(p, (s) => (s.inspectionDamageTypes ?? []).map((d: any) => String(d.name)), (n: string[]) => n.includes(NAME));
      await w.ok('the type is stored once', names.filter((n) => n === NAME).length === 1, names.join(' | '));
      await p.reload(); await p.waitForTimeout(6000);
      await go(p, ROUTE, 3000, 'Типы повреждений');
      const values = await p.getByPlaceholder(ROW).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value.trim()));
      await w.ok('after a reload the type is on the screen', values.includes(NAME));
      const t = await w.text();
      await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    } finally {
      const gone = await removeDamages(w).catch(() => 0);
      // the persist write is debounced («removed 1, stored 1» read before it: tester 2053): wait until no T11-15 is stored
      const after = await settingWhen(p, (s) => (Array.isArray(s.inspectionDamageTypes) ? s.inspectionDamageTypes : []).map((d: any) => String(d.name)),
        (n: string[]) => !n.some((x) => x.startsWith('T11-15')));
      await w.ok('the walk removed its type: no T11-15 stored', !after.some((n) => n.startsWith('T11-15')) && gone >= 1, `removed ${gone}, stored ${after.length}`);
      if (!before.length && after.length) w.note('damage types stored after', `${after.length}: the screen saves the whole list, the built-in set is now stored explicitly`);
    }
  }, BASIS_P11);
});
