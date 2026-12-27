// release 1.5 build 4 on the APK, rows g2..g4 (#5585, #5588): no part of a client's name that fits the line is split; no word
// of the line of steps lies over its neighbour, the line scrolls sideways only and the page scrolls down with the first swipe
// over it; a call note with a very long link or a very long word wraps inside the card. P16_PART = name, line, history
// (default all). The account is a fresh pair (STAND_PASS_SECRETS). Ported from the web walk of build 4; the width is the
// device's own (wm size), the swipe a finger's. Output new15-b4text-<parts>-apk.json.
import type { Page } from '@playwright/test';
import { test } from '../shard';
import { walkWidths } from '../widths';
import { api, device, go, report, seedClient, shot, uniq, ENG } from './newRowsKit';
import { layout, setSize, resetSize } from './buildThreeKit';
import { swipeBy } from './buildFourTouch';

const PARTS = (process.env.P16_PART || 'name,line,history').split(',');
const WIDTHS = process.env.P16_WIDTHS ? process.env.P16_WIDTHS.split(',').map(Number) : walkWidths([320, 360, 390, 412]);
const DEFAULT = [['new', 'Новый'], ['contacted', 'Связались'], ['thinking', 'Думает'], ['visit_set', 'Визит назначен'], ['arrived', 'Приехал']];
const OWN = [['new', 'Новый'], ['own1', 'Предварительно'], ['own2', 'Заказ-наряд'], ['own3', 'Мойка/химчистка'], ['own4', 'Онлайн-консультация по фото']];
const stageList = (open: string[][]) => [...open.map(([code, name], position) => ({ code, name, position, kind: 'open' })),
  { code: 'won', name: 'Заказ', position: open.length, kind: 'won', isSystem: true }, { code: 'lost', name: 'Отказ', position: open.length + 1, kind: 'lost', isSystem: true }];
const LINK = 'https://disk.yandex.ru/d/AbCdEfGhIjKlMnOpQrStUvWxYz0123456789AbCdEfGhIjKlMnOpQrStUvWxYz?uid=123456789012345678901234567890&from=client';
const WORD = 'Превысокомногорассмотрительствующегопревысокомногорассмотрительствующегозаказчика';

test(`build4 text ${ENG}`, { tag: ['@screens-clients'] }, async () => {
  test.setTimeout(3_500_000);
  const r = report(`b4text-${PARTS.join('-')}`); const { chk, flow, note } = r;
  const a = await api();
  let started = false;
  /** The app: signed in the first time, then started afresh (it pulls what was changed on the server meanwhile). */
  const app = async () => { const d = await device(r.out, started ? { reopen: true } : {}); started = true; await d.p.waitForTimeout(5000); d.p.setDefaultTimeout(12_000); return d.p; };

  try {
    if (PARTS.includes('name')) {
      const NAMES: [string, string, string, string][] = [
        ['long', 'Константинопольский-Преображенский', 'Александр', 'Всеволодович'],
        ['svyaz', 'Связалсяев', 'Пётр', 'Константинович'],
        ['priehav', 'Приехавшая', 'Мария', 'Преображенская'],
        ['konst', 'Визитов', 'Константин', 'Константинопольский'],
        ['one-short', '', 'Константин', ''],
        ['one-hyphen', 'Константинопольский-Преображенский', '', ''],
        ['one-endless', 'Константинопольскийпреображенский', '', ''],
      ];
      const made: Record<string, any> = {};
      for (const [k, last, first, patr] of NAMES) made[k] = await seedClient(a, 'Временный' + uniq(), (c) => { c.lastName = last; c.firstName = first; c.patronymic = patr; });
      const p: Page = await app();
      for (const w of WIDTHS) {
        await setSize(p, w);
        for (const [k, last, first] of NAMES) {
          const id = `g2 ${k} ${w}`;
          await flow(id, p, async () => {
            await go(p, '/clients'); await go(p, '/clients/' + made[k].id);
            const h = p.getByRole('heading', { level: 1 }).filter({ hasText: last || first }).first();
            await h.waitFor();
            const m = await h.evaluate((el) => {
              const e = el as HTMLElement; const cs = getComputedStyle(e);
              const probe = document.createElement('span'); probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${cs.font};letter-spacing:${cs.letterSpacing}`; document.body.appendChild(probe);
              const room = e.getBoundingClientRect().width;
              const nodes: Text[] = []; const tw = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); for (let n = tw.nextNode(); n; n = tw.nextNode()) nodes.push(n as Text);
              const full = e.textContent || '';
              const at = (i: number) => { let k = 0; while (i >= nodes[k].length) i -= nodes[k++].length; return [nodes[k], i] as const; };
              const parts: { part: string; need: number; lines: number }[] = [];
              for (const m of full.matchAll(/[^\s-]+-?/g)) {
                const tops: number[] = [];
                for (let i = m.index!; i < m.index! + m[0].length; i++) { const [n, o] = at(i); const g = document.createRange(); g.setStart(n, o); g.setEnd(n, o + 1); const q = [...g.getClientRects()].filter((x) => x.width > 0.5); if (q.length) tops.push(q[q.length - 1].top); }
                probe.textContent = m[0];
                const lines = tops.filter((t, i) => !i || Math.abs(t - tops[i - 1]) > 6).length;
                parts.push({ part: m[0], need: Math.round(probe.getBoundingClientRect().width * 10) / 10, lines });
              }
              probe.remove();
              return { text: full, label: e.getAttribute('aria-label'), room: Math.round(room * 10) / 10, over: e.scrollWidth - e.clientWidth, right: Math.round(e.getBoundingClientRect().right), vw: window.innerWidth, parts, drag: document.documentElement.scrollWidth - window.innerWidth };
            });
            await shot(p, `b4-name-${k}-${w}`);
            const want = [last, first].filter(Boolean).join(' '); // the head shows no patronymic
            const split = m.parts.filter((x) => x.lines > 1 && x.need <= m.room);
            const forced = m.parts.filter((x) => x.lines > 1 && x.need > m.room);
            chk(`${id}: no part that fits the line is split`, !split.length, JSON.stringify({ room: m.room, split, forced, parts: m.parts.map((x) => `${x.part}:${x.need}/${x.lines}`) }));
            chk(`${id}: the name is read whole, nothing leaves the screen`, m.text === want && m.over <= 1 && m.right <= m.vw + 1 && m.drag <= 0, JSON.stringify({ text: m.text, label: m.label, over: m.over, right: m.right, drag: m.drag }));
          });
        }
      }
    }

    if (PARTS.includes('line')) {
      const settings = async (open: string[][]) => {
        const s = (await a.call('GET', '/settings')).settings;
        await a.call('POST', '/settings', { settings: { ...s, funnelStages: stageList(open), updatedAt: new Date(Math.max(Date.now(), Date.parse(s.updatedAt) + 1)).toISOString() } });
      };
      for (const [set, open] of [['default', DEFAULT], ['own', OWN]] as const) {
        await settings(open);
        const leads: [string, string, any][] = [];
        for (let i = 0; i <= open.length; i++) {
          const code = i < open.length ? open[i][0] : 'lost';
          const c = await seedClient(a, 'Шагов' + uniq(), (c) => {
            c.leadStatus = code; c.leadStatusHistory = [{ code, at: new Date().toISOString(), byEmployeeId: a.me.employeeId }];
            if (code === 'lost') c.lostReasons = ['Дорого'];
          });
          leads.push([code === 'lost' ? 'refused' : code, i < open.length ? open[i][1] : '', c]);
        }
        const p: Page = await app();
        const measure = () => p.evaluate(() => {
          const labels = [...document.querySelectorAll<HTMLElement>('[data-step-label]')];
          if (!labels.length) return null;
          let sc = labels[0].parentElement!; while (sc && !/auto|scroll/.test(getComputedStyle(sc).overflowX)) sc = sc.parentElement!;
          // a word of the line is seen only inside the scroller's box: what has slid under «Отказ» is clipped away
          const clip = sc.getBoundingClientRect();
          const boxes = labels.map((l) => { const g = document.createRange(); g.selectNodeContents(l); const rs = [...g.getClientRects()].filter((q) => q.width > 0.5).map((q) => (sc.contains(l) ? { left: Math.max(q.left, clip.left), right: Math.min(q.right, clip.right), top: q.top, bottom: q.bottom } : q)).filter((q) => q.right - q.left > 0.5); return { t: l.textContent!, rs }; });
          const overlap: string[] = [];
          for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) for (const x of boxes[i].rs) for (const y of boxes[j].rs) {
            const dx = Math.min(x.right, y.right) - Math.max(x.left, y.left), dy = Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top);
            if (dx > 0.5 && dy > 1) overlap.push(`${boxes[i].t}/${boxes[j].t} ${dx.toFixed(1)}`);
          }
          const s = sc.getBoundingClientRect();
          return { words: boxes.map((b) => b.t), overlap: [...new Set(overlap)], sw: sc.scrollWidth, cw: sc.clientWidth, sh: sc.scrollHeight, ch: sc.clientHeight, left: Math.round(sc.scrollLeft), top: sc.scrollTop, box: { x: s.left, y: s.top, w: s.width, h: s.height }, drag: document.documentElement.scrollWidth - window.innerWidth };
        });
        /** The line's own scroll and the scroll of the page around it. */
        const scrolls = () => p.evaluate(() => {
          let sc = document.querySelector('[data-step-label]')!.parentElement!; while (!/auto|scroll/.test(getComputedStyle(sc).overflowX)) sc = sc.parentElement!;
          let pg: HTMLElement | null = sc.parentElement; while (pg && !(/auto|scroll/.test(getComputedStyle(pg).overflowY) && pg.scrollHeight > pg.clientHeight + 1)) pg = pg.parentElement;
          const e = (pg ?? document.scrollingElement) as HTMLElement;
          return { page: Math.round(e.scrollTop), room: e.scrollHeight - e.clientHeight, lineX: Math.round(sc.scrollLeft), lineY: sc.scrollTop };
        });
        for (const w of WIDTHS) {
          await setSize(p, w);
          for (const [code, word, client] of leads) {
            const id = `g3 ${set} ${code} ${w}`;
            await flow(id, p, async () => {
              await go(p, '/clients'); await go(p, '/clients/' + client.id);
              await p.locator('[data-step-label]').first().waitFor();
              const m = (await measure())!;
              await shot(p, `b4-line-${set}-${code}-${w}`);
              chk(`${id}: no word lies over its neighbour`, !m.overlap.length, JSON.stringify({ overlap: m.overlap, words: m.words }));
              chk(`${id}: the line scrolls sideways only, no page drag`, m.sh <= m.ch + 1 && m.drag <= 0, `scroll ${m.sw}/${m.cw} wide, ${m.sh}/${m.ch} high, at ${m.left}, drag ${m.drag}`);
              if (word) chk(`${id}: the step «${word}» is in the line`, m.words.includes(word), m.words.join(','));
              await p.evaluate(() => { let sc = document.querySelector('[data-step-label]')!.parentElement!; while (!/auto|scroll/.test(getComputedStyle(sc).overflowX)) sc = sc.parentElement!; sc.scrollLeft = 10000; });
              await p.waitForTimeout(400);
              const end = (await measure())!;
              await shot(p, `b4-line-${set}-${code}-${w}-end`);
              chk(`${id}: scrolled to the end, no word over its neighbour`, !end.overlap.length, JSON.stringify(end.overlap));
            });
          }
        }
        // the first swipe over the line, on a low screen, so that the card has where to go down
        for (const w of WIDTHS) {
          await setSize(p, w, 440);
          for (const [code, , client] of leads) {
            if (code === 'refused') continue;
            const id = `g3 ${set} ${code} ${w}`;
            await flow(`${id} swipe`, p, async () => {
              await go(p, '/clients'); await go(p, '/clients/' + client.id);
              await p.locator('[data-step-label]').first().waitFor();
              await p.locator('[data-step-label]').first().evaluate((e) => e.scrollIntoView({ block: 'center' }));
              await p.waitForTimeout(600);
              const m = (await measure())!; const x = m.box.x + m.box.w / 2, y = m.box.y + m.box.h / 2;
              const before = await scrolls();
              if (before.room - before.page < 30) { chk(`${id}: a swipe up over the line`, 'CNC', `the card has no room to scroll ${JSON.stringify(before)}`); return; }
              await swipeBy(p, x, y, 0, -150);
              const after = await scrolls();
              let ok: boolean | 'CNC' = after.page - before.page > 30 && after.lineY === 0;
              if (!ok) {
                // the same swipe over the title of the block: if that moves nothing either, the swipe of the walk is at fault
                const t = (await p.getByText('Работа с клиентом').first().boundingBox())!;
                await swipeBy(p, t.x + 20, t.y + t.height / 2, 0, -150);
                if ((await scrolls()).page - after.page <= 30) ok = 'CNC';
                await shot(p, `b4-line-swipe-${set}-${code}-${w}`);
              }
              chk(`${id}: the first swipe over the line scrolls the page down`, ok, JSON.stringify({ before, after }));
              // a swipe sideways over a line longer than the card moves the line, not the page
              if (m.sw <= m.cw + 1) return;
              await p.locator('[data-step-label]').first().evaluate((e) => e.scrollIntoView({ block: 'center' }));
              await p.waitForTimeout(500);
              const n = (await measure())!;
              await p.evaluate(() => { let sc = document.querySelector('[data-step-label]')!.parentElement!; while (!/auto|scroll/.test(getComputedStyle(sc).overflowX)) sc = sc.parentElement!; sc.scrollLeft = 0; });
              await p.waitForTimeout(500);
              const was = await scrolls();
              await swipeBy(p, n.box.x + n.box.w * 0.8, n.box.y + n.box.h / 2, -n.box.w * 0.6, 0);
              const now = await scrolls();
              chk(`${id}: a swipe sideways moves the line only`, now.lineX - was.lineX >= Math.min(20, m.sw - m.cw - 1) && Math.abs(now.page - was.page) <= 2 && now.lineY === 0, JSON.stringify({ was, now }));
            });
          }
        }
      }
      await settings(DEFAULT);
    }

    if (PARTS.includes('history')) {
      const c = await seedClient(a, 'Звонков' + uniq(), (c) => {
        c.contactLog = [
          { at: new Date(Date.now() - 3 * 864e5).toISOString(), outcome: 'reached', note: LINK, byEmployeeId: a.me.employeeId },
          { at: new Date(Date.now() - 2 * 864e5).toISOString(), outcome: 'no_answer', note: WORD, byEmployeeId: a.me.employeeId },
        ];
      });
      const p: Page = await app();
      for (const w of WIDTHS) {
        await setSize(p, w);
        for (const [screen, url] of [['card', `/clients/${c.id}`], ['full history', `/clients/${c.id}/history`]]) {
          const id = `g4 ${screen} ${w}`;
          await flow(id, p, async () => {
            await go(p, '/clients'); await go(p, url);
            for (const [what, needle, title] of [['the long link', 'disk.yandex', 'Дозвонились'], ['the one long word', 'Превысоко', 'Не дозвонились']]) {
              const t = p.getByText(needle).first(); await t.scrollIntoViewIfNeeded(); await p.waitForTimeout(400);
              const m = await t.evaluate((el, head) => {
                const g = document.createRange(); g.selectNodeContents(el); const rs = [...g.getClientRects()].filter((q) => q.width > 0.5);
                let card = el.parentElement!; while (card && !/(^|\s)(p-4|px-4)(\s|$)/.test(card.className)) card = card.parentElement!;
                const c = (card ?? document.body).getBoundingClientRect(); const own = el.getBoundingClientRect();
                const h = [...document.querySelectorAll('body *')].find((e) => !e.children.length && e.textContent!.trim() === head && e.getClientRects().length);
                const hr = h ? (() => { const x = document.createRange(); x.selectNodeContents(h); return new Set([...x.getClientRects()].map((q) => Math.round(q.top))).size; })() : 0;
                return { lines: new Set(rs.map((q) => Math.round(q.top))).size, left: Math.round(Math.min(...rs.map((q) => q.left))), right: Math.round(Math.max(...rs.map((q) => q.right))), card: [Math.round(c.left), Math.round(c.right)], box: [Math.round(own.left), Math.round(own.right)], over: el.scrollWidth - el.clientWidth, titleLines: hr, drag: document.documentElement.scrollWidth - window.innerWidth, vw: window.innerWidth };
              }, title);
              await shot(p, `b4-history-${screen.replace(' ', '-')}-${needle.slice(0, 4)}-${w}`);
              // «wraps inside the card»: every drawn line stays inside the card and the note takes more than one line
              chk(`${id}: ${what} wraps inside the card`, m.lines > 1 && m.right <= Math.min(m.card[1], m.box[1], m.vw) + 1 && m.left >= m.card[0] - 1 && m.over <= 1 && m.drag <= 0, JSON.stringify(m));
              chk(`${id}: the title «${title}» beside it is read whole`, m.titleLines >= 1 && m.titleLines <= title.split(' ').length, `lines ${m.titleLines}`);
            }
            const l = await layout(p);
            chk(`${id}: no sideways drag`, !l.drag, JSON.stringify(l));
          });
        }
      }
    }
  } finally { resetSize(); }

  note(`errors ${r.out.pageErrors.length}, http ${r.out.http.slice(0, 6).join(' ; ')}`);
  chk('b4text: no page error', !r.out.pageErrors.length, r.out.pageErrors.slice(0, 4).join(' | '));
  r.out.endedAt = new Date().toISOString(); r.save();
});
