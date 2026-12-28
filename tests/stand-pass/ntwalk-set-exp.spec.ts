// SET-EXP-001E (part 11, nativelead 356): the owner downloads the studio data. «Таблицы Excel» gives one .xlsx with the
// sheets Клиенты, Заказы, Услуги, Команда and the headers of the code (the orders sheet has «Телефон» and «Создан» too:
// departure from the case); «Полная копия» gives a .json and «Копия сохранена» (or the partial warning); offline the copy
// says «Копия не скачалась…». No file holds a stack trace. Nothing is written: the copy is a GET.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { headingShown, toastSeen } from './settingsWalk';
import { BASIS_P11, downloaded, watchRequests, watchToasts } from './tailWalk';

const HEAD: Record<string, string[]> = {
  'Клиенты': ['Фамилия и имя', 'Телефон', 'Способ связи', 'Источник', 'Статус в воронке', 'Машины', 'Создан'],
  'Заказы': ['Номер', 'Статус', 'Клиент', 'Телефон', 'Автомобиль', 'Сумма, ₽', 'Создан', 'Завершён'],
  'Услуги': ['Название', 'Раздел', 'Цена, ₽', 'Расход, ₽', 'Длительность, мин', 'Комплекс', 'Гарантия, мес', 'Памятка по уходу'],
  'Команда': ['Фамилия и имя', 'Тип', 'Должность', 'Телефон', 'Работает с', 'Статус'],
};
const STACK = /\n\s+at [\w.<]|TypeError|ReferenceError/;

test('set-exp web', async ({ app: p }) => {
  test.setTimeout(300_000);
  await orderWalk(p, 'set-exp', pairOwner(), async (w) => {
    await go(p, '/settings/export', 3000, 'Выгрузка данных');
    await w.ok('header «Выгрузка данных»', await headingShown(p, 'Выгрузка данных'));
    await w.ok('sections «Таблицы Excel» and «Полная копия»', await headingShown(p, 'Таблицы Excel') && await headingShown(p, 'Полная копия'));
    await w.ok('the owner sees no staff note', !(await w.text()).includes('В копии только то, что вам открыто в приложении'));
    const x = await downloaded(p, () => p.getByRole('button', { name: 'Скачать таблицы' }).click());
    await w.ok('«Скачать таблицы» gives an .xlsx', !!x && /\.xlsx$/i.test(x.name), x?.name);
    for (const [sheet, head] of Object.entries(HEAD)) {
      const got = x?.sheets[sheet]?.[0] ?? [];
      await w.ok(`sheet «${sheet}» with the headers of the code`, head.every((h, i) => got[i] === h), got.join(' | '));
    }
    await w.ok('no stack trace in the tables', !STACK.test(JSON.stringify(x?.sheets ?? {})));
    // what the server answered and which toast came, from the moment of the press: a fall here says why
    const asked = watchRequests(p, /\/api\/v1\/studio\/export$/); const toasts = watchToasts(p);
    const full = await downloaded(p, () => p.getByRole('button', { name: 'Скачать копию' }).click(), 60_000);
    const said = `the export request: ${asked.said()}; toasts: ${await toasts.stop()}`;
    w.note('the full copy', said);
    await w.ok('«Скачать копию» gives a .json', !!full && /\.json$/i.test(full.name), `${full ? full.name : 'no file in 60 s'}; ${said}`);
    await w.ok('the copy is JSON with no stack trace', !!full && (() => { try { JSON.parse(full.text); return true; } catch { return false; } })() && !STACK.test(full.text), full?.text.slice(0, 120));
    const done = await toastSeen(p, 'Копия сохранена', 10_000) || await toastSeen(p, 'Копия сохранена не полностью. Повторите позже', 2000);
    await w.ok('toast «Копия сохранена» (or the partial warning)', done);
    await p.waitForTimeout(4000);
    await p.context().setOffline(true);
    try {
      await p.getByRole('button', { name: 'Скачать копию' }).click();
      await w.ok('offline: «Копия не скачалась: нет ответа сервера…»', await toastSeen(p, /Копия не скачалась|Сервер не отдал данные/, 30_000));
    } finally { await p.context().setOffline(false); }
    const t = await w.text();
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('export');
  }, BASIS_P11);
});
