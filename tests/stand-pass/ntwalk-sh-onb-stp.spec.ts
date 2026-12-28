// ONB-STP-001E (part 12, nativelead 2996): the step route. OnboardingStepScreen redirects: an unknown id, and any id in a
// finished studio, go to /onboarding (OnboardingStepScreen.tsx: «!stop» and «!isOnboardingRouteRelevant»). The walk checks
// the landing is a screen with exits, not a blank frame or a loop; the frame of an open step needs a studio in setup.
import { test } from './kit';
import { go, orderWalk, pairOwner } from './ordersWalk';
import { BASIS_P12, here, landedOn } from './shellWalk';

test('sh-onb-stp web', async ({ app: p }) => {
  test.setTimeout(180_000);
  await orderWalk(p, 'sh-onb-stp', pairOwner(), async (w) => {
    for (const [what, id] of [['unknown id', 'zzz-t12'], ['a real id in a finished studio', 'company']]) {
      await go(p, `/onboarding/step/${id}`, 1000);
      const at = await landedOn(p, (x) => !x.startsWith('/onboarding/step/'));
      await w.ok(`${what}: leaves the step route`, !at.startsWith('/onboarding/step/'), at);
      await p.waitForTimeout(2500);
      await w.ok(`${what}: the landing holds (no loop)`, here(p) === at, `${at} -> ${here(p)}`);
      const t = await w.text();
      await w.ok(`${what}: not a blank screen`, t.trim().length > 40, t.slice(0, 120));
    }
    await w.shot('step');
    w.skipped('the step frame with «Выйти» and «Не получается?»', 'the pair studio is finished, so no step is open; it needs the fresh onboarding form (nativelead 2997 Q2)');
    await go(p, '/clients', 1500);
  }, BASIS_P12);
});
