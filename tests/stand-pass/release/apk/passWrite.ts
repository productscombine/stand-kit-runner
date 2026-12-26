// release/apk (4): one full order write flow end to end on the APK: client and car, order with a contractor on a stage,
// contract, stages, quality check, handover, salary, payout.
import { type Page } from '@playwright/test';
import { test } from '../shard';
import { openApp, setRun, out, save, chk, txt, go, shot, contractSigned, liveDocs, brief, toActButton, pressAct } from './common';
import { pickService } from '../../pickService';
import { pressPay } from '../payPress';
import { inspectionEnds } from '../inspectionEnd';

test('release write flow', { tag: ['@screens-clients', '@screens-orders', '@screens-payouts'] }, async () => {
  setRun('write');
  const { p } = await openApp();
  // P14_SERVICE = the work ordered (a long catalogue name); P14_CTR = the contractor's name, a long one
  const sfx = String(Date.now()).slice(-6); const ctr = (process.env.P14_CTR || 'Подр') + sfx; let oid = '';
  const SERVICE = process.env.P14_SERVICE || 'Мойка';
  const flow = async (name: string, fn: (pg: Page) => Promise<string>) => {
    try { chk(name, true, await fn(p)); } catch (e: any) { await shot(p, 'fail'); chk(name, false, String(e?.message ?? e).split('\n')[0] + ' | ' + p.url() + ' | ' + (await txt(p)).slice(0, 300)); throw e; }
  };
  await flow('write flow: client with a car', async () => {
    await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('form-draft:')).forEach((k) => localStorage.removeItem(k)));
    await go(p, '/clients/create');
    await p.getByPlaceholder('+7 (900) 123-45-67').fill('+7900' + sfx.padStart(7, '1'));
    await p.getByPlaceholder('Иванов', { exact: true }).fill('Апк' + sfx);
    await p.getByRole('button', { name: /Далее/ }).click();
    await p.getByPlaceholder('Toyota').waitFor({ timeout: 15000 });
    await p.getByPlaceholder(/^[A-Za-zА-Яа-я]123[A-Za-zА-Яа-я]{2}77$/).fill('А' + sfx.slice(0, 3) + 'ВВ77'); await p.getByPlaceholder('2020').fill('2020');
    await p.getByPlaceholder('Toyota').fill('Toyota'); await p.getByPlaceholder('Camry').fill('Camry');
    await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Источник').first().waitFor({ timeout: 15000 });
    await p.getByRole('button', { name: /Далее/ }).click(); await p.getByText('Предпочтительный способ связи').waitFor({ timeout: 15000 });
    await p.getByRole('button', { name: 'Создать заказ' }).click({ timeout: 20000 });
    await p.getByPlaceholder('Найти услугу или комплекс').waitFor({ timeout: 30000 });
    return 'client Апк' + sfx + ' saved, the order wizard opened';
  });
  await flow('write flow: order with a contractor on the stage', async () => {
    const s = p.getByPlaceholder('Найти услугу или комплекс'); await s.click(); await s.fill(SERVICE);
    await pickService(p, new RegExp(`${SERVICE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}.*₽`));
    await p.getByRole('button', { name: 'Далее' }).click();
    await p.getByText('Стадии и исполнители').waitFor({ timeout: 15000 });
    await p.getByRole('button', { name: /Исполнитель/ }).nth(1).click();
    await p.getByRole('button', { name: '+ Подрядчик' }).first().click({ timeout: 10000 }); await p.waitForTimeout(1500);
    await p.getByPlaceholder('Имя подрядчика').fill(ctr); await p.getByPlaceholder('Телефон').first().fill('+7901' + sfx.padStart(7, '2')); await p.getByPlaceholder('Договорная сумма, ₽').fill('1500');
    await p.getByRole('button', { name: 'Добавить и назначить' }).click(); await p.waitForTimeout(1500);
    for (let i = 0; i < 9; i++) { if (await p.getByRole('button', { name: 'Создать заказ' }).isVisible().catch(() => false)) break; await p.getByRole('button', { name: 'Далее' }).click(); await p.waitForTimeout(1200); }
    await p.getByRole('button', { name: 'Создать заказ' }).click();
    await p.waitForURL((u) => /^\/orders\/[^/]+$/.test(u.pathname) && !u.pathname.endsWith('/create'), { timeout: 40000 });
    oid = new URL(p.url()).pathname.split('/orders/')[1]; out.orders.push({ oid }); await p.waitForTimeout(3000);
    return `order ${oid} created, contractor ${ctr} 1 500 ₽`;
  });
  await flow('write flow: contract signed with a photo', async () => {
    await contractSigned(p, oid);
    return brief(await liveDocs(oid, 'contract'));
  });
  // from 1.5 an undone inspection refuses the jump to «Проверка» («Сначала проведите осмотр»), so it is done first
  await flow('write flow: inspection done', async () => {
    await pressAct(p, await toActButton(p, oid));
    await inspectionEnds(p, oid); await p.getByText(/Осмотр успешно завершен|Осмотр сохран/).first().waitFor({ timeout: 10000 });
    return 'inspection act composed, completion screen shown';
  });
  await flow('write flow: stages to quality check', async () => {
    await go(p, '/orders/' + oid, 5000);
    await p.getByRole('button', { name: 'Проверка', exact: true }).click({ timeout: 30000 });
    const line = p.getByTestId('jump-confirm-line'); const asked = await line.waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false);
    if (asked) { await p.getByRole('dialog').getByRole('button', { name: /^(Закрыть и начать|Начать)$/ }).click(); await line.waitFor({ state: 'hidden', timeout: 10000 }); }
    await p.getByRole('button', { name: 'Принять работу' }).waitFor({ timeout: 40000 });
    return '«Принять работу» shown';
  });
  await flow('write flow: quality check accepted, handover', async () => {
    await p.getByRole('button', { name: 'Принять работу' }).click(); await p.getByRole('button', { name: 'Принять работу' }).waitFor({ state: 'hidden', timeout: 15000 });
    await p.getByTestId('handover-block').waitFor({ timeout: 20000 }); await shot(p, 'handover');
    const reasons = p.getByTestId('handover-reasons'); if (!(await reasons.isVisible().catch(() => false))) await p.getByTestId('handover-without').click();
    await reasons.getByRole('button', { name: 'Клиент спешит' }).click();
    await p.waitForURL((u) => u.pathname === '/orders', { timeout: 30000 });
    return 'handover without act (reason «Клиент спешит», the act itself is walked in passDocs), back on /orders';
  });
  await flow('write flow: salary', async () => {
    await go(p, '/payouts'); await p.getByRole('heading', { name: 'Зарплата' }).waitFor({ timeout: 25000 }); await p.waitForTimeout(6000);
    const t = await txt(p); await shot(p, 'payouts');
    if (!t.includes(ctr) || !/1\s?500\s?₽/.test(t)) throw new Error('no ' + ctr + ' with 1 500 ₽ on the salary screen');
    return 'salary screen lists ' + ctr + ' with 1 500 ₽';
  });
  await flow('write flow: payout', async () => {
    await p.getByRole('button').filter({ hasText: ctr }).filter({ hasText: /1\s?500\s?₽/ }).first().click({ timeout: 20000 });
    const pay = p.getByRole('button', { name: /Выплатить сотруднику/ }); await pay.waitFor({ timeout: 15000 }); out.told = await pressPay(p, pay);
    await p.waitForTimeout(4000); await shot(p, 'paid');
    return 'paid; screen: ' + (await txt(p)).slice(0, 200);
  });
  out.endedAt = new Date().toISOString(); save();
});
