import { type Page } from '@playwright/test';
import { test, signIn, webFrame } from './kit';
import fs from 'node:fs';
import { standAccount, evidence } from './standPass';
import { skipTour } from './ordersWalk';
import { standHosts } from '../../scripts/lib/stagingVmDeploy.mjs';
import { SEAT2_MAY_ADD, p77Check, p77Verdict } from './p77Verdict';
const out: any = { steps: [], http: [] };
const txt = async (p: Page) => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
test('p77t seat2 web', async ({ app: p }) => {
  const S2 = standAccount('seat2-cred'); // read in the test, so listing the kit needs no account file
  test.setTimeout(300_000);
  await webFrame(p);
  p.on('response', (r) => { if (r.url().includes('/api/v1/') && r.status() >= 400) out.http.push(r.status() + ' ' + r.request().method() + ' ' + r.url().split('/api/v1')[1]); });
  await signIn(p, S2.email, S2.password); await p.waitForTimeout(10000);
  out.tour = await skipTour(p);
  for (const b of ['Принимаю', 'Позже', 'Понятно', 'Не сейчас', 'Разрешить']) { const x = p.getByRole('button', { name: b }).first(); if (await x.isVisible().catch(() => false)) await x.click().catch(() => {}); }
  const dump = async (n: string) => { out.steps.push({ n, url: p.url(), login: await p.getByPlaceholder('Логин').isVisible().catch(() => false), t: (await txt(p)).slice(0, 500) }); fs.writeFileSync(evidence('p77t.json'), JSON.stringify(out, null, 1)); await p.screenshot({ path: evidence(`w-p77t-${n}.png`) }).catch(() => {}); };
  await dump('home');
  for (const u of ['/settings/employees', '/settings']) {
    await p.evaluate((x) => { window.history.pushState({}, '', x); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, u); await p.waitForTimeout(5000); await dump(u.replace(/\W/g, '_'));
  }
  // the session is in IndexedDB (supabaseClient.ts authClientStorage), never in localStorage, where this walk looked before
  const tok = await p.evaluate(async () => {
    try {
      const db: IDBDatabase = await new Promise((res, rej) => { const r = indexedDB.open('carbase-store-db'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      const v: any = await new Promise((res) => { const r = db.transaction('store').objectStore('store').get('carbase-auth'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); });
      db.close();
      const raw = v && typeof v === 'object' && 'value' in v ? v.value : v;
      const s = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return (s?.access_token ?? s?.currentSession?.access_token ?? null) as string | null;
    } catch { return null; }
  }).catch(() => null);
  out.tok = !!tok;
  if (tok) {
    const W = standHosts(process.env).api + '/api/v1';
    const H = { Authorization: 'Bearer ' + tok, 'X-Studio-Id': String(S2.studioId ?? standAccount('ntowner2').studioId), 'Content-Type': 'application/json' };
    const a = await fetch(W + '/team/employees', { method: 'POST', headers: H, body: JSON.stringify({ type: 'staff', firstName: 'Х', lastName: 'Нет', opId: 'p77t-' + Date.now() }) });
    out.apiCreate = a.status + ' ' + (await a.text()).slice(0, 200);
  }
  out.checks = [p77Check('signed in (a stored session)', out.tok, out.tok ? undefined : 'no session in IndexedDB')];
  for (const [u, n] of [['/settings/employees', '_settings_employees'], ['/settings', '_settings']]) {
    const s = out.steps.find((x: any) => x.n === n);
    out.checks.push(p77Check(`${u} opened`, new URL(s.url).pathname === u && !!s.t.trim() && !s.login, `${s.url}${s.login ? ' (the sign-in form)' : ''}: ${s.t.slice(0, 160) || 'an empty screen'}`));
  }
  const down = out.http.filter((x: string) => x.startsWith('5'));
  out.checks.push(p77Check('no API answer of 500 or above', !down.length, down.join(', ') || undefined));
  // auth.ts refuseAction: a seat without the right gets 403 naming the action, before the route writes anything
  const answer: string = out.apiCreate ?? 'not asked: no session';
  out.checks.push(p77Check(`POST /team/employees is ${SEAT2_MAY_ADD ? 'done (200)' : 'refused (403, employee.add)'} for seat 2`, SEAT2_MAY_ADD ? answer.startsWith('200 ') : answer.startsWith('403 ') && answer.includes('"action":"employee.add"'), answer));
  fs.writeFileSync(evidence('p77t.json'), JSON.stringify(out, null, 1));
  p77Verdict(out.checks, 'p77t');
});
