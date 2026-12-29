// RETIRED (kit-merge-1-4-p3-2212): the narrow crawl of this folder folded into the width loop of the kit (../../widths.ts,
// ../../RUN.md «The width loop»); its specs are gone. This file stays only while scripts/lib/standSites.mjs names it.
// Where the walks of this folder read accounts and write evidence: over tests/stand-pass/standPass.ts (no laptop path here).
// STAND_PASS_SECRETS = the folder of the web pair (<secrets>/stand-pass/web); STAND_PASS_ENV = an .env.local with the
// STAGING_* keys; STAND_PASS_OUT = the evidence folder.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { accountsDir, outDir } from '../../../standPass.ts';
import { standHosts } from '../../../../../scripts/lib/stagingVmDeploy.mjs';

export { accountsDir, outDir };
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const HOSTS = standHosts(process.env);
export const API = `${HOSTS.api}/api/v1`;
export const ENV_FILE = process.env.STAND_PASS_ENV || path.resolve(HERE, '../../../../../.env.local');
/** A fresh studio made by mkFresh.ts: beside the pair folder, <secrets>/stand-pass/fresh/<id>. */
export const freshDir = (id: string): string => path.resolve(accountsDir(), '..', 'fresh', id);
