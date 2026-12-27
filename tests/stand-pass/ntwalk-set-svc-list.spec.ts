// SET-SVC-001E (part 10, nativelead 348): the owner opens the service catalog: «Каталог услуг», its menu (expert catalog,
// Excel import, sections, another studio), the studio's own services, the same after a reload.
import { test } from './kit';
import { orderWalk, pairOwner, go, buttons, RAW_TEXT } from './ordersWalk';
import { BASIS_P10, headingShown, storedRows } from './settingsWalk';

test('set-svc-list web', async ({ app: p }) => {
  test.setTimeout(300_000);
  await orderWalk(p, 'set-svc-list', pairOwner(), async (w) => {
    await go(p, '/settings/services', 3000, 'Каталог услуг');
    await w.ok('header «Каталог услуг»', await headingShown(p, 'Каталог услуг'));
    const live = await storedRows(p, 'services');
    await w.need('the pair studio has a service', live.length > 0, `services ${live.length}`);
    let t = await w.text();
    const shown = live.filter((s) => t.includes(String(s.name).trim())).length;
    await w.ok('a service of the studio is listed', shown > 0, `${shown} of ${live.length} names on view`);
    await w.ok('no raw text, no error', !RAW_TEXT.test(t) && !/Ошибка|Что-то пошло не так/.test(t), t.match(RAW_TEXT)?.[0]);
    // the actions live in the header menu (⋮): opened to read them, closed with Escape
    const menu = p.locator('button[aria-haspopup="menu"]').first();
    if (await menu.isVisible().catch(() => false)) {
      await menu.click(); await p.waitForTimeout(800);
      const m = await w.text();
      for (const a of ['Каталог эксперта', 'Импорт из Excel', 'Разделы каталога']) await w.ok(`menu «${a}»`, m.includes(a));
      if (m.includes('Из другой студии')) await w.ok('menu «Из другой студии»', true);
      else w.skipped('menu «Из другой студии»', 'not shown: the item follows the studio list of the account');
      await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    } else await w.ok('the catalog menu (⋮) is there', false, (await buttons(p)).slice(0, 20).join(' | '));
    await w.shot('catalog');
    await p.reload(); await p.waitForTimeout(8000);
    t = await w.text();
    await w.ok('after reload the catalog again', new URL(p.url()).pathname === '/settings/services' && await headingShown(p, 'Каталог услуг'), p.url());
    await w.ok('after reload a service of the studio is listed', live.some((s) => t.includes(String(s.name).trim())));
  }, BASIS_P10);
});
