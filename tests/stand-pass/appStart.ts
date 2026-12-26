// kit-app-start-looked-at-2612: a walk attaches to a RUNNING app, and after `pm clear` one `am start` may leave none (15 of 48 steps of run 51898902488
// ended so in 18 s, with nothing walked). Every start of a walk is followed by openWebView, so it looks here: the process AND its WebView socket.
// None = the app is started again, and the line says why the last process ended. A crash is a fault of the app: it is never hidden by a new start.

type Adb = (...a: string[]) => string;
export type AppUpDeps = { sleep?: (ms: number) => Promise<void>; say?: (line: string) => void };

/** One look a second; how many looks a start is given; how many starts the walk makes by itself; what the page is given after such a start. */
export const LOOK_MS = 1_000;
export const LOOKS = 25;
export const STARTS = 3;
export const SETTLE_MS = 10_000;
/** An older end of the process belongs to a step before. */
export const CRASH_FRESH_MS = 120_000;

/** The newest end of the app's process as Android tells it (`dumpsys activity exit-info`, Android 11+). null = it tells none. */
export function lastExit(text: string): { at: number; reason: string; crash: boolean } | null {
  const first = /ApplicationExitInfo #0:([\s\S]*?)(?=ApplicationExitInfo #1:|$)/.exec(text)?.[1] ?? '';
  const reason = /\breason=(\d+) \((.*?)\) sub/.exec(first) ?? /\breason=(\d+)(?: \(([^)]*)\))?/.exec(first);
  if (!reason) return null;
  const at = Date.parse((/timestamp=(\d{4}-\d\d-\d\d [\d:]{8})/.exec(first)?.[1] ?? '').replace(' ', 'T') + 'Z');
  const about = /description=(.*?)(?= state=| trace=|\r?\n|$)/.exec(first)?.[1]?.trim();
  // 4 = a crash, 5 = a native crash, 6 = «not responding»
  return { at, reason: `${reason[2] ?? ''} (${reason[1]})${about && about !== 'null' ? ` ${about}` : ''}`.trim(), crash: /^[456]$/.test(reason[1]) };
}

/** The pid of the app once its WebView can be driven. Throws APP-CRASHED on a fresh crash and NO-PROCESS when no start helped. */
export async function appUp(adb: Adb, { pkg, activity }: { pkg: string; activity: string }, deps: AppUpDeps = {}): Promise<string> {
  const { sleep = (ms) => new Promise((r) => { setTimeout(r, ms); }), say = (line) => console.log(line) } = deps;
  let broken = '';
  // `pidof` of no process ends with 1, which is an answer; a device that does not answer is named at the end
  const sh = (cmd: string): string => { try { return adb('shell', cmd); } catch (e: any) { broken = String(e?.stderr || e?.message || e).trim().split(/\r?\n/).at(-1) ?? ''; return String(e?.stdout ?? ''); } };
  const up = (): string => {
    const pid = sh(`pidof ${pkg}`).trim().split(/\s+/)[0];
    return pid && new RegExp(`webview_devtools_remote_${pid}\\s*$`, 'm').test(sh('cat /proc/net/unix')) ? pid : '';
  };
  const look = async (): Promise<string> => {
    for (let i = 0; i < LOOKS; i++) { const pid = up(); if (pid) return pid; await sleep(LOOK_MS); }
    return '';
  };
  let pid = await look();
  let why = '';
  for (let n = 1; !pid && n <= STARTS; n++) {
    const exit = lastExit(sh(`dumpsys activity exit-info ${pkg}`));
    const now = Date.parse(sh("date '+%Y-%m-%dT%H:%M:%SZ'").trim());
    if (exit?.crash && now - exit.at < CRASH_FRESH_MS) throw new Error(`APP-CRASHED: ${pkg}: ${exit.reason}`);
    why = `${sh(`pidof ${pkg}`).trim() ? 'the process has no WebView socket' : 'no process'}, its last end: ${exit?.reason ?? 'not told'}`;
    say(`APP START AGAIN ${n}/${STARTS}: ${why}`);
    broken = '';
    sh(`am force-stop ${pkg}`); await sleep(2_000);
    sh(`am start -W -n ${pkg}/${activity}`);
    pid = await look();
    if (pid) await sleep(SETTLE_MS);
  }
  if (!pid) throw new Error(`NO-PROCESS: ${pkg} did not start in ${STARTS} more starts (${why}${broken ? `; adb: ${broken}` : ''})`);
  return pid;
}
