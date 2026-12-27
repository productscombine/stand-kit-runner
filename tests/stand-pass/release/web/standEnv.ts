// Where the walks of this folder read accounts and write evidence: over tests/stand-pass/standPass.ts (no laptop path here).
// STAND_PASS_SECRETS = the folder of the web pair (<secrets>/stand-pass/web); STAND_PASS_ENV = an .env.local with the
// STAGING_* keys; STAND_PASS_OUT = the evidence folder.
import path from 'node:path';
import { devices } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { accountsDir, outDir } from '../../standPass.ts';
import { standHosts } from '../../../../scripts/lib/stagingVmDeploy.mjs';

export { accountsDir, outDir };
/**
 * A phone-width browser that still gets the app. With the drain switch on (health `pwaDrain: true`, seen on the stand
 * 21.12) a handheld browser (iPhone UA, or a touch pointer) shows the store page instead, so the walks keep a desktop
 * pointer and, for WebKit, the desktop Safari UA.
 */
export const phoneUA = (engine: string) => (engine === 'webkit' ? { userAgent: devices['Desktop Safari'].userAgent, hasTouch: false } : { hasTouch: false });
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const HOSTS = standHosts(process.env);
export const API = `${HOSTS.api}/api/v1`;
export const ENV_FILE = process.env.STAND_PASS_ENV || path.resolve(HERE, '../../../../.env.local');
/** A fresh studio made by mkFresh.ts: beside the pair folder, <secrets>/stand-pass/fresh/<id>. */
export const freshDir = (id: string): string => path.resolve(accountsDir(), '..', 'fresh', id);
