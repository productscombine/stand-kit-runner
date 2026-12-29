// ONE STAND PER WALK (stand-walk-hosts-one-switch-2212, TZ task-staging-on-pg P4). The walks take the API and the front
// from standHosts(process.env) and the auth address from an env file. With the switch on one stand and the file of the
// other, a walk signs in here and calls the API there, and its red says nothing about the app. So both addresses must be
// those of the stand IZZI_STAGING_TARGET names, or nothing starts. A refusal prints no address and no key: on vm the auth
// host is the API host. Callers: the seven walk configs (requireConfigStand) and the three helpers that write
// (requireWalkStand, before their first request). The lock: scripts/standWalkEnv.test.mjs.
// «own» (kit-own-stand-2712) is the stand of this machine: standHosts takes its three addresses from the env itself and refuses
// any that is not of 127.0.0.1. No list holds them, so a config also asks that the file and the process name ONE own stand.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STAGING_TARGET_VAR, isOwnStand, stagingTarget, standHosts } from '../../scripts/lib/stagingVmDeploy.mjs';

type Env = Record<string, string | undefined>;
export type StandVerdict = { ok: true } | { ok: false; reason: string };

const ADDRESSES = [['STAGING_WORKER_URL', 'api'], ['STAGING_SUPABASE_URL', 'auth']] as const;
const NAMES = ADDRESSES.map(([name]) => name).join(' and ');

/** The origin of an address that is nothing but an origin (one trailing slash allowed), or null: a port, a user part or a path is not one. */
function bareOrigin(value: string): string | null {
  const bare = value.replace(/\/$/, '');
  try {
    const { origin } = new URL(bare);
    return bare.toLowerCase() === origin ? origin : null;
  } catch { return null; }
}

/** Pure: do both addresses of `env` name the stand its switch names? `presentOnly` lets an address that is not set pass. */
export function judgeWalkStand(env: Env, { presentOnly = false } = {}): StandVerdict {
  let hosts: ReturnType<typeof standHosts>;
  try { hosts = standHosts(env); } catch (e) { return { ok: false, reason: `the walk did not start: ${(e as Error).message} (${NAMES} must name the stand of this switch)` }; }
  const why = isOwnStand(env) ? `${STAGING_TARGET_VAR}=${hosts.target}` : stagingTarget(env).why;
  const faults: string[] = [];
  for (const [name, part] of ADDRESSES) {
    const value = env[name];
    if (!value) { if (!presentOnly) faults.push(`${name} is not set`); } else if (bareOrigin(value) !== new URL(hosts[part]).origin) faults.push(`${name} is not the ${part} address of this stand`);
  }
  if (!faults.length) return { ok: true };
  return { ok: false, reason: `the walk did not start: the stand is «${hosts.target}» (${why}), and ${faults.join(', ')}. ${NAMES} must both name the stand of ${STAGING_TARGET_VAR}: change the env file or the switch` };
}

/** Throws with the reason. The helpers that create users and studios call it before any request: a dry run never skips it. */
export function requireWalkStand(env: Env, opts: { presentOnly?: boolean } = {}): void {
  const v = judgeWalkStand(env, opts);
  if (!v.ok) throw new Error(v.reason);
}

/**
 * The env the release walks really use: the STAGING_* lines of the file they read (STAND_PASS_ENV, or .env.local of the
 * root), with the switch of the process, which is the only one standHosts(process.env) sees. No file: the process env.
 */
export function walkFileEnv(env: Env = process.env): Env {
  const file = env.STAND_PASS_ENV || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env.local');
  if (!fs.existsSync(file)) return env;
  const rows = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => /^STAGING_[A-Z_]+=/.test(l));
  return {
    ...Object.fromEntries(rows.map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')])),
    [STAGING_TARGET_VAR]: env[STAGING_TARGET_VAR],
  };
}

/**
 * On «own» the walks take the API and the front from the process and the sign-in from `judged` (the env file): both must name one
 * stand, and so must PLAYWRIGHT_BASE_URL, which a browser opens before the front of the switch.
 */
function requireOneOwnStand(env: Env, judged: Env): void {
  requireWalkStand(env);
  const [mine, theirs] = [standHosts(env), standHosts(judged)];
  const faults = (['api', 'auth', 'front'] as const).filter((part) => mine[part] !== theirs[part]).map((part) => `the ${part} address of the process is not the one of the env file`);
  if (env.PLAYWRIGHT_BASE_URL && bareOrigin(env.PLAYWRIGHT_BASE_URL) !== mine.front) faults.push('PLAYWRIGHT_BASE_URL is not the front address of this stand');
  if (faults.length) throw new Error(`the walk did not start: the stand is «${mine.target}», and ${faults.join(', ')}. ${NAMES} and STAGING_FRONT_URL come from one walk.env (${STAGING_TARGET_VAR}=${mine.target})`);
}

/**
 * The one call of a walk config, at load. `file`: its walks sign in with the addresses of the env file, so both are
 * judged. `process`: neither the config nor its walks read an env file, so only the addresses the process carries are.
 * A dry run (P58_DRY_URL) is skipped: its placeholder addresses are no stand.
 */
export function requireConfigStand(source: 'file' | 'process', env: Env = process.env): void {
  if (env.P58_DRY_URL) return;
  const judged = source === 'file' ? walkFileEnv(env) : env;
  requireWalkStand(judged, { presentOnly: source === 'process' });
  if (isOwnStand(env)) requireOneOwnStand(env, judged);
}
