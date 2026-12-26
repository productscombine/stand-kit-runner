// pass-1-3-4597-web, CLS-WIN-005E precondition: a second seat (role as the server gives a new staff seat) in a FRESH studio whose
// owner has not answered the car-class window. Owner adds a staff seat and its invite; a new throwaway login registers and accepts.
// node --experimental-strip-types passSeat.ts <fresh id>   -> <fresh dir>/seat2-cred.json
import '../kitFetch.ts';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { env as E, freshCred, freshDir } from './common.ts';
import { recordMade, seedNames } from '../groups.ts';
import { standHosts } from '../../../../scripts/lib/stagingVmDeploy.mjs';
const W = standHosts(process.env).api + '/api/v1';
const dir = freshDir(process.argv[2]);
const OW = freshCred(process.argv[2]);
const tokOf = async (email, password) => (await (await fetch(`${E.STAGING_SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: E.STAGING_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })).json());
const to = (await tokOf(OW.email, OW.password)).access_token;
const H = { Authorization: 'Bearer ' + to, 'X-Studio-Id': OW.studioId, 'Content-Type': 'application/json' };
const post = async (r: string, b: unknown, h: Record<string, string> = H) => { const x = await fetch(W + r, { method: 'POST', headers: h, body: JSON.stringify(b) }); const t = await x.text(); console.log(r.replace(/[0-9a-f-]{36}/, '<id>'), x.status, t.slice(0, 120).replace(/("token":)"[^"]+"/, '$1"<t>"')); try { return JSON.parse(t); } catch { return {}; } };
const emp = await post('/team/employees', { type: 'staff', firstName: 'Сим', lastName: 'Второй', opId: crypto.randomUUID() });
const inv = await post(`/team/employees/${emp.employee.id}/invite`, {});
const sfx = Date.now() + '-' + Math.random().toString(36).slice(2, 8);
const email = seedNames().login(`stand+${sfx}`, 'seat2'); const password = ['Pw', sfx, crypto.randomUUID().slice(0, 8)].join('-');
recordMade({ login: email });
await post('/team/invites/register', { token: inv.token, email, password }, { 'Content-Type': 'application/json' });
const s = await tokOf(email, password);
await post('/team/invites/accept', { token: inv.token }, { Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' });
fs.writeFileSync(`${dir}/seat2-cred.json`, JSON.stringify({ email, password, userId: s.user?.id, studioId: OW.studioId, employeeId: emp.employee.id }));
const me = await (await fetch(W + '/studio/me', { headers: { Authorization: 'Bearer ' + s.access_token } })).json();
console.log('seat2 studios', (me.studios ?? []).map((x) => x.studioName + ':' + x.role + ':' + (x.roleName ?? '')).join(', '));
