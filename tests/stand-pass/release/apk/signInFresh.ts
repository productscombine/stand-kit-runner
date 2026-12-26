// release 1.5 build 3 on the APK: the app must stay up for 60 s after the FIRST sign-in on a fresh install (2 of 20 cloud emulators
// saw it close by itself). N times (P16_N, default 10): pm clear, start, sign in by the app's own form, look with pidof for
// 60 s; a native permission dialog is answered (allow and deny in turn). If the process is gone, the crash log and the exit
// info are kept. Output <STAND_PASS_OUT>/signin-fresh-apk.json.
import fs from 'node:fs';
import { test } from '../shard';
import { account, PAIR_OWNER } from '../accounts';
import { outDir } from '../../standPass';
import { adb, openWebView, sessionEmail, PKG, ACTIVITY } from './android';

const N = Number(process.env.P16_N || 10);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const sh = (c: string) => { try { return adb('shell', c); } catch (e: any) { return String(e?.stdout ?? ''); } };
const pid = () => sh(`pidof ${PKG}`).trim();

/** Press a button of a native dialog by its text (uiautomator sees native windows, the CDP page does not). */
function pressNative(words: RegExp): string | null {
  sh('uiautomator dump /sdcard/ui.xml');
  const xml = sh('cat /sdcard/ui.xml');
  for (const m of xml.matchAll(/<node [^>]*text="([^"]*)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)) {
    if (!words.test(m[1])) continue;
    sh(`input tap ${(Number(m[2]) + Number(m[4])) / 2} ${(Number(m[3]) + Number(m[5])) / 2}`);
    return m[1];
  }
  return null;
}

test('signin fresh apk', { tag: ['@screens-auth', '@app-auth'] }, async () => {
  test.setTimeout(30 * 60_000);
  const dir = outDir().replace(/\\/g, '/');
  const me: any = account(PAIR_OWNER);
  const out: any = { startedAt: new Date().toISOString(), checks: [] };
  const save = () => fs.writeFileSync(`${dir}/signin-fresh-apk.json`, JSON.stringify(out, null, 1));
  for (let n = 1; n <= N; n++) {
    const r: any = { n, name: `sign-in ${n} on a fresh app`, seen: [] };
    sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`); sh('logcat -c'); sh('logcat -b crash -c');
    sh(`am start -n ${PKG}/${ACTIVITY}`); await sleep(8000);
    try {
      const { browser, p } = await openWebView();
      p.setDefaultTimeout(30_000);
      await p.getByPlaceholder('Логин').waitFor({ state: 'visible', timeout: 60_000 });
      await p.getByPlaceholder('Логин').fill(me.email); await p.getByPlaceholder('Пароль').fill(me.password);
      const press = async () => { await p.getByRole('button', { name: 'Войти' }).click(); r.clickedAt = Date.now(); };
      await press();
      // the stand's sign-in answers «busy» under many machines: pressed again as a person does, the minute is counted from the press that went in
      for (r.presses = 1; r.presses < 4; r.presses += 1) { await sleep(12_000); if (!pid() || (await p.evaluate(() => location.pathname).catch(() => '')) !== '/login') break; await sleep(r.presses * 5000); await press(); }
      for (const at of [3, 8, 15, 25, 40, 60]) {
        await sleep(Math.max(0, at * 1000 - (Date.now() - r.clickedAt)));
        const focus = sh('dumpsys window').match(/mCurrentFocus=Window\{[^}]*\}/)?.[0] ?? '';
        if (/permissioncontroller|GrantPermissions/i.test(focus)) r.dialog = `${at}s ${pressNative(n % 2 ? /^(Разрешить|Allow)$/ : /^(Запретить|Don.t allow|Отклонить)$/) ?? 'button not found'}`;
        r.seen.push({ at, pid: pid(), focus: focus.slice(-90) });
        if (!r.seen.at(-1).pid) break;
      }
      r.url = pid() ? await p.evaluate(() => location.pathname).catch((e) => 'ERR ' + String(e).slice(0, 80)) : '';
      r.signedIn = pid() ? (await sessionEmail(p)) === me.email : false;
      await browser.close().catch(() => {});
    } catch (e: any) { r.error = String(e?.message ?? e).slice(0, 300); }
    r.alive = !!pid();
    if (!r.alive) {
      fs.writeFileSync(`${dir}/signin-fresh-${n}-crash.txt`, sh('logcat -b crash -d'));
      fs.writeFileSync(`${dir}/signin-fresh-${n}-exit-info.txt`, sh(`dumpsys activity exit-info ${PKG}`));
      fs.writeFileSync(`${dir}/signin-fresh-${n}-logcat.txt`, sh('logcat -d -t 1500'));
    }
    r.looks = r.seen; r.seen = `alive ${r.alive}, signed in ${r.signedIn}, at ${r.url || 'nowhere'}, last window ${r.looks.at(-1)?.focus ?? 'none'}`;
    r.result = r.error ? 'CNC' : r.alive && r.signedIn ? 'PASS' : 'FAIL';
    out.checks.push(r); save();
    console.log('CHK', r.result, `signin ${n}`, JSON.stringify({ alive: r.alive, signedIn: r.signedIn, presses: r.presses, url: r.url, dialog: r.dialog, error: r.error }));
  }
});
