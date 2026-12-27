// One closed run (closed-build-2712): `node runner/closedRun.mjs go`, then `... wipe`, which runs always. This file is public. It takes
// one encrypted pack from a closed store, plays the steps the pack holds, and gives the result and the full log back encrypted.
// The open log gets lines of this file alone: a step by its NUMBER, its seconds, its exit code. What a step prints goes to a file.
//
// TICKET, the secret of ONE run, base64 of { url, id, pass, key }: `pass` opens the three objects of this id for a few hours, `key`
// opens the pack. Both are made for the run and die with it.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const TAG = 'closed run';
/** What a step is given of the machine. None of GitHub's own files or addresses: a tool that finds them writes to the open page. */
export const PASSED = Object.freeze(['PATH', 'LANG', 'LC_ALL', 'TZ', 'USER', 'LOGNAME', 'SHELL', 'ANDROID_HOME', 'ANDROID_SDK_ROOT', 'JAVA_HOME_21_X64', 'JAVA_HOME_21_arm64', 'DEVELOPER_DIR']);
export const STEP_LIMIT_MS = 60 * 60_000;
const [IV, SEAL] = [12, 16];

export function seal(key, name, bytes) {
  const iv = crypto.randomBytes(IV);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv); c.setAAD(Buffer.from(name));
  const body = Buffer.concat([c.update(bytes), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
}
export function open(key, name, bytes) {
  const d = crypto.createDecipheriv('aes-256-gcm', key, bytes.subarray(0, IV)); d.setAAD(Buffer.from(name)); d.setAuthTag(bytes.subarray(IV, IV + SEAL));
  return Buffer.concat([d.update(bytes.subarray(IV + SEAL)), d.final()]);
}

/** The ticket of the env, or null: a run played again after its end finds none. */
export function ticketOf(text) {
  try {
    const t = JSON.parse(Buffer.from(String(text ?? ''), 'base64').toString('utf8'));
    const key = Buffer.from(t.key ?? '', 'hex');
    return /^https:\/\//.test(t.url) && /^[0-9a-f]{32}$/.test(t.id) && typeof t.pass === 'string' && key.length === 32 ? { ...t, key } : null;
  } catch { return null; }
}

export const stepEnv = (env, dir, mac) => ({
  ...Object.fromEntries(PASSED.filter((k) => env[k] !== undefined).map((k) => [k, env[k]])),
  HOME: mac ? env.HOME : path.join(dir, 'home'), TMPDIR: path.join(dir, 'tmp'), OUT: path.join(dir, 'out'), CI: 'true',
});

/** One step: its own group of processes with no terminal, both its streams in the log file. */
function play(file, { cwd, env, log, pid }) {
  return new Promise((done) => {
    const fd = fs.openSync(log, 'w');
    const child = spawn('bash', [file], { cwd, env, stdio: ['ignore', fd, fd], detached: true });
    fs.closeSync(fd);
    if (child.pid) fs.writeFileSync(pid, String(child.pid)); // a cancel can end this process first: wipe stops the group then
    const stop = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* swallow: the group is gone */ } };
    const late = setTimeout(stop, STEP_LIMIT_MS);
    const cut = () => { stop(); process.exit(1); };
    process.once('SIGINT', cut); process.once('SIGTERM', cut);
    const end = (code) => { clearTimeout(late); process.off('SIGINT', cut); process.off('SIGTERM', cut); stop(); done(code); };
    child.on('error', () => end(127)); child.on('exit', (code) => end(code ?? 137));
  });
}

async function call(get, t, method, file, body) {
  for (let n = 1; ; n += 1) {
    let status = 0;
    try {
      const r = await get(`${t.url}/closed/${t.id}/${file}`, { method, headers: { Authorization: `Bearer ${t.pass}`, ...(body ? { 'Content-Length': String(body.length) } : {}) }, body });
      status = r.status;
      if (r.ok) return Buffer.from(await r.arrayBuffer());
    } catch { /* swallow: the number below says it */ }
    if (n === 3 || (status >= 400 && status < 500)) throw Object.assign(new Error('store'), { said: `the store said ${status}` });
    await new Promise((r) => { setTimeout(r, 5_000 * n); });
  }
}

export async function go({ env = process.env, get = fetch, out = console.log, mac = process.platform === 'darwin' } = {}) {
  const t = ticketOf(env.TICKET);
  if (!t) { out(`${TAG}: no ticket`); return 1; }
  const dir = path.join(env.RUNNER_TEMP, 'closed');
  const [tree, log, said, result] = ['tree', 'words', 'said', 'out'].map((n) => path.join(dir, n));
  for (const n of ['tree', 'home', 'tmp', 'out']) fs.mkdirSync(path.join(dir, n), { recursive: true, mode: 0o700 });
  const pack = open(t.key, `pack ${t.id}`, await call(get, t, 'GET', 'pack'));
  // tar prints the names of what it cannot lay: its words go to the log file too
  const tar = (args, { keep, ...o }) => {
    const fd = fs.openSync(log, 'a');
    try { return spawnSync('tar', args, { maxBuffer: 512 * 1024 * 1024, ...o, stdio: [o.input ? 'pipe' : 'ignore', keep ? 'pipe' : fd, fd] }); } finally { fs.closeSync(fd); }
  };
  let red = tar(['-xzf', '-'], { cwd: tree, input: pack }).status !== 0;
  out(`${TAG}: the pack is ${red ? 'not whole' : 'here'}, ${pack.length} bytes`);
  const steps = red ? [] : fs.readdirSync(path.join(tree, 'steps')).sort();
  for (const [k, file] of steps.entries()) {
    const from = Date.now();
    fs.appendFileSync(log, `\n=== ${file}\n`);
    const code = await play(path.join(tree, 'steps', file), { cwd: tree, env: stepEnv(env, dir, mac), log: said, pid: path.join(dir, 'pid') });
    fs.appendFileSync(log, fs.readFileSync(said));
    out(`${TAG}: step ${k + 1} of ${steps.length}: ${Math.round((Date.now() - from) / 1000)} s, exit ${code}`);
    if (code !== 0) { red = true; break; }
  }
  if (!red) {
    const packed = tar(['-czf', '-', '.'], { cwd: result, keep: true });
    red = packed.status !== 0;
    if (!red) { await call(get, t, 'PUT', 'out', seal(t.key, `out ${t.id}`, packed.stdout)); out(`${TAG}: the result went, ${packed.stdout.length} bytes`); }
  }
  const words = fs.readFileSync(log);
  await call(get, t, 'PUT', 'log', seal(t.key, `log ${t.id}`, words.subarray(-20 * 1024 * 1024)));
  out(`${TAG}: ${red ? 'RED' : 'GREEN'}`);
  return red ? 1 : 0;
}

/** Everything the run laid on the machine goes, also after a fall or a cancel. */
export function wipe({ env = process.env, out = console.log, mac = process.platform === 'darwin' } = {}) {
  const at = [path.join(env.RUNNER_TEMP, 'closed'), ...(mac ? ['Library/Developer/Xcode/DerivedData', 'Library/Caches/org.swift.swiftpm', '.npm'].map((d) => path.join(env.HOME, d)) : [])];
  try { process.kill(-Number(fs.readFileSync(path.join(at[0], 'pid'), 'utf8')), 'SIGKILL'); } catch { /* swallow: no step is left */ }
  for (const d of at) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  const left = at.filter((d) => fs.existsSync(d)).length;
  out(`${TAG}: wiped, ${left} left`);
  return left ? 1 : 0;
}

const verb = { go, wipe }[process.argv[1]?.endsWith('closedRun.mjs') ? process.argv[2] : ''];
if (verb) {
  // the text of an error may quote a step, a name or an address: only words of this file are said
  const fall = (e) => { console.log(`${TAG}: stopped: ${e?.said ?? 'an error of the wrapper'}`); process.exit(1); };
  process.on('uncaughtException', fall); process.on('unhandledRejection', fall);
  Promise.resolve().then(() => verb()).then((code) => { process.exitCode = code; }, fall);
}
