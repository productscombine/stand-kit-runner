// pass-1-4-web: a FRESH studio (own owner login, nothing answered) for the car-class window cases CLS-WIN-001E..005E.
// node --env-file=<.env.local> tests/stand-pass/release/web-full/mkFresh.ts   -> prints the fresh id (creds beside the pair folder, fresh/<id>)
import fs from 'node:fs';
import crypto from 'node:crypto';
import '../kitFetch.ts';
import { freshDir } from './standEnv.ts';
import { requireWalkStand } from '../../standEnvGuard.ts';
import { recordMade, seedNames } from '../groups.ts';
const E = process.env;
requireWalkStand(E);
const W = E.STAGING_WORKER_URL.replace(/\/$/, '') + '/api/v1';
const names = seedNames(); const id = names.id; // by hand the minute, in a group the run, the group and the width (../groups.ts)
const studioName = names.studio('Свежая ' + id);
const email = names.login(`stand-fresh+${id}`, 'fresh'); const pass = crypto.randomBytes(18).toString('base64url');
const adm = { apikey: E.STAGING_SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + E.STAGING_SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' };
recordMade({ studio: studioName, login: email }); // before the calls: the runner removes by these names whatever fails later
const u = await fetch(`${E.STAGING_SUPABASE_URL}/auth/v1/admin/users`, { method: 'POST', headers: adm, body: JSON.stringify({ email, password: pass, email_confirm: true }) });
if (!u.ok) throw new Error('create user ' + u.status);
const t = await (await fetch(`${E.STAGING_SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: E.STAGING_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pass }) })).json();
const r = await fetch(W + '/studio/init', { method: 'POST', headers: { Authorization: 'Bearer ' + t.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: studioName, ownerEmail: email, referralSource: 'stand-fill' }) });
const j = await r.json(); if (!r.ok) throw new Error('init ' + r.status + JSON.stringify(j).slice(0, 200));
// close the onboarding (like stand-fill settings.mjs does) but leave the car-class window UNANSWERED
const H = { Authorization: 'Bearer ' + t.access_token, 'X-Studio-Id': j.studioId, 'Content-Type': 'application/json' };
const got = await (await fetch(W + '/settings', { headers: H })).json(); const ex = got?.settings ?? {}; const now = new Date().toISOString();
const stamp = Number.isFinite(Date.parse(String(ex.updatedAt ?? ''))) && Date.parse(ex.updatedAt) >= Date.parse(now) ? new Date(Date.parse(ex.updatedAt) + 1).toISOString() : now;
const set = { ...ex, companyName: 'ООО «Свежая ' + id + '»', tax: '7701234567', companyAddress: 'г. Москва, ул. Тестовая, д. 1', phone: '+7 (900) 555-01-23', email, signatoryPost: 'Директор', signatoryName: 'Соколова Ирина Викторовна', legalForm: 'entity', ogrn: '1027700132195', ogrnDate: '2015-01-15', contractBufferDays: 1, teamMode: 'team',
  onboarding: { startedAt: now, steps: { workingHours: { doneAt: now }, bot: { doneAt: now }, clients: { doneAt: now }, workbays: { notNeededAt: now } }, completedAt: now, finalSeenAt: now }, updatedAt: stamp };
delete set.carClassWindowAt; set.carClassPrices = null; set.clientContractsEnabled = false; // a studio that 'worked before the release': carClassPrices absent, contracts window answered
const sr = await fetch(W + '/settings', { method: 'POST', headers: H, body: JSON.stringify({ settings: set }) }); if (!sr.ok) throw new Error('settings ' + sr.status);
const chk = await (await fetch(W + '/settings', { headers: H })).json(); console.log('server carClassPrices', chk?.settings?.carClassPrices, 'windowAt', chk?.settings?.carClassWindowAt);
const dir = freshDir(id); fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(dir + '/ntowner2.json', JSON.stringify({ email, password: pass, userId: t.user?.id, studioId: j.studioId }));
console.log(id, j.studioId);
