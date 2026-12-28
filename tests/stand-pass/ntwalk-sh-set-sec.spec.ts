// SET-SEC-001E (part 12, nativelead 2996): a settings section. An unknown key: «Здесь пока нечего настраивать.» with the way
// back «Настройки», no form. A real key (company): its title and its items.
import { test } from './kit';
import { RAW_TEXT, go, orderWalk, pairOwner } from './ordersWalk';
import { BASIS_P12, shown } from './shellWalk';

test('sh-set-sec web', async ({ app: p }) => {
  test.setTimeout(180_000);
  await orderWalk(p, 'sh-set-sec', pairOwner(), async (w) => {
    await go(p, '/settings/section/zzz-t12', 3000);
    await w.ok('unknown key: «Здесь пока нечего настраивать.»', await shown(p, 'Здесь пока нечего настраивать.', 20_000));
    await w.ok('unknown key: the way back «Настройки»', await p.getByRole('button', { name: 'Настройки' }).first().isVisible().catch(() => false));
    await w.ok('unknown key: no input', (await p.locator('input, textarea').count()) === 0);
    await go(p, '/settings/section/company', 3000);
    await w.ok('company: its title', (await p.getByRole('heading').first().innerText().catch(() => '')).trim().length > 0);
    await w.ok('company: item «Студии и точки»', await shown(p, 'Студии и точки', 10_000));
    const t = await w.text();
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('company');
  }, BASIS_P12);
});
