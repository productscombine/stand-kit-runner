// What a browser says by itself when a walk holds the air off: a request it could not make, a part of the app it could not fetch.
// Such a line is kept in the evidence under a name of its own and is no page error of the app.
// The start of the browser's own sentence is named too: a long address pushes its end («… due to access control checks.») out of the
// 200 characters a walk keeps.
export const HELD = /access control checks|(?:Fetch API|XMLHttpRequest) cannot load |dynamically imported module|Importing a module script failed/;

/**
 * Takes those lines out of `pageErrors` (in place: the listeners hold the same list) and keeps them as `airErrors`. `airHeld` =
 * this part of the walk did hold the air off; in any other part a file of the app that does not load is an error of the app.
 */
export function takeAirErrors(out: { pageErrors: string[]; airErrors?: string[] }, airHeld: boolean): string[] {
  if (!airHeld) return out.pageErrors;
  const held = out.pageErrors.filter((e) => HELD.test(e));
  out.airErrors = [...(out.airErrors ?? []), ...held];
  out.pageErrors.splice(0, out.pageErrors.length, ...out.pageErrors.filter((e) => !HELD.test(e)));
  return out.pageErrors;
}

/** How long after the page began to leave a line of its cut call may still come. */
export const LEAVE_MS = 5000;
/**
 * What a browser says by itself with nothing broken: the notice of a size observer whose answer waits for the next frame (the app's own
 * report service drops the same words), and in WebKit a call the page had under way when it left («due to access control checks»). The
 * second is let go for the events of the device only, and only right after a leave: an event with no answer stays in the buffer and is
 * sent again under its id, so nothing is lost. The same words with no leave, or for another address, are an error.
 */
export function browserSaid(text: string, sinceLeaveMs: number): boolean {
  if (/^(?:Error: )?ResizeObserver loop (?:completed with undelivered notifications|limit exceeded)\.?$/.test(text)) return true;
  return sinceLeaveMs >= 0 && sinceLeaveMs <= LEAVE_MS && /Fetch API cannot load \S*\s?\S*\/api\/v1\/install-telemetry due to access control checks/.test(text);
}
