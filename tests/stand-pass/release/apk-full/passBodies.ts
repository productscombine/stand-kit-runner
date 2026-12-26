// pass-1-4-b2-apk (E): the one JSON body reader (#4889). Writes with an EMPTY body and with the literal null, plus an array and broken JSON:
// expect 400 bad_body, never 5xx, nothing written. Staging only. node --experimental-strip-types passBodies.ts <fresh-id>
// owner of the android pair for push-batch / error-report / blacklist-check; the fresh studio (passFresh.ts) for POST /settings and the added command routes (nothing of the pair is touched by them).
import '../kitFetch.ts';
import fs from 'node:fs';
import path from 'node:path';
import { DIR, W, env as E, pairCred, freshCred } from './common.ts';
const fresh = process.argv[2];
const who = { pair: pairCred('ntowner2'), fresh: fresh ? freshCred(fresh) : null };
const hdr = async (c) => { const t = await (await fetch(`${E.STAGING_SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: E.STAGING_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: c.email, password: c.password }) })).json(); return { Authorization: 'Bearer ' + t.access_token, 'X-Studio-Id': c.studioId, 'Content-Type': 'application/json' }; };
const H = { pair: await hdr(who.pair), fresh: who.fresh ? await hdr(who.fresh) : null };
const routes = [['pair', '/sync/push-batch'], ['pair', '/error-report'], ['pair', '/clients/blacklist-check'], ['fresh', '/settings'],
  ...['/stage/transition', '/stage/assign', '/order/accept', '/order/cancel', '/order/handover-close', '/payout/payNow', '/payout/correct', '/order-docs/create', '/order-docs/sign', '/bookings/zz-none/convert', '/drafts/zz-none/convert', '/team/employees', '/notifications/read'].map((r) => ['fresh', r])];
const bodies = [['empty body', undefined], ['null', 'null'], ['array []', '[]'], ['broken json', '{"a":']];
const out = [];
for (const [who_, path] of routes) {
  if (!H[who_]) { out.push({ path, result: 'COULD-NOT-CHECK', why: 'no fresh studio' }); continue; }
  const before = path === '/settings' ? JSON.stringify((await (await fetch(W + '/settings', { headers: H.fresh })).json())?.settings ?? null) : null;
  for (const [label, b] of bodies) {
    const r = await fetch(W + path, { method: 'POST', headers: H[who_], body: b });
    const t = await r.text(); let bad = false; try { bad = JSON.parse(t)?.error === 'bad_body'; } catch { /* not json */ }
    const ok = r.status === 400 && bad;
    out.push({ path, body: label, status: r.status, badBody: bad, result: r.status >= 500 ? 'FAIL (5xx)' : ok ? 'PASS' : 'FAIL', seen: t.slice(0, 160) });
    console.log(ok ? 'PASS' : 'FAIL', path, label, r.status, t.slice(0, 120));
  }
  if (before !== null && path === '/settings') { const after = JSON.stringify((await (await fetch(W + '/settings', { headers: H.fresh })).json())?.settings ?? null); out.push({ path, body: 'settings unchanged after the 4 refusals', result: before === after ? 'PASS' : 'FAIL' }); console.log(before === after ? 'PASS' : 'FAIL', 'settings unchanged'); }
}
fs.writeFileSync(path.join(DIR, 'bodies.json'), JSON.stringify(out, null, 1));
