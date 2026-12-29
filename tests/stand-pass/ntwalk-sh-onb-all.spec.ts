// ONB-ALL-001E (part 12, nativelead 2996, 3004): all onboarding steps (OnboardingMap). The list is part of the wizard
// (Решение 19, OnboardingMap): a FINISHED studio (the pair) is led to «/», never shown the list. The list itself («Все шаги»,
// «Готово N из M», «Необязательно, но полезно») needs a studio in setup: not exercised until the fresh onboarding form lands.
import { test } from './kit';
import { RAW_TEXT, go, orderWalk, pairOwner } from './ordersWalk';
import { BASIS_P12, landedOn } from './shellWalk';

test('sh-onb-all web', async ({ app: p }) => {
  test.setTimeout(180_000);
  await orderWalk(p, 'sh-onb-all', pairOwner(), async (w) => {
    await go(p, '/onboarding/all', 3000);
    const at = await landedOn(p, (path) => !path.startsWith('/onboarding'), 30_000);
    await w.ok('finished studio: the list is closed, led out of onboarding', !at.startsWith('/onboarding'), at);
    const t = await w.text();
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('left');
    w.skipped('«Все шаги», «Готово N из M», «Необязательно, но полезно», a step marked «пропущен»', 'the list is open only while the studio is in setup; the pair is finished (fresh onboarding form, nativelead 2997 Q2)');
    await go(p, '/clients', 1500);
  }, BASIS_P12);
});
