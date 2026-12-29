// The catalog and settings the write walks need in a freshly made pair (STAND_PASS_SECRETS = the pair folder, mkFresh.ts
// and seatFresh.ts made it): category «Мойка» with «Мойка» and «Мойка двигателя», contracts on, the car-class window answered.
// node --env-file=<.env.local> tests/stand-pass/release/web-full/seedPair.ts [<fresh id>]   -> prints SVC (= P14_SVC of passWrite.ts)
// With a fresh id the pair folder is made here: the two account files of that studio are copied into it first.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import '../kitFetch.ts';
import { API } from './standEnv.ts';
import { account, freshDir, PAIR_OWNER, PAIR_SEAT2 } from '../accounts.ts';
import { accountsDir } from '../../standPass.ts';
import { requireWalkStand } from '../../standEnvGuard.ts';

const E = process.env;
requireWalkStand(E);
if (process.argv[2]) {
  fs.mkdirSync(accountsDir(), { recursive: true });
  for (const name of [PAIR_OWNER, PAIR_SEAT2]) fs.copyFileSync(path.join(freshDir(process.argv[2]), `${name}.json`), path.join(accountsDir(), `${name}.json`));
}
const C = account(PAIR_OWNER);
const t = await (await fetch(`${E.STAGING_SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: E.STAGING_SUPABASE_ANON_KEY!, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: C.email, password: C.password }) })).json();
const H = { Authorization: 'Bearer ' + t.access_token, 'X-Studio-Id': C.studioId, 'Content-Type': 'application/json' };
const get = async (r: string) => (await fetch(API + r, { headers: H })).json();
const post = async (r: string, b: unknown) => { const x = await fetch(API + r, { method: 'POST', headers: H, body: JSON.stringify(b) }); return { status: x.status, body: await x.text() }; };

const p = JSON.parse((await post('/sync/pull', { userId: t.user.id, since: {} })).body);
const now = new Date().toISOString(); const studioId = C.studioId;
const defs = p.stageDefinitions.map((r: any) => r.data).sort((a: any, b: any) => a.position - b.position);
const chain = (name: string) => defs.filter((s: any) => !s.disabled).map((s: any) => (s.type === 'work' ? { kind: 'work', stageDefId: s.id, workName: name } : { kind: 'common', stageDefId: s.id }));
const cat = { id: randomUUID(), studioId, name: 'Мойка', position: 1, stageChain: chain('Мойка'), createdAt: now, updatedAt: now };
const svc = (name: string, price: number) => ({ id: randomUUID(), studioId, name, categoryId: cat.id, defaultPrice: price, defaultDuration: 60, noWarranty: true, stageChain: cat.stageChain.map((x: any) => ({ ...x })), createdAt: now, updatedAt: now });
const a = svc('Мойка', 1000), b = svc('Мойка двигателя', 2000);
const r = await post('/sync/push-batch', { items: [{ entityType: 'category', entity: cat }, { entityType: 'service', entity: a }, { entityType: 'service', entity: b }] });
console.log('push', r.status, r.body.slice(0, 300));
const s = (await get('/settings')).settings;
const set = { ...s, clientContractsEnabled: true, carClassWindowAt: now, updatedAt: new Date(Math.max(Date.now(), Date.parse(s.updatedAt) + 1)).toISOString() };
const saved = (await post('/settings', { settings: set })).status;
console.log('settings', saved);
if (process.argv[2] && (r.status !== 200 || saved !== 200)) throw new Error(`the pair has no catalog or settings: push ${r.status}, settings ${saved}`);
console.log('SVC', b.id);
