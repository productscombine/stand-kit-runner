// pass-1-4-b8-full-apk: this run's own «pair» (owner + seat 2), a FRESH studio built by the stand-fill pair step, so the
// kit never signs in the platform pairs another run may be walking. Staging only.
//   node --experimental-strip-types --env-file=<.env.local> mkPair.ts   -> <secrets>/stand-pass/<key>/{ntowner2,seat2-cred}.json
import { loadConfig, makeApi } from '../../../../scripts/stand-fill/api.mjs';
import { ensurePair, pairDir } from '../../../../scripts/stand-fill/pairs.mjs';
import { fillSettings } from '../../../../scripts/stand-fill/settings.mjs';
import { fillCatalogAndClients } from '../../../../scripts/stand-fill/catalog.mjs';
import { FILES } from '../../../../scripts/stand-fill/accounts.mjs';
import { recordMade, seedNames } from '../groups.ts';

const api = makeApi(loadConfig(process.env)); // refuses any host that is not staging
const names = seedNames(); const id = names.id; // by hand the minute, in a group the run, the group and the width (../groups.ts)
const pair = {
  key: 'apk-full-' + id, studio: names.studio('Стенд прохода ' + id), owner: names.login(`stand-apkfull+${id}.owner`, 'owner'), seat2: names.login(`stand-apkfull+${id}.seat2`, 'seat2'),
  ownerPerson: { firstName: 'Марина', lastName: 'Ершова', phone: '+7 (900) 555-01-31' },
  seat2Person: { slug: 'seat2', firstName: 'Глеб', lastName: 'Тимофеев', roleName: 'Мастер', phone: '+7 (900) 555-01-32' },
};
recordMade({ studio: pair.studio, login: pair.owner }); recordMade({ login: pair.seat2 }); // before the calls
const r = await ensurePair(api, pair, { fillSettings, fillCatalogAndClients, files: FILES });
console.log(r.studioId, r.did.join(','));
console.log(pairDir(pair));
