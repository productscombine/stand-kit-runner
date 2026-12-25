// SET-SYN-001E (part 11, nativelead 356): the owner opens «Синхронизация»: the last sync line, one status of the four, the
// sections «Изменения для сервера» and «Фото на отправку»; «Синхронизировать сейчас» runs and the status settles; offline the
// status says «Нет подключения к интернету», the button is idle and the line promises to send later. «Сообщить о проблеме»
// opens its sheet with «Отправить отчёт разработчику», which the walk never presses (closed by its X); «Сбросить кеш
// приложения» opens its dialog, closed by «Закрыть» (no reset pressed). The queue is never cleared.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { headingShown, labelShown } from './settingsWalk';
import { BASIS_P11 } from './tailWalk';

const STATUS = /Нет подключения к интернету|Есть проблемы с отправкой|Синхронизируется…|Всё отправлено на сервер/;

test('set-syn web', async ({ app: p }) => {
  test.setTimeout(300_000);
  await orderWalk(p, 'set-syn', pairOwner(), async (w) => {
    await go(p, '/settings/sync', 3000, 'Синхронизация');
    await w.ok('header «Синхронизация»', await headingShown(p, 'Синхронизация'));
    const t0 = await w.text();
    await w.ok('the line «Последняя синхронизация»', t0.includes('Последняя синхронизация'));
    await w.ok('one status of the four', STATUS.test(t0), t0.match(STATUS)?.[0]);
    await w.ok('sections «Изменения для сервера» and «Фото на отправку»', await headingShown(p, 'Изменения для сервера') && await headingShown(p, 'Фото на отправку'));
    const now = p.getByRole('button', { name: 'Синхронизировать сейчас' });
    await w.ok('«Синхронизировать сейчас» is live online', await now.isEnabled().catch(() => false));
    await now.click(); await p.waitForTimeout(10_000);
    const t1 = await w.text();
    await w.ok('after «Синхронизировать сейчас» the status is «Всё отправлено на сервер»', t1.includes('Всё отправлено на сервер'), t1.match(STATUS)?.[0]);
    await w.ok('the last sync line is no longer «пока не было»', !/Последняя синхронизация\s*\n?\s*пока не было/.test(t1));
    await p.context().setOffline(true);
    try {
      await p.waitForTimeout(2500);
      const t2 = await w.text();
      await w.ok('offline: «Нет подключения к интернету»', t2.includes('Нет подключения к интернету'));
      await w.ok('offline: «Синхронизировать сейчас» is idle', await now.isDisabled().catch(() => false));
      await w.ok('offline: «Мы отправим всё на сервер, как только появится связь.»', t2.includes('Мы отправим всё на сервер, как только появится связь.'));
      await w.shot('offline');
    } finally { await p.context().setOffline(false); }
    await p.waitForTimeout(2500);
    await p.getByRole('button', { name: 'Сообщить о проблеме' }).click(); await p.waitForTimeout(800);
    const sheet = p.locator('h3', { hasText: 'Сообщить о проблеме' });
    await w.ok('«Сообщить о проблеме» opens its sheet with the send button', await sheet.isVisible().catch(() => false)
      && await p.getByRole('button', { name: 'Отправить отчёт разработчику' }).isVisible().catch(() => false));
    await sheet.locator('xpath=following-sibling::button[1]').click().catch(() => {}); await p.waitForTimeout(600);
    await w.ok('the sheet closes by its X, nothing sent', !(await sheet.isVisible().catch(() => false)));
    await p.getByRole('button', { name: 'Сбросить кеш приложения' }).click(); await p.waitForTimeout(800);
    await w.ok('the reset dialog with «Полная очистка локального кеша и Service Worker»', await labelShown(p, 'Полная очистка локального кеша и Service Worker')
      || (await w.text()).includes('Полная очистка локального кеша и Service Worker'));
    await w.shot('reset');
    await p.getByRole('button', { name: 'Закрыть', exact: true }).last().click(); await p.waitForTimeout(600);
    await w.ok('«Закрыть» closes it, nothing reset', !(await w.text()).includes('Полная очистка локального кеша и Service Worker'));
    const t = await w.text();
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
  }, BASIS_P11);
});
