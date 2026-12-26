// release 1.5, new rows n1..n3: (n1) the new client wizard by steps, its sheets, a low screen with the keyboard at 320x568
// and 390x844; (n2) the client card: call sheets, result, score, next call, history with «Показать все», a call saved once
// by a double tap; (n3) a new client made from an order comes back into it, a visit returns to its card, an order from a
// visit keeps client and car, one service is added once. P15_PART = wizard | card | return. See newRowsKit.ts for the account.
import type { Page } from '@playwright/test';
import { test } from '../shard';
import { adb } from './android';
import { api, device, doneOrder, go, narrow, path_, report, seedClient, shot, txt, uniq, visible, ENG } from './newRowsKit';

const PART = process.env.P15_PART || 'wizard';
const LONG = 'Константинопольский-Преображенский';
const PHONE = '+7 (900) 123-45-67';
const PLATE = 'А123ВВ77';
const ago = (d: number) => new Date(Date.now() - d * 864e5).toISOString();

test.setTimeout(20 * 60_000);

const keyboardUp = () => /mInputShown=true/.test(adb('shell', 'dumpsys', 'input_method'));
/** A finger on the glass (a CDP click raises no keyboard): the WebView starts under the status bar, 2.625 px per css px. */
const fingerTap = async (p: Page, field: ReturnType<Page['locator']>) => {
  const at = (await field.boundingBox())!; const bar = Number(adb('shell', 'dumpsys', 'window').match(/type=statusBars frame=\[0,0\]\[\d+,(\d+)\]/)?.[1] ?? 0);
  adb('shell', 'input', 'tap', String(Math.round((at.x + at.width / 2) * 2.625)), String(Math.round(bar + (at.y + at.height / 2) * 2.625))); await p.waitForTimeout(3500);
};

/** The Back of Android as a person presses it: an open keyboard takes the first one, so it is closed before. */
const back = async (p: Page) => {
  if (keyboardUp()) { adb('shell', 'input', 'keyevent', '4'); await p.waitForTimeout(1500); }
  adb('shell', 'input', 'keyevent', '4');
};

test(`new15 ${PART} ${ENG}`, { tag: ['@screens-clients', '@screens-bookings', '@screens-orders'] }, async () => {
  test.setTimeout(1_200_000);
  const r = report(PART); const { chk, flow, note } = r;
  const a = await api();
  const fits = async (p: Page, what: string) => {
    await p.waitForTimeout(1200); // a step slides in: measured when it stands still
    const n = await narrow(p);
    chk(`${what}: no sideways drag, no text over the edge, no short word broken`, !n.drag && !n.off.length && !n.split.length, JSON.stringify(n));
  };

  if (PART === 'wizard') {
    const have = await seedClient(a, 'Существующий' + uniq());
    const black = await seedClient(a, 'Чёрнов' + uniq(), (c) => { c.blacklisted = true; c.blacklistReason = 'проверка'; });
    const d = await device(r.out); const p = d.p;
    // the wizard keeps its draft (zero loss): each case starts from an empty one
    const fresh = async () => { await p.evaluate(() => { document.documentElement.classList.remove('app-kb-open'); Object.keys(localStorage).filter((k) => k.startsWith('form-draft')).forEach((k) => localStorage.removeItem(k)); sessionStorage.clear(); }); await go(p, '/studio'); };
    for (const [w, h] of (process.env.P15_SIZES === 'own' ? [[412, 915]] : process.env.P15_SIZES === '320' ? [[320, 568]] : [[320, 568], [390, 844]]) as [number, number][]) {
      await flow(`n1 wizard ${w}x${h}`, p, async () => {
        if (w !== 412) { adb('shell', 'wm', 'density', '420'); adb('shell', 'wm', 'size', `${Math.round(w * 2.625)}x${Math.round((h + 72) * 2.625)}`); await p.waitForTimeout(3000); }
        await fresh(); await go(p, '/clients'); await go(p, '/clients/create');
        const sfx = uniq(); const last = `${LONG}-${sfx}`;
        await p.getByPlaceholder(PHONE).fill('+79' + sfx.padStart(9, '4').slice(-9));
        await p.getByPlaceholder('Иванов', { exact: true }).fill(last);
        await p.getByPlaceholder('Иван', { exact: true }).fill('Александр');
        await shot(p, `n1-s1-${w}`); await fits(p, `n1 ${w} step 1`);
        const keyboard = async (step: string, field: ReturnType<Page['locator']>, main: RegExp) => {
          if (w === 412) return;
          await field.evaluate((e) => { (e as HTMLElement).blur(); e.scrollIntoView({ block: 'nearest' }); }); await p.waitForTimeout(600);
          // a finger on the glass (a CDP click raises no keyboard): the WebView starts under the status bar, 2.625 px per css px
          const at = (await field.boundingBox())!; const bar = Number(adb('shell', 'dumpsys', 'window').match(/type=statusBars frame=\[0,0\]\[\d+,(\d+)\]/)?.[1] ?? 0);
          adb('shell', 'input', 'tap', String(Math.round((at.x + at.width / 2) * 2.625)), String(Math.round(bar + (at.y + at.height / 2) * 2.625))); await p.waitForTimeout(3500);
          const ime = /mInputShown=true/.test(adb('shell', 'dumpsys', 'input_method'));
          const vv = await p.evaluate(() => ({ h: Math.round(window.visualViewport!.height), top: Math.round(window.visualViewport!.offsetTop), inner: window.innerHeight, w: window.innerWidth }));
          const f = await field.boundingBox(); const b = await p.getByRole('button', { name: main }).first().boundingBox();
          await shot(p, `n1-kb-${step}-${w}`);
          const seen = JSON.stringify({ ime, viewport: vv, field: f && [Math.round(f.y), Math.round(f.y + f.height)], button: b && [Math.round(b.y), Math.round(b.y + b.height)] });
          if (!ime) chk(`n1 ${w}x${h} keyboard ${step}`, 'CNC', 'the soft keyboard did not rise: ' + seen);
          else chk(`n1 ${w}x${h} keyboard ${step}: the typed field and the main button are in sight`, !!f && !!b && f.y >= vv.top && f.y + f.height <= b.y + 1 && b.y + b.height <= vv.top + vv.h + 1, seen);
          if (ime) { adb('shell', 'input', 'keyevent', '4'); await p.waitForTimeout(1200); } // Back closes the keyboard only; with no keyboard it would leave the step
        };
        await keyboard('step 1', p.getByPlaceholder('Иванович'), /Далее/);
        await p.getByRole('button', { name: /Далее/ }).click();
        await p.getByPlaceholder(PLATE).waitFor();
        await p.getByPlaceholder(PLATE).fill('А' + sfx.slice(-3) + 'ВВ77'); await p.getByPlaceholder('2020').fill('2021');
        await p.getByPlaceholder('Toyota').fill('Mercedes-Benz'); await p.getByPlaceholder('Camry').fill('AMG GLE 63 S 4MATIC+ Coupé');
        await p.keyboard.press('Tab'); await p.waitForTimeout(1200);
        await shot(p, `n1-s2-${w}`); await fits(p, `n1 ${w} step 2`);
        await keyboard('step 2', p.getByPlaceholder('2020'), /Далее/);
        await p.getByRole('button', { name: /Далее/ }).click();
        await p.getByText('Источник').first().waitFor();
        await shot(p, `n1-s3-${w}`); await fits(p, `n1 ${w} step 3`);
        await keyboard('step 3', p.getByPlaceholder('Клиент её не видит'), /Далее/);
        await p.getByRole('button', { name: /Далее/ }).click();
        await p.getByRole('button', { name: 'Создать заказ' }).waitFor();
        await shot(p, `n1-s4-${w}`); await fits(p, `n1 ${w} step 4`);
        chk(`n1 ${w} step 4 offers «Сохранить», «Записать на визит», «Создать заказ»`, await visible(p.getByRole('button', { name: 'Сохранить', exact: true })) && await visible(p.getByRole('button', { name: 'Записать на визит' })), (await txt(p)).slice(0, 120));
        await keyboard('step 4', p.getByPlaceholder('Другое — укажите способ'), /^Сохранить$/);
        // one tap at 320 and 390, a double tap at 412
        if (w === 412) await p.getByRole('button', { name: 'Сохранить', exact: true }).dblclick(); else await p.getByRole('button', { name: 'Сохранить', exact: true }).click();
        const sheet = p.getByRole('dialog').filter({ hasText: 'Клиент сохранён' });
        const saved = await visible(sheet, 15000);
        await p.waitForTimeout(500); await shot(p, `n1-saved-${w}`);
        // a double tap: the second tap lands on the scrim of the rising sheet and closes it (an observation, not a row of the pass)
        if (w === 412) note(`n1 412 after a double tap on «Сохранить»: the sheet «Клиент сохранён» stays = ${saved}; screen ${path_(p)}`);
        else chk(`n1 ${w} sheet «Клиент сохранён» after «Сохранить»`, saved, (await txt(p)).slice(-200));
        if (saved) await fits(p, `n1 ${w} sheet «Клиент сохранён»`);
        await p.waitForTimeout(6000);
        const made = (await a.live('clients')).filter((c) => c.lastName === last);
        chk(`n1 ${w} ${w === 412 ? 'a double tap' : 'a tap'} on «Сохранить» made one client on the server, with the car`, made.length === 1 && made[0].cars?.length === 1, `${made.length} clients, cars ${made[0]?.cars?.length}`);
      });
      for (const [kind, client, title] of [['phone', have, 'Клиент с этим номером уже есть'], ['blacklist', black, 'Клиент в чёрном списке']] as const) {
        await flow(`n1 ${kind} sheet ${w}`, p, async () => {
          await fresh(); await go(p, '/clients'); await go(p, '/clients/create');
          await p.getByPlaceholder(PHONE).fill(client.phone);
          await p.getByPlaceholder('Иванов', { exact: true }).fill('Другой');
          await p.getByRole('button', { name: /Далее/ }).click();
          const sheet = p.getByRole('dialog').filter({ hasText: title });
          const open = await visible(sheet, 12000); await p.waitForTimeout(600); await shot(p, `n1-sheet-${kind}-${w}`);
          chk(`n1 ${w} sheet «${title}»`, open, (await txt(p)).slice(-200));
          if (open) { await fits(p, `n1 ${w} sheet «${title}»`); await sheet.getByRole('button', { name: 'Изменить номер' }).click(); await p.waitForTimeout(700);
            chk(`n1 ${w} «Изменить номер» closes it, step 1 keeps what was typed`, !(await p.getByRole('dialog').first().isVisible().catch(() => false)) && await p.getByPlaceholder('Иванов', { exact: true }).inputValue() === 'Другой', path_(p)); }
        });
      }
    }
    adb('shell', 'wm', 'size', 'reset'); adb('shell', 'wm', 'density', 'reset');
    await d.close();
  }

  if (PART === 'card') {
    const due = (c: any) => { c.nextContactAt = ago(1); c.nextContactKind = 'callback'; c.nextContactNote = 'Уточнить удобное время визита'; };
    const log = (n: number) => Array.from({ length: n }, (_, i) => ({ at: ago(40 - i), outcome: i % 2 ? 'no_answer' : 'reached', kind: 'callback', note: `Запись ${i + 1}: клиент просит перезвонить после восемнадцати часов`, byEmployeeId: a.me.employeeId }));
    const A = await seedClient(a, `${LONG}Звонков${uniq()}`, (c) => { due(c); c.contactLog = log(12); });
    const B = await seedClient(a, 'Планов' + uniq(), (c) => { c.contactLog = log(5); });
    const C = await seedClient(a, 'Недозвонов' + uniq(), due);
    const read = async (id: string) => (await a.live('clients')).find((c) => c.id === id);
    await doneOrder(a, A); // a completed order: the call sheet then asks the client's score
    const d = await device(r.out); const p = d.p;

    for (const [w, h] of [[320, 568], [375, 812], [412, 915]] as const) {
      await flow(`n2 card look ${w}`, p, async () => {
        await p.setViewportSize({ width: w, height: h }); await go(p, '/clients'); await go(p, '/clients/' + A.id); await p.waitForTimeout(1500);
        await shot(p, `n2-card-${w}`); await fits(p, `n2 ${w} card, long name`);
        await p.getByRole('button', { name: 'Дозвонились', exact: true }).first().click();
        const s = p.getByRole('dialog'); await s.first().waitFor(); await p.waitForTimeout(800);
        await shot(p, `n2-sheet-reached-${w}`); await fits(p, `n2 ${w} sheet «Дозвонились»`);
        await s.getByPlaceholder('Как прошёл разговор (необязательно)').fill('черновик ' + w);
        await p.keyboard.press('Escape'); await p.waitForTimeout(900);
        await p.getByRole('button', { name: 'Дозвонились', exact: true }).first().click(); await p.waitForTimeout(900);
        const kept = await p.getByPlaceholder('Как прошёл разговор (необязательно)').inputValue();
        chk(`n2 ${w} Escape keeps what was typed in «Дозвонились», nothing is written`, kept === 'черновик ' + w && (await read(A.id)).contactLog.length === 12, kept);
        await p.getByRole('dialog').getByRole('button', { name: 'Отмена', exact: true }).click(); await p.waitForTimeout(900);
      });
    }
    await p.setViewportSize({ width: 375, height: 812 });
    await flow('n2 result with score', p, async () => {
      await go(p, '/clients'); await go(p, '/clients/' + A.id); await p.waitForTimeout(1000);
      await p.getByRole('button', { name: 'Дозвонились', exact: true }).first().click();
      const s = p.getByRole('dialog'); await s.first().waitFor(); await p.waitForTimeout(600);
      const nine = s.getByRole('button', { name: '9', exact: true });
      const asked = await nine.isVisible().catch(() => false);
      chk('n2 «Дозвонились» asks the score of the last completed order', asked, (await txt(p)).slice(-250));
      if (asked) await nine.click();
      await s.getByPlaceholder('Как прошёл разговор (необязательно)').fill('Разговор двойным тапом');
      await s.getByRole('button', { name: '+3 дня' }).click();
      await s.getByRole('button', { name: 'Сохранить звонок' }).dblclick();
      await p.waitForTimeout(8000); await shot(p, 'n2-after-reached');
      const c = await read(A.id);
      const mine = c.contactLog.filter((x: any) => x.note === 'Разговор двойным тапом');
      chk('n2 a double tap on «Сохранить звонок» writes one call, with the next call in 3 days', mine.length === 1 && c.contactLog.length === 13 && Date.parse(c.nextContactAt) > Date.now() + 864e5, JSON.stringify({ n: c.contactLog.length, mine: mine.length, next: c.nextContactAt }));
      chk('n2 the score 9 is on the server with the call, and on the card', mine[0]?.score === 9 && /Оценка 9/.test(await txt(p)), JSON.stringify({ score: mine[0]?.score, order: mine[0]?.orderId ?? null }));
    });
    await flow('n2 no answer', p, async () => {
      await go(p, '/clients'); await go(p, '/clients/' + C.id); await p.waitForTimeout(1000);
      await p.getByRole('button', { name: 'Не дозвонились', exact: true }).first().dblclick();
      await p.waitForTimeout(8000); await shot(p, 'n2-after-noanswer');
      const c = await read(C.id);
      chk('n2 a double tap on «Не дозвонились» writes one call and moves it to tomorrow, the call is not removed', c.contactLog?.length === 1 && Date.parse(c.nextContactAt) > Date.now(), JSON.stringify({ n: c.contactLog?.length, next: c.nextContactAt }));
    });
    await flow('n2 plan a call', p, async () => {
      await go(p, '/clients'); await go(p, '/clients/' + B.id); await p.waitForTimeout(1000);
      await p.getByRole('button', { name: 'Запланировать звонок' }).first().click();
      const s = p.getByRole('dialog'); await s.first().waitFor(); await p.waitForTimeout(600);
      await shot(p, 'n2-sheet-plan'); await fits(p, 'n2 375 sheet «Запланировать звонок»');
      await s.getByRole('button', { name: '+2 недели' }).click();
      await s.getByPlaceholder('Заметка: что обсудить').fill('Обсудить плёнку');
      await s.getByRole('button', { name: 'Запланировать', exact: true }).dblclick();
      await p.waitForTimeout(8000);
      const c = await read(B.id);
      chk('n2 «Запланировать звонок» saves the next call once', Date.parse(c.nextContactAt) > Date.now() + 10 * 864e5 && c.nextContactNote === 'Обсудить плёнку' && c.contactLog.length === 5, JSON.stringify({ next: c.nextContactAt, note: c.nextContactNote, log: c.contactLog.length }));
      await p.reload(); await p.waitForTimeout(6000);
      chk('n2 the planned call stands on the card after a reload', (await txt(p)).includes('Обсудить плёнку'), (await txt(p)).slice(0, 250));
    });
    await flow('n2 history in place', p, async () => {
      await go(p, '/clients'); await go(p, '/clients/' + B.id); await p.waitForTimeout(1000);
      const rows = () => p.getByText(/^Дозвонились$|^Не дозвонились$/).count();
      const before = await rows();
      await p.getByRole('button', { name: 'Показать все' }).click(); await p.waitForTimeout(800);
      const after = await rows(); await shot(p, 'n2-history-open');
      chk('n2 five records: «Показать все» opens them in place, «Свернуть» closes', after > before && await visible(p.getByRole('button', { name: 'Свернуть' }), 3000) && path_(p) === '/clients/' + B.id, `rows ${before} -> ${after}`);
      await p.getByRole('button', { name: 'Свернуть' }).click(); await p.waitForTimeout(500);
      chk('n2 «Свернуть» brings back the short list', await rows() === before, String(await rows()));
    });
    for (const w of [320, 412]) {
      await flow(`n2 whole history ${w}`, p, async () => {
        await p.setViewportSize({ width: w, height: w === 320 ? 568 : 915 }); await go(p, '/clients'); await go(p, '/clients/' + A.id); await p.waitForTimeout(1000);
        await p.getByRole('button', { name: 'Показать все' }).click(); await p.waitForTimeout(1500);
        const t = await txt(p); await shot(p, `n2-history-screen-${w}`);
        chk(`n2 ${w} more than ten records: «Показать все» opens «Вся история» with the oldest record`, path_(p) === `/clients/${A.id}/history` && /Запись 1:/.test(t), path_(p) + ' ' + t.slice(0, 120));
        await fits(p, `n2 ${w} «Вся история»`);
        await p.mouse.click(20, 41); await p.waitForTimeout(1500); // the arrow of «История» has no name for a screen reader
        chk(`n2 ${w} the arrow returns to the card`, path_(p) === '/clients/' + A.id, path_(p));
      });
    }
    await d.close();
  }

  if (PART === 'return') {
    const B = await seedClient(a, 'Визитов' + uniq());
    const d = await device(r.out); const p = d.p;
    await flow('n3 new client from an order', p, async () => {
      await go(p, '/orders'); await go(p, '/orders/create');
      // a draft of an earlier walk opens on its own step: walk back to step 1
      for (let i = 0; i < 6 && !(await txt(p)).includes('Шаг 1 из'); i++) { await p.getByRole('button', { name: 'К предыдущему шагу' }).or(p.getByText('К предыдущему шагу')).first().click(); await p.waitForTimeout(900); }
      await p.getByPlaceholder('Имя или телефон').click(); await p.getByRole('button', { name: 'Создать клиента' }).first().click();
      const sfx = uniq(); const last = 'Заказный' + sfx;
      await p.getByPlaceholder(PHONE).fill('+79' + sfx.padStart(9, '5').slice(-9));
      await p.getByPlaceholder('Иванов', { exact: true }).fill(last);
      await p.getByRole('button', { name: /Далее/ }).click();
      await p.getByPlaceholder('Toyota').fill('Kia'); await p.getByPlaceholder('Camry').fill('Rio');
      await p.getByPlaceholder(PLATE).fill('К' + sfx.slice(-3) + 'КК77'); await p.getByPlaceholder('2020').fill('2020');
      for (let i = 0; i < 3 && !(await p.getByRole('button', { name: 'Сохранить', exact: true }).isVisible().catch(() => false) && (await txt(p)).includes('Шаг 4')); i++) { await p.getByRole('button', { name: /Далее/ }).click(); await p.waitForTimeout(1200); }
      await p.getByRole('button', { name: 'Сохранить', exact: true }).click(); await p.waitForTimeout(3500);
      const t = await txt(p); await shot(p, 'n3-back-in-order');
      chk('n3 «Создать клиента» in the order, «Сохранить»: the order wizard comes back with the new client', path_(p) === '/orders/create' && t.includes(last) && !/Шаг \d из 4/.test(t), path_(p) + ' ' + t.slice(0, 200));
      await back(p); await p.waitForTimeout(2000);
      chk('n3 Back after that does not show the saved client form again', path_(p) !== '/clients/create' && !/Шаг \d из 4/.test(await txt(p)), path_(p));
    });
    await flow('n3 visit returns to the card', p, async () => {
      await go(p, '/clients'); await go(p, '/clients/' + B.id); await p.waitForTimeout(1000);
      await p.getByRole('button', { name: 'Визит', exact: true }).first().click(); await p.waitForTimeout(2000);
      const day = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
      await p.locator('input[type=datetime-local]').first().fill(day + 'T11:00');
      await p.getByPlaceholder('Комментарий к визиту').fill('n3 визит');
      await p.getByRole('button', { name: /^(Сохранить и закрыть|Записать на визит|Записать)$/ }).first().dblclick(); await p.waitForTimeout(3500);
      chk('n3 a visit saved from the card returns to that card', path_(p) === '/clients/' + B.id, path_(p));
      await p.waitForTimeout(5000);
      const mine = (await a.live('bookings')).filter((b) => b.clientId === B.id);
      chk('n3 a double tap on save writes one visit', mine.length === 1, String(mine.length));
      await p.getByText(/11:00/).first().click(); await p.waitForTimeout(2000);
      chk('n3 the visit opens from the card', /^\/bookings\/(?!new)[\w-]+$/.test(path_(p)), path_(p));
      await p.getByText('К клиенту', { exact: true }).first().click(); await p.waitForTimeout(2000);
      chk('n3 the arrow of the visit returns to the card', path_(p) === '/clients/' + B.id, path_(p));
      await back(p); await p.waitForTimeout(2000);
      chk('n3 Back from the card does not reopen the visit', !path_(p).startsWith('/bookings'), path_(p));
    });
    await flow('n3 order from a visit', p, async () => {
      const visit = (await a.live('bookings')).find((b) => b.clientId === B.id);
      await go(p, '/clients/' + B.id); await p.waitForTimeout(800);
      await p.getByText(/11:00/).first().click(); await p.waitForTimeout(2000);
      await p.getByRole('button', { name: /(Оформить|Создать) заказ|Начать заказ/ }).first().click(); await p.waitForTimeout(3000);
      // client and car stand on step 1 of the wizard: read it there and come back
      const step1 = async () => { for (let i = 0; i < 5 && !(await txt(p)).includes('Шаг 1 из'); i++) { await p.getByRole('button', { name: 'К предыдущему шагу' }).or(p.getByText('К предыдущему шагу')).first().click(); await p.waitForTimeout(900); } const t = await txt(p); await shot(p, 'n3-step1'); await p.getByRole('button', { name: 'Далее', exact: true }).click(); await p.waitForTimeout(900); return t; };
      const t0 = await step1(); await shot(p, 'n3-order-from-visit');
      chk('n3 the order from a visit opens with the visit\'s client and car', path_(p) === '/orders/create' && t0.includes(B.phone) && t0.includes('Camry'), path_(p) + ' ' + t0.slice(0, 220));
      // a door and the Back of the browser: what the person had stays
      const search = p.getByPlaceholder('Найти услугу или комплекс');
      for (let i = 0; i < 3 && !(await search.isVisible().catch(() => false)); i++) { await p.getByRole('button', { name: /Далее/ }).click(); await p.waitForTimeout(1200); }
      await search.click(); await search.fill('Нет такой услуги');
      await p.getByRole('button', { name: /Создать новую услугу|Добавить услугу вручную/ }).first().click(); await p.waitForTimeout(2000);
      const door = path_(p);
      await back(p); await p.waitForTimeout(3000);
      if (path_(p) === door) {
        // Android Back left the person on the door screen: write it down, then take the arrow of the screen so the walk goes on
        chk('n3 Android Back leaves a door of the order', false, door + ' keyboard up: ' + /mInputShown=true/.test(adb('shell', 'dumpsys', 'input_method')));
        await p.getByText('К заказу', { exact: true }).first().click(); await p.waitForTimeout(3000);
      }
      const onWizard = path_(p); const t1 = onWizard === '/orders/create' ? await step1() : await txt(p); await shot(p, 'n3-after-door-back');
      chk('n3 a door of the order left with Back: the order comes back with client and car', path_(p) === '/orders/create' && t1.includes(B.phone) && t1.includes('Camry'), `door ${door} -> ${path_(p)} ${t1.slice(0, 200)}`);
      await p.reload(); await p.waitForTimeout(7000);
      const t2 = await step1();
      chk('n3 after a reload the order from a visit keeps client and car', t2.includes(B.phone) && t2.includes('Camry'), t2.slice(0, 200));
      await search.waitFor({ timeout: 4000 }).catch(() => {});
      // the same door with the soft keyboard really up: the first Back closes the keyboard only, the second leaves
      for (let i = 0; i < 3 && !(await search.isVisible().catch(() => false)); i++) { await p.getByRole('button', { name: /Далее/ }).click(); await p.waitForTimeout(1200); }
      await search.click(); await search.fill('Нет такой услуги');
      await p.getByRole('button', { name: /Создать новую услугу|Добавить услугу вручную/ }).first().click(); await p.waitForTimeout(2500);
      const door2 = path_(p);
      await fingerTap(p, p.getByPlaceholder('Полировка кузова'));
      const up = keyboardUp(); await shot(p, 'n3-door-keyboard');
      if (!up) chk('n3 door with the keyboard up', 'CNC', 'the soft keyboard did not rise on ' + door2);
      else {
        adb('shell', 'input', 'keyevent', '4'); await p.waitForTimeout(1800);
        chk('n3 door with the keyboard up: the first Back closes the keyboard and stays on the door', !keyboardUp() && path_(p) === door2, `keyboard up ${keyboardUp()} ${door2} -> ${path_(p)}`);
        adb('shell', 'input', 'keyevent', '4'); await p.waitForTimeout(3000);
        const t3 = path_(p) === '/orders/create' ? await step1() : await txt(p); await shot(p, 'n3-after-door-back-kb');
        chk('n3 door with the keyboard up: the second Back brings the order back with client and car', path_(p) === '/orders/create' && t3.includes(B.phone) && t3.includes('Camry'), `${door2} -> ${path_(p)} ${t3.slice(0, 200)}`);
      }
      for (let i = 0; i < 3 && !(await search.isVisible().catch(() => false)); i++) { await p.getByRole('button', { name: /Далее/ }).click(); await p.waitForTimeout(1200); }
      await search.click(); await search.fill('Мойка'); await p.getByRole('button', { name: /Мойка двигателя.*₽/ }).first().click();
      for (let i = 0; i < 9 && !(await p.getByRole('button', { name: 'Создать заказ' }).isVisible().catch(() => false)); i++) { await p.getByRole('button', { name: /Далее/ }).click(); await p.waitForTimeout(1200); }
      await p.getByRole('button', { name: 'Создать заказ' }).dblclick();
      await p.waitForURL((u) => u.pathname !== '/orders/create', { timeout: 40000 }); await p.waitForTimeout(9000);
      const landed = path_(p); await shot(p, 'n3-after-create'); r.note(`order from a visit: «Создать заказ» lands on ${landed} :: ${(await txt(p)).slice(0, 220)}`);
      const orders = (await a.live('orders')).filter((o) => o.clientId === B.id);
      chk('n3 the order from the visit is made once, for the visit\'s client and car', orders.length === 1 && orders[0].carId === (visit.carId || B.cars[0].id), JSON.stringify(orders.map((o) => ({ car: o.carId === (visit.carId || B.cars[0].id) }))));
    });
    await flow('n3 one service added once', p, async () => {
      const order = (await a.live('orders')).filter((o) => o.clientId === B.id).at(-1) ?? (await a.live('orders')).at(-1);
      await go(p, '/orders/' + order.id); await p.waitForTimeout(3000);
      await p.getByPlaceholder('Найти услугу или комплекс').click(); await p.getByPlaceholder('Найти услугу или комплекс').fill('Нет такой'); await p.waitForTimeout(1200);
      await p.getByRole('button', { name: /Создать новую услугу|Добавить услугу вручную/ }).first().click(); await p.waitForTimeout(2500);
      const name = 'Разовая услуга ' + uniq();
      await p.getByPlaceholder('Полировка кузова').fill(name);
      await p.locator('div:has(> label:text-matches("^Цена"))').locator('input').first().fill('1700');
      const cat = p.getByText('Выберите категорию').first();
      if (await cat.isVisible().catch(() => false)) {
        await cat.click(); await p.waitForTimeout(1200);
        // the list opens under a finger or a click; its rows are options of a list
        if (!(await p.getByRole('option').first().isVisible().catch(() => false))) { await fingerTap(p, cat); await shot(p, 'n3-category-list'); }
        const wash = p.getByRole('option', { name: 'Мойка' }).first();
        await ((await visible(wash, 5000)) ? wash : p.getByRole('option').first()).click();
      }
      await shot(p, 'n3-new-service');
      await p.getByRole('button', { name: /Сохранить и (вернуться|закрыть)/ }).first().click(); await p.waitForTimeout(6000);
      await p.reload(); await p.waitForTimeout(9000);
      const rows = ((await a.pull()).orderServices ?? []).map((x: any) => x.data ?? x).filter((x: any) => !x.deletedAt && x.orderId === order.id && x.name === name);
      await shot(p, 'n3-service-added');
      chk('n3 a service made from the order card is added once, also after a reload', rows.length === 1, `${rows.length} rows of «${name}»; card ${path_(p)}`);
    });
    await d.close();
  }
  chk(`${PART}: no page error`, !r.out.pageErrors.length, r.out.pageErrors.slice(0, 4).join(' | '));
  r.out.endedAt = new Date().toISOString(); r.save();
});
