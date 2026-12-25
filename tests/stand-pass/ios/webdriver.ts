// A small W3C WebDriver client over fetch, with the WebdriverIO command names of page.ts WebDriverClient. Two uses: the DRY
// RUN of the iOS kit (a throwaway chromedriver and headless Chrome stand in for Appium and the simulator; never a result),
// and Appium itself when the runner has no WebdriverIO. Nothing here holds a key: the server address comes from the env.
import type { WebDriverClient } from './page';

export type W3cSession = WebDriverClient & { sessionId: string; deleteSession(): Promise<unknown>; getContexts(): Promise<string[]>; switchContext(name: string): Promise<unknown> };
type Fetch = (url: string, init: { method: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; json(): Promise<any> }>;

/** Opens a session on a W3C server (chromedriver, Appium) and returns the client. `fetchImpl` is the test's stand-in. */
export async function w3cSession(server: string, capabilities: Record<string, unknown>, fetchImpl: Fetch = fetch as unknown as Fetch): Promise<W3cSession> {
  const base = server.replace(/\/$/, '');
  const call = async (method: string, path: string, body?: unknown): Promise<any> => {
    const r = await fetchImpl(`${base}${path}`, { method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j?.value?.error) throw new Error(`webdriver ${method} ${path}: ${r.status} ${j?.value?.error ?? ''} ${String(j?.value?.message ?? '').split('\n')[0].slice(0, 200)}`);
    return j.value;
  };
  const created = await call('POST', '/session', { capabilities: { alwaysMatch: capabilities } });
  const id = created.sessionId;
  const s = (path: string) => `/session/${id}${path}`;
  const el = (eid: string, path = '') => s(`/element/${eid}${path}`);
  await call('POST', s('/timeouts'), { script: 120_000 });
  return {
    sessionId: id,
    navigateTo: (url) => call('POST', s('/url'), { url }),
    getUrl: () => call('GET', s('/url')),
    refresh: () => call('POST', s('/refresh'), {}),
    back: () => call('POST', s('/back'), {}),
    executeScript: (script, args) => call('POST', s('/execute/sync'), { script, args }),
    executeAsyncScript: (script, args) => call('POST', s('/execute/async'), { script, args }),
    elementClick: (eid) => call('POST', el(eid, '/click'), {}),
    elementClear: (eid) => call('POST', el(eid, '/clear'), {}),
    elementSendKeys: (eid, text) => call('POST', el(eid, '/value'), { text }),
    getElementText: (eid) => call('GET', el(eid, '/text')),
    getElementAttribute: (eid, name) => call('GET', el(eid, `/attribute/${encodeURIComponent(name)}`)),
    getElementProperty: (eid, name) => call('GET', el(eid, `/property/${encodeURIComponent(name)}`)),
    isElementDisplayed: (eid) => call('GET', el(eid, '/displayed')),
    isElementEnabled: (eid) => call('GET', el(eid, '/enabled')),
    takeScreenshot: () => call('GET', s('/screenshot')),
    performActions: (actions) => call('POST', s('/actions'), { actions }),
    releaseActions: () => call('DELETE', s('/actions')),
    getContexts: () => call('GET', s('/contexts')),
    switchContext: (name) => call('POST', s('/context'), { name }),
    deleteSession: () => call('DELETE', s('')),
  };
}
