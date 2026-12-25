// SET-STU-001E (part 12, nativelead 2996, 3004): the studio profile. The name goes to «T12-2» by the explicit «Сохранить и
// закрыть», holds over a reload, and the old name is saved back in finally (a studio-wide value of the pair). Outside the
// wizard a confirmed save shows no toast (StudioSettings.handleSave: nav.finish() leads away), so a save is read as the
// screen closing with no «не сохранились» warning, and the value over a reload.
import { test } from './kit';
import { go, orderWalk, pairOwner } from './ordersWalk';
import { BASIS_P12, landedOn, shown } from './shellWalk';

const T12_NAME = 'T12-2';

test('sh-set-stu web', async ({ app: p }) => {
  test.setTimeout(240_000);
  await orderWalk(p, 'sh-set-stu', pairOwner(), async (w) => {
    const name = p.getByPlaceholder('Detail Lab').first();
    const open = async (): Promise<string> => {
      await go(p, '/settings/studio', 3000, 'Профиль студии');
      await name.waitFor({ timeout: 30_000 }).catch(() => {});
      return name.inputValue().catch(() => '');
    };
    const save = async (value: string): Promise<boolean> => {
      await open(); await name.fill(value);
      await p.getByRole('button', { name: 'Сохранить и закрыть' }).first().click();
      const left = (await landedOn(p, (path) => path !== '/settings/studio', 15_000)) !== '/settings/studio';
      return left && !(await shown(p, 'не сохранились', 3000));
    };
    const before = await open();
    await w.ok('title «Профиль студии»', await shown(p, 'Профиль студии'));
    await w.ok('row «Часы работы студии»', await shown(p, 'Часы работы студии'));
    await w.need('the studio has a name to restore', before.trim().length > 0 && before !== T12_NAME, before);
    try {
      await w.ok('the name saved by «Сохранить и закрыть»: the screen closes, no warning', await save(T12_NAME));
      await p.reload(); await p.waitForTimeout(6000);
      await w.ok('the new name holds over a reload', (await open()) === T12_NAME);
      await w.shot('renamed');
    } finally {
      if ((await open()) !== before) { await save(before); await w.ok('the old name saved back', (await open()) === before); }
    }
    w.skipped('save while the server is unreachable', 'the walk keeps the stand online');
  }, BASIS_P12);
});
