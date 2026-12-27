// SET-STU-002E (part 12, nativelead 2996): working hours. The week starts on Monday; Sunday flips (working day/day off) by
// «Сохранить и закрыть», holds over a reload, and flips back in finally (studio-wide hours of the pair).
import { test } from './kit';
import { go, orderWalk, pairOwner } from './ordersWalk';
import { BASIS_P12, shown } from './shellWalk';
import { toastSeen } from './settingsWalk';

test('sh-set-stu-hours web', async ({ app: p }) => {
  test.setTimeout(240_000);
  await orderWalk(p, 'sh-set-stu-hours', pairOwner(), async (w) => {
    // The day switch only: the time inputs carry «Воскресенье: начало работы» (WorkingHoursEditor), the switch «…: выходной» or «…: рабочий день».
    const sunday = p.locator('[aria-label="Воскресенье: выходной"], [aria-label="Воскресенье: рабочий день"]').first();
    const open = async (): Promise<string> => {
      await go(p, '/settings/studio/working-hours', 3000, 'Часы работы');
      await sunday.waitFor({ timeout: 30_000 }).catch(() => {});
      return (await sunday.getAttribute('aria-label').catch(() => null)) ?? '';
    };
    const flip = async (): Promise<boolean> => {
      await open(); await sunday.click();
      await p.getByRole('button', { name: 'Сохранить и закрыть' }).first().click();
      return toastSeen(p, /Сохранено/, 15_000);
    };
    const before = await open();
    await w.ok('title «Часы работы»', await shown(p, 'Часы работы'));
    const first = await p.locator('[aria-label$=": выходной"], [aria-label$=": рабочий день"]').first().getAttribute('aria-label').catch(() => null);
    await w.ok('the week starts on Monday', !!first?.startsWith('Понедельник'), first ?? 'no day switch');
    await w.need('Sunday has its switch', before.length > 0);
    let flipped = false;
    try {
      flipped = await flip();
      await w.ok('Sunday flipped and saved: «Сохранено»', flipped);
      await p.reload(); await p.waitForTimeout(6000);
      const after = await open();
      await w.ok('the flip holds over a reload', after !== before, `${before} -> ${after}`);
      await w.shot('flipped');
    } finally {
      if (flipped && (await open()) !== before) await w.ok('Sunday flipped back', await flip());
    }
    w.skipped('time zone change', 'a server column of the studio; a stop mid-walk would move every booking time of the next run');
    w.skipped('the calendar grid follows the new hours', 'needs a day view on the changed day');
  }, BASIS_P12);
});
