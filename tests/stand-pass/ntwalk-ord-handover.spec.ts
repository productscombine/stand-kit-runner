// ORD-HANDOVER-001E (part 8, nativelead 2970): the handover act of a finished order: compose it, then the photo of the
// signed act is chosen with no network («Ждёт отправки») and is sent once the network is back; «Открыть PDF» works.
// The order is closed with its contract signed (sharedClosedOrder): the seed of the shard closes one, in WALK_ORDER «p77 b3»
// handed the car over without an act (reason «Клиент спешит»), so the act is made here.
// The file input of the step takes images (accept image/*): the walk gives it a small JPEG, not the case's «test PDF».
import { leaveField, nativeOnlyStep, test } from './kit';
import { sharedClosedOrder } from './standPass';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';

// the small JPEG the p77 walk uploads (the same bytes)
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD7LooooA//2Q==', 'base64');
const WAITS = 'Ждёт отправки';
/** The act line word of a signed act, copied from DOC_STATUS_WORDS.handover.signed (orderDocuments/documentRows.ts): the walk
 * runs in Node with no app import; scripts/standPassLock.test.mjs holds the copy equal to the source. */
const SIGNED = 'Оформлен';

test('ord-handover web', async ({ app: p }) => {
  test.setTimeout(600_000);
  const oid = sharedClosedOrder('ord-handover');
  await orderWalk(p, 'ord-handover', pairOwner(), async (w) => {
    await go(p, `/orders/${oid}`, 4000);
    await go(p, `/orders/${oid}/documents/handover`, 6000);
    let t = await w.text();
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    w.note('screen at open', t.slice(0, 300));
    const choose = p.getByRole('button', { name: 'Выбрать файл' }).first();
    if (!(await choose.isVisible().catch(() => false))) {
      const phone = p.getByLabel('Телефон клиента', { exact: true }).first();
      if (await phone.isVisible().catch(() => false) && !(await phone.inputValue())) { await phone.fill('+7902' + String(Date.now()).slice(-7)); await phone.blur(); await p.waitForTimeout(1500); await leaveField(p); }
      const look = p.getByRole('button', { name: 'Посмотреть акт' }).first();
      await w.need('the act can be composed («Посмотреть акт»)', await look.isEnabled().catch(() => false), t.slice(0, 300));
      await look.click(); await p.waitForTimeout(3000);
      await w.ok('preview «Проверьте акт»', await p.getByRole('heading', { name: 'Проверьте акт' }).first().isVisible().catch(() => false));
      await w.ok('preview: «В файле два экземпляра.»', (await w.text()).includes('В файле два экземпляра.'));
      await p.getByRole('button', { name: 'Составить акт' }).first().click();
      const made = await p.getByRole('heading', { name: 'Акт составлен' }).first().waitFor({ timeout: 90_000 }).then(() => true).catch(() => false);
      await w.ok('«Акт составлен» comes with its file row', made && (await p.getByRole('button', { name: /Открыть|PDF|Скачать/ }).first().isVisible().catch(() => false)), (await w.text()).slice(0, 300));
      await w.shot('composed');
      await p.getByRole('button', { name: 'Готово' }).first().click().catch(() => {}); await p.waitForTimeout(3000);
      // the composed act goes out through the queue first («Акт выдачи · Черновик», «Ждёт отправки», «Отправляем файлы: 0 из 1»):
      // the photo step comes only once it is sent (HandoverBlock act.step 'waiting' -> 'photo'). Tester 2040 read it 3 s after
      // «Готово», all three runs. Online the queue is given 3 minutes; still waiting then = a FAIL (a finding: the act stays unsent).
      const sentAct = await choose.waitFor({ timeout: 180_000 }).then(() => true).catch(() => false);
      await w.ok('online: the composed act leaves the queue and the photo step comes («Выбрать файл»)', sentAct, (await w.text()).slice(0, 300));
    }
    await w.need('the photo step of the signed act («Выбрать файл»)', await choose.isVisible().catch(() => false), (await w.text()).slice(0, 300));
    nativeOnlyStep(p, 'file-pick', 'the photo of the signed act');
    await p.context().setOffline(true);
    try {
      await p.getByLabel('Файл акта выдачи').setInputFiles({ name: 'act.jpg', mimeType: 'image/jpeg', buffer: JPEG });
      const waits = await p.getByText(WAITS).first().waitFor({ timeout: 30_000 }).then(() => true).catch(() => false);
      await w.ok('offline: «Ждёт отправки»', waits, (await w.text()).slice(0, 300));
      await w.shot('offline');
    } finally { await p.context().setOffline(false); }
    const retry = p.getByRole('button', { name: 'Повторить' }).first();
    if (await retry.isVisible().catch(() => false)) { w.note('retry', '«Повторить» offered after the network came back: pressed'); await retry.click(); }
    // «Ждёт отправки» going away is not the end: the photo is then in flight («Отправляем файлы…») and the block is back on
    // the photo step, act still «Напечатан, ждёт подписи» (tester 2045: read here at once, «Открыть PDF» not yet there, a FAIL). The end
    // state is the act line saying «Оформлен» (HandoverBlock step 'signed'): the walk waits for it, 180 s like the queue.
    const sent = await p.getByText(WAITS).first().waitFor({ state: 'hidden', timeout: 180_000 }).then(() => true).catch(() => false);
    await w.ok('online: the act is sent (no «Ждёт отправки» left)', sent);
    const line = p.getByTestId('handover-doc-line').first();
    const signed = await line.filter({ hasText: SIGNED }).waitFor({ timeout: 180_000 }).then(() => true).catch(() => false);
    await w.ok(`online: the act line says «${SIGNED}» once the photo is sent`, signed, (await line.innerText().catch(() => '')) + ' | ' + (await w.text()).slice(0, 200));
    await w.ok('«Открыть PDF» is offered', await p.getByRole('button', { name: 'Открыть PDF' }).first().isVisible().catch(() => false));
    w.note('act lines on the screen', String(await p.getByTestId('handover-doc-line').count().catch(() => 0)));
    await go(p, `/orders/${oid}/documents`, 6000, 'Документы');
    t = await w.text();
    const n = (t.match(/Акт выдачи/g) ?? []).length;
    w.note('«Акт выдачи» on the documents list', String(n));
    await w.ok('the act is not listed twice', n <= 2, `${n} mentions`);
    await w.shot('documents');
  });
});
