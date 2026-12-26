// SET-CLS-001E (part 11, nativelead 356): the owner edits the car classes. An empty name and a repeated one are refused
// inline; `T11-3 Класс` is added, renamed to `T11-3 Класс Б`, saved («Классы сохранены»), there after a reload, deleted and
// saved again. The switch «Цены по классам машин» is flipped, saved, and put back in a finally block. A studio that never
// stored a list keeps the five default classes stored explicitly after the walk (the screen saves the whole list).
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT, type Walk } from './ordersWalk';
import { headingShown, labelShown, toastSeen } from './settingsWalk';
import { BASIS_P11, tag11, settingWhen } from './tailWalk';

const NAME = tag11(3, 'Класс');
const RENAMED = tag11(3, 'Класс Б');
const SAVE = 'Сохранить и закрыть';
const PRICES = 'Цены по классам машин';
const names = (s: Record<string, any>): string[] => (Array.isArray(s.carClasses) ? s.carClasses : []).map((c: any) => String(c.name));

/** Deletes every class whose name starts with `T11-3` and saves; returns how many went. */
async function removeClasses(w: Walk): Promise<number> {
  const p = w.p;
  await go(p, '/settings/car-classes', 3000, 'Классы машин');
  let n = 0;
  for (let i = 0; i < 5; i++) {
    const del = p.getByRole('button', { name: /^Удалить класс T11-3/ }).first();
    if (!(await del.isVisible().catch(() => false))) break;
    await del.click(); await p.waitForTimeout(600); n++;
  }
  if (n) { await p.getByRole('button', { name: SAVE }).click(); await toastSeen(p, 'Классы сохранены'); }
  return n;
}

test('set-cls web', async ({ app: p }) => {
  test.setTimeout(300_000);
  await orderWalk(p, 'set-cls', pairOwner(), async (w) => {
    const left = await removeClasses(w);
    if (left) w.note('leftover of an earlier run', `${left} T11-3 class(es) removed first`);
    await go(p, '/settings/car-classes', 3000, 'Классы машин');
    await w.ok('header «Классы машин»', await headingShown(p, 'Классы машин'));
    await w.ok('the switches «Цены по классам машин» and the hints', await p.getByRole('switch', { name: PRICES }).isVisible().catch(() => false)
      && await p.getByRole('switch', { name: 'Подсказывать класс по марке и модели' }).isVisible().catch(() => false));
    const pricesWas = (await p.getByRole('switch', { name: PRICES }).getAttribute('aria-checked')) === 'true';
    w.note('«Цены по классам машин» before the walk', pricesWas ? 'on' : 'off');
    const add = async (name: string) => { await p.getByPlaceholder('Название нового класса').fill(name); await p.getByRole('button', { name: 'Добавить класс' }).click(); await p.waitForTimeout(600); };
    try {
      await add('');
      await w.ok('an empty name: «Укажите название класса»', await labelShown(p, 'Укажите название класса'));
      await add(NAME);
      await w.ok('the class is added to the screen', await p.getByRole('region', { name: NAME }).isVisible().catch(() => false)
        || await p.locator(`section[aria-label="${NAME}"]`).isVisible().catch(() => false));
      await add(NAME);
      await w.ok('a repeated name: «Такой класс уже есть»', await labelShown(p, 'Такой класс уже есть'));
      await p.locator(`section[aria-label="${NAME}"]`).getByLabel('Название класса').fill(RENAMED); await p.waitForTimeout(500);
      const sw = p.getByRole('switch', { name: PRICES });
      const flip = !(await sw.isDisabled().catch(() => true));
      // the keyboard of the field filled above still moves the page of the phone: a press then lands beside the switch
      await p.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); }); await p.waitForTimeout(1200);
      if (flip) { await sw.click(); await w.ok('the press flipped the switch', (await sw.getAttribute('aria-checked').catch(() => null)) === String(!pricesWas)); } else w.note('«Цены по классам машин»', 'disabled: the owner lacks the pay rule');
      await w.shot('filled');
      await p.getByRole('button', { name: SAVE }).click();
      await w.ok('toast «Классы сохранены»', await toastSeen(p, 'Классы сохранены'));
      const stored = await settingWhen(p, names, (n) => n.includes(RENAMED));
      await w.ok('the renamed class is stored once, the old name is not', stored.filter((x) => x === RENAMED).length === 1 && !stored.includes(NAME), stored.join(' | '));
      if (flip) await w.ok('the switch is stored flipped', (await settingWhen(p, (s) => s.carClassPrices === true, (v) => v !== pricesWas)) !== pricesWas);
      await p.reload(); await p.waitForTimeout(8000);
      await go(p, '/settings/car-classes', 3000, 'Классы машин');
      await w.ok('after a reload the class is on the screen', await p.locator(`section[aria-label="${RENAMED}"]`).isVisible().catch(() => false));
      const t = await w.text();
      await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
      w.skipped('a deleted class gone from the service form list', 'needs a walk step on the service form class prices; the list here is read from the store');
    } finally {
      const gone = await removeClasses(w).catch(() => 0);
      await go(p, '/settings/car-classes', 3000, 'Классы машин');
      const sw = p.getByRole('switch', { name: PRICES });
      if (((await sw.getAttribute('aria-checked').catch(() => null)) === 'true') !== pricesWas && !(await sw.isDisabled().catch(() => true))) {
        await sw.click(); await p.getByRole('button', { name: SAVE }).click(); await toastSeen(p, 'Классы сохранены');
      }
      const rest = await settingWhen(p, names, (n) => !n.some((x) => x.startsWith('T11-3'))).catch(() => [] as string[]);
      const prices = await settingWhen(p, (s) => s.carClassPrices === true, (v) => v === pricesWas).catch(() => !pricesWas);
      await w.ok('the walk removed its class and put the switch back', gone >= 1 && !rest.some((x) => x.startsWith('T11-3')) && prices === pricesWas, `removed ${gone}`);
    }
  }, BASIS_P11);
});
