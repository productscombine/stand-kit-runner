// CLI-TOUCH-001E (release 1.5, cases 18 and 20 of the hand test): a button that opens a sheet pressed twice leaves the sheet open,
// one press beside it closes it; the line of steps on the client card: no word lies on another, a finger moves it sideways,
// and the same finger moves the page over it up and down.
import type { Locator } from '@playwright/test';
import { test, isIos } from './kit';
import { orderWalk, pairOwner, go } from './ordersWalk';
import { BASIS_P9 } from './clientsWalk';
import { latePress, draw, fingerShift, ownClient, press, pressAt, pressTwice, readHints } from './phoneHand';

test('cli-touch web', async ({ app: p }) => {
  test.setTimeout(600_000);
  const owner = pairOwner();
  const lead = await ownClient(owner, 'Шагов');
  const due = await ownClient(owner, 'Звонков', (c) => { c.nextContactAt = new Date(Date.now() - 864e5).toISOString(); c.nextContactKind = 'callback'; c.nextContactNote = 'Уточнить время'; });
  await orderWalk(p, 'cli-touch', owner, async (w) => {
    const layers = () => p.getByRole('dialog').count();
    const door = async (name: string, button: Locator) => {
      await w.need(`«${name}» is on the screen`, await button.waitFor({ timeout: 20_000 }).then(() => true, () => false), (await w.text()).slice(0, 300));
      const before = new URL(p.url()).pathname;
      for (const pause of [80, 200, 320]) {
        const two = await pressTwice(p, button, pause);
        await w.ok(`«${name}», ${pause} ms: the page felt two presses`, two.felt === 2, JSON.stringify(two));
        // a second press that came later than the app's own bound of a double press is another press: noted, not judged
        if (latePress(two)) w.note(`«${name}», ${pause} ms`, `the second press came after ${two.gap} ms: not a double press`);
        else if (isIos(p) && two.felt === 2 && !two.clicks.length && !(await layers())) {
          // two presses of the driver so close together become no click on the simulator, in either way it can press: nothing reached the
          // button. One press of the same finger must open the sheet, else the button is dead; the double press is a person's hand.
          await press(p, button); await p.waitForTimeout(1500);
          await w.ok(`«${name}», ${pause} ms: one press opens the sheet`, (await layers()) === 1 && new URL(p.url()).pathname === before, `${await layers()} sheet(s), ${p.url()}`);
          w.skipped(`«${name}» pressed twice, ${pause} ms`, `the phone made no click of two presses (${two.way})`);
        } else await w.ok(`«${name}», ${pause} ms: the sheet stays, no other screen`, (await layers()) === 1 && new URL(p.url()).pathname === before, `${await layers()} sheet(s), ${p.url()}, ${JSON.stringify(two)}`);
        if (!(await layers())) continue;
        await pressAt(p, 40, 70); await p.waitForTimeout(1500);
        await w.ok(`«${name}», ${pause} ms: one press beside the sheet closes it`, (await layers()) === 0 && new URL(p.url()).pathname === before, `${await layers()} sheet(s), ${p.url()}`);
        if (await layers()) { await w.shot('stuck'); await go(p, '/clients'); await go(p, before); }
      }
    };
    await go(p, '/orders', 4000); await readHints(p);
    if (isIos(p)) w.note('the place of a finger in the page against the screen', JSON.stringify(await fingerShift(p)));
    await door('the name of the open view of orders', p.getByRole('tablist', { name: 'Вид заказов' }).getByRole('tab', { selected: true }).first());
    await go(p, '/clients'); await go(p, `/clients/${lead.id}`, 4000);
    await door('Запланировать звонок', p.getByRole('button', { name: 'Запланировать звонок' }).first());

    const words = () => p.locator('[data-step-label]').evaluateAll((els) => els.map((e) => {
      const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect();
      return { t: e.textContent ?? '', l: Math.round(b.left * 10) / 10, r: Math.round(b.right * 10) / 10, y: Math.round(b.top) };
    }));
    const line = await words();
    await w.ok('the card of a lead has its line of steps', line.length >= 4, JSON.stringify(line));
    const tight = line.slice(1).map((x, i) => ({ words: `${line[i].t} / ${x.t}`, gap: Math.round((x.l - line[i].r) * 10) / 10 })).filter((x) => x.gap < 2);
    await w.ok('no word of the line lies on the next one', !tight.length, JSON.stringify(tight.length ? tight : line));
    await w.shot('steps');
    if (!isIos(p)) w.skipped('the line under a finger', 'only the iPhone of this kit is moved by a finger');
    else {
      const wide = await p.locator('[data-step-label]').first().evaluate((e) => { let s = e.parentElement; while (s && !/auto|scroll/.test(getComputedStyle(s).overflowX)) s = s.parentElement; return s ? s.scrollWidth - s.clientWidth : -1; });
      const mid = { x: 200, y: line[1].y };
      if (wide > 4) {
        await draw(p, { x: 320, y: mid.y }, { x: 80, y: mid.y });
        const a = await words();
        await draw(p, { x: 80, y: mid.y }, { x: 320, y: mid.y });
        const b = await words();
        await w.ok('a finger moves the line sideways', Math.abs(a[0].l - b[0].l) > 4, `${a[0].l} and ${b[0].l}, ${wide} px to move`);
        await w.ok('the page stands while the line moves', Math.abs(a[0].y - line[0].y) <= 2 && Math.abs(b[0].y - line[0].y) <= 2, `${line[0].y}, ${a[0].y}, ${b[0].y}`);
      } else w.note('the line fits this phone', `${wide} px to move sideways`);
      await draw(p, mid, { x: mid.x, y: Math.max(60, mid.y - 200) });
      const c = await words();
      await w.ok('a finger put on the line moves the page up', line[0].y - c[0].y > 30, `${line[0].y} -> ${c[0].y}`);
    }
    await go(p, '/clients'); await go(p, `/clients/${due.id}`, 4000);
    await door('Дозвонились', p.getByRole('button', { name: 'Дозвонились', exact: true }).first());
  }, BASIS_P9);
});
