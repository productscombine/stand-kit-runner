// The stand's sign-in service says «busy» for some seconds when many machines walk at once: the server then refuses a request before it
// does anything (503 auth_unavailable) and names the pause. The app waits and asks again; the walk's own requests do the same.
const TRIES = 5;

export async function fetchAgain(url: string, init: RequestInit): Promise<Response> {
  for (let i = 1; ; i += 1) {
    const r = await fetch(url, init);
    if (r.status !== 503 || i === TRIES) return r;
    const said: any = await r.clone().json().catch(() => null);
    if (said?.error !== 'auth_unavailable') return r;
    await new Promise((done) => setTimeout(done, (Number(said.retryAfterSec) || 5) * 1000));
  }
}
