// ORD-STAGECHK-001E (part 8, nativelead 2970): the stage checklist opens for a real stage; a tick survives a reload.
import { test } from './kit';
import { sharedOpenOrder } from './standPass';
import { orderWalk, pairOwner, go, persistedState } from './ordersWalk';

const stagesOf = async (p: import('@playwright/test').Page, oid: string) =>
  ((await persistedState(p))?.orderStageInstances ?? []).filter((i: any) => i.orderId === oid && !i.deletedAt);

test('ord-stagechk web', async ({ app: p }) => {
  test.setTimeout(420_000);
  const oid = sharedOpenOrder('ord-stagechk');
  await orderWalk(p, 'ord-stagechk', pairOwner(), async (w) => {
    await go(p, `/orders/${oid}`, 5000);
    const stages = await stagesOf(p, oid);
    await w.need('the order has stages in the app store', stages.length > 0, `${stages.length} stage rows for ${oid}`);
    const withChecks = stages.find((s: any) => (s.checklist ?? []).length > 0);
    const stage = withChecks ?? stages[0];
    w.note('stage under test', `${stage.stageName} (${stage.id}), checks ${(stage.checklist ?? []).length}`);
    await go(p, `/orders/${oid}/stages/${stage.id}/checklist`, 4000);
    let t = await w.text();
    await w.ok('a valid id is never «Стадия не найдена»', !t.includes('Стадия не найдена'));
    await w.ok('the subtitle «Проверки качества»', t.includes('Проверки качества'));
    await w.ok('the stage name is the heading', await p.getByRole('heading', { name: stage.stageName }).first().isVisible().catch(() => false), stage.stageName);
    const items = stage.checklist ?? [];
    if (!items.length) { await w.ok('a stage with no checks says so', t.includes('У этой стадии нет проверок.')); w.skipped('a check is ticked and kept after reload', `the stage «${stage.stageName}» has no checks`); return; }
    const names: string[] = items.map((i: any) => String(i.text ?? '')).filter(Boolean);
    const want = (n: string) => names.filter((x) => x === n).length;
    await w.ok('every check is listed once', names.every((n) => t.split(n).length - 1 === want(n)), names.join(' | ').slice(0, 300));
    const first = items[0];
    const wasDone = stage.checklistResults?.[first.id]?.state === 'done';
    if (wasDone) w.note('first check', 'already done before this walk: it is ticked off and on again');
    const tick = p.getByRole('button', { name: 'Готово' }).first();
    if (wasDone) { await tick.click(); await p.waitForTimeout(1500); }
    await tick.click(); await p.waitForTimeout(1500);
    const comment = p.getByPlaceholder('Комментарий').first();
    if (await comment.isVisible().catch(() => false)) { await comment.fill('проверка стенда'); await comment.blur(); await p.waitForTimeout(1500); w.note('comment', 'written'); }
    else w.note('comment', 'the first check takes no comment (item.comment off)');
    await w.shot('ticked');
    await p.waitForTimeout(4000);
    await p.reload(); await p.waitForTimeout(9000);
    const after = (await stagesOf(p, oid)).find((s: any) => s.id === stage.id);
    await w.ok('the tick is kept after a reload', after?.checklistResults?.[first.id]?.state === 'done', JSON.stringify(after?.checklistResults?.[first.id] ?? null));
    await go(p, `/orders/${oid}/stages/${stage.id}/checklist`, 4000);
    t = await w.text();
    await w.ok('after reload no duplicated rows', names.every((n) => t.split(n).length - 1 === want(n)));
    await w.shot('after-reload');
  });
});
