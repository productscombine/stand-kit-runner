// SHL-WILD-002E (part 12, nativelead 2996): an unknown path signed out: the outer wildcard goes to «/», the guard
// (auth/ProtectedRoute.tsx) to /login, and the path then holds (no loop). Also the web side of AUTH-SEL-001E: /seller is
// not a route of the web bundle and ends the same way.
import { appGoto, isNative, test } from './kit';
import { here, landedOn, outWalk } from './shellWalk';

test('sh-shl-wild-out web', async ({ app: p }) => {
  test.setTimeout(120_000);
  await outWalk(p, 'sh-shl-wild-out', async (w) => {
    for (const [what, path] of [['unknown path', `/zzz-t12-unknown-${Date.now()}`], ['/seller on the web', '/seller']]) {
      // the app bundle carries /seller (sh-auth-sel walks it there): the redirect of /seller is the web bundle's only
      if (isNative(p) && path === '/seller') { w.skipped(`${what}: on android`, 'the app bundle has the /seller route; the web part is walked on the web target'); continue; }
      await appGoto(p, path);
      const at = await landedOn(p, (x) => x.startsWith('/login'));
      await w.ok(`${what}: lands on /login`, at.startsWith('/login'), at);
      await p.waitForTimeout(3000);
      await w.ok(`${what}: stays (no loop)`, here(p) === at, `${at} -> ${here(p)}`);
    }
    await w.shot('login');
  });
});
