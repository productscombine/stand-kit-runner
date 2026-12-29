// CLI-NEW-001E (release 1.5, cases 6 and 17 of the hand test): the new client by its four steps. With the keyboard up the typed
// field and the main button are both in sight; «Сохранить» pressed twice makes one client and «Клиент сохранён» stays.
import type { Locator, Page } from '@playwright/test';
import { leaveField, test, isIos } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT, type Walk } from './ordersWalk';
import { BASIS_P9 } from './clientsWalk';
import { fingerShift, latePress, press, pressTwice, serverOf } from './phoneHand';

/**
 * The keyboard of the phone over a field: the field is pressed with a finger, then both are looked for in what is left of the screen.
 * What the eye sees is found by the finger too: how far the page moved under it since the keyboard came. After the keyboard went the
 * page must stand where it stood.
 */
async function keyboard(w: Walk, p: Page, step: string, field: Locator, main: RegExp): Promise<void> {
  if (!isIos(p)) { w.skipped(`the keyboard on ${step}`, 'only the iPhone of this kit has a keyboard of its own'); return; }
  const still = await fingerShift(p);
  await press(p, field); await p.waitForTimeout(1500);
  const room = await p.evaluate(() => ({ full: window.screen.height, h: window.visualViewport?.height ?? window.innerHeight, top: window.visualViewport?.offsetTop ?? 0, scroll: window.scrollY }));
  await w.ok(`${step}: the keyboard came up`, room.h < room.full - 150, JSON.stringify(room));
  const box = (l: Locator) => l.evaluate((e) => { const r = e.getBoundingClientRect(); return { y: Math.round(r.top), b: Math.round(r.bottom) }; });
  const button = p.getByRole('button', { name: main }).first();
  // the page may still move under the keyboard that came up: looked at until the two are in sight, three times at most
  let f = { y: 0, b: 0 }, b = f, moved = 0, end = 0, seen = false, looks = 0;
  for (; looks < 3 && !seen; looks += 1) {
    if (looks) await p.waitForTimeout(1500);
    f = await box(field); b = await box(button); moved = (await fingerShift(p)).y - still.y; end = moved + room.h + 1;
    seen = f.y >= moved - 1 && f.b <= end && b.y >= moved - 1 && b.b <= end && f.b <= b.y + 1;
  }
  await w.shot(`keyboard-${step.replace(/\W+/g, '')}`);
  await w.ok(`${step}: the field and the main button are in sight over the keyboard`, seen, `look ${looks}: field ${f.y}-${f.b}, button ${b.y}-${b.b}, seen ${Math.round(moved)}-${Math.round(end)} of ${room.full}, first ${Math.round(still.y)}, page says top ${Math.round(room.top)} scroll ${Math.round(room.scroll)}`);
  await field.blur(); await p.waitForTimeout(1500);
  const left = (await fingerShift(p)).y - still.y;
  await w.ok(`${step}: the page stands where it stood before the keyboard`, Math.abs(left) <= 2, `moved by ${Math.round(left)}`);
}

test('cli-wizard web', async ({ app: p }) => {
  test.setTimeout(600_000);
  const owner = pairOwner();
  await orderWalk(p, 'cli-wizard', owner, async (w) => {
    const sfx = String(Date.now()).slice(-7), last = `Дважды${sfx}`;
    // the form is lazy: on a slow phone its first words come seconds after the address (iPhone run 52246617650 read an empty page 3 s after it opened)
    const step = async (n: number) => {
      let t = await w.text();
      for (const until = Date.now() + 20_000; !t.includes(`Шаг ${n} из 4`) && Date.now() < until; t = await w.text()) await p.waitForTimeout(500);
      await w.ok(`the screen says «Шаг ${n} из 4»`, t.includes(`Шаг ${n} из 4`), t.slice(0, 200));
    };
    const next = async () => { await leaveField(p); await p.getByRole('button', { name: /Далее/ }).first().click(); };
    await go(p, '/clients'); await go(p, '/clients/create');
    await step(1);
    await p.getByPlaceholder('+7 (900) 123-45-67').fill(`+7947${sfx}`);
    await p.getByPlaceholder('Иванов', { exact: true }).fill(last);
    await keyboard(w, p, 'step 1', p.getByPlaceholder('Иванович'), /Далее/);
    await next();
    await p.getByPlaceholder('А123ВВ77').waitFor({ timeout: 20_000 });
    await step(2);
    await p.getByPlaceholder('Toyota').fill('Kia'); await p.getByPlaceholder('Camry').fill('Rio');
    await p.getByPlaceholder('А123ВВ77').fill(`А${sfx.slice(-3)}ВВ77`); await p.getByPlaceholder('2020').fill('2021');
    await keyboard(w, p, 'step 2', p.getByPlaceholder('2020'), /Далее/);
    await next();
    await p.getByText('Источник').first().waitFor({ timeout: 20_000 });
    await step(3);
    await keyboard(w, p, 'step 3', p.getByPlaceholder('Клиент её не видит'), /Далее/);
    await next();
    const save = p.getByRole('button', { name: 'Сохранить', exact: true }).first();
    await save.waitFor({ timeout: 20_000 });
    await step(4);
    const t = await w.text();
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.ok('the last step offers a visit and an order too', t.includes('Записать на визит') && t.includes('Создать заказ'), t.slice(-200));

    const before = new URL(p.url()).pathname;
    const two = await pressTwice(p, save, 180);
    await w.ok('the page felt two presses', two.felt === 2, JSON.stringify(two));
    const saved = () => p.getByRole('dialog').filter({ hasText: 'Клиент сохранён' }).first().isVisible().catch(() => false);
    const stays = await saved();
    // nothing came of the two presses: one press says whether the button takes a finger at all
    let one = '';
    if (!stays && await save.isVisible().catch(() => false)) { await press(p, save); await p.waitForTimeout(3000); one = `; one press after them: ${await saved() ? 'saved' : 'nothing either'}`; }
    // no click of the two presses and one press saves: the driver's pair never reached the button (ntwalk-cli-touch.spec.ts says the same)
    if (latePress(two)) w.skipped('«Сохранить» pressed twice', `the second press came after ${two.gap} ms: not a double press`);
    else if (isIos(p) && two.felt === 2 && !two.clicks.length && one.endsWith(': saved')) w.skipped('«Создать клиента» pressed twice', `the phone made no click of two presses (${two.way})`);
    else await w.ok('«Клиент сохранён» stays after the second press', stays, `the presses ${two.gap} ms apart ${JSON.stringify(two)}${one}; ${(await w.text()).slice(-120)}`);
    if (!latePress(two)) await w.ok('no other screen opened', new URL(p.url()).pathname === before, p.url());
    await w.shot('saved');
    await p.waitForTimeout(8000);
    const made = (await (await serverOf(owner)).live('clients')).filter((c) => c.lastName === last);
    await w.ok('the server holds one such client, with the car', made.length === 1 && made[0].cars?.length === 1, `${made.length} client(s), cars ${made[0]?.cars?.length ?? 0}`);
  }, BASIS_P9);
});
