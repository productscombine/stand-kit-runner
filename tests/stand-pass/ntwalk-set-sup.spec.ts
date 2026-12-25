// SET-SUP-001E (part 11, nativelead 356, 357): the owner opens «Поддержка»: «Мы на связи в Telegram», «Написать в поддержку»
// opens the bot (a t.me page the walk catches and closes at once) and the code card «Бот открылся, но ничего не произошло?»
// with «Копировать» -> «Скопирован». The walk NEVER sends a ticket or a message: it writes nothing in Telegram. The line
// «Бот подключился?» shows only while the owner's bot reminder is live (NOTE, not a check).
import { nativeOnlyStep, test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT } from './ordersWalk';
import { headingShown } from './settingsWalk';
import { BASIS_P11 } from './tailWalk';

test('set-sup web', async ({ app: p }) => {
  test.setTimeout(240_000);
  await orderWalk(p, 'set-sup', pairOwner(), async (w) => {
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
    await go(p, '/settings/support', 3000, 'Поддержка');
    await w.ok('header «Поддержка»', await headingShown(p, 'Поддержка'));
    const t0 = await w.text();
    await w.ok('the line «Мы на связи в Telegram»', t0.includes('Мы на связи в Telegram'));
    w.note('«Бот подключился?»', t0.includes('Бот подключился?') ? 'on view: the bot reminder is live' : 'not on view');
    // the code card shows only when the server minted a link code (POST /api/v1/support/link-token, useSupportBotLink): the
    // walk reads that answer, so a missing card names its cause (tester 2053: card absent, cause not read)
    const token = p.waitForResponse((r) => r.url().includes('/api/v1/support/link-token'), { timeout: 20_000 }).catch(() => null);
    // in the app the bot link leaves the WebView for Telegram or the browser: the press itself is the native step
    nativeOnlyStep(p, 'external-app', '«Написать в поддержку» (the bot in Telegram)');
    const popup = p.context().waitForEvent('page', { timeout: 15_000 }).catch(() => null);
    await p.getByRole('button', { name: 'Написать в поддержку' }).click();
    const [res, tab] = await Promise.all([token, popup]);
    const body = res && res.ok() ? (await res.json().catch(() => null)) as { url?: unknown } | null : null;
    const minted = typeof body?.url === 'string' && body.url.startsWith('https://t.me/') && /[?&]start=/.test(body.url);
    const url = tab ? tab.url() : '';
    await tab?.close().catch(() => {});
    await w.ok('«Написать в поддержку» opens the bot in Telegram', /t\.me\/|telegram/i.test(url) || !!tab, url || 'no tab');
    await w.ok('the server mints the link code (link-token answers a t.me link with start)', minted,
      res ? `status ${res.status()}` : 'no link-token request seen');
    await p.waitForTimeout(2500);
    const card = (await w.text()).includes('Бот открылся, но ничего не произошло?');
    if (minted) {
      await w.ok('the code card «Бот открылся, но ничего не произошло?»', card);
      await p.getByRole('button', { name: 'Копировать' }).click({ timeout: 10_000 }).catch(() => {});
      await p.waitForTimeout(800);
      await w.ok('«Копировать» -> «Скопирован»', await p.getByRole('button', { name: 'Скопирован' }).isVisible().catch(() => false));
    } else await w.ok('no code: no code card (the screen never shows a code it has not got)', !card);
    const t = await w.text();
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('support');
  }, BASIS_P11);
});
