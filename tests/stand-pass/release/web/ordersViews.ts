// release 1.5: the new «Заказы» (key orders-views on, ../../ordersViewsWalk) at every width: each view, its sheet and its looks, audited and shot.
// P14_STUDIO = the folder seed.ts printed; P14_W = 320|360|375|412, P14_H = another height (375 x 667 is the iPhone SE). It moves no order; it saves each look of the person and ends on the one a studio starts with. One width at a time: the look follows the person. Output: <STAND_PASS_OUT>/views-<w>.json + shots.
import { expect, type Locator, type Page } from '@playwright/test';
import fs from 'node:fs';
import { studioAccount } from '../accounts';
import { test } from '../shard';
import { ordersViewsKeyOn } from '../../ordersViewsWalk';
import { auditScreen } from './audit';
import { loginViaUi } from './loginViaUi';
import { outDir } from './standEnv';

const W = Number(process.env.P14_W || 360);
const HEIGHT = Number(process.env.P14_H || 0) || ({ 320: 640, 360: 740, 375: 812, 412: 915 } as Record<number, number>)[W] || 812;
const NAME = process.env.P14_H ? `${W}x${HEIGHT}` : `${W}`;
const DIR = outDir(); const SH = `${DIR}/shots`; fs.mkdirSync(SH, { recursive: true });

/** Every look of a view as the picks that make it; a number at the end = the days of «Своё». The last look of a view is the one it starts with. */
const HOURS = ['С часами', 'Без часов'];
const LOOKS: Record<string, string[][]> = {
  Доска: [['Этапы столбцами'], ['Этапы строками']],
  Календарь: [
    ...['Боксы столбцами', 'Боксы строками'].flatMap((l) => HOURS.map((h) => ['День', l, h])),
    ...['Неделя', 'Своё', '5 дней'].flatMap((d) => ['Дни столбцами', 'Дни строками'].flatMap((l) => HOURS.map((h) => [d, l, h]))),
    ['Своё', 'Дни столбцами', 'С часами', '1'], ['Своё', 'Дни столбцами', 'С часами', '14'], ['Своё', 'Дни строками', 'С часами', '5'],
    ['Месяц', 'Точки'], ['Месяц', 'Полосы'], ['5 дней', 'Дни строками', 'С часами'],
  ],
  Список: ['По этапу', 'Без групп', 'По дням выдачи'].flatMap((g) => ['По времени выдачи', 'Новые сверху'].map((o) => [g, o])),
};
const option = (sheet: Locator, name: string) => sheet.locator('[role=radio],[role=menuitemradio]').filter({ hasText: new RegExp(`^${name}$`) }).first();
/** «Своё»: the number of days by its two buttons, as far as they go. */
async function setDays(sheet: Locator, n: number) {
  const now = async () => Number(await sheet.locator('[aria-live=polite]').first().textContent());
  for (let i = 0; i < 40 && await now() !== n; i++) {
    const b = sheet.getByRole('button', { name: await now() > n ? 'Меньше дней' : 'Больше дней' });
    if (await b.isDisabled()) break;
    await b.click();
  }
}

test(`orders views ${W}`, { tag: ['@screens-orders'] }, async ({ browser, baseURL }) => {
  test.setTimeout(1_500_000);
  const a = studioAccount(process.env.P14_STUDIO!, 'stress');
  const out: any = { width: W, screens: [], pageErrors: [], http: [] };
  const ctx = await browser.newContext({ baseURL, viewport: { width: W, height: HEIGHT }, deviceScaleFactor: 2, isMobile: true, locale: 'ru-RU', timezoneId: 'Europe/Moscow' });
  const p: Page = await ctx.newPage(); p.setDefaultTimeout(8000);
  await p.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch { /* private mode */ } });
  p.on('pageerror', (e) => out.pageErrors.push(String(e).slice(0, 250)));
  p.on('response', (r) => { if (r.status() >= 400) out.http.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
  await ordersViewsKeyOn(p);
  await loginViaUi(p, a.email, a.password); await p.waitForTimeout(5000);
  await p.goto('/orders'); await p.waitForTimeout(4000);
  let n = 0;
  const look = async (name: string) => {
    const id = ++n; const rec: any = { screen: name, url: '/orders ' + name };
    rec.findings = await auditScreen(p, async (s) => { const f = `views-${NAME}-${id}${s}.png`; await p.screenshot({ path: `${SH}/${f}` }); return f; });
    await p.screenshot({ path: `${SH}/views-${NAME}-${id}.png` });
    rec.drag = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    out.screens.push(rec); fs.writeFileSync(`${DIR}/views-${NAME}.json`, JSON.stringify(out));
  };
  let moreSeen = false;
  const tabs = p.getByRole('tablist', { name: 'Вид заказов' });
  await expect(tabs, 'the new order screens open with the key').toBeVisible({ timeout: 20_000 });
  const hint = p.getByTestId('board-hint');
  for (const word of ['Доска', 'Календарь', 'Список']) {
    const t = tabs.getByRole('tab', { name: new RegExp(`^${word}`) });
    if (await t.getAttribute('aria-selected') !== 'true') { await t.click(); await p.waitForTimeout(1500); }
    if (await hint.isVisible().catch(() => false)) await look(`${word}: hint`);
    for (let i = 0; i < 8 && await hint.isVisible().catch(() => false); i++) { await hint.getByRole('button', { name: /^(Далее|Готово)$/ }).click(); await p.waitForTimeout(300); }
    await look(word);
    await t.click(); await p.waitForTimeout(700);
    const sheet = p.getByRole('dialog').first();
    await expect(sheet, `${word}: the sheet of its looks opens`).toBeVisible();
    await look(`${word}: how it is shown`);
    // A look is drawn only after «Сохранить»: each one is picked, saved, seen on the screen itself, and asked back from the sheet.
    for (const picks of LOOKS[word]) {
      if (!await sheet.isVisible().catch(() => false)) { await t.click(); await sheet.waitFor(); await p.waitForTimeout(500); }
      const days = /^\d+$/.test(picks.at(-1)!) ? Number(picks.at(-1)) : 0;
      for (const name of days ? picks.slice(0, -1) : picks) { await option(sheet, name).click(); await p.waitForTimeout(150); }
      if (days) await setDays(sheet, days);
      if (picks[0] === 'Своё' || picks[0] === 'Месяц') await look(`${word}: sheet ${picks.join(', ')}`);
      await sheet.getByRole('button', { name: 'Сохранить' }).click(); await sheet.waitFor({ state: 'hidden' }); await p.waitForTimeout(1200);
      await look(`${word}: ${picks.join(', ')}`);
      const more = p.getByRole('button', { name: /^Ещё \d+/ }).first();
      if (!moreSeen && await more.isVisible().catch(() => false)) {
        moreSeen = true; await more.click(); await p.waitForTimeout(900); await look(`${word}: «Ещё» open`);
        await p.keyboard.press('Escape'); await p.waitForTimeout(700);
      }
      await t.click(); await sheet.waitFor(); await p.waitForTimeout(500);
      for (const name of days ? picks.slice(0, -1) : picks) await expect.soft(option(sheet, name), `${word}: «${name}» is kept after «Сохранить»`).toHaveAttribute('aria-checked', 'true');
    }
    await p.keyboard.press('Escape'); await p.waitForTimeout(600);
  }
  console.log(`VIEWS ${W} screens ${out.screens.length} pageErrors ${out.pageErrors.length} http ${JSON.stringify([...new Set(out.http)])}`);
  await ctx.close();
  expect(out.pageErrors, 'no error of the page').toEqual([]);
  expect(out.screens.filter((s: any) => s.drag > 0).map((s: any) => `${s.screen}: ${s.drag} px`), 'no screen drags sideways').toEqual([]);
});
