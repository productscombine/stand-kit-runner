// pass-1-4-b7-narrow: can the screens the crawl flagged for a horizontal scroll really be dragged sideways, and by what.
// SPEC=probe.ts P14_STUDIO=... npx playwright test -c playwright.config.ts
import { test } from '../shard';
import { studioAccount } from '../accounts';
import fs from 'node:fs';
import { loginViaUi } from './loginViaUi';
import { outDir } from './standEnv';

test('probe horizontal scroll', { tag: ['@app-layout', '@screens-orders', '@screens-clients', '@screens-settings', '@screens-studio'] }, async ({ browser, baseURL }) => {
  test.setTimeout(600_000);
  const SD = process.env.P14_STUDIO!; const a = studioAccount(SD, 'stress'); const ID = JSON.parse(fs.readFileSync(`${SD}/ids.json`, 'utf8'));
  const out: any[] = [];
  for (const w of [320, 360, 375]) {
    const ctx = await browser.newContext({ baseURL, viewport: { width: w, height: 740 }, deviceScaleFactor: 2, isMobile: true, permissions: ['camera', 'notifications'], locale: 'ru-RU' });
    const p = await ctx.newPage(); p.setDefaultTimeout(15000); await p.addInitScript(() => { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); }); await loginViaUi(p, a.email, a.password); await p.waitForTimeout(5000);
    for (const [name, url] of [['client', '/clients/' + ID.clients['+79001110010']], ['payouts', '/studio?tab=payouts'], ['contract', `/orders/${ID.orders.pending}/documents/contract`], ['history', `/clients/${ID.clients['+79001110001']}/history`], ['wizard', '/orders/create']]) {
      await p.evaluate((u) => { window.history.pushState({}, '', u); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, url); await p.waitForTimeout(2500);
      if (name === 'payouts') { await p.getByRole('button', { name: 'Даты', exact: true }).click(); await p.waitForTimeout(800); }
      if (name === 'wizard') {
        await p.getByPlaceholder(/Имя|телефон|клиент/i).first().fill('Заказов'); await p.waitForTimeout(900); await p.getByRole('button').filter({ hasText: 'Заказов' }).first().click(); await p.waitForTimeout(1200);
        const q = p.getByPlaceholder('Найти услугу или комплекс'); if (!(await q.isVisible())) { await p.getByRole('button', { name: /^Далее/ }).last().click(); await p.waitForTimeout(1200); }
        await q.fill('Антигравийная'); await p.waitForTimeout(700); await p.getByRole('button').filter({ hasText: 'Антигравийная' }).filter({ hasText: '₽' }).first().click(); await p.waitForTimeout(700); await p.keyboard.press('Escape');
        await p.getByRole('button', { name: /^Далее/ }).last().click(); await p.waitForTimeout(1500);
      }
      const r = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('body *')].filter((e) => e.clientHeight > innerHeight * 0.5 && e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX)).map((e) => {
        e.scrollLeft = 999; const moved = e.scrollLeft; const edge = e.getBoundingClientRect().right;
        const by = [...e.querySelectorAll<HTMLElement>('*')].filter((c) => c.getBoundingClientRect().right + moved > edge + 1).slice(0, 3).map((c) => c.tagName + ' ' + (c.className?.toString?.() || '').slice(0, 70) + ' «' + (c.textContent || '').slice(0, 30) + '»');
        e.scrollLeft = moved; return { moved, by };
      }));
      if (r.length) await p.screenshot({ path: `${outDir()}/shots/probe-${name}-${w}.png` });
      out.push({ w, name, r });
    }
    await ctx.close();
  }
  console.log(JSON.stringify(out));
});
