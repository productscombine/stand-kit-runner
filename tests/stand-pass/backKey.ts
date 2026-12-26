// kit-red-groups-1-5-2612: the Back of Android as a person presses it, for every walk of the app. An open keyboard takes the first
// press, and a window of the system over the app (a «not responding» of another program) takes it too: on the laptop's emulator
// neither is there, on a rented machine both are. The keyboard is closed first; what stood on top is told, so a red names it.
type Adb = (...a: string[]) => string;

export type BackAnswer = { keyboard: boolean; focus: string };
export const PRINT_SCREEN = /printspooler/;
/** The phone's home screen, and how many seconds it may keep the keys from an app that is already open. */
export const HOME_SCREEN = /launcher/i;
export const HOME_LOOKS = 15;

const focusOf = (adb: Adb): string => (/mCurrentFocus=[^\n]*/.exec(adb('shell', 'dumpsys', 'window')) ?? [''])[0].slice(0, 140).trim();

export async function pressBack(adb: Adb, sleep: (ms: number) => Promise<void>): Promise<BackAnswer> {
  const keyboard = /mInputShown=true/.test(adb('shell', 'dumpsys', 'input_method'));
  if (keyboard) { adb('shell', 'input', 'keyevent', '4'); await sleep(1_500); }
  // the home screen may hold the keys for a moment while the app is already drawn over it: Back pressed then goes to nobody
  let focus = focusOf(adb);
  for (let i = 0; i < HOME_LOOKS && HOME_SCREEN.test(focus); i++) { await sleep(1_000); focus = focusOf(adb); }
  adb('shell', 'input', 'keyevent', '4');
  return { keyboard, focus };
}

/** Looks, and the pause before each Back: the print screen takes no Back until its preview is drawn. */
export const PRINT_LOOKS = 9;
export const PRINT_PAUSE_MS = 7_000;

/** The system's print screen left with Back. Returns the window on top at the end and how many presses it took. */
export async function leavePrintScreen(adb: Adb, sleep: (ms: number) => Promise<void>, top: () => string): Promise<{ top: string; presses: number }> {
  let now = top();
  let presses = 0;
  while (PRINT_SCREEN.test(now) && presses < PRINT_LOOKS) {
    await sleep(PRINT_PAUSE_MS);
    adb('shell', 'input', 'keyevent', '4'); presses++;
    await sleep(3_000);
    now = top();
  }
  return { top: now, presses };
}
