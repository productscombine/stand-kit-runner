// release 1.5 build 3 on the APK, fix f1 (#5577): a double tap with a pause of 20 to 340 ms at normal motion. P16_PART =
// save (the last step of «Новый клиент»: one client, the sheet «Клиент сохранён» stays, the screen does not change) | doors
// (other buttons that open a layer). The account is a fresh pair (STAND_PASS_SECRETS). Output new15-b3-<part>-apk.json.
import type { Page } from '@playwright/test';
import { test } from '../shard';
import { walkWidths } from '../widths';
import { api, device, go, path_, report, seedClient, shot, txt, uniq, ENG } from './newRowsKit';
import { doubleTap, setSize, resetSize, HEIGHT } from './buildThreeKit';

const PART = process.env.P16_PART || 'save';
const WIDTHS = process.env.P16_WIDTHS ? process.env.P16_WIDTHS.split(',').map(Number) : walkWidths([320, 360, 390, 412]);
const PHONE = '+7 (900) 123-45-67';

test(`build3 taps ${PART} ${ENG}`, { tag: ['@screens-clients', '@screens-orders'] }, async () => {
  test.setTimeout(1_500_000);
  const r = report(`b3-${PART}`); const { chk, flow, note } = r;
  const a = await api();
  const have = await seedClient(a, 'Повторов' + uniq());
  const black = await seedClient(a, 'Чёрнов' + uniq(), (c) => { c.blacklisted = true; c.blacklistReason = 'проверка'; });
  const A = await seedClient(a, 'Дверев' + uniq(), (c) => { c.nextContactAt = new Date(Date.now() - 864e5).toISOString(); c.nextContactKind = 'callback'; });
  const B = await seedClient(a, 'Планов' + uniq());
  const d = await device(r.out); const p: Page = d.p;
  p.setDefaultTimeout(12_000);
  const fresh = async () => { await p.evaluate(() => { Object.keys(localStorage).filter((k) => k.startsWith('form-draft')).forEach((k) => localStorage.removeItem(k)); sessionStorage.clear(); }); await go(p, '/studio'); };
  try {
    if (PART === 'save') {
      const PAUSES = (process.env.P16_PAUSES || '20,80,140,200,270,340').split(',').map(Number);
      const made: { last: string; w: number; pause: number; saved: boolean }[] = [];
      for (const w of WIDTHS) {
        await setSize(p, w);
        for (const pause of PAUSES) {
          await flow(`f1 save ${w} pause ${pause}`, p, async () => {
            await fresh(); await go(p, '/clients'); await go(p, '/clients/create');
            const sfx = uniq(); const last = 'Дважды' + sfx; const mine = { last, w, pause, saved: false }; made.push(mine);
            await p.getByPlaceholder(PHONE).fill('+79' + sfx.padStart(9, '4').slice(-9));
            await p.getByPlaceholder('Иванов', { exact: true }).fill(last);
            await p.getByRole('button', { name: /Далее/ }).click();
            await p.getByPlaceholder('Toyota').fill('Kia'); await p.getByPlaceholder('Camry').fill('Rio');
            await p.getByPlaceholder('А123ВВ77').fill('А' + sfx.slice(-3) + 'ВВ77'); await p.getByPlaceholder('2020').fill('2021');
            await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Источник').first().waitFor(); await p.waitForTimeout(700);
            await p.getByRole('button', { name: /Далее/ }).click(); await p.getByRole('button', { name: 'Создать заказ' }).waitFor(); await p.waitForTimeout(900);
            const before = path_(p);
            const t = await doubleTap(p, p.getByRole('button', { name: 'Сохранить', exact: true }), pause);
            const stays = await p.getByRole('dialog').filter({ hasText: 'Клиент сохранён' }).isVisible().catch(() => false);
            mine.saved = stays;
            await shot(p, `b3-f1-${w}-${pause}`);
            // a press that began more than 345 ms after the first is outside the asked range: not judged
            chk(`f1 ${w} pause ${pause}: the sheet «Клиент сохранён» stays, no other screen`, t.gap === null || t.gap > 345 ? 'CNC' : stays && path_(p) === before, JSON.stringify({ gap: t.gap, pressed: t.on, path: path_(p), before, sheet: stays, seen: stays ? '' : (await txt(p)).slice(0, 150) }));
          });
        }
      }
      // the queue of a slow machine is given a minute; a press the page never took makes no client, and its row above has said so
      let all = await a.live('clients'); const of = (m: { last: string }) => all.filter((c) => c.lastName === m.last).length;
      for (let k = 0; k < 12 && made.some((m) => m.saved && !of(m)); k++) { await p.waitForTimeout(5000); all = await a.live('clients'); }
      await p.waitForTimeout(3000); all = await a.live('clients');
      for (const m of made) chk(`f1 ${m.w} pause ${m.pause}: one client on the server`, of(m) === 1 ? true : !m.saved && of(m) === 0 ? 'CNC' : false, `${of(m)}${m.saved ? '' : ', the sheet «Клиент сохранён» was not seen'}`);
    }

    if (PART === 'doors') {
      /** One door: open the screen, touch twice, the layer must stand and the screen must not change. */
      const door = async (name: string, w: number, pause: number, open: () => Promise<ReturnType<Page['locator']>>, stands: () => Promise<boolean>) => {
        await flow(`f1 door ${name} ${w} pause ${pause}`, p, async () => {
          const button = await open(); await p.waitForTimeout(600);
          const before = path_(p);
          const t = await doubleTap(p, button, pause);
          const ok = await stands();
          await shot(p, `b3-door-${name}-${w}-${pause}`);
          chk(`f1 door «${name}» ${w} pause ${pause}: the layer stays, no other screen`, t.gap === null || t.gap > 345 ? 'CNC' : ok && path_(p) === before, JSON.stringify({ gap: t.gap, pressed: t.on, path: path_(p), before, layer: ok, seen: ok ? '' : (await txt(p)).slice(0, 150) }));
          if (await p.getByRole('dialog').first().isVisible().catch(() => false)) { await p.keyboard.press('Escape').catch(() => {}); await p.waitForTimeout(600); }
        });
      };
      const only = process.env.P16_DOORS;
      const want = (n: string) => !only || only.split(',').includes(n);
      for (const w of WIDTHS) {
        await setSize(p, w);
        for (const pause of (process.env.P16_PAUSES || '20,150,320').split(',').map(Number)) {
          for (const [name, client, title] of [['phone-exists', have, 'Клиент с этим номером уже есть'], ['blacklist', black, 'Клиент в чёрном списке']] as const) {
            if (want(name)) await door(name, w, pause, async () => {
              await fresh(); await go(p, '/clients'); await go(p, '/clients/create');
              await p.getByPlaceholder(PHONE).fill(client.phone); await p.getByPlaceholder('Иванов', { exact: true }).fill('Другой');
              await p.waitForTimeout(1500);
              return p.getByRole('button', { name: /Далее/ });
            }, () => p.getByRole('dialog').filter({ hasText: title }).isVisible().catch(() => false));
          }
          if (want('reached')) await door('reached', w, pause, async () => { await go(p, '/clients'); await go(p, '/clients/' + A.id); return p.getByRole('button', { name: 'Дозвонились', exact: true }).first(); },
            () => p.getByPlaceholder('Как прошёл разговор (необязательно)').isVisible().catch(() => false));
          if (want('plan-call')) await door('plan-call', w, pause, async () => { await go(p, '/clients'); await go(p, '/clients/' + B.id); return p.getByRole('button', { name: 'Запланировать звонок' }).first(); },
            () => p.getByPlaceholder('Заметка: что обсудить').isVisible().catch(() => false));
          if (want('orders-edge')) await door('orders-edge', w, pause, async () => {
            await go(p, '/studio'); await go(p, '/orders');
            const tabs = p.getByRole('tablist', { name: 'Вид заказов' });
            if (await tabs.getByRole('tab', { name: /^Доска/ }).getAttribute('aria-selected') !== 'true') { await tabs.getByRole('tab', { name: /^Доска/ }).click(); await p.waitForTimeout(900); }
            for (let i = 0; i < 6 && await p.getByTestId('board-hint').isVisible().catch(() => false); i++) await p.getByTestId('board-hint').getByRole('button', { name: /^(Далее|Готово)$/ }).click();
            return p.getByRole('button', { name: 'Показать кнопки' });
          }, () => p.getByRole('button', { name: 'Спрятать кнопки' }).isVisible().catch(() => false));
          if (want('view-sheet')) await door('view-sheet', w, pause, async () => {
            await go(p, '/studio'); await go(p, '/orders');
            return p.getByRole('tablist', { name: 'Вид заказов' }).getByRole('tab', { selected: true });
          }, async () => (await p.getByRole('dialog').count()) > 0);
        }
      }
    }
  } finally { resetSize(); }
  note(`account sheet: seeded ${have.id}, ${black.id}; heights ${JSON.stringify(HEIGHT)}`);
  await d.close();
  chk(`b3-${PART}: no page error`, !r.out.pageErrors.length, r.out.pageErrors.slice(0, 4).join(' | '));
  r.out.endedAt = new Date().toISOString(); r.save();
});
