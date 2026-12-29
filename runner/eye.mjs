// The pictures of a job (kit-pictures-every-step-2712): `node runner/cli.mjs eye <lane> i/N`, after the walk, green or red.
//
// tests/stand-pass/release/eye.ts left $RUNNER_TEMP/eye/<unit>/steps.jsonl and the pictures of its steps. They show the stand and what a
// walk typed, and this repository is public: so all of it goes into ONE pack, sealed (AES-256-GCM, seal of closedRun.mjs) with a key made
// from the job's read key and the run, and the pack goes to the closed door the inputs came from (cloudflare/stand-inputs, /eye/<run>/<lane>-<i>).
// Never an artifact, a cache, a summary or a word of the log: the log gets one line, «eye: N pictures, M MB, laid» or
// «eye: not laid (<status>)», and the job never gets red by it.
//
// A pack: 4 bytes, the length of the head; the head (JSON, deflated: the units, their rows, the size of each picture); the pictures one
// after another. No name of a file is taken from a pack by the laptop: a picture is <n>.jpg or <n>.png of its unit.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import zlib from 'node:zlib';
import { open, seal } from './closedRun.mjs';
import { RUN_LANES, parseShard } from './kitShard.mjs';

/** What a pack may weigh, sealed; the door takes no more (MAX_EYE_BYTES of cloudflare/stand-inputs, held equal by a test). */
export const MAX_PACK_BYTES = 80_000_000;
export const EYE_FILE = 'eye.json';
const SEALED_MORE = 28;
const PICTURE = /^[1-9]\d{0,6}\.(?:jpg|png)$/;
/** The folder of a unit: a name that ends in a dot is none, «..» least of all. */
const UNIT = /^[\w.@-]{0,119}[\w@-]$/;

/** Pure: does this run take pictures? The input «eye» of the workflow says no; a job of a copy that has no such input takes none. */
export const eyeOn = (env) => Boolean(env.EYE) && env.EYE !== 'no';
/** What the walks of a job are given for it, and nothing when it is off. */
export const eyeEnv = (env, lane) => (eyeOn(env) && env.RUNNER_TEMP ? { KIT_EYE: path.join(env.RUNNER_TEMP, 'eye'), KIT_EYE_LANE: lane } : {});
export function runOf(env) {
  if (!/^\d+$/.test(env.GITHUB_RUN_ID ?? '') || !/^\d+$/.test(env.GITHUB_RUN_ATTEMPT ?? '')) throw new Error('GITHUB_RUN_ID or GITHUB_RUN_ATTEMPT is not set');
  return `gh${env.GITHUB_RUN_ID}a${env.GITHUB_RUN_ATTEMPT}`;
}
/** Pure: the two keys of one run, `put` for the door and `seal` for the pack, 64 hex each. The door makes the same from the same words. */
export function eyeKeys(readKey, run) {
  const made = (words) => crypto.createHmac('sha256', readKey).update(words).digest('hex');
  return { put: made(`eye:${run}`), seal: made(`eye-pack:${run}`) };
}
/** The name a pack is sealed under: a pack of another job or another run does not open under this one. */
const nameOf = (run, job) => `eye ${run}/${job}`;
export const sealPack = (key, run, job, bytes) => seal(Buffer.from(key, 'hex'), nameOf(run, job), bytes);

/** The bytes of a pack from its units: [{ unit, verdict, rows, files: [{ name, bytes }] }]. */
export function packOf(units) {
  const head = zlib.deflateSync(JSON.stringify(units.map(({ files, ...u }) => ({ ...u, files: files.map((f) => [f.name, f.bytes.length]) }))));
  const size = Buffer.alloc(4); size.writeUInt32BE(head.length);
  return Buffer.concat([size, head, ...units.flatMap((u) => u.files.map((f) => f.bytes))]);
}
/** The units of a sealed pack; one that was cut, or is of another run or job, throws. */
export function openPack(key, run, job, sealed) {
  const bytes = open(Buffer.from(key, 'hex'), nameOf(run, job), sealed);
  let at = 4 + bytes.readUInt32BE(0);
  const units = JSON.parse(zlib.inflateSync(bytes.subarray(4, at)).toString('utf8'));
  return units.map((u) => {
    if (!UNIT.test(u.unit)) throw new Error('a unit with a name no unit has');
    const files = u.files.map(([name, size]) => {
      if (!PICTURE.test(name) || at + size > bytes.length) throw new Error('a picture with a name or a size no picture has');
      return { name, bytes: bytes.subarray(at, (at += size)) };
    });
    return { ...u, files };
  });
}

/** Every second picture of a unit goes, and the row that lost one says so. */
function halved(u) {
  const gone = new Set(u.files.filter((_, k) => k % 2 === 1).map((f) => f.name));
  return { ...u, files: u.files.filter((f) => !gone.has(f.name)), rows: u.rows.map((r) => (gone.has(r.picture) ? { ...r, picture: null, why: 'thinned: the pack was over its limit' } : r)) };
}
/** How green a unit is: 2 it passed whole, 1 it passed with checks left open, 0 it did not. */
const greenness = (u) => (u.verdict !== 'PASS' ? 0 : u.open ? 1 : 2);
/**
 * Pure: the units, made to fit. The greenest lose every second picture first, the heaviest of them before the others: what a red unit saw
 * is thinned only when all the green ones were.
 */
export function thin(units, max = MAX_PACK_BYTES - SEALED_MORE) {
  const now = [...units];
  const weight = (u) => u.files.reduce((s, f) => s + f.bytes.length, 0);
  // the head is weighed before it is deflated: too much, never too little
  let sum = now.reduce((s, u) => s + weight(u) + JSON.stringify(u.rows).length + 40 * u.files.length + 200, 4);
  while (sum > max && now.some((u) => u.files.length > 1)) {
    const order = now.map((u, k) => ({ k, g: greenness(u), w: weight(u) })).filter(({ k }) => now[k].files.length > 1).sort((a, b) => b.g - a.g || b.w - a.w);
    for (const { k, w } of order) { if (sum <= max) break; now[k] = halved(now[k]); sum -= w - weight(now[k]); }
  }
  return now;
}

/** The rows of a unit as the recorder left them (readRows of eye.ts); an act its process was killed after stands alone in «last-act». */
function rowsIn(dir) {
  const read = (f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch { return ''; } };
  const parse = (l) => { try { const r = JSON.parse(l); return Number.isInteger(r?.n) ? [r] : []; } catch { return []; } };
  const rows = read('steps.jsonl').split('\n').flatMap(parse);
  const [last] = parse(read('last-act'));
  // in the order the acts were asked for: of two side by side the first may end, and be written, last
  return [...rows, ...(last && !rows.some((r) => r.n === last.n) ? [{ ...last, why: 'the process was killed' }] : [])].sort((a, b) => a.n - b.n);
}

/** The verdict of each unit from the report of the job (runShard.mjs), by the name of its folder. */
function verdictsOf(temp, job) {
  let report; try { report = JSON.parse(fs.readFileSync(path.join(temp, 'shard-result', `shard-${job}.json`), 'utf8')); } catch { return new Map(); }
  const rows = [...(report.units ?? []).map((u) => [`${u.group}-${u.width}`, u]), ...(report.specs ?? []).map((s) => [s.spec.replace(/^ntwalk-|\.spec\.ts$/g, ''), s])];
  return new Map(rows.map(([name, r]) => [name, { verdict: r.verdict, open: r.open ?? 0 }]));
}

/** The units of a job, in the order they were walked. */
export function gather(root, verdicts = new Map()) {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root).filter((d) => UNIT.test(d)).map((unit) => {
    const dir = path.join(root, unit);
    const there = new Set(fs.readdirSync(dir).filter((f) => PICTURE.test(f)));
    const small = (f) => String(f).replace(/png$/, 'jpg'); // a picture shrink() made a JPEG goes by that name, in its row too
    const rows = rowsIn(dir).map((r) => (r.picture && there.has(small(r.picture)) ? { ...r, picture: small(r.picture) } : r));
    const files = [...new Set(rows.map((r) => r.picture))].filter((f) => there.has(f)).map((name) => ({ name, bytes: fs.readFileSync(path.join(dir, name)) }));
    return { unit, ...(verdicts.get(unit.replace(/@w\d+$/, '')) ?? { verdict: 'NONE', open: 0 }), rows, files };
  }).filter((u) => u.rows.length).sort((a, b) => (String(a.rows[0].at) < String(b.rows[0].at) ? -1 : 1));
}

/** The CSS width of a phone's picture: the emulator (pixel_6) has 2.625 points a pixel, the simulator (iPhone 16) three. */
export const cssWidth = (lane, wide) => (wide < 700 ? wide : Math.round(wide / (lane === 'ios' ? 3 : 2.625)));
/**
 * The pictures of a phone are PNG in its own points, a megabyte each. The Chromium the job installed for the walks makes them JPEG in CSS
 * pixels, after the walk and not in it. With no such browser, or when it fails, they stay as they are.
 */
async function shrink(root, lane, { limit = 8 * 60_000 } = {}) {
  const all = !fs.existsSync(root) ? [] : fs.readdirSync(root).filter((d) => UNIT.test(d)).flatMap((d) => fs.readdirSync(path.join(root, d)).filter((f) => /^\d+\.png$/.test(f)).map((f) => path.join(root, d, f)));
  if (!all.length) return;
  const until = Date.now() + limit;
  const { chromium } = createRequire(path.join(process.cwd(), 'package.json'))('@playwright/test');
  const browser = await chromium.launch();
  const stop = setTimeout(() => { browser.close().catch(() => {}); }, limit);
  try {
    await Promise.all(Array.from({ length: 4 }, async () => {
      const page = await browser.newPage();
      for (let file = all.pop(); file && Date.now() < until; file = all.pop()) {
        const png = fs.readFileSync(file);
        const jpg = await page.evaluate(async ([data, width]) => {
          const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
          const canvas = Object.assign(document.createElement('canvas'), { width, height: Math.round((image.height * width) / image.width) });
          const pen = canvas.getContext('2d'); pen.imageSmoothingQuality = 'high'; pen.drawImage(image, 0, 0, canvas.width, canvas.height);
          return canvas.toDataURL('image/jpeg', 0.6).replace(/^[^,]*,/, '');
        }, [png.toString('base64'), cssWidth(lane, png.readUInt32BE(16))]).catch(() => null);
        if (jpg) fs.writeFileSync(file.replace(/png$/, 'jpg'), Buffer.from(jpg, 'base64'));
      }
    }));
  } finally { clearTimeout(stop); await browser.close().catch(() => {}); }
}
export async function main([lane, shard], { env = process.env, out = console.log, put = fetch, max = MAX_PACK_BYTES, small = shrink, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let status = 'an error of its own';
  try {
    if (!eyeOn(env)) { status = 'it is off'; throw new Error(); }
    const { i } = parseShard(shard);
    if (!Object.hasOwn(RUN_LANES, lane)) { status = 'no such lane'; throw new Error(); }
    const temp = env.RUNNER_TEMP; const job = `${lane}-${i}`; const root = path.join(temp, 'eye');
    status = 'the job took no inputs';
    const { url, run, put: key, seal: sealKey } = JSON.parse(fs.readFileSync(path.join(temp, 'stand-inputs', EYE_FILE), 'utf8'));
    status = 'the pictures could not be packed';
    await small(root, lane).catch(() => {});
    const units = thin(gather(root, verdictsOf(temp, job)), max - SEALED_MORE);
    if (!units.length) { status = 'no step was walked'; throw new Error(); }
    const body = sealPack(sealKey, run, job, packOf(units));
    status = 'no answer';
    for (let k = 0; k < 3; k += 1) {
      if (k) await sleep(5000 * k);
      let res = null;
      // a redirect is refused: the key goes to the configured host only
      try { res = await put(`${url}/eye/${run}/${job}`, { method: 'PUT', headers: { Authorization: `Bearer ${key}` }, body, redirect: 'error', signal: AbortSignal.timeout(180_000) }); } catch { status = 'no answer'; continue; }
      if (res.ok) { out(`eye: ${units.reduce((s, u) => s + u.files.length, 0)} pictures, ${(body.length / 1e6).toFixed(1)} MB, laid`); return 0; }
      status = `HTTP ${res.status}`;
      if (res.status < 500) break;
    }
  } catch { /* said below by its status: the text of an error may hold a name or a word of a step */ }
  out(`eye: not laid (${status})`);
  return 0;
}
