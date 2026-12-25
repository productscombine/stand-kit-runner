// pass-1-4-b7-full-apk: what the ported build 2 specs share. Accounts through ../accounts.ts (STAND_PASS_SECRETS = the
// «android» pair folder; the one resolver of the release kit), evidence through ../standPass (STAND_PASS_OUT), hosts through standHosts, keys from STAND_PASS_ENV (or .env.local of the tree).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { outDir, adbPath } from '../../standPass.ts';
import { account, freshAccount, freshDir } from '../accounts.ts';
import { standHosts } from '../../../../scripts/lib/stagingVmDeploy.mjs';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const HOSTS = standHosts(process.env);
export const W = `${HOSTS.api}/api/v1`;
export const DIR = outDir();
export const ADB = adbPath();
export const SER = process.env.ANDROID_SERIAL || 'emulator-5584';
/** the stand APK this run installed (its sha256 is checked before the install) */
export const APK = process.env.PASS_APK || '';

export const env: Record<string, string> = Object.fromEntries(
  fs.readFileSync(process.env.STAND_PASS_ENV || path.resolve(HERE, '../../../../.env.local'), 'utf8').split(/\r?\n/)
    .filter((l) => /^STAGING_[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]),
);

export const pairCred = (name: string): any => account(name);
/** a fresh studio of this run: <secrets>/stand-pass/fresh/<id>/ (../accounts.ts) */
export { freshDir };
export const freshCred = (id: string, name = 'ntowner2'): any => freshAccount(id, name);
