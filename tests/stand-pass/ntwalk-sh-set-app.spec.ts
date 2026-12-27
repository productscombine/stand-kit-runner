// SET-APP-001E (part 12, nativelead 2996): app settings. The blocks; the brand colour changed by the explicit «Сохранить»,
// held over a reload and saved back in finally; a small logo put and removed only when the studio had none. Camera and the
// notification permission are OS or browser dialogs: not walked.
import { nativeOnlyStep, test } from './kit';
import { go, orderWalk, pairOwner } from './ordersWalk';
import { BASIS_P12, shown } from './shellWalk';

/** A 1x1 PNG. */
const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('sh-set-app web', async ({ app: p }) => {
  test.setTimeout(300_000);
  await orderWalk(p, 'sh-set-app', pairOwner(), async (w) => {
    const open = async (): Promise<void> => { await go(p, '/settings/app', 3000, 'Приложение'); await p.getByText('Фирменный цвет').first().waitFor({ timeout: 30_000 }).catch(() => {}); };
    // the palette: the buttons in the row right under «Фирменный цвет» (AppSettings), the chosen one the only one with a border that is
    // not transparent (the computed colour, never the class: the classes went with the design tokens)
    const swatches = () => p.getByText('Фирменный цвет', { exact: true }).first().locator('xpath=following-sibling::div[1]//button');
    const chosen = async (): Promise<string | null> => swatches().evaluateAll((b) => {
      const framed = b.filter((x) => { const c = getComputedStyle(x).borderTopColor; return c !== 'transparent' && !/^rgba\(.*,\s*0\)$|\/\s*0\)$/.test(c); });
      return framed.length === 1 ? framed[0].getAttribute('aria-label') : null;
    }).catch(() => null);
    const saveLook = async (): Promise<boolean> => { await p.getByRole('button', { name: 'Сохранить', exact: true }).click(); return shown(p, 'Внешний вид сохранён', 15_000); };
    await open();
    await w.ok('title «Приложение»', await shown(p, 'Приложение'));
    for (const b of ['Уведомления', 'Камера', 'Внешний вид']) await w.ok(`block «${b}»`, await p.getByRole('heading', { name: b }).first().isVisible().catch(() => false));
    w.note('block «Установка»', String(await p.getByRole('heading', { name: 'Установка' }).first().isVisible().catch(() => false)));
    const before = await chosen();
    const labels = await swatches().evaluateAll((b) => b.map((x) => x.getAttribute('aria-label') ?? ''));
    await w.need('the palette and its chosen colour', !!before && labels.length > 1, `${before} of ${labels.length}`);
    const other = labels.find((l) => l !== before)!;
    let changed = false;
    try {
      await p.getByRole('button', { name: other, exact: true }).first().click();
      changed = await saveLook();
      await w.ok(`colour «${other}» saved: «Внешний вид сохранён»`, changed);
      await p.reload(); await p.waitForTimeout(6000); await open();
      await w.ok('the colour holds over a reload', (await chosen()) === other, String(await chosen()));
    } finally {
      if (changed && (await chosen()) !== before) { await p.getByRole('button', { name: before!, exact: true }).first().click(); await w.ok(`colour «${before}» saved back`, await saveLook()); }
    }
    if (await shown(p, 'Нет логотипа')) {
      let put = false;
      try {
        nativeOnlyStep(p, 'file-pick', 'the logo pick');
        await p.locator('input[type="file"][accept="image/*"]').first().setInputFiles({ name: 't12-logo.png', mimeType: 'image/png', buffer: PNG_1PX });
        await p.waitForTimeout(1500);
        put = await saveLook();
        await w.ok('a small logo saved: «Внешний вид сохранён»', put);
        await w.ok('then «Заменить логотип»', await p.getByRole('button', { name: 'Заменить логотип' }).first().isVisible().catch(() => false));
      } finally {
        if (put) { await p.getByRole('button', { name: 'Убрать', exact: true }).first().click(); await w.ok('the logo removed back to none', await saveLook()); }
      }
    } else w.skipped('logo put and removed', 'the studio has a logo of its own; the walk does not replace it');
    w.skipped('huge logo', 'the walk carries no large image');
    w.skipped('notifications on, camera allowed', 'an OS or browser permission dialog');
    await w.shot('app');
  }, BASIS_P12);
});
