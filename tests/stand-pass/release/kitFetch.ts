// THE REQUESTS OF THE KIT ITSELF (kit-one-width-one-signin-2612). Twenty machines walk one stand, and its sign-in service answers «busy»
// for some seconds. So every request the kit sends from node, of a walk or of a seed, goes by one law, set here once and not at each call:
//   - an account signs in ONCE per unit: the answer is kept in the unit's own accounts folder (IZZI_SECRETS_DIR of group.ts) and handed to
//     each next step, for KEPT_MS. A walk started by hand has no such folder and signs in as before;
//   - «busy» is asked again with a growing pause: the server's 503 auth_unavailable (it refused before it did anything), and any 429 or 5xx
//     of the sign-in itself, which changes nothing. Any other answer goes to the walk as it came.
// The requests of the app's own pages are the app's: they are not touched. Loaded by the playwright configs and by the seeds.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import './eye.ts'; // the recorder of every step takes the same road into the walks; it is off with no KIT_EYE

type Fetch = typeof fetch;
export const PAUSES_S = [3, 6, 12, 24, 40];
/** A session of the stand lives an hour; a step may last long, so a kept one is given while it has more than half of it left. */
export const KEPT_MS = 25 * 60_000;

const isSignIn = (url: string): boolean => /\/auth\/v1\/token\?grant_type=password$/.test(url);
async function busy(url: string, r: Response): Promise<number | null> {
  if (isSignIn(url)) return r.status === 429 || r.status >= 500 ? 0 : null;
  if (r.status !== 503) return null;
  const said: any = await r.clone().json().catch(() => null);
  return said?.error === 'auth_unavailable' ? Number(said.retryAfterSec) || 0 : null;
}

/** The file of one account in the unit's folder: the name says nothing of the login or the word of it. '' = nowhere to keep. */
function keptFile(url: string, init: RequestInit | undefined, dir: string | undefined): string {
  if (!dir || !isSignIn(url) || typeof init?.body !== 'string') return '';
  return path.join(dir, `session-${crypto.createHash('sha256').update(`${url}|${init.body}`).digest('hex').slice(0, 24)}.json`);
}

export function makeKitFetch(real: Fetch, { dir = () => process.env.IZZI_SECRETS_DIR, now = Date.now, sleep = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); }) }: { dir?: () => string | undefined; now?: () => number; sleep?: (ms: number) => Promise<void> } = {}): Fetch {
  return async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    const file = keptFile(url, init, dir());
    if (file) try { const kept = JSON.parse(fs.readFileSync(file, 'utf8')); if (now() - kept.at < KEPT_MS) return new Response(kept.text, { status: 200, headers: { 'Content-Type': 'application/json' } }); } catch { /* none is kept yet */ }
    for (let i = 0; ; i += 1) {
      const r = await real(input, init);
      const named = i < PAUSES_S.length ? await busy(url, r) : null;
      if (named === null) {
        if (file && r.ok) { const text = await r.clone().text(); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ at: now(), text })); }
        return r;
      }
      await sleep(Math.max(named, PAUSES_S[i]) * 1000);
    }
  };
}

const MARK = Symbol.for('izzi.kitFetch');
const world = globalThis as unknown as Record<symbol, boolean>;
if (!world[MARK]) { world[MARK] = true; globalThis.fetch = makeKitFetch(globalThis.fetch); }
