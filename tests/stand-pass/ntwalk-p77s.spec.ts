import { test, signIn } from './kit';
import { skipTour } from './ordersWalk';
import fs from 'node:fs';
import { evidence, standAccount } from './standPass';
import { SEAT2_MAY_ADD, p77Check, p77Verdict } from './p77Verdict';
// seat 2 on the APK: signed in as seat 2 by the app's own form first (kit.ts signIn), so a fresh shard studio walks it too
test('p77s seat2 apk', async ({ app: p }) => {
  test.setTimeout(240_000);
  const out: any = { steps: [] };
  const S2 = standAccount('seat2-cred'); await signIn(p, S2.email, S2.password); await p.waitForTimeout(5000); out.tour = await skipTour(p);
  const dump = async (n: string) => { out.steps.push({ n, url: p.url(), login: await p.getByPlaceholder('Логин').isVisible().catch(() => false), t: (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 420), b: await p.getByRole('button').evaluateAll((e) => e.map((x) => (x.getAttribute('aria-label') || x.textContent || '').trim().slice(0, 30)).filter(Boolean)).catch(() => []) }); fs.writeFileSync(evidence('p77s.json'), JSON.stringify(out, null, 1)); await p.screenshot({ path: evidence(`w-p77s-${n}.png`) }).catch(() => {}); };
  await p.waitForTimeout(8000);
  for (const u of ['/settings', '/settings/employees']) { await p.evaluate((x) => { window.history.pushState({}, '', x); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, u); await p.waitForTimeout(5000); for (const n of ['Принимаю', 'Позже', 'Понятно', 'Не сейчас']) { const b = p.getByRole('button', { name: n }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); } await dump(u.replace(/\W/g, '_')); }
  const add = p.getByRole('button', { name: /Добавить|Новый сотрудник|Пригласить/ }).first(); out.addFound = await add.count();
  if (out.addFound) { await add.click().catch(() => {}); await p.waitForTimeout(3000); await dump('add'); }
  // the login of the last sign-in that succeeded (Login.tsx), as android.ts heldAccount reads it
  out.held = await p.evaluate(() => localStorage.getItem('izzi.lastLogin')).catch(() => null);
  out.checks = [p77Check('signed in as seat 2', out.held === S2.email, out.held === S2.email ? undefined : `the app holds ${out.held ? 'another account' : 'nobody'}`)];
  for (const [u, n] of [['/settings', '_settings'], ['/settings/employees', '_settings_employees']]) {
    const s = out.steps.find((x: any) => x.n === n);
    out.checks.push(p77Check(`${u} opened`, new URL(s.url).pathname === u && !!s.t.trim() && !s.login, `${s.url}${s.login ? ' (the sign-in form)' : ''}: ${s.t.slice(0, 160) || 'an empty screen'}`));
  }
  out.checks.push(p77Check(`the add button of the team list is ${SEAT2_MAY_ADD ? 'there' : 'not there'} for seat 2`, (out.addFound > 0) === SEAT2_MAY_ADD, `${out.addFound} found; buttons: ${out.steps.find((x: any) => x.n === '_settings_employees').b.join(' | ').slice(0, 200)}`));
  fs.writeFileSync(evidence('p77s.json'), JSON.stringify(out, null, 1));
  p77Verdict(out.checks, 'p77s');
});
