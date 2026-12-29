// release: the ONE accounts resolver of the release kit (kit-merge-1-4-2112), for every folder of it (apk, web, web-full,
// and apk-full once #5050 lands). An account is asked for BY NAME only; its value lives in the secrets folder and
// never in this tree. Over ../standPass (STAND_PASS_SECRETS = the pair folder):
//   account(name)              <secrets>/<name>.json               (the pair: ntowner2, seat2-cred; P14_ACCOUNT picks another)
//   freshAccount(id, name)     <secrets>/../fresh/<id>/<name>.json (a fresh studio: web-full/mkFresh.ts)
//   studioAccount(dir, name)   <dir>/<name>.json                   (a seeded studio: apk/narrow/seed.ts, web/seed.ts)
// Each password goes through withStandPassword: on the new stand it is the one of the logins ledger.
import fs from 'node:fs';
import path from 'node:path';
import { accountsDir, standAccount, withStandPassword, type StandAccount } from '../standPass.ts';

export type { StandAccount };
export const PAIR_OWNER = 'ntowner2';
export const PAIR_SEAT2 = 'seat2-cred';

/** A pair account by name; with no name, P14_ACCOUNT or the pair owner. */
export const account = (name: string = process.env.P14_ACCOUNT || PAIR_OWNER): StandAccount => standAccount(name);

/** The folder of one fresh studio: <secrets>/../fresh/<id>/ (a seed step writes it, a walk reads it). */
export const freshDir = (id: string): string => path.join(accountsDir(), '..', 'fresh', id);

/** An account file in a folder; a missing file names the path, never a value. */
export function studioAccount(dir: string, name: string = PAIR_OWNER): StandAccount {
  const file = path.join(dir, `${name}.json`);
  if (!fs.existsSync(file)) throw new Error(`release kit: no account file ${file} (run the seed step that writes it)`);
  return withStandPassword(JSON.parse(fs.readFileSync(file, 'utf8')));
}

/** An account of a fresh studio by its id. */
export const freshAccount = (id: string, name: string = PAIR_OWNER): StandAccount => studioAccount(freshDir(id), name);
