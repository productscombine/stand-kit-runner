// ONB-ENT-001E (part 12, nativelead 2996, 2997, 3004): the onboarding entry of a FINISHED studio (the pair) leads out of
// onboarding (Решение 19, OnboardingEntry: no open step and the final seen = <Navigate to="/">), never into a step. The final
// «Студия готова!» shows once (finalSeenAt), and the fresh-studio half needs a studio still in setup: both not exercised
// until the fresh form that leaves onboarding open lands (nativelead 2997 Q2, a follow-up slice).
import { test } from './kit';
import { RAW_TEXT, go, orderWalk, pairOwner } from './ordersWalk';
import { BASIS_P12, landedOn } from './shellWalk';

test('sh-onb-ent web', async ({ app: p }) => {
  test.setTimeout(180_000);
  await orderWalk(p, 'sh-onb-ent', pairOwner(), async (w) => {
    await go(p, '/onboarding', 3000);
    const at = await landedOn(p, (path) => !path.startsWith('/onboarding'), 30_000);
    await w.ok('finished studio: led out of onboarding, never into a step', !at.startsWith('/onboarding'), at);
    const t = await w.text();
    await w.ok('no raw text', !RAW_TEXT.test(t), t.match(RAW_TEXT)?.[0]);
    await w.shot('left');
    w.skipped('finished studio: the final «Студия готова!» with «Что дальше»', 'shown once per studio (finalSeenAt); the pair has seen it, a studio at its last step comes with the fresh onboarding form (nativelead 2997 Q2)');
    w.skipped('fresh studio: the first open step opens at once', 'the pair studio is finished; a studio in setup comes with the fresh onboarding form (nativelead 2997 Q2)');
    await go(p, '/clients', 1500);
  }, BASIS_P12);
});
