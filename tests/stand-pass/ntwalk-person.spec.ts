// PERSON-001E (person-eye-2712): a model walks the app as a person does. It gets a role and a goal, looks at a picture of the
// screen and names the next press; the hand (personHand.ts) makes it and sends the next picture. What the model saw stays with it:
// this walk only says that the machine served the eye to the end. A lost way is a find of the eye, never a red of the build
// (27.12: two whole Android walks stood red for it). With no eye on the other end (every run that does not name this spec) the
// walk proves the hand alone: a press at a place of the picture opens «Клиенты» on this very screen.
import { test } from './kit';
import { orderWalk, pairOwner } from './ordersWalk';
import { handOf, pressFault, relayOf, wayTo } from './personHand';

/** The most presses of one path: a person who needs more has lost the way, and that is a find too. */
const STEPS = 150;

test('person web', async ({ app: p }) => {
  test.setTimeout(4_500_000);
  await orderWalk(p, 'person', pairOwner(), async (w) => {
    const hand = handOf(p);
    const relay = relayOf();
    if (!relay) {
      const tab = p.getByRole('link', { name: 'Клиенты' }).or(p.getByRole('button', { name: 'Клиенты' })).first();
      await tab.waitFor({ state: 'visible', timeout: 30_000 });
      const place = await tab.evaluate((e) => { const r = e.getBoundingClientRect(); return { x: (r.left + r.width / 2) / window.innerWidth, y: r.top + r.height / 2, top: window.screenY, dpr: window.devicePixelRatio }; });
      const { h } = await hand.size();
      // Android counts the screen in its own points and may begin the page under the bar of the system
      const y = hand.target === 'app' ? ((place.y + place.top) * place.dpr) / h : place.y / h;
      await hand.make({ do: 'tap', x: place.x, y });
      await p.waitForTimeout(2500);
      await w.ok('a press at a place of the picture opens «Клиенты»', /\/clients/.test(p.url()), p.url());
      return;
    }
    const way = wayTo(relay);
    let note: string | null = null;
    for (let n = 1; n <= STEPS; n += 1) {
      const { w: wide, h: high } = await hand.size();
      const png = await hand.picture(); const at = await hand.where();
      await way.show(n, png, { target: hand.target, size: [wide, high], path: at.path, note: [note, at.still].filter(Boolean).join('; ') || null, left: STEPS - n });
      const c = await way.next(n);
      if (!c) { await w.ok('the eye is there', false, 'no press came in ten minutes'); return; }
      const fault = pressFault(c);
      console.log(`PERSON step ${n} ${fault ? 'refused' : c.do}`);
      if (!fault && c.do === 'end') { console.log(`PERSON end ${c.reached === true ? 'reached' : 'lost'}`); await w.ok('the walk was ended by the eye', true, `steps ${n - 1}`); return; }
      try { note = fault ?? await hand.make(c); } catch (e) { note = `the press failed: ${String((e as Error)?.message ?? e).slice(0, 200)}`; }
      await p.waitForTimeout(1500);
    }
    console.log('PERSON end by the limit'); await w.ok('the walk was ended by its limit', true, `${STEPS} presses`);
  });
});
