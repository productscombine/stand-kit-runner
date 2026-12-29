// pass-1-4-b7-full-apk (D, at 360 px): do the step labels of the client card's funnel («Работа с клиентом») run into each
// other? Measured on the glyph boxes at 360 px (wm density 480) and 412 px (density reset). The client is the one the titles
// walk made (b7g-titles-state.json). Output: b7g-funnel.json.
import { test } from '../shard';
import fs from 'node:fs';
import { openApp, setRun, chk, go, shot, save, out, DIR } from './gKit';
import { adb } from './android';

const PKG = 'pw.izzi.crm.staging';
const STEPS = ['Новый', 'Связались', 'Думает', 'Приехал', 'Заказ'];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('b7g funnel labels', { tag: ['@screens-clients'] }, async () => {
  setRun('funnel');
  const id = JSON.parse(fs.readFileSync(`${DIR}/b7g-titles-state.json`, 'utf8')).ids.card;
  try {
    for (const [w, density] of [['360', '480'], ['412', 'reset']]) {
      adb('shell', 'wm', 'density', density); await sleep(4000);
      adb('shell', 'am', 'start', '-n', `${PKG}/pw.izzi.crm.MainActivity`); await sleep(8000);
      const app = await openApp({ routes: false }); const p = app.p;
      await go(p, `/clients/${id}`, 4000);
      await p.getByText('Связались', { exact: true }).first().scrollIntoViewIfNeeded().catch(() => {});
      const boxes = await p.evaluate((words) => words.map((word) => {
        const el = [...document.querySelectorAll<HTMLElement>('body *')].find((e) => e.childElementCount === 0 && (e.textContent || '').trim() === word && e.getBoundingClientRect().width > 0
          && !e.closest('nav'));
        if (!el) return null;
        const r = document.createRange(); r.selectNodeContents(el); const q = r.getBoundingClientRect();
        return { word, left: Math.round(q.left * 10) / 10, right: Math.round(q.right * 10) / 10, top: Math.round(q.top) };
      }), STEPS);
      const found = boxes.filter(Boolean) as { word: string; left: number; right: number; top: number }[];
      const over = found.slice(1).flatMap((b, i) => (found[i].right - b.left > 1 && Math.abs(found[i].top - b.top) < 8 ? [`«${found[i].word}» x «${b.word}» by ${Math.round((found[i].right - b.left) * 10) / 10} px`] : []));
      await shot(p, `funnel-${w}`);
      chk(`client card funnel labels do not overlap, ${w} px`, found.length < 3 ? 'CNC' : !over.length, `inner ${await p.evaluate(() => innerWidth)} | ${over.join('; ')} | ${JSON.stringify(found)}`);
      await app.browser.close().catch(() => {});
    }
  } finally { adb('shell', 'wm', 'density', 'reset'); out.endedAt = new Date().toISOString(); save(); }
});
