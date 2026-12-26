// What a browser says by itself when a walk holds the air off: a request it could not make, a part of the app it could not fetch.
// Such a line is kept in the evidence under a name of its own and is no page error of the app.
const HELD = /access control checks|dynamically imported module|Importing a module script failed/;

/** Takes those lines out of `pageErrors` (in place: the listeners hold the same list) and keeps them as `airErrors`. */
export function takeAirErrors(out: { pageErrors: string[]; airErrors?: string[] }): string[] {
  const held = out.pageErrors.filter((e) => HELD.test(e));
  out.airErrors = [...(out.airErrors ?? []), ...held];
  out.pageErrors.splice(0, out.pageErrors.length, ...out.pageErrors.filter((e) => !HELD.test(e)));
  return out.pageErrors;
}
