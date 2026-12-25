// SET-DOC-001E (part 11, nativelead 356): the owner edits the document templates. Sections «Заказ-наряд», «Допсоглашение»,
// «Акт сдачи-приёмки», «Акт отказа» («Счёт» stands only with companies on, off in this build: departure from the case);
// an empty «Порядок оплаты» is refused; `T11-2 Условие` in the extra terms of the handover act is saved («Шаблоны
// сохранены») and only there. The studio-wide texts are put back in a finally block, a red run included.
import { test } from './kit';
import { orderWalk, pairOwner, go, RAW_TEXT, type Walk } from './ordersWalk';
import { headingShown, labelShown, toastSeen } from './settingsWalk';
import { BASIS_P11, tag11, settingWhen } from './tailWalk';

const NAME = tag11(2, 'Условие');
const KINDS = ['contract', 'addendum', 'handover', 'refusal'] as const;
const EMPTY = 'Порядок оплаты не может быть пустым. Напишите свой или верните текст IZZI.';
const SAVE = 'Сохранить и закрыть';
const terms = (s: Record<string, any>): Record<string, string> => (s.documentTemplates?.extraTerms ?? {}) as Record<string, string>;

async function fillAndSave(w: Walk, payment: string, t: Record<string, string>): Promise<boolean> {
  const p = w.p;
  await go(p, '/settings/document-templates', 3000, 'Шаблоны документов');
  await p.locator('#payment-line').fill(payment);
  for (const k of KINDS) await p.locator(`#terms-${k}`).fill(t[k]);
  await p.getByRole('button', { name: SAVE }).click();
  return toastSeen(p, 'Шаблоны сохранены');
}

test('set-doc web', async ({ app: p }) => {
  test.setTimeout(300_000);
  await orderWalk(p, 'set-doc', pairOwner(), async (w) => {
    await go(p, '/settings/document-templates', 3000, 'Шаблоны документов');
    await w.need('the owner sees the templates', await headingShown(p, 'Шаблоны документов'), (await w.text()).slice(0, 200));
    for (const s of ['Заказ-наряд', 'Допсоглашение', 'Акт сдачи-приёмки', 'Акт отказа']) await w.ok(`section «${s}»`, await headingShown(p, s));
    w.note('section «Счёт»', await headingShown(p, 'Счёт') ? 'shown' : 'not shown (companies off in this build)');
    await w.ok('«Порядок оплаты» and the extra terms placeholder', await labelShown(p, 'Порядок оплаты')
      && await p.getByPlaceholder('Пусто: в документе только текст IZZI').first().isVisible().catch(() => false));
    const payment = await p.locator('#payment-line').inputValue();
    const was = {} as Record<string, string>;
    for (const k of KINDS) was[k] = await p.locator(`#terms-${k}`).inputValue();
    if (Object.values(was).some((v) => v.includes('T11-2'))) w.note('leftover of an earlier run', 'a T11-2 term was in the form: the restore below writes it empty');
    const clean = Object.fromEntries(KINDS.map((k) => [k, was[k].includes('T11-2') ? '' : was[k]])) as Record<string, string>;
    try {
      await p.locator('#payment-line').fill('');
      await p.getByRole('button', { name: SAVE }).click(); await p.waitForTimeout(800);
      await w.ok('an empty «Порядок оплаты» is refused', await toastSeen(p, EMPTY) && new URL(p.url()).pathname === '/settings/document-templates');
      await w.ok('the refusal line stands under the field', await labelShown(p, EMPTY));
      await w.ok('the handover term saves', await fillAndSave(w, payment, { ...clean, handover: NAME }));
      const t = await settingWhen(p, terms, (x) => x.handover === NAME);
      await w.ok('the term is stored on the handover act only', t.handover === NAME && KINDS.filter((k) => k !== 'handover').every((k) => (t[k] ?? '') === clean[k]), JSON.stringify(t).slice(0, 300));
      await go(p, '/settings/document-templates', 3000, 'Шаблоны документов');
      await w.ok('the form shows it again', (await p.locator('#terms-handover').inputValue()) === NAME);
      const text = await w.text();
      await w.ok('no raw text', !RAW_TEXT.test(text), text.match(RAW_TEXT)?.[0]);
      await w.shot('saved');
    } finally {
      const back = await fillAndSave(w, payment, clean).catch(() => false);
      const t = await settingWhen(p, terms, (x) => (x.handover ?? '') === clean.handover).catch(() => ({} as Record<string, string>));
      await w.ok('the studio texts are put back', back && KINDS.every((k) => (t[k] ?? '') === clean[k]), JSON.stringify(t).slice(0, 300));
    }
  }, BASIS_P11);
});
