// pass-1-4-web, CLS-WIN-005E: seat2 (master) of a FRESH studio whose owner has not answered: no window, no flag switch;
// then the owner signs in and still gets the window (seat2 answered nothing). FRESH=<id>. Output out/p14cls5-<engine>.json
import { type Page } from '@playwright/test';
import { test } from '../shard';
import { studioAccount, PAIR_SEAT2 } from '../accounts';
import fs from 'node:fs';
import { loginViaUi } from './loginViaUi';
import { outDir, freshDir } from './standEnv';

const DIR = outDir();
const ID = process.env.FRESH || '';
const ENG = process.env.P14_ENGINE || 'chrome';
const FD = freshDir(ID);
const S2 = studioAccount(FD, PAIR_SEAT2);
const OW = studioAccount(FD);
const out: any = { fresh: ID, engine: ENG, checks: [] };
const save = () => fs.writeFileSync(`${DIR}/p14cls5-${ENG}.json`, JSON.stringify(out, null, 1));
const txt = async (p: Page) => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const chk = (name: string, ok: boolean, seen: string) => { out.checks.push({ name, result: ok ? 'PASS' : 'FAIL', seen: seen.slice(0, 300) }); save(); };

test('p14cls5 ' + ENG, { tag: ['@screens-settings', '@app-layout'] }, async ({ browser }) => {
  test.setTimeout(300_000);
  for (const who of ['seat2', 'owner'] as const) {
    const ctx = await browser.newContext(); const p = await ctx.newPage();
    await p.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch {} });
    const c = who === 'seat2' ? S2 : OW;
    await loginViaUi(p, c.email, c.password);
    const dlg = p.getByRole('alertdialog').filter({ hasText: 'Цены по классам машин' });
    const shown = await dlg.waitFor({ state: 'visible', timeout: 25000 }).then(() => true, () => false);
    await p.screenshot({ path: `${DIR}/w-p14cls5-${ENG}-${who}-start.png` }).catch(() => {});
    if (who === 'seat2') {
      chk('005 seat2 gets no window', !shown, new URL(p.url()).pathname + ' | ' + (await txt(p)).slice(0, 200));
      await p.evaluate(() => { window.history.pushState({}, '', '/settings/car-classes'); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); });
      await p.waitForTimeout(5000); const t = await txt(p); const sw = await p.getByRole('switch').count();
      await p.screenshot({ path: `${DIR}/w-p14cls5-${ENG}-seat2-carclasses.png` }).catch(() => {});
      out.seat2CarClasses = { url: new URL(p.url()).pathname, switches: sw, text: t.slice(0, 300) };
      const onScreen = /Цены по классам машин/.test(t) && sw > 0;
      chk('005 seat2 has no «Цены по классам машин» switch on /settings/car-classes', !onScreen, out.seat2CarClasses.url + ' switches ' + sw + ' | ' + t.slice(0, 200));
    } else {
      chk('005 owner still gets the window after seat2 (seat2 answered nothing)', shown, (await txt(p)).slice(0, 200));
    }
    await ctx.close();
  }
  out.endedAt = new Date().toISOString(); save();
});
