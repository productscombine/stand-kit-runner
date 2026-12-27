// pass-1-4 build 6, r14-9: the fixed titles of the clients area at 360, 412 and 430 px (ops-pack release/1.4/r14-9-states.md).
// FRESH=<fresh id> (mkFresh.ts, an empty studio: the empty lists are read first, then three clients are pushed).
// P14_ENGINE=chrome|webkit. Output passTitles-<engine>.json + w-passTitles-<engine>-<row>-<width>.png
import { onPageError } from '../airOff';
import { type Page } from '@playwright/test';
import { test } from '../shard';
import { freshAccount } from '../accounts';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { loginViaUi } from './loginViaUi';
import { outDir, ENV_FILE, API } from './standEnv';

const DIR = outDir();
const ENG = process.env.P14_ENGINE || 'chrome';
const CRED = freshAccount(process.env.FRESH || '');
const out: any = { what: 'titles', engine: ENG, startedAt: new Date().toISOString(), checks: [], pageErrors: [] };
const save = () => fs.writeFileSync(`${DIR}/passTitles-${ENG}.json`, JSON.stringify(out, null, 1));
const chk = (name: string, ok: boolean, seen: string) => { out.checks.push({ name, result: ok ? 'PASS' : 'FAIL', seen: seen.slice(0, 500) }); save(); console.log('CHK', ok ? 'PASS' : 'FAIL', name, '|', seen.slice(0, 220)); };
const env = Object.fromEntries(fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/).filter((l) => /^STAGING_SUPABASE_(URL|ANON_KEY)=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));

const LONG = { lastName: 'Константинопольский', firstName: 'Максимилиан', patronymic: 'Аполлинариевич' };

async function seed() {
  const tj: any = await (await fetch(`${env.STAGING_SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: env.STAGING_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: CRED.email, password: CRED.password }) })).json();
  const H = { Authorization: 'Bearer ' + tj.access_token, 'X-Studio-Id': CRED.studioId, 'Content-Type': 'application/json' };
  const now = new Date().toISOString();
  const mk = (n: number, extra: Record<string, unknown>) => ({ id: randomUUID(), studioId: CRED.studioId, ...LONG, phone: `+7 (900) 700-0${n}-0${n}`, cars: [], createdAt: now, updatedAt: now, ...extra });
  const live = mk(1, {});
  const black = mk(2, { blacklisted: true });
  const gone = mk(3, {}); // deleted below through the card, a person's way
  const r: any = await (await fetch(API + '/sync/push-batch', { method: 'POST', headers: H, body: JSON.stringify({ items: [live, black, gone].map((entity) => ({ entityType: 'client', entity })) }) })).json();
  const bad = (r.results ?? []).filter((x: any) => x.status !== 'applied');
  if (bad.length || !r.results) throw new Error('seed refused: ' + JSON.stringify(r).slice(0, 300));
  return { live: live.id, black: black.id, gone: gone.id };
}

const dismiss = async (p: Page) => { for (const n of ['Позже', 'Понятно', 'Не сейчас']) { const b = p.getByRole('button', { name: n, exact: true }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); } };
const go = async (p: Page, u: string, ms = 3000) => { await p.evaluate((x) => { window.history.pushState({}, '', x); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); }, u); await p.waitForTimeout(ms); await dismiss(p); };

/** The title element (the smallest visible element holding the text), its clipping and the buttons it runs under. */
const measure = (p: Page, title: string) => p.evaluate((t) => {
  const all = [...document.querySelectorAll<HTMLElement>('h1, h2, span, div, p')].filter((e) => (e.textContent || '').trim().startsWith(t) && e.getClientRects().length);
  const el = all.filter((e) => !all.some((o) => o !== e && e.contains(o)))[0];
  if (!el) return null;
  const range = document.createRange(); range.selectNodeContents(el);
  const rects = [...range.getClientRects()].filter((r) => r.width > 1);
  const box = el.getBoundingClientRect();
  const clipped = el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible';
  const under = [...document.querySelectorAll<HTMLElement>('button, a[href]')].filter((b) => !el.contains(b) && !b.contains(el)).filter((b) => {
    const q = b.getBoundingClientRect();
    return q.width > 0 && rects.filter((r) => r.top < box.bottom - 4 && r.left < box.right - 4).some((r) => r.left < q.right - 1 && r.right > q.left + 1 && r.top < q.bottom - 1 && r.bottom > q.top + 1);
  }).map((b) => b.getAttribute('aria-label') || (b.textContent || '').trim().slice(0, 30));
  return { text: (el.textContent || '').trim(), clipped, lines: new Set(rects.filter((r) => r.top < box.bottom - 4).map((r) => Math.round(r.top / 6))).size, left: Math.round(box.left), boxRight: Math.round(box.right), right: Math.round(Math.max(...rects.map((r) => r.right))), vw: window.innerWidth, under };
}, title);

test('passTitles ' + ENG, { tag: ['@screens-clients'] }, async ({ page: p }) => {
  test.setTimeout(900_000);
  await p.addInitScript(() => { try { localStorage.setItem('izzi-install-bypass', '1'); localStorage.setItem('pwa-install-dismissed', String(Date.now())); } catch {} });
  onPageError(p, (e) => { out.pageErrors.push(String(e).slice(0, 200)); save(); });

  const look = async (row: string, title: string, widths: number[], rule: (m: any) => boolean) => {
    for (const w of widths) {
      await p.setViewportSize({ width: w, height: 812 }); await p.waitForTimeout(700);
      const m = await measure(p, title);
      await p.screenshot({ path: `${DIR}/w-passTitles-${ENG}-${row}-${w}.png` }).catch(() => {});
      chk(`r14-9 #${row} «${title}» at ${w}`, !!m && rule(m), m ? JSON.stringify(m) : 'no element with this title: ' + (await p.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 250));
    }
  };
  const whole = (m: any) => !m.clipped && m.right <= m.vw && m.under.length === 0;
  const oneLine = (m: any) => whole(m) && m.lines === 1;
  const all = [360, 412, 430];

  await loginViaUi(p, CRED.email, CRED.password); await p.waitForTimeout(8000); await dismiss(p);
  await go(p, '/clients?deleted=1'); await look('3', 'Удалённые клиенты', all, whole);
  await go(p, '/clients?blacklist=1'); await look('5', 'Чёрный список', all, oneLine);

  const id = await seed();
  await p.reload(); await p.waitForTimeout(10_000); await dismiss(p);
  await go(p, '/clients/' + id.gone, 4000);
  await p.locator('button[aria-haspopup="menu"]').first().click({ timeout: 15000 }); await p.waitForTimeout(800);
  await p.getByRole('menuitem', { name: /Удалить/ }).first().click(); await p.waitForTimeout(800);
  await p.getByRole('alertdialog').getByRole('button', { name: /Удалить/ }).first().click({ timeout: 10000 }); await p.waitForTimeout(3000);
  await go(p, '/clients?deleted=1', 4000); await look('1-2', 'Удалённые клиенты', all, whole);
  await go(p, '/clients?blacklist=1', 4000); await look('4', 'Чёрный список', all, oneLine);
  await go(p, '/clients/create'); await look('7', 'Новый клиент', all, whole);
  await p.setViewportSize({ width: 360, height: 812 });
  await go(p, '/clients/' + id.live, 4000); await look('9', LONG.lastName, all, (m) => m.boxRight <= m.vw && m.under.length === 0 && m.lines <= 3); // r14-13 (N-08): the card title takes up to 3 lines beside the menu
  await p.setViewportSize({ width: 360, height: 812 });
  const edit = p.getByRole('button', { name: /Редактировать|Изменить/ }).first();
  if (!(await edit.isVisible().catch(() => false))) { await p.locator('button[aria-haspopup="menu"]').first().click().catch(() => {}); await p.waitForTimeout(800); await p.getByRole('menuitem', { name: /Редактировать|Изменить/ }).first().click().catch(() => {}); }
  else await edit.click();
  await p.waitForTimeout(2000); await look('6', 'Профиль клиента', all, whole);
  await p.setViewportSize({ width: 360, height: 812 });
  await go(p, '/clients?deleted=1', 4000);
  await p.getByText(LONG.lastName).first().click({ timeout: 15000 }).catch(() => {}); await p.waitForTimeout(3000);
  await look('8', LONG.lastName, all, (m) => !m.clipped && m.right <= m.vw && m.under.length === 0);
  await p.setViewportSize({ width: 360, height: 812 });
  await go(p, `/clients/${id.live}/history`, 4000);
  await look('10', 'История', all, (m) => m.text.startsWith('История') && m.boxRight <= m.vw && m.under.length === 0);
  out.endedAt = new Date().toISOString(); save();
});
