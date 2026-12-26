// release: THE GROUPS of the release kit (cloud-release-walk-groups-2512), one closed list as data. A group is what ONE
// machine runs by itself at ONE width: `seed` makes its own accounts, `steps` run one after another over one evidence
// folder (they hand state on), and nothing is shared with another group: no account, no studio, no file. group.ts runs it.
//   - a step whose walk signs the pair out (SIGNS_OUT) is alone in its group or its last step;
//   - a step that reads a state file stands after the step that writes it, in the same group (stateOf);
//   - every spec of the kit and every value of its switches is a step here, or stands in NOT_IN_CLOUD with the reason.
// The lock of all three: scripts/releaseWalkGroups.test.mjs. The items of apk-full/passRun.ts and the steps of apk-full come
// from ONE table below (passItem): passRun.ts reads it too.
// No playwright, no stand and no secret here: the seeds, the runners and the test read this file under plain node.
import crypto from 'node:crypto';
import fs from 'node:fs';

/** The env of a step. A value `$name` is what the seed made (group.ts fills it in; a log and result.json keep the name). */
export type Step = { shard: string; env: Record<string, string>; keep?: true };
export type SeedStep = { make: SeedName; as?: string };
export type Group = { id: string; lane: 'web' | 'app'; seed: SeedStep[]; steps: Step[]; why: string };

// ---------------------------------------------------------------- the seeds
/** The seed steps that exist. `studios` = how many sign-ups of a studio it makes; `gives` = the token it fills. */
export const SEEDS = {
  mkFresh: { file: 'web-full/mkFresh.ts', studios: 1, gives: 'fresh' },
  seatFresh: { file: 'web-full/seatFresh.ts', studios: 0, gives: '' },
  seedPair: { file: 'web-full/seedPair.ts', studios: 0, gives: 'svc' },
  webSeed: { file: 'web/seed.ts', studios: 3, gives: 'studio' },
  mkPair: { file: 'apk-full/mkPair.ts', studios: 1, gives: 'pair' },
  passFresh: { file: 'apk-full/passFresh.ts', studios: 1, gives: 'fresh' },
  passSeat: { file: 'apk-full/passSeat.ts', studios: 0, gives: '' },
  narrowSeed: { file: 'apk/narrow/seed.ts', studios: 3, gives: 'studio' },
} as const;
export type SeedName = keyof typeof SEEDS;
/** The studios one seeded folder holds; `$account:<name>` is the account file of one, for a walk that takes a file (P14_ACCOUNT). */
export const SEEDED_STUDIOS = ['fresh', 'empty', 'stress'] as const;
/** The pause between two seed steps of one machine that each make a studio (passRun.ts seed keeps the same one). */
export const SIGN_UP_PAUSE_MS = 62_000;

/** The web pair: a fresh studio, its second seat, both copied into the pair folder, the catalog and the two settings. */
const WEB_PAIR: SeedStep[] = [{ make: 'mkFresh', as: 'pair' }, { make: 'seatFresh', as: 'pair' }, { make: 'seedPair', as: 'pair' }];
const APP_PAIR: SeedStep[] = [{ make: 'mkPair' }];
const webFresh = (...as: string[]): SeedStep[] => as.map((a) => ({ make: 'mkFresh', as: a }));
const appFresh = (...as: string[]): SeedStep[] => as.map((a) => ({ make: 'passFresh', as: a }));

const digits = (d: Date) => d.toISOString().replace(/\D/g, '').slice(0, 12);
const tidy = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
/** At most `max` characters; a longer text keeps its head and the hash of the whole, so two texts never meet. */
const fit = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 9)}-${crypto.createHash('sha256').update(s).digest('hex').slice(0, 8)}`);
export type SeedNames = { id: string; grouped: boolean; login: (byHand: string, role: string) => string; studio: (name: string) => string };

/**
 * The names a seed step gives what it makes. By hand (no KIT_RUN and no KIT_GROUP) they are the ones of before: the minute
 * and four random digits. In a group they hold the run (KIT_RUN, or the minute), the group and the width, so two machines
 * that start in one minute never share a login. KIT_STUDIO_PREFIX, when set, starts the name of EVERY studio (the last step
 * of the runner removes studios by it) and the login too. A login keeps its part before the @ within 64 characters.
 */
export function seedNames(env: NodeJS.ProcessEnv = process.env, now = new Date(), rnd = (n: number) => crypto.randomBytes(n).toString('hex')): SeedNames {
  const prefix = env.KIT_STUDIO_PREFIX ?? '';
  const studio = (name: string) => (prefix ? `${prefix} ${name}` : name);
  if (!env.KIT_RUN && !env.KIT_GROUP) {
    return { id: `${digits(now)}-${rnd(2)}`, grouped: false, login: (byHand) => `${byHand}@izzi-test.local`, studio };
  }
  const run = tidy(env.KIT_RUN || digits(now)); const pre = tidy(prefix);
  const tail = [tidy(env.KIT_GROUP ?? 'hand'), tidy(env.KIT_WIDTH ?? 'own'), rnd(3)].join('-');
  const head = !pre ? `stand-${run}` : pre.includes(run) ? pre : `${pre}-${run}`;
  return {
    id: `${run}-${tail}`, grouped: true, studio,
    login: (_byHand, role) => `${fit(head, 64 - tail.length - role.length - 2)}-${tail}.${role}@izzi-test.local`,
  };
}

/**
 * Write down what is about to be made, into KIT_MADE (group.ts: <temp>/made.json, { studios, logins }), BEFORE the call that
 * makes it: whatever throws later, the last step of the runner knows every name. Without KIT_MADE (by hand) nothing is written.
 */
export function recordMade(what: { studio?: string; login?: string }, env: NodeJS.ProcessEnv = process.env): void {
  const file = env.KIT_MADE;
  if (!file) return;
  const made = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { studios: [], logins: [] };
  if (what.studio && !made.studios.includes(what.studio)) made.studios.push(what.studio);
  if (what.login && !made.logins.includes(what.login)) made.logins.push(what.login);
  fs.writeFileSync(file, JSON.stringify(made, null, 1));
}

// ---------------------------------------------------------------- the items of apk-full/passRun.ts
/** The fresh studios passRun.ts seed makes, in order; the one named by SEAT_ALIAS gets a second seat. */
export const FRESH_ALIASES = ['titles', '001', '002', '003b', '003t', '003u', '5', 'phoneC', 'phoneE', 'draft', 'bodies'] as const;
export const SEAT_ALIAS = '5';
export type PassItem = { keep: boolean; item: string; kind: string; spec: string; env: Record<string, string>; fresh?: string };
/** kind of an item -> its file and the switches its parts set. `bodies` is a script, not a spec. */
const ITEM_KINDS: Record<string, { spec: string; env?: (a: string, b: string) => Record<string, string>; fresh?: 0 | 1 | 2 }> = {
  flows: { spec: 'passFlows.ts', env: (a, b) => ({ P13_PHASE: a, CASE: b }), fresh: 2 },
  new: { spec: 'passNew.ts', env: (a) => ({ P14_NEW: a, P14_VISIT: a === 'blacklist' ? '1' : '' }) },
  phone: { spec: 'passPhone.ts', env: (a) => ({ P14B2: a }), fresh: 1 },
  g: { spec: 'passG.ts', env: (a, b) => ({ P14_G: a, P14_PARTS: b, P14_TAG: b.replace(/,/g, '-') }) },
  crawl: { spec: 'passCrawl.ts' },
  race: { spec: 'passRace.ts' },
  funnel: { spec: 'passFunnel.ts' },
  bodies: { spec: 'passBodies.ts', fresh: 0 },
};
/** One item of passRun.ts («[+]kind:part:part», see its header) as data; `fresh` = the alias of the studio it walks. */
export function passItem(raw: string): PassItem {
  const keep = raw.startsWith('+'); const item = keep ? raw.slice(1) : raw;
  const [kind, ...parts] = item.split(':');
  const k = Object.hasOwn(ITEM_KINDS, kind) ? ITEM_KINDS[kind] : null;
  if (!k) throw new Error('unknown item ' + raw);
  const fresh = k.fresh === undefined ? undefined : parts[k.fresh];
  return { keep, item, kind, spec: k.spec, env: k.env?.(parts[0], parts[1] ?? '') ?? {}, ...(fresh ? { fresh } : {}) };
}
/** The same item as a step of a group: the empty switches left out, the studio as a token. */
function appItem(raw: string): Step {
  const it = passItem(raw);
  const env = Object.fromEntries(Object.entries(it.env).filter(([, v]) => v));
  return { shard: `apk-full:${it.spec.replace(/\.ts$/, '')}`, env: { ...env, ...(it.fresh ? { FRESH: `$fresh:${it.fresh}` } : {}) }, ...(it.keep ? { keep: true as const } : {}) };
}
/** A step that is a node script and not a spec: its argument is the env value named here, `limit` its time in ms when 10 minutes are too few. */
export const SCRIPT_STEPS: Record<string, { file: string; arg: string; limit?: number }> = {
  'apk-full:passBodies': { file: 'apk-full/passBodies.ts', arg: 'FRESH' },
  'web:siteE2e': { file: 'siteE2e.ts', arg: 'E2E_PART', limit: 50 * 60_000 },
};

/** What passRun.ts and group.ts do to the app before a step: the network on, then cleared (no «+») or kept, then started. */
export const PKG = 'pw.izzi.crm.staging';
export const APP_NETWORK: string[][] = [['shell', 'cmd', 'connectivity', 'airplane-mode', 'disable'], ['shell', 'svc', 'wifi', 'enable'], ['shell', 'svc', 'data', 'enable']];
export const APP_GRANTS: string[][] = ['CAMERA', 'RECORD_AUDIO', 'POST_NOTIFICATIONS'].map((pm) => ['shell', 'pm', 'grant', PKG, 'android.permission.' + pm]);
export const APP_CLEAR: string[][] = [['shell', 'pm', 'clear', PKG], ...APP_GRANTS];
export const APP_START: string[] = ['shell', 'am', 'start', '-n', `${PKG}/pw.izzi.crm.MainActivity`];

// ---------------------------------------------------------------- the state files
/** The walks that sign their pair out at the end. */
export const SIGNS_OUT = ['apk:passCrawl', 'web:passCrawl', 'web-full:passCrawl', 'apk-full:passCrawl'];

const inEvidence = (name: string): string => `${name}.json`;
/** The list of the fresh studios' ids (alias -> id) in the EVIDENCE folder: no account file, though a seeded studio has one of that name. */
export const FRESH_LIST = inEvidence('fresh');

/** The state files of the evidence folder a step reads and writes (a file a spec makes and reads by itself is not one). */
export function stateOf({ shard, env }: Pick<Step, 'shard' | 'env'>): { reads: string[]; writes: string[] } {
  const none = { reads: [] as string[], writes: [] as string[] };
  const engine = `p14w-${env.P14_ENGINE || 'chrome'}-state.json`;
  switch (shard) {
    case 'web:passWrite': case 'web-full:passWrite': {
      const phase = env.P14_PHASE || 'a';
      return phase === 'a' ? { reads: [], writes: [engine] } : phase === 't' ? none : { reads: [engine], writes: [] };
    }
    case 'web-full:passEarly': return (env.P14_CASES ?? '').split(',').includes('prep') ? { reads: [], writes: ['p14w-race-state.json'] } : none;
    case 'web-full:passNew': return env.P14_NEW === 'race' || env.P14_NEW === 'handover' ? { reads: ['p14w-race-state.json'], writes: [] } : env.P14_NEW === 'offphoto' ? { reads: ['p14w-photo-state.json'], writes: [] } : none;
    case 'web-full:passExtra': return { reads: ['p14w-photo-state.json'], writes: [] };
    case 'web-full:docStateWalk': {
      const parts = (env.R14_PARTS || 'A,B,C,D').split(',');
      return { reads: parts.includes('E') ? ['browser-BD.json'] : [], writes: parts.join('') === 'BD' ? ['browser-BD.json'] : [] };
    }
    case 'apk-full:passFlows': {
      const phase = env.P13_PHASE || 'a';
      return phase === 'a' ? { reads: [], writes: ['p13a-state.json'] } : /^(t|cls5?)$/.test(phase) ? none : { reads: ['p13a-state.json'], writes: [] };
    }
    case 'apk-full:passNew': return env.P14_NEW === 'viewer' ? { reads: ['p13a-state.json'], writes: [] } : none;
    // the list of fresh studios is written by the seed (passRun.ts seed; group.ts from the passFresh steps), not by a step
    case 'apk-full:passG': return env.P14_G === 'titles' ? { reads: [FRESH_LIST], writes: ['b7g-titles-state.json'] } : none;
    case 'apk-full:passFunnel': return { reads: ['b7g-titles-state.json'], writes: [] };
    default: return none;
  }
}
/** The state file the seed writes, and the alias of the studio it must hold. */
export const SEED_STATE: Record<string, string> = { [FRESH_LIST]: 'titles' };

// ---------------------------------------------------------------- the groups
type Engine = 'chrome' | 'webkit';
const step = (shard: string, env: Record<string, string> = {}): Step => ({ shard, env });
/** The same group for each engine: the ids end with -c (chrome) and -w (webkit). */
const each = (make: (e: Engine, k: 'c' | 'w') => Group): Group[] => [make('chrome', 'c'), make('webkit', 'w')];
const LONG_SERVICE = 'Восстановительная полировка кузова с нанесением керамики в три слоя';
const LONG_CONTRACTOR = 'Константинопольский-Преображенский Аристарх ';

/** The order write flow. WebKit has no fake camera (NOT_IN_CLOUD), so its b2 is no step; its phase a needs a persistent profile. */
const write = (shard: string, e: Engine): Step[] => [
  step(shard, { P14_PHASE: 'a', P14_ENGINE: e, ...(e === 'webkit' ? { P14_PERSIST: '1' } : {}) }),
  ...(e === 'chrome' ? [step(shard, { P14_PHASE: 'b2', P14_ENGINE: e })] : []),
  step(shard, { P14_PHASE: 'b3', P14_ENGINE: e }),
];
/** The order of the race and photo walks: passWrite in Chromium (the camera), its state file named by the engine tag. */
const orderFor = (tag: 'race' | 'photo', phases: string[]): Step[] => phases.map((P14_PHASE) => step('web-full:passWrite', { P14_PHASE, P14_ENGINE: tag }));

const WEB: Group[] = [
  ...each((e, k) => ({ id: `web-crawl-${k}`, lane: 'web', seed: WEB_PAIR, steps: [step('web:passCrawl', { P14_ENGINE: e })], why: 'the crawl ends with the sign-out: alone' })),
  ...each((e, k) => ({
    id: `web-write-${k}`, lane: 'web', seed: WEB_PAIR, why: 'one order through the phases of the write flow, handed on in p14w-<engine>-state.json',
    steps: [...write('web:passWrite', e), step('web:passWrite', { P14_PHASE: 'c', P14_ENGINE: e, P14_SVC: '$svc' }), step('web:passWrite', { P14_PHASE: 't', P14_ENGINE: e })],
  })),
  ...each((e, k) => ({
    id: `web-acts-${k}`, lane: 'web', seed: WEB_PAIR, why: 'the own act and the reopened act, each on orders of its own',
    steps: [step('web:passDocs', { P14_B7: 'r146', P14_ENGINE: e }), step('web:passDocs', { P14_B7: 'r147', P14_STATUS: 'printed', P14_TAG: 'printed', P14_ENGINE: e }), step('web:passDocs', { P14_B7: 'r147', P14_STATUS: 'signed', P14_TAG: 'signed', P14_ENGINE: e }), step('web:passDocs', { P14_B7: 'r1410', P14_ENGINE: e })],
  })),
  ...each((e, k) => ({ id: `web-docs-${k}`, lane: 'web', seed: WEB_PAIR, why: 'the other documents cases, each on orders of its own', steps: ['failed', 'stale', 'ready', 'docs'].map((P14_B7) => step('web:passDocs', { P14_B7, P14_ENGINE: e })) })),
  ...each((e, k) => ({ id: `web-states-${k}`, lane: 'web', seed: [{ make: 'webSeed' }], why: '«change» uses up the leads of its studio: after «rows», and a studio per engine', steps: ['rows', 'change'].map((P14_MODE) => step('web:states', { P14_MODE, P14_ENGINE: e, P14_STUDIO: '$studio' })) })),
  { id: 'web-narrow', lane: 'web', seed: [{ make: 'webSeed' }], why: 'the read-only looks of the seeded studio first, then the crawl whose taps book visits', steps: [step('web:probe', { P14_STUDIO: '$studio' }), step('web:ordersViews', { P14_STUDIO: '$studio' }), step('web:crawl', { P14_PART: 'states', P14_STUDIO: '$studio' })] },
  {
    id: 'web-long', lane: 'web', seed: [...WEB_PAIR, { make: 'webSeed' }], why: 'the routes crawl reads the seeded studios and the pair; then the write flow with long names, on the same seeded studio',
    // web:crawl reads the pair as <STAND_PASS_SECRETS>/web
    steps: [step('web:crawl', { P14_PART: 'routes', P14_STUDIO: '$studio', STAND_PASS_SECRETS: '$accounts' }), ...['a', 'b2', 'b3'].map((P14_PHASE) => step('web:passWrite', { P14_PHASE, P14_ENGINE: 'chrome', P14_ACCOUNT: '$account:stress', P14_SERVICE: LONG_SERVICE, P14_CONTRACTOR: LONG_CONTRACTOR }))],
  },
  ...each((e, k) => ({ id: `wf-crawl-${k}`, lane: 'web', seed: WEB_PAIR, steps: [step('web-full:passCrawl', { P14_ENGINE: e })], why: 'the crawl ends with the sign-out: alone' })),
  ...each((e, k) => ({
    id: `wf-write-${k}`, lane: 'web', seed: WEB_PAIR, why: 'one order through every phase; the summary is read once a payout stands in it',
    steps: [...write('web-full:passWrite', e), step('web-full:passNew', { P14_NEW: 'analytics', P14_ENGINE: e }), step('web-full:passWrite', { P14_PHASE: 'c', P14_ENGINE: e, P14_SVC: '$svc' }), step('web-full:passWrite', { P14_PHASE: 't', P14_ENGINE: e })],
  })),
  ...each((e, k) => ({ id: `wf-race-${k}`, lane: 'web', seed: WEB_PAIR, why: 'two devices press the act of the order the two phases before made', steps: [...orderFor('race', ['a', 'b2']), step('web-full:passNew', { P14_NEW: 'race', P14_ENGINE: e })] })),
  ...each((e, k) => ({ id: `wf-handover-${k}`, lane: 'web', seed: WEB_PAIR, why: '«prep» makes the inspected order the handover act needs', steps: [step('web-full:passEarly', { P14_CASES: 'prep', P14_ENGINE: e }), step('web-full:passNew', { P14_NEW: 'handover', P14_HO: 'wait', P14_ENGINE: e })] })),
  ...each((e, k) => ({
    id: `wf-photo-${k}`, lane: 'web', seed: WEB_PAIR, why: 'the order of phase a with the tag photo: its photo taken offline, its client for the drafts',
    steps: [...orderFor('photo', ['a']), ...(e === 'chrome' ? [step('web-full:passNew', { P14_NEW: 'offphoto', P14_ENGINE: e })] : []), ...['drafts', 'errors'].map((P14_X) => step('web-full:passExtra', { P14_X, P14_ENGINE: e }))],
  })),
  ...each((e, k) => ({ id: `wf-early-${k}`, lane: 'web', seed: WEB_PAIR, why: 'each case makes its own order; the document list needs two orders with papers, so it stands last', steps: [...['full', 'printed', 'annexui'].map((P14_CASES) => step('web-full:passEarly', { P14_CASES, P14_ENGINE: e })), step('web-full:passNew', { P14_NEW: 'docflash', P14_ENGINE: e })] })),
  ...each((e, k) => ({ id: `wf-early2-${k}`, lane: 'web', seed: WEB_PAIR, why: 'the other cases of the early photo, each on its own order', steps: ['ho', 'gap', 'annex', 'refusal'].map((P14_CASES) => step('web-full:passEarly', { P14_CASES, P14_ENGINE: e })) })),
  { id: 'wf-state', lane: 'web', seed: WEB_PAIR, why: 'part E reads what the process of B and D wrote (browser-BD.json)', steps: ['B,D', 'E'].map((R14_PARTS) => step('web-full:docStateWalk', { R14_PARTS })) },
  { id: 'wf-state2', lane: 'web', seed: WEB_PAIR, why: 'the parts that hand nothing on', steps: ['A', 'C,G'].map((R14_PARTS) => step('web-full:docStateWalk', { R14_PARTS })) },
  ...each((e, k) => ({
    id: `wf-class-${k}`, lane: 'web', seed: [...webFresh('001', '002', '003', 'tap', 'seat'), { make: 'seatFresh', as: 'seat' }], why: 'the car-class window is answered once: a fresh studio per case and engine',
    steps: [...['001', '002', '003', 'tap'].map((CASE) => step('web-full:passClass', { CASE, P14_ENGINE: e, FRESH: `$fresh:${CASE}` })), step('web-full:passClassSeat', { P14_ENGINE: e, FRESH: '$fresh:seat' })],
  })),
  ...each((e, k) => ({ id: `wf-delta-${k}`, lane: 'web', seed: webFresh('phone', 'body', 'draft'), why: 'each check counts the rows of an empty studio', steps: ['phone', 'body', 'draft'].map((P14_B2) => step('web-full:passDelta', { P14_B2, P14_ENGINE: e, FRESH: `$fresh:${P14_B2}` })) })),
  ...each((e, k) => ({
    id: `wf-fresh-${k}`, lane: 'web', seed: webFresh('blacklist', 'offline', 'titles'), why: 'each walk starts from an empty studio',
    steps: [...['blacklist', 'offline'].map((P14_NEW) => step('web-full:passNew', { P14_NEW, P14_ENGINE: e, FRESH: `$fresh:${P14_NEW}` })), step('web-full:passTitles', { P14_ENGINE: e, FRESH: '$fresh:titles' })],
  })),
  // the walks of release 1.5 (its new rows and its fixes by name); each writes clients and orders of its own, so a pair is enough
  ...each((e, k) => ({ id: `web-tabs-${k}`, lane: 'web', seed: WEB_PAIR, why: 'two tabs of one device: ticks, settings lists, a draft', steps: ['ticks', 'lists', 'draft'].map((P16_PART) => step('web:buildThreeTabs', { P16_PART, P14_ENGINE: e })) })),
  ...each((e, k) => ({ id: `web-clock-${k}`, lane: 'web', seed: WEB_PAIR, why: 'the clock of the phone moved between two words of a checklist item', steps: [step('web:lastClock', { P14_ENGINE: e })] })),
  ...[1, 2, 3].map((n) => ({ id: `web-site-${n}`, lane: 'web' as const, seed: [], why: 'the e2e of the site (tests/e2e), a third of its files; each test makes its own studio', steps: [step('web:siteE2e', { E2E_PART: `${n}/3` })] })),
  ...each((e, k) => ({ id: `web-new-${k}`, lane: 'web', seed: WEB_PAIR, why: 'the client wizard, the card and the client made from an order', steps: ['wizard', 'card', 'return'].map((P15_PART) => step('web:newRows', { P15_PART, P14_ENGINE: e })) })),
  ...each((e, k) => ({ id: `web-new2-${k}`, lane: 'web', seed: WEB_PAIR, why: 'offline ticks, two devices, a hand-over without papers, a deleted client', steps: ['ticks', 'devices', 'papers', 'deleted'].map((P15_PART) => step('web:newRowsMore', { P15_PART, P14_ENGINE: e })) })),
  ...each((e, k) => ({ id: `web-taps-${k}`, lane: 'web', seed: WEB_PAIR, why: 'a double tap on «Сохранить» and on the doors that open a window', steps: [...['save', 'doors'].map((P16_PART) => step('web:buildThreeTaps', { P16_PART, P14_ENGINE: e })), step('web:buildFourText', { P14_ENGINE: e })] })),
  ...['doors', 'inside'].flatMap((P16_PART) => each((e, k) => ({ id: `web-${P16_PART}-${k}`, lane: 'web' as const, seed: WEB_PAIR, why: 'every sheet and window under a double tap, a hold and a swipe', steps: [step('web:buildFourLayers', { P16_PART, P14_ENGINE: e })] }))),
  ...each((e, k) => ({
    id: `web-carried-${k}`, lane: 'web', seed: [...WEB_PAIR, { make: 'webSeed' }], why: 'the narrow rows of 1.5 on the studio with long names; the one that writes into it stands last',
    steps: [step('web:narrowCarried', { P14_STUDIO: '$studio', P14_ENGINE: e }), step('web:buildThreeNarrow', { P14_STUDIO: '$studio', P14_ACCOUNT: 'stress', STAND_PASS_SECRETS: '$studio', P14_ENGINE: e })],
  })),
  ...each((e, k) => ({
    id: `web-looks-${k}`, lane: 'web', seed: [{ make: 'webSeed' }], why: 'the order views on each engine, the screens without their key and a phone in dark mode',
    steps: [...(e === 'webkit' ? [{}] : []), { P14_OLD: '1' }, { P14_SCHEME: 'dark' }].map((env) => step('web:ordersViews', { P14_STUDIO: '$studio', ...env, P14_ENGINE: e })),
  })),
];

const APP: Group[] = [
  { id: 'apk-crawl', lane: 'app', seed: APP_PAIR, steps: [step('apk:passCrawl')], why: 'the crawl ends with the sign-out: alone' },
  // three groups and not one: each spec makes orders of its own, and together they took 65 to 78 minutes of one machine
  { id: 'apk-acts', lane: 'app', seed: APP_PAIR, steps: ['apk:passCard', 'apk:passOwn'].map((s) => step(s)), why: 'the document state rows, each on orders of its own' },
  { id: 'apk-act-wait', lane: 'app', seed: APP_PAIR, steps: [step('apk:passAct')], why: 'the rows of an act that waits' },
  { id: 'apk-act-landed', lane: 'app', seed: APP_PAIR, steps: [step('apk:passLanded')], why: 'the rows of an act that landed' },
  { id: 'apk-docs', lane: 'app', seed: APP_PAIR, steps: ['r144', 'docs'].map((P14_B5) => step('apk:passDocs', { P14_B5 })), why: 'the documents cases, r144 first as RUN.md names them' },
  {
    id: 'apk-write', lane: 'app', seed: [...APP_PAIR, { make: 'narrowSeed' }], why: 'the write flow on the pair, then with long names on a seeded studio',
    steps: [step('apk:passWrite'), step('apk:passWrite', { P14_ACCOUNT: 'stress', STAND_PASS_SECRETS: '$studio', P14_SERVICE: LONG_SERVICE, P14_CTR: LONG_CONTRACTOR })],
  },
  { id: 'apk-narrow', lane: 'app', seed: [{ make: 'narrowSeed' }], why: 'the narrow rows of a seeded studio; the rows that change a lead come last', steps: [step('apk:passNarrow', { P14_STUDIO: '$studio', P14_TAG: 'rows' }), step('apk:passNarrow', { P14_STUDIO: '$studio', P14_TAG: 'change', P14_PARTS: 'change', P14_CHANGE: '1' })] },
  { id: 'af-crawl', lane: 'app', seed: APP_PAIR, steps: ['crawl'].map(appItem), why: 'the crawl ends with the sign-out: alone' },
  { id: 'af-flows', lane: 'app', seed: APP_PAIR, steps: ['flows:a', '+flows:b2', 'new:viewer', 'flows:c', 'flows:e', 'flows:d', 'flows:t'].map(appItem), why: 'one open order through the phases of the queue, handed on in p13a-state.json' },
  { id: 'af-close', lane: 'app', seed: APP_PAIR, steps: ['flows:a', '+flows:b2', 'flows:b3', 'new:analytics'].map(appItem), why: 'the order closed and paid (b3): not in af-flows, whose later phases read an open order' },
  { id: 'af-new', lane: 'app', seed: APP_PAIR, steps: ['new:blacklist', 'new:offline', 'new:extras', 'race'].map(appItem), why: 'the new cases that need the pair alone' },
  { id: 'af-r148', lane: 'app', seed: APP_PAIR, steps: ['g:r148', 'new:docflash'].map(appItem), why: 'r148 makes the orders with papers the document list is read on' },
  { id: 'af-titles', lane: 'app', seed: [...APP_PAIR, ...appFresh('titles')], steps: ['g:titles', 'funnel'].map(appItem), why: 'the funnel opens the card «titles» made (b7g-titles-state.json)' },
  { id: 'af-class', lane: 'app', seed: [...APP_PAIR, ...appFresh('001', '002', '003b')], steps: ['001', '002', '003b'].map((c) => appItem(`flows:cls:${c}:${c}`)), why: 'the car-class window is answered once: a fresh studio per case (passFlows.ts reads the pair when it loads)' },
  { id: 'af-class2', lane: 'app', seed: [...APP_PAIR, ...appFresh('003t', '003u', SEAT_ALIAS), { make: 'passSeat', as: SEAT_ALIAS }], steps: ['flows:cls:003t:003t', 'flows:cls:003u:003u', `flows:cls5::${SEAT_ALIAS}`].map(appItem), why: 'the other window cases; the last one needs the second seat' },
  // draft-leave cleans the form and adds its own two clients, so it walks the studio of «draft»
  { id: 'af-phone', lane: 'app', seed: [...APP_PAIR, ...appFresh('phoneC', 'phoneE', 'draft', 'bodies')], steps: ['phone:phone-create:phoneC', 'phone:phone-edit:phoneE', 'phone:draft:draft', 'phone:draft-leave:draft', 'bodies:bodies'].map(appItem), why: 'the phone, draft and body checks, on fresh studios' },
  // the walks of release 1.5 on the APK, as the groups of the web lane above
  { id: 'apk-new', lane: 'app', seed: APP_PAIR, steps: ['wizard', 'card', 'return'].map((P15_PART) => step('apk:newRows', { P15_PART })), why: 'the client wizard, the card and the client made from an order' },
  { id: 'apk-new2', lane: 'app', seed: APP_PAIR, steps: ['ticks', 'devices', 'papers', 'deleted'].map((P15_PART) => step('apk:newRowsMore', { P15_PART })), why: 'offline ticks with a kill, two devices, a hand-over without papers, a deleted client' },
  { id: 'apk-new3', lane: 'app', seed: APP_PAIR, steps: [...['this', 'jump', 'owed'].map((P15_PART) => step('apk:newRowsOwed', { P15_PART })), step('apk:oldScreens')], why: 'the other new rows, then the order screens without their key' },
  { id: 'apk-text', lane: 'app', seed: APP_PAIR, steps: [step('apk:buildFourText')], why: 'the texts of the client screens under a finger' },
  { id: 'apk-taps', lane: 'app', seed: APP_PAIR, steps: ['save', 'doors'].map((P16_PART) => step('apk:buildThreeTaps', { P16_PART })), why: 'a double tap on «Сохранить» and on the doors that open a window' },
  ...['doors', 'inside'].map((P16_PART) => ({ id: `apk-${P16_PART}`, lane: 'app' as const, seed: APP_PAIR, steps: [step('apk:buildFourLayers', { P16_PART })], why: 'every sheet and window under a double tap, a hold and a swipe' })),
  { id: 'apk-carried', lane: 'app', seed: [...APP_PAIR, { make: 'narrowSeed' }], why: 'the narrow rows of 1.5 on the studio with long names; the one that writes into it stands last', steps: [step('apk:narrowCarried', { P14_STUDIO: '$studio' }), step('apk:buildThreeNarrow', { P14_STUDIO: '$studio', P14_ACCOUNT: 'stress', STAND_PASS_SECRETS: '$studio' })] },
  { id: 'apk-clock', lane: 'app', seed: APP_PAIR, steps: [step('apk:lastClock'), appItem('new:static')], why: 'the clock of the phone moved between two words of a checklist item; then the look into the APK itself, which needs no state' },
  { id: 'apk-first', lane: 'app', seed: APP_PAIR, steps: [step('apk:signInFresh')], why: 'ten first sign-ins on a cleared app: alone' },
];

export const GROUPS: readonly Group[] = [...WEB, ...APP];

/**
 * The groups walked at the walk's own width alone (CPO 26.12, kit-one-width-one-signin-2612). They judge what is said and kept: papers and
 * their queue, two tabs of a device, a moved clock, first sign-ins. None of their checks looks at where a thing stands, and three widths were the same
 * answer three times, a third of the whole set. The layout of these screens is walked at 320 and 412 by the crawls, the carried
 * narrow rows and the layers. A group that is not named here is walked at every width.
 */
export const ONE_WIDTH: readonly string[] = [
  'web-acts-c', 'web-acts-w', 'web-docs-c', 'web-docs-w', 'web-tabs-c', 'web-tabs-w', 'wf-early-c', 'wf-early-w', 'wf-early2-c', 'wf-early2-w',
  'wf-state', 'wf-state2', 'web-clock-c', 'web-clock-w', 'web-site-1', 'web-site-2', 'web-site-3', 'apk-act-wait', 'apk-act-landed', 'apk-docs', 'apk-first', 'apk-clock', 'af-r148',
];
/** The widths a full run walks this group at, out of the widths of the kit (0 = the walk's own). */
export const widthsOf = (id: string, all: readonly number[]): number[] => (ONE_WIDTH.includes(id) ? all.filter((w) => w === 0) : [...all]);

/** What stands in no group: a switch value (with the engine, when only one engine is meant) and why a GitHub machine cannot walk it. */
export const NOT_IN_CLOUD: readonly { shard: string; env: Record<string, string>; reason: string }[] = [
  ...['web:passWrite', 'web-full:passWrite'].flatMap((shard) => [
    { shard, env: { P14_PHASE: 'a2' }, reason: 'the second try by hand of a contract phase a left unsigned; phase a of a group signs it, and an order with no signature is a red step, not a state a machine can start from' },
    { shard, env: { P14_PHASE: 'b2', P14_ENGINE: 'webkit' }, reason: 'a photo by the in-app camera: Playwright WebKit has no fake camera device, and a machine has no real one' },
  ]),
  { shard: 'apk-full:passFlows', env: { P13_PHASE: 'a2' }, reason: 'the second try by hand of a contract phase a left unsigned; phase a of a group signs it' },
  { shard: 'web-full:passNew', env: { P14_NEW: 'offphoto', P14_ENGINE: 'webkit' }, reason: 'the walk opens Chromium whatever the engine is (a fake camera): Playwright WebKit has no camera to take the photo with' },
  { shard: 'web:states', env: { P14_MODE: 'same' }, reason: 'compares two builds of the app served locally (P14_URL_A, P14_URL_B): the runner holds the kit only, not the source of the app' },
];
