// pass-1-4-b7-full-apk: the queue runner (the .sh runners of build 2 as one file). node --experimental-strip-types passRun.ts <item>...
//   boot                      restart the run's emulator (ANDROID_SERIAL) with -gpu host, 100 s settle, install PASS_APK
//   seed                      fresh studios for the class window, phone, draft and body items (-> <out>/fresh.json)
//   flows:<phase>[:case[:alias]] | new:<what> | phone:<what>:<alias> | crawl | race | bodies:<alias>
// Every spec item runs once per width of the kit's loop (../widths.ts: own, 320, 412; KIT_WIDTHS limits it), one
// playwright process each, its evidence in <out>/w<width> (own: <out>). The narrow crawl (narrow:..., wm density) is
// folded into that loop and gone (kit-merge-1-4-p3-2212; ../RUN.md «The width loop»).
// A leading «+» keeps the app state (no pm clear). Env: see common.ts, plus P58_PORT, PASS_APK.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { HERE, DIR, ADB, SER, APK } from './common.ts';
import { parseWidths, widthArg, widthLabel } from '../widths.ts';
// the items, the fresh studios and what is done to the app between items: one list with the groups of the release checks
import { APP_CLEAR, APP_GRANTS, APP_NETWORK, APP_START, FRESH_ALIASES, PKG, SEAT_ALIAS, SIGN_UP_PAUSE_MS, passItem } from '../groups.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (s: string) => { const l = `${new Date().toISOString()} ${s}`; console.log(l); fs.appendFileSync(path.join(DIR, 'run.log'), l + '\n'); };
const adb = (...a: string[]) => execFileSync(ADB, ['-s', SER, ...a], { encoding: 'utf8', timeout: 180_000, maxBuffer: 1e8 });
// the emulator of THIS run only (ANDROID_SERIAL); another run's emulator is never touched
const alive = () => new RegExp(SER + '\\s+device').test(execFileSync(ADB, ['devices'], { encoding: 'utf8' }));
// an adb server restarted by something else scans ports up to 5585 only, so a live emulator-5586 drops off its list:
// tell the server about it (the message the emulator itself sends at start), before any restart
const reRegister = () => new Promise<void>((done) => {
  const msg = 'host:emulator:' + (Number(SER.split('-')[1]) + 1);
  const s = net.connect(5037, '127.0.0.1', () => s.write(msg.length.toString(16).padStart(4, '0') + msg));
  const end = () => { s.destroy(); setTimeout(done, 3000); };
  s.on('error', end); setTimeout(end, 1500);
});
const online = () => { try { adb('shell', 'ping', '-c', '1', '-W', '5', '1.1.1.1'); return true; } catch { return false; } };
const booted = () =>{ try { return adb('shell', 'getprop', 'sys.boot_completed').trim() === '1'; } catch { return false; } };

async function startEmulator() {
  const exe = path.join(process.env.ANDROID_HOME || '', 'emulator', 'emulator.exe');
  // PASS_AVD: the AVD of this laptop (a run's laptop may have izzi-promo only); -memory 2048 is the rule for a run's emulator
  spawn(exe, ['-avd', process.env.PASS_AVD || 'izzi-dev-36', '-port', SER.split('-')[1], '-read-only', '-memory', '2048','-no-window', '-no-snapshot-save', '-no-boot-anim', '-dns-server', '1.1.1.1,8.8.8.8', '-gpu', 'host'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  for (let i = 0; i < 60 && !booted(); i++) await sleep(4000);
  log('emulator booted=' + booted() + ', settle 100 s');
  await sleep(100_000);
}
const grants = () => { for (const c of APP_GRANTS) adb(...c); };
const appStart = async () => { adb(...APP_START); await sleep(12_000); };

async function boot() {
  if (alive()) { try { adb('emu', 'kill'); } catch { /* gone */ } for (let i = 0; i < 30 && alive(); i++) await sleep(2000); await sleep(5000); }
  await startEmulator();
  try { adb('uninstall', PKG); } catch { log('no old install'); }
  // a «System UI is not responding» dialog holds the focus and swallows Back and taps (build 8 run): no system error dialogs on the run's read-only emulator
  adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1');
  // an external link opens Chrome's first run over the app and the WebView stops answering CDP: the explorer hung there (build 8 run)
  adb('shell', 'pm', 'disable-user', '--user', '0', 'com.android.chrome');
  adb('install', '-r', APK); grants(); await appStart();
  log('installed: ' + (adb('shell', 'dumpsys', 'package', PKG).match(/version(Name|Code)=\S+/g) ?? []).join(' '));
}

const freshFile = path.join(DIR, 'fresh.json');
const fresh = (): Record<string, string> => { try { return JSON.parse(fs.readFileSync(freshFile, 'utf8')); } catch { return {}; } };
const node = (file: string, args: string[] = []) => spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', path.join(HERE, file), ...args], { encoding: 'utf8', timeout: 300_000 });

async function seed() {
  for (const a of FRESH_ALIASES) {
    if (fresh()[a]) continue;
    const r = node('passFresh.ts');
    const id = (r.stdout || '').trim().split('\n').pop()?.split(' ')[0] ?? '';
    if (r.status !== 0 || !/^[a-z0-9]+(-[a-z0-9]+)+$/.test(id)) { log(`seed ${a} FAILED: ${(r.stderr || r.stdout).slice(-300)}`); await sleep(SIGN_UP_PAUSE_MS); continue; }
    if (a === SEAT_ALIAS) { const s = node('passSeat.ts', [id]); fs.appendFileSync(path.join(DIR, 'seat.out'), s.stdout + s.stderr); if (s.status !== 0) log('seat2 seed FAILED'); }
    fs.writeFileSync(freshFile, JSON.stringify({ ...fresh(), [a]: id }, null, 1));
    log(`seed ${a} ${id}`);
    await sleep(SIGN_UP_PAUSE_MS);
  }
}

async function freshOf(alias = '') {
  for (let i = 0; i < 90 && !fresh()[alias]; i++) await sleep(10_000);
  if (!fresh()[alias]) throw new Error('no fresh studio for ' + alias);
  return fresh()[alias];
}

async function item(raw: string) {
  if (raw === 'boot') return boot();
  if (raw === 'seed') return seed();
  const { keep, item: it, kind, spec: file, env, fresh: alias } = passItem(raw);
  if (kind === 'bodies') { const r = node(file, [await freshOf(alias)]); fs.writeFileSync(path.join(DIR, 'bodies.out'), r.stdout + r.stderr); log('exit ' + r.status + ' ' + it); return; }
  const e: Record<string, string> = { SPEC: file, ...env };
  if (kind === 'flows') e.FRESH = alias ? await freshOf(alias) : '';
  else if (kind === 'phone') e.FRESH = await freshOf(alias);
  else if (kind === 'g') e.P14_TAG += process.env.P14_RUN ?? '';
  for (const w of parseWidths()) await spec(keep, { ...e, KIT_WIDTHS: widthArg(w) }, `${it.replace(/:+/g, '-')}-${widthLabel(w)}`);
}

/** One spec item at one width: its own playwright process (the width loop, ../shard.ts). */
async function spec(keep: boolean, e: Record<string, string>, name: string) {
  for (let n = 1; n <= 2; n++) {
    if (!alive()) { await reRegister(); }
    if (!alive()) { log('emulator gone, restarting'); await startEmulator(); }
    for (const c of APP_NETWORK) adb(...c); await sleep(4000);
    // a just-booted emulator can hold a Wi-Fi with no IPv4 default route: «connected», and the app says «Сервер не отвечает»
    for (let i = 0; i < 3 && !online(); i++) { log('no network on the emulator, Wi-Fi off and on'); adb('shell', 'svc', 'wifi', 'disable'); await sleep(4000); adb('shell', 'svc', 'wifi', 'enable'); await sleep(12_000); }
    if (!keep) for (const c of APP_CLEAR) adb(...c);
    await appStart();
    log(`start ${name} try ${n}`);
    const cli = path.resolve(HERE, '../../../../node_modules/@playwright/test/cli.js');
    const out = fs.openSync(path.join(DIR, `run-${name}.out`), 'w');
    const r = spawnSync(process.execPath, [cli, 'test', '-c', 'playwright.config.ts'], { cwd: HERE, env: { ...process.env, ...e, PASS_PW_OUT: path.join(DIR, 'pw', name) }, stdio: ['ignore', out, out], timeout: 1_900_000 });
    fs.closeSync(out);
    log(`exit ${r.status} ${name}` + (alive() ? '' : ' (EMULATOR DIED)'));
    if (alive()) break;
  }
}

for (const it of process.argv.slice(2)) {
  try { await item(it); } catch (err: any) { log(`ERROR ${it} ${String(err?.message ?? err).slice(0, 300)}`); }
}
log('QUEUE DONE ' + process.argv.slice(2).join(' '));
