// SET-OMN-001E (part 11, nativelead 356): the owner switches «Учитывать расходы». On: the service form shows «Расходы»; off:
// it is hidden, the amber line says entered costs stay, and no stored cost of a service changes. The studio-wide switch is
// put back in a finally block, a red run included.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT, type Walk } from './ordersWalk';
import { headingShown, labelShown, toastSeen, storedRows } from './settingsWalk';
import { BASIS_P11, settingWhen } from './tailWalk';

const SAVE = 'Сохранить и закрыть';
const LINES = [
  'Расход указывается на услуге: в каталоге обычный, в заказе по факту.',
  'База зарплаты = цена минус расходы. Если расходы больше цены, база 0.',
  'Расход правится, пока этап не закрыт. Потом только через «Изменить сумму».',
  'Расходы видит тот, кому открыты цены заказа.',
  'Маржа по расходам считается в аналитике.',
];
const on = (s: Record<string, any>): boolean => s.orderExpensesEnabled === true;

async function setSwitch(w: Walk, want: boolean): Promise<boolean> {
  const p = w.p;
  await go(p, '/settings/order-money', 3000, 'Расходы в заказах');
  const sw = p.getByRole('switch', { name: 'Учитывать расходы' });
  if (((await sw.getAttribute('aria-checked')) === 'true') !== want) await sw.click();
  await p.waitForTimeout(500);
  return true;
}
const save = async (w: Walk): Promise<boolean> => { await w.p.getByRole('button', { name: SAVE }).click(); return toastSeen(w.p, 'Настройки сохранены'); };
const costShown = async (w: Walk): Promise<boolean> => { await go(w.p, '/settings/services/new', 3000, 'Новая услуга'); return labelShown(w.p, 'Расходы'); };
const costs = async (w: Walk): Promise<string> => (await storedRows(w.p, 'services')).map((s) => `${s.id}:${s.defaultCost ?? ''}`).sort().join(',');

test('set-omn web', async ({ app: p }) => {
  test.setTimeout(300_000);
  await orderWalk(p, 'set-omn', pairOwner(), async (w) => {
    await go(p, '/settings/order-money', 3000, 'Расходы в заказах');
    await w.ok('header «Расходы в заказах»', await headingShown(p, 'Расходы в заказах'));
    await w.ok('«Как это работает» with its five lines', await labelShown(p, 'Как это работает') && (await Promise.all(LINES.map((l) => labelShown(p, l)))).every(Boolean));
    const was = (await p.getByRole('switch', { name: 'Учитывать расходы' }).getAttribute('aria-checked')) === 'true';
    w.note('switch before the walk', was ? 'on' : 'off');
    const costsBefore = await costs(w);
    try {
      await setSwitch(w, true);
      await w.ok('on: saves', await save(w));
      await w.ok('on: stored', await settingWhen(p, on, (v) => v));
      await w.ok('on: the service form shows «Расходы»', await costShown(w));
      await setSwitch(w, false);
      await w.ok('off after on: the line «Выключение скроет поля…»', (await w.text()).includes('Выключение скроет поля'));
      await w.ok('off: saves', await save(w));
      await w.ok('off: stored', !(await settingWhen(p, on, (v) => !v)));
      await w.ok('off: the service form hides «Расходы»', !(await costShown(w)));
      await w.ok('no stored cost of a service changed', (await costs(w)) === costsBefore);
      const t = await w.text();
      await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    } finally {
      await setSwitch(w, was).catch(() => false);
      const back = await save(w).catch(() => false);
      await w.ok('the studio switch is put back', back && (await settingWhen(p, on, (v) => v === was)) === was);
    }
  }, BASIS_P11);
});
