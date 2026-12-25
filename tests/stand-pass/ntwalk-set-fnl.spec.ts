// SET-FNL-001E (part 11, nativelead 356): the owner edits the lead funnel. Outcome stages carry «исход · заказ» / «исход ·
// отказ» and no «Удалить»; an empty or a repeated name keeps «Сохранить и закрыть» idle with the line under the list
// (departure from the case: the error toasts sit behind a disabled button, the code never reaches them); a stage `T11-1
// Перезвонить` is saved («Воронка сохранена»), is there after a reload, and is removed by the walk.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT, type Walk } from './ordersWalk';
import { headingShown, labelShown, toastSeen } from './settingsWalk';
import { BASIS_P11, tag11, settingWhen } from './tailWalk';

const NAME = tag11(1, 'Перезвонить');
const ROW = 'Например, Перезвонить';
const SAVE = 'Сохранить и закрыть';
const stagesOf = (s: Record<string, any>): string[] => (Array.isArray(s.funnelStages) ? s.funnelStages : []).map((x: any) => String(x.name));

/** Removes every stage named NAME from the editor and saves; returns how many went. */
async function removeStages(w: Walk): Promise<number> {
  const p = w.p;
  await go(p, '/settings/funnel', 3000, 'Воронка лидов');
  let n = 0;
  for (let i = 0; i < 5; i++) {
    const values = await p.getByPlaceholder(ROW).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value.trim()));
    const at = values.indexOf(NAME);
    if (at < 0) break;
    await p.getByPlaceholder(ROW).nth(at).locator('xpath=../..').getByRole('button', { name: 'Удалить' }).click();
    await p.waitForTimeout(600); n++;
  }
  if (n) { await p.getByRole('button', { name: SAVE }).click({ timeout: 10_000 }).catch(() => {}); await toastSeen(p, 'Воронка сохранена'); }
  return n;
}

test('set-fnl web', async ({ app: p }) => {
  test.setTimeout(300_000);
  await orderWalk(p, 'set-fnl', pairOwner(), async (w) => {
    const left = await removeStages(w);
    if (left) w.note('leftover of an earlier run', `${left} «${NAME}» removed first`);
    await go(p, '/settings/funnel', 3000, 'Воронка лидов');
    await w.ok('header «Воронка лидов»', await headingShown(p, 'Воронка лидов'));
    await w.ok('outcome tag «исход · заказ»', await labelShown(p, 'исход · заказ'));
    await w.ok('outcome tag «исход · отказ»', await labelShown(p, 'исход · отказ'));
    const outcome = p.locator('div.rounded-xl').filter({ has: p.getByText(/^исход · (заказ|отказ)$/) });
    await w.ok('outcome stages have no «Удалить»', (await outcome.count()) >= 2 && (await outcome.getByRole('button', { name: 'Удалить' }).count()) === 0, `outcome rows ${await outcome.count()}`);
    await w.ok('«Выше»/«Ниже» on the rows', await p.getByRole('button', { name: 'Выше' }).first().isVisible().catch(() => false)
      && await p.getByRole('button', { name: 'Ниже' }).first().isVisible().catch(() => false));
    const before = await p.getByPlaceholder(ROW).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value.trim()));
    await p.getByRole('button', { name: 'Стадия', exact: true }).click(); await p.waitForTimeout(800);
    const now = await p.getByPlaceholder(ROW).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value.trim()));
    const fresh = now.indexOf('');
    await w.need('«Стадия» adds an empty row', now.length === before.length + 1 && fresh >= 0, `rows ${before.length} -> ${now.length}`);
    await w.ok('an empty name: «Есть стадии без названия.» and save idle', (await w.text()).includes('Есть стадии без названия')
      && await p.getByRole('button', { name: SAVE }).isDisabled().catch(() => false));
    const input = p.getByPlaceholder(ROW).nth(fresh);
    await input.fill(before[0]); await p.waitForTimeout(600);
    await w.ok('a repeated name: «У стадий совпадают названия.» and save idle', (await w.text()).includes('У стадий совпадают названия')
      && await p.getByRole('button', { name: SAVE }).isDisabled().catch(() => false), `repeated «${before[0]}»`);
    await input.fill(NAME); await p.waitForTimeout(600);
    await w.shot('filled');
    try {
      await p.getByRole('button', { name: SAVE }).click();
      await w.ok('toast «Воронка сохранена»', await toastSeen(p, 'Воронка сохранена'));
      const stored = await settingWhen(p, stagesOf, (s) => s.includes(NAME));
      await w.ok('the stage is stored once', stored.filter((x) => x === NAME).length === 1, stored.join(' | '));
      await p.reload(); await p.waitForTimeout(8000);
      await go(p, '/settings/funnel', 3000, 'Воронка лидов');
      const after = await p.getByPlaceholder(ROW).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value.trim()));
      await w.ok('after a reload the stage is in the editor', after.includes(NAME) && after.length === now.length, `rows ${after.length}`);
      const t = await w.text();
      await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    } finally {
      const gone = await removeStages(w).catch(() => 0);
      const rest = await settingWhen(p, stagesOf, (s) => !s.includes(NAME)).catch(() => [NAME]);
      await w.ok('the walk removed its stage', gone === 1 && !rest.includes(NAME), `removed ${gone}`);
    }
  }, BASIS_P11);
});
