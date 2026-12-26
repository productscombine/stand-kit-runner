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
