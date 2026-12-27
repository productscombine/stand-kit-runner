// pass-1-4-web: car-class window cases CLS-WIN-001E..004E (car-class-1-3-cases.md) on a FRESH studio (stand-fill --only fresh car-class).
// FRESH=<fresh id> CASE=001|002|003|tap ; CLS-WIN-004E (text) is read in every run. Outputs: tests/stand-pass/out/p14cls-<engine>-<case>.json
import { onPageError } from '../airOff';
import { type Page } from '@playwright/test';
import { test } from '../shard';
import { freshAccount } from '../accounts';
import fs from 'node:fs';
import { loginViaUi } from './loginViaUi';
import { outDir } from './standEnv';

const DIR = outDir();
const ID = process.env.FRESH || '';
const CASE = process.env.CASE || '001';
const ENG = process.env.P14_ENGINE || 'chrome';
const C = freshAccount(ID);
const BODY = 'Мойка седана и внедорожника может стоить по-разному. Включите, и у услуг будет цена для каждого класса.';
const OLD = 'Теперь у услуги может быть';
const out: any = { case: CASE, fresh: ID, engine: ENG, steps: [], checks: [] };
const save = () => { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(`${DIR}/p14cls-${ENG}-${CASE}.json`, JSON.stringify(out, null, 1)); };
const txt = async (p: Page) => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
const chk = (name: string, ok: boolean, seen: string) => { out.checks.push({ name, result: ok ? 'PASS' : 'FAIL', seen: seen.slice(0, 300) }); save(); };

test('p14cls ' + ENG + ' ' + CASE, { tag: ['@screens-settings', '@app-layout'] }, async ({ page: p }) => {
  test.setTimeout(300_000);
  await p.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch {} });
  onPageError(p, (e) => { (out.pageErrors ??= []).push(String(e).slice(0, 200)); save(); });
  const snap = (n: string) => p.screenshot({ path: `${DIR}/w-p14cls-${ENG}-${CASE}-${n}.png` }).catch(() => {});
  await loginViaUi(p, C.email, C.password);
  const dlg = p.getByRole('alertdialog').filter({ hasText: 'Цены по классам машин' });
  const shown = await dlg.waitFor({ state: 'visible', timeout: 30000 }).then(() => true, () => false);
  const startUrl = new URL(p.url()).pathname; out.startUrl = startUrl;
  const dt = shown ? (await dlg.innerText()).replace(/\s+/g, ' ') : (await txt(p)).slice(0, 300);
  out.dialogText = dt; await snap('window');
  chk('window shows on the start path', shown, startUrl + ' | ' + dt);
  if (!shown) return;
  // CLS-WIN-004E
  chk('004 body verbatim', dt.includes(BODY), dt);
  chk('004 old 12.11 text absent', !dt.includes(OLD), dt);
  const hasBtns = (await dlg.getByRole('button', { name: 'Включить' }).count()) > 0 && (await dlg.getByRole('button', { name: 'Позже' }).count()) > 0;
  chk('004 buttons «Включить» and «Позже»', hasBtns, dt);
  chk('004 path line under the text', /Включить можно в любой момент: Настройки/.test(dt), dt);
  const box = await dlg.boundingBox(); const vw = p.viewportSize()?.width ?? 0;
  chk('004 dialog fits the phone width', !!box && box.x >= 0 && box.x + box.width <= vw + 1, JSON.stringify(box) + ' vw ' + vw);
  if (CASE === '001') {
    await dlg.getByRole('button', { name: 'Включить' }).click(); await p.waitForTimeout(3000);
    const url = new URL(p.url()).pathname; const t = await txt(p); await snap('after');
    chk('001 navigation to /settings/car-classes', url === '/settings/car-classes', url + ' | ' + t.slice(0, 200));
    chk('001 window gone', !(await dlg.isVisible().catch(() => false)), t.slice(0, 120));
    await p.waitForTimeout(3000);
    await p.goto(startUrl); await p.waitForTimeout(9000); await snap('reload');
    chk('001 window not back after reload', !(await dlg.isVisible().catch(() => false)), (await txt(p)).slice(0, 150));
  } else {
    if (CASE === '002') await dlg.getByRole('button', { name: 'Позже' }).click();
    else if (CASE === 'tap') await p.mouse.click(8, 8); // a tap on the backdrop, outside the dialog (#4935)
    else await p.keyboard.press('Escape');
    await p.waitForTimeout(3000);
    const url = new URL(p.url()).pathname; await snap('after');
    chk(CASE + ' window closed', !(await dlg.isVisible().catch(() => false)), (await txt(p)).slice(0, 120));
    chk(CASE + ' URL unchanged, no navigation', url === startUrl, url + ' vs ' + startUrl);
    await p.waitForTimeout(3000);
    await p.goto(startUrl); await p.waitForTimeout(9000); await snap('reload');
    chk(CASE + ' window not back after reload', !(await dlg.isVisible().catch(() => false)), (await txt(p)).slice(0, 150));
    // no class block in the service form while the flag is off
    await p.evaluate(() => { window.history.pushState({}, '', '/settings/services/new'); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); });
    await p.waitForTimeout(4000); const sf = await txt(p); await snap('service-form');
    chk(CASE + ' no «Цены по классам машин» block in the service form', !sf.includes('Цены по классам машин'), sf.slice(0, 200));
  }
  out.endedAt = new Date().toISOString(); save();
});
