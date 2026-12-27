// kit-phone-windows-off-2712: what the PHONE says of a step, beside what the walk says. A window of the system over the app (a «not
// responding» of any program) takes the Back and the taps a walk sends through adb, and the walk then only sees a screen that did
// not change. So the runner of a group asks the phone itself: which programs stopped answering or crashed since the last look, and,
// under a red step, which window holds the keys. Program names and Android's own reasons only: nothing a walk typed.
type Read = (...args: string[]) => string;

export const PHONE_LINES = 4;

/** «12-27 14:12:03 not responding: com.android.systemui (Input dispatching timed out)» out of one line of the events buffer. */
export function eventLine(raw: string): string {
  const m = /^(\d\d-\d\d [\d:]{8})\S*\s+\w\/(am_anr|am_crash)\s*\(\s*\d+\):\s*\[(.*)\]\s*$/.exec(raw.trim());
  if (!m) return '';
  const f = m[3].split(',');
  // am_anr: user, pid, program, flags, reason; am_crash: pid, user, program, flags, exception, message, file, line (the message is left out)
  const what = m[2] === 'am_anr' ? `not responding: ${f[2]} (${f.slice(4).join(',').trim()})` : `crashed: ${f[2]} (${f[4]})`;
  return `${m[1]} ${what}`.slice(0, 220);
}

/** Looks at the phone after a step. `seen` holds the lines told before, so each is told once. */
export function phoneSaid(read: Read, seen: Set<string>, red: boolean): string[] {
  const ask: Read = (...a) => { try { return read(...a); } catch { return ''; } };
  const all = ask('logcat', '-b', 'events', '-d', '-v', 'time', '-s', 'am_anr:V', 'am_crash:V').split(/\r?\n/).map(eventLine).filter(Boolean);
  const fresh = all.filter((l) => !seen.has(l));
  for (const l of fresh) seen.add(l);
  const out = fresh.slice(-PHONE_LINES);
  if (red) out.push(`the keys go to: ${/mCurrentFocus=[^\r\n]*/.exec(ask('shell', 'dumpsys', 'window'))?.[0].slice(0, 160).trim() ?? 'not told'}`);
  return out;
}
