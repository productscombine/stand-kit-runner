// AUTH-SEL-001E (part 12, nativelead 2996): the seller page, in the store app only (routes.tsx: the web bundle does not
// carry it; the web side is walked by sh-shl-wild-out). Labels and links of SellerInfo; a label with no value or a dash
// after it is a placeholder requisite, the class the stores flagged.
import { test } from './kit';
import { go } from './ordersWalk';
import { BASIS_P12, outWalk, shown } from './shellWalk';

const LABELS = ['Правообладатель', 'ИНН', 'ОГРНИП', 'Юридический адрес', 'Фактический адрес'];

test('sh-auth-sel android', async ({ app: p }) => {
  test.setTimeout(240_000);
  await outWalk(p, 'sh-auth-sel', async (w) => {
    await p.waitForTimeout(6000);
    await go(p, '/seller', 3000);
    await w.ok('title «О продавце»', await shown(p, 'О продавце', 20_000));
    const t = await w.text();
    for (const l of LABELS) await w.ok(`row «${l}»`, t.includes(l));
    const empty = LABELS.filter((l, i) => new RegExp(`${l}\\s*(?:—|-\\s|${LABELS[i + 1] ?? 'Политика'})`).test(t));
    await w.ok('no placeholder requisite (an empty value or a dash)', empty.length === 0, empty.join(', '));
    for (const l of ['Политика конфиденциальности', 'Условия использования']) await w.ok(`link «${l}»`, await shown(p, l));
    await w.shot('seller');
    await go(p, '/', 2000);
  }, BASIS_P12, { native: true });
});
