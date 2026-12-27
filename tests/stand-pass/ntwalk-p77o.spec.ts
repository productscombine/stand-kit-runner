import { type Page } from '@playwright/test';
import { test, signIn, webFrame } from './kit';
import fs from 'node:fs';
import { standAccount, evidence } from './standPass';
import { p77Check, p77Verdict } from './p77Verdict';
const out: any = { steps: [] };
const txt = async (p: Page) => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
test('p77o offer web', async ({ app: p }) => {
  const OW = standAccount('ntowner2'); // read in the test, so listing the kit needs no account file
  test.setTimeout(300_000);
  await webFrame(p);
  await signIn(p, OW.email, OW.password); await p.waitForTimeout(10000);
  const dump = async (n: string) => { out.steps.push({ n, url: p.url(), t: (await txt(p)).slice(0, 500), b: await p.getByRole('button').evaluateAll((e) => e.map((x) => (x.textContent || '').trim().slice(0, 40)).filter(Boolean)).catch(() => []) }); fs.writeFileSync(evidence('p77o.json'), JSON.stringify(out, null, 1)); await p.screenshot({ path: evidence(`w-p77o-${n}.png`) }).catch(() => {}); };
  await dump('t10');
  // the one button of the offer screen (OfferAcceptanceScreen.tsx) by its exact name: an account that owes no offer has none
  const b = p.getByRole('button', { name: 'Принимаю', exact: true });
  out.btnFound = await b.count();
  if (out.btnFound) { await b.click().catch((e) => (out.clickErr = String(e).slice(0, 200))); await p.waitForTimeout(6000); await dump('after'); out.btnAfter = await b.count(); }
  // the session is in IndexedDB (supabaseClient.ts authClientStorage), never in localStorage, where this walk looked before
  const st = await p.evaluate(async () => {
    try {
      const db: IDBDatabase = await new Promise((res, rej) => { const r = indexedDB.open('carbase-store-db'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      const v: any = await new Promise((res) => { const r = db.transaction('store').objectStore('store').get('carbase-auth'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); });
      db.close();
      const raw = v && typeof v === 'object' && 'value' in v ? v.value : v;
      const s = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return (s?.access_token ?? s?.currentSession?.access_token ?? null) as string | null;
    } catch { return null; }
  }).catch(() => null);
  out.hasToken = !!st;
  const seen = out.steps[out.steps.length - 1].t as string;
  const loginForm = await p.getByPlaceholder('Логин').isVisible().catch(() => false);
  out.checks = [p77Check('signed in (a stored session)', out.hasToken, out.hasToken ? undefined : 'no session in IndexedDB')];
  if (out.btnFound) out.checks.push(
    p77Check('the offer button was pressed', !out.clickErr, out.clickErr),
    p77Check('the offer button is gone after the press', out.btnAfter === 0, `${out.btnAfter} left: ${seen.slice(0, 200)}`));
  else out.checks.push(
    p77Check('no offer asked: the screen is not the sign-in form', !loginForm, seen.slice(0, 200)),
    // the words of the route error screen (routes.tsx), the router's own and the app's error boundary (App.tsx)
    p77Check('no offer asked: the screen is not an error page', !!seen.trim() && !/Не удалось открыть раздел|Unexpected Application Error|Ошибка приложения|Не хватает данных/.test(seen), seen.slice(0, 200) || 'an empty screen'));
  fs.writeFileSync(evidence('p77o.json'), JSON.stringify(out, null, 1));
  p77Verdict(out.checks, 'p77o');
});
