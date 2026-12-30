// release 1.5: the narrow faults carried from 1.4 that states.ts does not walk (r14-14..r14-19 and r14-23, the specialty
// subtitle): each screen at 320, 375 and 412, its layout findings and a shot, judged by name. P14_STUDIO = the folder
// seed.ts printed (read only). Output <STAND_PASS_OUT>/narrow15-<engine>.json + shots15/.
import fs from 'node:fs';
import { type Page } from '@playwright/test';
import { deviceSizes } from '../deviceSize';
import { test } from '../shard';
import { walkWidths } from '../widths';
import { studioAccount } from '../accounts';
import { AUDIT } from './narrow/audit';
import { openWebView, signInNative, adb, PKG, ACTIVITY } from './android';
import { outDir } from '../../standPass';

const ENG = 'apk';
const SIZE: Record<number, string> = { 320: '960x2000', 375: '1125x2436', 412: '1236x2745' };
const SD = process.env.P14_STUDIO!;
const DIR = outDir().replace(/\\/g, '/');
const SH = `${DIR}/shots15`; fs.mkdirSync(SH, { recursive: true });
const out: any = { engine: ENG, startedAt: new Date().toISOString(), screens: [], pageErrors: [] };
const save = () => fs.writeFileSync(`${DIR}/narrow15-${ENG}.json`, JSON.stringify(out, null, 1));

/** Visible inputs whose value or placeholder is wider than the box it stands in. */
const fields = (p: Page) => p.evaluate(() => {
  const g = document.createElement('canvas').getContext('2d')!;
  const res: string[] = [];
  for (const e of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')) {
    if (!e.getClientRects().length || /checkbox|radio|file|hidden/.test(e.type)) continue;
    const s = getComputedStyle(e); g.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const text = e.value || e.placeholder; if (!text || e.tagName === 'TEXTAREA') continue;
    const box = e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
    const w = g.measureText(text).width;
    if (w > box + 1) res.push(`${e.value ? 'value' : 'placeholder'} «${text.slice(0, 50)}» ${Math.round(w)}/${Math.round(box)}`);
  }
  return res;
});
/** Elements whose text is cut by their own box (ellipsis, clamp or hard clip), and the sideways drag. */
const cuts = (p: Page) => p.evaluate(() => {
  const res: string[] = [];
  for (const e of document.querySelectorAll<HTMLElement>('body *')) {
    if (!e.getClientRects().length || e.closest('.sr-only') || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) continue;
    const s = getComputedStyle(e); if (s.visibility === 'hidden' || e.tagName === 'STYLE' || e.tagName === 'OPTION') continue;
    const x = e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 1 && s.overflowX !== 'visible';
    const y = e.scrollHeight > e.clientHeight + 2 && e.clientHeight > 1 && s.overflowY === 'hidden';
    const off = e.getBoundingClientRect().right > window.innerWidth + 1;
    if (x || y || off) res.push(`${off ? 'off' : s.textOverflow === 'ellipsis' || (s as any).webkitLineClamp !== 'none' ? 'ellipsis' : 'clip'} «${e.textContent!.trim().slice(0, 60)}»`);
  }
  return { drag: Math.max(0, document.documentElement.scrollWidth - window.innerWidth), list: [...new Set(res)].slice(0, 30) };
});

test(`narrow15 carried ${ENG}`, { tag: ['@screens-orders', '@screens-settings', '@screens-clients'] }, async () => {
  test.setTimeout(20 * 60_000);
  const a = studioAccount(SD, 'stress');
  const ids = JSON.parse(fs.readFileSync(`${SD}/ids.json`, 'utf8'));
  adb('shell', 'am', 'force-stop', PKG); adb('shell', 'am', 'start', '-n', `${PKG}/${ACTIVITY}`); await new Promise((r) => setTimeout(r, 8000));
  const { p } = await openWebView(); p.setDefaultTimeout(20_000); p.setDefaultNavigationTimeout(60_000);
  p.on('pageerror', (e) => { out.pageErrors.push(String(e).slice(0, 200)); });
  const si = await signInNative(p, a.email, a.password); if (!si.ok) throw new Error('sign-in failed ' + JSON.stringify(si).slice(0, 300));
  await p.waitForTimeout(6000);
  // the width of the device itself (density 480: 1 css px = 3 device px), as passNarrow.ts does: a width emulated over CDP
  // is dropped by the next screenshot, and every row after the first was then measured at the device's own 412
  const width = async (w: number) => {
    await deviceSizes(); adb('shell', 'wm', 'density', '480'); adb('shell', 'wm', 'size', SIZE[w]);
    for (let i = 0; i < 20; i++) { await p.waitForTimeout(500); if (await p.evaluate(() => innerWidth) === w) break; }
    await p.waitForTimeout(700);
    const got = await p.evaluate(() => innerWidth); if (got !== w) throw new Error(`viewport is ${got}, asked ${w}`);
  };
  const dismiss = async () => { for (const n of ['Позже', 'Понятно', 'Не сейчас']) { const x = p.getByRole('button', { name: n, exact: true }).first(); if (await x.isVisible().catch(() => false)) await x.click().catch(() => {}); } };
  const push = (u: string) => p.evaluate((x) => { const st = { usr: null, key: Math.random().toString(36).slice(2, 8), idx: ((window.history.state as any)?.idx ?? 0) + 1 }; window.history.pushState(st, '', x); window.dispatchEvent(new PopStateEvent('popstate', { state: st })); }, u);
  const go = async (u: string, ms = 2200) => { await push('/notifications'); await p.waitForTimeout(250); await push(u); await p.waitForTimeout(ms); await dismiss(); };
  const look = async (id: string, w: number, label: string) => {
    const r: any = { id, w, seenWidth: await p.evaluate(() => innerWidth), label, url: new URL(p.url()).pathname, ...(await cuts(p)), fields: await fields(p), audit: ((await p.evaluate(AUDIT)) as any[]).map((f) => `${f.kind} «${String(f.a).slice(0, 40)}»${f.b ? ' x «' + String(f.b).slice(0, 30) + '»' : ''} ${f.px}px${/^word-(long|narrow)$/.test(f.kind) ? ` ${f.extra}` : ''}`).slice(0, 20) };
    const narrow = r.audit.filter((x: string) => x.startsWith('word-narrow')); if (narrow.length) r.seen = narrow.join(' | '); // told in the log, never red (the rule of 1.5)
    await p.screenshot({ path: `${SH}/${id}-${w}-${ENG}.png` });
    out.screens.push(r); save();
    console.log('SEE', id, w, 'at', r.seenWidth, label, '| drag', r.drag, '| cuts', JSON.stringify(r.list).slice(0, 260), '| fields', JSON.stringify(r.fields).slice(0, 200));
  };
  const only = process.env.P15_ONLY || '';
  const step = async (id: string, w: number, fn: () => Promise<void>) => { if (only && !id.includes(only)) return; try { await fn(); } catch (e: any) { console.log('CNC', id, w, String(e?.message ?? e).slice(0, 200)); await p.screenshot({ path: `${SH}/x-${id}-${w}-${ENG}.png` }).catch(() => {}); out.screens.push({ id, w, cnc: String(e?.message ?? e).slice(0, 300) }); save(); } };
  const inWork = new Set<string>();
  for (const w of walkWidths([320, 375, 412])) {
    await width(w);
    await step('r14-14-order-date', w, async () => {
      await go('/orders/' + ids.orders.fresh, 3000);
      if (!(await p.getByText('Дата сдачи').first().isVisible().catch(() => false))) await p.getByRole('button', { name: /Планирование/ }).first().click();
      await p.getByText('Дата сдачи').first().evaluate((e) => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(600);
      await look('r14-14-order-date', w, 'order card «Дата сдачи»');
      await look('r14-17-ph-order', w, 'order card placeholders');
    });
    await step('r14-19-contract', w, async () => {
      for (const [k, id] of Object.entries(ids.orders).slice(0, 3)) {
        await go(`/orders/${id}/documents/contract`, 4500);
        await look(`r14-19-contract-${k}`, w, 'contract preview');
      }
    });
    await step('r14-15-inspection', w, async () => {
      await go('/settings/inspections/templates');
      await p.getByText(/Пунктов:/).first().click(); await p.waitForTimeout(2000);
      await p.getByText('Доп. проверка').first().scrollIntoViewIfNeeded().catch(() => {});
      await look('r14-15-inspection', w, 'inspection template edit, «Доп. проверка»');
    });
    await step('r14-16-category', w, async () => {
      await go('/settings/categories/new');
      await look('r14-16-category', w, 'category constructor, stage names');
      await p.mouse.wheel(0, 900); await p.waitForTimeout(500);
      await look('r14-16-category-low', w, 'category constructor, lower');
      // the stage chain and its work field stand under the fold, and the autofocused name field holds the keyboard up
      await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur()); await p.waitForTimeout(1200);
      await p.getByPlaceholder(/Название работы/).first().evaluate((e) => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(700);
      await look('r14-16-category-stages', w, 'category constructor, stage chain');
    });
    await step('r14-18-stage', w, async () => { await go('/settings/stages'); await look('r14-18-stages-list', w, 'stage library, the names are the inputs'); });
    await step('specialties', w, async () => { await go('/settings/specialties'); await look('specialties', w, 'specialties, subtitles'); });
    await step('r14-23-in-work', w, async () => {
      // every seeded client card that shows «Машина в работе»; found once at 320, the same cards at the other widths
      const list = inWork.size ? [...inWork] : Object.values<string>(ids.clients);
      let seen = 0;
      for (const id of list) {
        await go('/clients/' + id, 1500);
        const row = p.getByText('Машина в работе').first();
        if (!(await row.isVisible().catch(() => false))) continue;
        inWork.add(id);
        const long = p.getByText(/Супергидрофобизацияветровогостекла/).first();
        await ((await long.isVisible().catch(() => false)) ? long : row).evaluate((e) => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(400); await look(`r14-23-in-work-${seen++}`, w, 'client card «Машина в работе»');
        if (seen >= 4) break;
      }
      if (!seen) throw new Error('no client card with «Машина в работе»');
    });
  }
  adb('shell', 'wm', 'size', 'reset'); adb('shell', 'wm', 'density', 'reset');
  console.log('PAGE ERRORS', out.pageErrors.length, out.pageErrors.slice(0, 3).join(' | '));
});
