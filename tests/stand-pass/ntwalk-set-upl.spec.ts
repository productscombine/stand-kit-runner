// SET-UPL-001E (part 11, nativelead 356): the owner opens «Файлы на этом телефоне» (/uploads). With nothing queued the screen
// says «Этот телефон всё отправил» and shows no «Повторить всё»; with rows, «Повторить всё» is there. The holder row with
// «Позвать» lives in the native shell only: not exercised on the web (NOTE kept). Nothing is sent or removed.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { headingShown } from './settingsWalk';
import { BASIS_P11 } from './tailWalk';

test('set-upl web', async ({ app: p }) => {
  test.setTimeout(180_000);
  await orderWalk(p, 'set-upl', pairOwner(), async (w) => {
    await go(p, '/uploads', 3000, 'Файлы на этом телефоне');
    await w.ok('header «Файлы на этом телефоне»', await headingShown(p, 'Файлы на этом телефоне'));
    const t = await w.text();
    const retry = await p.getByRole('button', { name: 'Повторить всё' }).isVisible().catch(() => false);
    if (t.includes('Этот телефон всё отправил')) {
      w.note('upload queue', 'empty');
      await w.ok('empty: no «Повторить всё»', !retry);
    } else {
      w.note('upload queue', 'has rows');
      await w.ok('with rows: «Повторить всё» on view', retry);
    }
    w.skipped('the holder row «Неизвестно кто» and «Позвать»', 'native shell only: the web has no device holder of files');
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('uploads');
  }, BASIS_P11);
});
