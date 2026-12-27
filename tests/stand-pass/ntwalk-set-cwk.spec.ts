// SET-CWK-001E (part 11, nativelead 356): the owner edits the client work numbers. Three number fields (min 1); a 0, a -1 or
// an empty field is saved as the default, never as 0 or below (departure from the case: no error is shown, the code falls
// back to the default); 3, 4, 120 are saved («Настройки сохранены») and shown after a reload. The studio-wide values are
// put back in a finally block, a red run included.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT, type Walk } from './ordersWalk';
import { headingShown, labelShown, toastSeen } from './settingsWalk';
import { BASIS_P11, settingWhen } from './tailWalk';

const IDS = ['qualityDays', 'regularOrders', 'dormantDays'] as const;
const KEY = { qualityDays: 'qualityCheckDays', regularOrders: 'regularMinOrders', dormantDays: 'dormantDays' } as const;
const SAVE = 'Сохранить и закрыть';
const follow = (s: Record<string, any>): Record<string, number> => (s.followUp ?? {}) as Record<string, number>;

async function setAll(w: Walk, v: Record<(typeof IDS)[number], string>): Promise<boolean> {
  const p = w.p;
  await go(p, '/settings/client-work', 3000, 'Работа с клиентами');
  for (const id of IDS) await p.locator(`#${id}`).fill(v[id]);
  await p.getByRole('button', { name: SAVE }).click();
  return toastSeen(p, 'Настройки сохранены');
}

test('set-cwk web', async ({ app: p }) => {
  test.setTimeout(300_000);
  await orderWalk(p, 'set-cwk', pairOwner(), async (w) => {
    await go(p, '/settings/client-work', 3000, 'Работа с клиентами');
    await w.ok('header «Работа с клиентами»', await headingShown(p, 'Работа с клиентами'));
    for (const l of ['Звонок качества после выдачи, дней', '«Постоянный» от, заказов', '«Давно не был» после, дней']) await w.ok(`label ${l}`, await labelShown(p, l));
    const was = {} as Record<(typeof IDS)[number], string>;
    for (const id of IDS) was[id] = await p.locator(`#${id}`).inputValue();
    w.note('values before the walk', JSON.stringify(was));
    await w.need('the three fields hold numbers', IDS.every((id) => Number(was[id]) > 0), JSON.stringify(was));
    try {
      await w.ok('each field is a number field with min 1', (await Promise.all(IDS.map(async (id) =>
        (await p.locator(`#${id}`).getAttribute('type')) === 'number' && (await p.locator(`#${id}`).getAttribute('min')) === '1'))).every(Boolean));
      const letters = await p.locator('#qualityDays').fill('abc').then(() => 'typed', () => 'refused by the number field');
      w.note('letters «abc» in a field', letters);
      await w.ok('0, -1 and an empty field save', await setAll(w, { qualityDays: '0', regularOrders: '-1', dormantDays: '' }));
      const bad = await settingWhen(p, follow, (f) => f.qualityCheckDays !== Number(was.qualityDays) || f.regularMinOrders !== Number(was.regularOrders));
      // an absent field = the default (tester 2053 stored {}: the screen dropped them, the defaults show)
      await w.ok('none is stored as 0 or below (absent = the default)', IDS.every((id) => bad[KEY[id]] === undefined || Number(bad[KEY[id]]) > 0), JSON.stringify(bad));
      await w.ok('3, 4, 120 save', await setAll(w, { qualityDays: '3', regularOrders: '4', dormantDays: '120' }));
      const good = await settingWhen(p, follow, (f) => f.qualityCheckDays === 3 && f.regularMinOrders === 4 && f.dormantDays === 120);
      await w.ok('3, 4, 120 are stored', good.qualityCheckDays === 3 && good.regularMinOrders === 4 && good.dormantDays === 120, JSON.stringify(good));
      await p.reload(); await p.waitForTimeout(8000);
      await go(p, '/settings/client-work', 3000, 'Работа с клиентами');
      const shown = await Promise.all(IDS.map((id) => p.locator(`#${id}`).inputValue()));
      await w.ok('after a reload the screen shows 3, 4, 120', shown.join(',') === '3,4,120', shown.join(','));
      const t = await w.text();
      await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
      await w.shot('saved');
    } finally {
      const back = await setAll(w, was).catch(() => false);
      const f = await settingWhen(p, follow, (x) => IDS.every((id) => x[KEY[id]] === Number(was[id]))).catch(() => ({} as Record<string, number>));
      await w.ok('the studio values are put back', back && IDS.every((id) => f[KEY[id]] === Number(was[id])), JSON.stringify(f));
    }
  }, BASIS_P11);
});
