// The clock walk (../clockWalk.ts) on the APK: the clock of the emulator itself is moved (automatic time off, the date set as root, put back
// after each story and after a red); the second device is a desktop browser on the site of the same release. Output last-clock-apk.json.
import { test } from '../shard';
import { clockWalk, type Phone } from '../clockWalk';
import { adb } from './android';
import { J } from './common';
import { api, device, go, seedClient, uniq, airplane, OW, DIR } from './newRowsKit';

const sh = (c: string): string => adb('shell', c).trim();
let autoTime = '';
function moveClock(minutes: number): void {
  if (!autoTime) autoTime = sh('settings get global auto_time') === '0' ? '0' : '1';
  sh('settings put global auto_time 0');
  sh(`su 0 date @${Math.round(Date.now() / 1000) + minutes * 60}`);
  const off = (Number(sh('date +%s')) - Date.now() / 1000) / 60;
  if (Math.abs(off - minutes) > 2) throw new Error(`the clock of the phone was not moved: it stands ${off.toFixed(1)} min off, asked ${minutes}`);
}
function restoreClock(): void {
  if (!autoTime) return;
  try { moveClock(0); sh(`settings put global auto_time ${autoTime}`); } catch (e) { console.log('NOTE the clock could not be put back: ' + String(e).slice(0, 150)); }
}
test.afterEach(() => { restoreClock(); try { airplane(false); } catch { /* the phone is gone */ } });

test('the clock of the phone between two words of one checklist item', { tag: ['@screens-orders', '@app-core'] }, async () => {
  test.setTimeout(3_000_000);
  const out: any = { what: 'last-clock', sha: process.env.P14_SHA ?? '', startedAt: new Date().toISOString(), checks: [], notes: [], pageErrors: [], http: [] };
  const phone: Phone = {
    name: 'apk', dir: DIR, photo: J, studioId: OW.studioId, api, seedClient, uniq, go,
    open: (again) => device(out, { reopen: again }),
    second: () => device(out, { second: true }),
    network: async (on) => { airplane(!on); },
    moveClock: async (minutes) => { moveClock(minutes); },
    restoreClock: async () => { restoreClock(); },
  };
  await clockWalk(phone, out);
});
