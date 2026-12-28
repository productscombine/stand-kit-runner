// BKG-DETAIL-001E (part 9, nativelead 2974): the visit opens from the client card. The seed of the shard plans a visit for
// tomorrow (sharedVisit; in WALK_ORDER «bkg-new» plans it): the card shows it as a row «Визит d MMMM, HH:mm» (clientAnchors CARD_PLANNED_VISIT, stand-walks-client-card-1912),
// soonest first, so its status is «Запланирован». No such row = NEED, not a click timeout: the stand lacks the visit.
import { test } from './kit';
import { sharedClient, sharedVisit } from './standPass';
import { orderWalk, pairOwner, RAW_TEXT } from './ordersWalk';
import { BASIS_P9, openClientCard } from './clientsWalk';
import { CARD_PLANNED_VISIT } from './clientAnchors';

test('bkg-detail web', async ({ app: p }) => {
  test.setTimeout(300_000);
  const client = sharedClient('bkg-detail');
  const visit = sharedVisit('bkg-detail');
  await orderWalk(p, 'bkg-detail', pairOwner(), async (w) => {
    await w.need('p77 a left the name of its client', !!client, 'p77-state.json has no «client»: rerun «p77 a»');
    await openClientCard(w, client!);
    const row = p.getByRole('button', { name: CARD_PLANNED_VISIT }).first();
    const planned = await row.waitFor({ timeout: 10_000 }).then(() => true, () => false);
    await w.need('the client has a planned visit: a row «Визит d MMMM, HH:mm» on the card', planned, `no planned visit row on the card; the seed planned ${visit ?? 'none'}: ${(await w.text()).slice(0, 200)}`);
    w.note('the visit row opened', (await row.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 80));
    await row.click({ timeout: 20_000 }); await p.waitForTimeout(3500);
    const m = new URL(p.url()).pathname.match(/^\/bookings\/([^/]+)$/);
    await w.ok('the visit opened at /bookings/<id>', !!m && m[1] !== 'new', p.url());
    if (visit) await w.ok('it is the visit the seed planned', m?.[1] === visit, `${m?.[1]}, planned ${visit}`);
    const check = async (when: string) => {
      const t = await w.text();
      await w.ok(`${when}: not «Визит не найден»`, !t.includes('Визит не найден'));
      await w.ok(`${when}: heading «Визит»`, await p.getByRole('heading', { name: 'Визит', exact: true }).first().isVisible().catch(() => false));
      await w.ok(`${when}: the client link names «${client}»`, await p.getByRole('button', { name: new RegExp(client!) }).first().isVisible().catch(() => false));
      await w.ok(`${when}: «Статус» shows «Запланирован»`, t.includes('Статус') && t.includes('Запланирован'), t.slice(0, 300));
      await w.ok(`${when}: block «Детали» with «Дата и время»`, t.includes('Детали') && t.includes('Дата и время'));
      await w.ok(`${when}: no raw text`, !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    };
    await check('open');
    await w.shot('visit');
    const at = p.url();
    await p.reload(); await p.waitForTimeout(8000);
    await w.ok('after reload the same visit', p.url() === at, p.url());
    await check('reload');
  }, BASIS_P9);
});
