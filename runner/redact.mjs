// What a public log may say (tests-parallel-ci-2112). Playwright prints the values it filled into a form when a step fails, so
// a walk's own output never reaches the log; the few lines a job prints go through here first. Pure.
const EMAIL = /[^\s"'«»<>()=:,;]+@[^\s"'«»<>()=:,;]+\.[a-z]{2,}/gi;
const JWT = /eyJ[\w-]{5,}(?:\.[\w-]+){0,2}/g;

/** `text` with every known value, e-mail address and token replaced by ***. Values under 6 characters are not secrets. */
export function redact(text, secrets = []) {
  let out = String(text ?? '');
  for (const s of [...new Set(secrets.map(String))].filter((x) => x.length >= 6).sort((a, b) => b.length - a.length)) out = out.replaceAll(s, '***');
  return out.replace(JWT, '***').replace(EMAIL, '***');
}

/** The first line of an error, without colour codes, redacted and cut: the lines under it hold the filled values. */
export const firstLine = (text, secrets = []) =>
  // eslint-disable-next-line no-control-regex
  redact(String(text ?? '').replace(/\u001b\[[0-9;]*m/g, '').split('\n').find((l) => l.trim()) ?? 'no reason given', secrets).trim().slice(0, 200);
