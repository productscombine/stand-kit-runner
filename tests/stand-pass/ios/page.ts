// The iOS target of the kit (kit-ios-target-2112, CPO 874 tests-parallel-2112 step 4). Playwright cannot attach to a
// WKWebView, so the SAME specs walk the iOS app through this shim: the subset of the Playwright Page / Locator / Keyboard /
// Mouse / Response API the specs and their walk helpers really use (found by a type scan of the spec files:
// scripts/screen-cases-ios.mjs `api`, held by scripts/screenCasesIos.test.mjs), implemented over a W3C WebDriver session in
// the WEBVIEW context of the simulator app (Appium XCUITest, WebdriverIO client: tests/stand-pass/ios/appium.ts).
//
// How each part maps (the unit test drives every one against a stub WebDriver):
//   locators    one in-page resolver (RESOLVE below) run by executeScript: css, xpath=, getByRole (implicit roles and a
//               plain accessible name), getByText, getByPlaceholder, getByLabel, getByTestId, filter, first/last/nth,
//               or (either side: the visible matches of both first, in document order, then the hidden ones);
//               it returns element references, and each action then names the element by its id
//   click       elementClick after the element is visible and enabled (retried until the timeout, like Playwright)
//   fill        elementClear + elementSendKeys (an empty value: clear, then one input event so React reads it)
//   text        innerText = getElementText; textContent, evaluate and evaluateAll = executeScript / executeAsyncScript
//   visible     Playwright's own rule read in the page (SEEN below), never the driver's isElementDisplayed; enabled = isElementEnabled; inputValue = getElementProperty(value)
//   goto        navigateTo (a path is read against the app's own origin, capacitor://localhost); reload = refresh
//   screenshot  takeScreenshot (the device screen), written to the path given
//   keyboard    performActions (key); mouse.click performActions (pointer at viewport x, y)
//   url()       Playwright's url() is synchronous, so the shim keeps the URL it read after every action (getUrl)
// What WebDriver cannot do on a WKWebView (a file chooser, a download, a second context, the offline switch, the network
// read, an OS permission, the Android shell) throws IosNeeds with its kind: the spec stands in tests/stand-pass/ios/
// targets.ts as «needs: <kind>», never a silent skip. Page.off and Locator.scrollIntoViewIfNeeded are there for ios/
// signin.ts (the sign-out of android.ts); no spec calls them, so they are not in the list.
import fs from 'node:fs';
import { LOOK, eyeIos, eyeIosPage, type Seen } from '../release/eye.ts';

/** The W3C element reference key, and the JSONWire one some drivers still answer with. */
export const ELEMENT_KEY = 'element-6066-11e4-a52e-4f735466cecf';
export type ElementRef = Record<string, string>;
export const elementId = (ref: unknown): string => {
  const r = ref as Record<string, string> | null;
  const id = r?.[ELEMENT_KEY] ?? r?.ELEMENT;
  if (!id) throw new Error(`ios shim: not an element reference: ${JSON.stringify(ref)?.slice(0, 120)}`);
  return id;
};

/**
 * The WebDriver calls the shim makes: the W3C protocol commands under their WebdriverIO names, so a WebdriverIO `remote()`
 * session (Appium XCUITest) is one as it is, and so is the small fetch client of the dry run (tests/stand-pass/ios/webdriver.ts).
 */
export interface WebDriverClient {
  navigateTo(url: string): Promise<unknown>;
  getUrl(): Promise<string>;
  refresh(): Promise<unknown>;
  back(): Promise<unknown>;
  executeScript(script: string, args: unknown[]): Promise<unknown>;
  executeAsyncScript(script: string, args: unknown[]): Promise<unknown>;
  elementClick(id: string): Promise<unknown>;
  elementClear(id: string): Promise<unknown>;
  elementSendKeys(id: string, text: string): Promise<unknown>;
  getElementText(id: string): Promise<string>;
  getElementAttribute(id: string, name: string): Promise<string | null>;
  getElementProperty(id: string, name: string): Promise<unknown>;
  isElementDisplayed(id: string): Promise<boolean>;
  isElementEnabled(id: string): Promise<boolean>;
  takeScreenshot(): Promise<string>;
  performActions(actions: unknown[]): Promise<unknown>;
  releaseActions(): Promise<unknown>;
}

/**
 * A step WebDriver cannot take on the app WebView. `kind` is a key of IOS_NEEDS (scripts/screen-cases-ios.mjs), where its
 * reason and the missing piece are written; the spec that reaches it stands as «needs» in targets.ts.
 */
export class IosNeeds extends Error {
  constructor(readonly kind: string, readonly member: string) {
    super(`ios needs ${kind}: ${member} has no WebDriver equivalent on the app WebView (tests/stand-pass/ios/targets.ts names the missing piece)`);
    this.name = 'IosNeeds';
  }
}

export class TimeoutError extends Error {
  constructor(message: string) { super(message); this.name = 'TimeoutError'; }
}

// ---------------------------------------------------------------- the members (the scan of the specs, held by the test)

/** The Playwright members the shim implements. The test holds: this list + NEEDS_MEMBERS + RUNNER_MEMBERS = the scan. */
export const SHIM_MEMBERS = Object.freeze([
  'Keyboard.press',
  'Locator.all', 'Locator.allInnerTexts', 'Locator.blur', 'Locator.check', 'Locator.click', 'Locator.count', 'Locator.evaluate',
  'Locator.evaluateAll', 'Locator.fill', 'Locator.filter', 'Locator.first', 'Locator.getAttribute', 'Locator.getByLabel',
  'Locator.getByRole', 'Locator.getByText', 'Locator.innerText', 'Locator.inputValue', 'Locator.isChecked', 'Locator.isDisabled',
  'Locator.isEditable', 'Locator.isEnabled', 'Locator.isVisible', 'Locator.last', 'Locator.locator', 'Locator.nth',
  'Locator.or', 'Locator.selectOption', 'Locator.textContent', 'Locator.waitFor',
  'Mouse.click', 'Mouse.down', 'Mouse.move', 'Mouse.up',
  'Page.addInitScript', 'Page.evaluate', 'Page.getByLabel', 'Page.getByPlaceholder', 'Page.getByRole', 'Page.getByTestId',
  'Page.getByText', 'Page.goBack', 'Page.goto', 'Page.keyboard', 'Page.locator', 'Page.mouse', 'Page.on',
  'Page.reload', 'Page.screenshot', 'Page.setViewportSize', 'Page.url', 'Page.waitForResponse', 'Page.waitForTimeout',
  'Page.waitForURL',
  'Response.ok', 'Response.status', 'Response.url',
]);

/** The members the scan finds that only a needs kind answers: each throws IosNeeds(kind) on the shim. */
export const NEEDS_MEMBERS: Readonly<Record<string, string>> = Object.freeze({
  'Locator.setInputFiles': 'file-pick',
  'Page.waitForEvent': 'download',
  'Download.path': 'download',
  'Download.suggestedFilename': 'download',
  'BrowserContext.waitForEvent': 'external-app',
  'Page.close': 'external-app',
  'Browser.newContext': 'second-context',
  'BrowserContext.browser': 'second-context',
  'BrowserContext.addInitScript': 'second-context',
  'BrowserContext.newPage': 'second-context',
  'BrowserContext.close': 'second-context',
  'Page.context': 'offline',
  'BrowserContext.setOffline': 'offline',
  'BrowserContext.grantPermissions': 'permission-grant',
  'Response.request': 'network-read',
  'Response.text': 'network-read',
  'Response.json': 'network-read',
  'Request.method': 'network-read',
});

/** The members of the test runner itself (Playwright test runs the spec and builds the kit's fixtures; only the page is the shim). */
export const RUNNER_MEMBERS = Object.freeze(['TestType.extend', 'TestType.setTimeout']);

// ---------------------------------------------------------------- the in-page resolver

type Pat = { s: string } | { re: string; f: string };
export type Step =
  | { k: 'css'; s: string }
  | { k: 'xpath'; s: string }
  | { k: 'role'; role: string; name?: Pat; exact?: boolean }
  | { k: 'text'; t: Pat; exact?: boolean }
  | { k: 'placeholder'; t: Pat; exact?: boolean }
  | { k: 'label'; t: Pat; exact?: boolean }
  | { k: 'testid'; t: string }
  | { k: 'hasText'; t: Pat }
  | { k: 'hasNotText'; t: Pat }
  | { k: 'has'; steps: Step[] }
  | { k: 'or'; steps: Step[] }
  | { k: 'nth'; n: number };

const pat = (p: string | RegExp): Pat => (p instanceof RegExp ? { re: p.source, f: p.flags.replace('g', '') } : { s: String(p) });

/**
 * The resolver, as page JavaScript (a plain string: a transpiler never rewrites it). It takes the steps of a locator and
 * returns the matching elements in document order. Hidden here means what Playwright's getByRole skips: display none,
 * visibility hidden, the hidden attribute or aria-hidden on the element or an ancestor.
 */
export const RESOLVE = String.raw`function (steps) {
  var norm = function (s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); };
  var test = function (text, p, exact) {
    var t = norm(text);
    if (p.re !== undefined) return new RegExp(p.re, p.f).test(t);
    return exact ? t === norm(p.s) : t.toLowerCase().indexOf(norm(p.s).toLowerCase()) >= 0;
  };
  var hidden = function (el) {
    for (var e = el; e && e.nodeType === 1; e = e.parentElement) {
      if (e.hidden || e.getAttribute('aria-hidden') === 'true') return true;
      var cs = window.getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden') return true;
    }
    return false;
  };
  var tag = function (el) { return el.tagName.toLowerCase(); };
  var roleOf = function (el) {
    var r = el.getAttribute('role');
    if (r) return r.trim().split(/\s+/)[0];
    var t = tag(el); var type = (el.getAttribute('type') || '').toLowerCase();
    if (t === 'button') return 'button';
    if (t === 'input') {
      if (['button', 'submit', 'reset', 'image'].indexOf(type) >= 0) return 'button';
      if (type === 'checkbox') return 'checkbox';
      if (type === 'radio') return 'radio';
      if (type === 'range') return 'slider';
      if (type === 'number') return 'spinbutton';
      if (type === 'hidden' || type === 'file' || type === 'color' || type === 'date' || type === 'time' || type === 'datetime-local' || type === 'month' || type === 'week') return null;
      if (type === 'search') return 'searchbox';
      return 'textbox';
    }
    if (t === 'textarea') return 'textbox';
    if (t === 'select') return el.multiple || el.size > 1 ? 'listbox' : 'combobox';
    if (t === 'option') return 'option';
    if (t === 'a' && el.hasAttribute('href')) return 'link';
    if (/^h[1-6]$/.test(t)) return 'heading';
    if (t === 'dialog') return 'dialog';
    if (t === 'fieldset' || t === 'details') return 'group';
    if (t === 'section' && (el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby'))) return 'region';
    if (t === 'li') return 'listitem';
    if (t === 'ul' || t === 'ol') return 'list';
    if (t === 'nav') return 'navigation';
    if (t === 'main') return 'main';
    if (t === 'img' && el.getAttribute('alt') !== '') return 'img';
    if (t === 'progress') return 'progressbar';
    if (t === 'table') return 'table';
    if (t === 'tr') return 'row';
    if (t === 'td') return 'cell';
    if (t === 'th') return 'columnheader';
    if (t === 'summary') return 'button';
    return null;
  };
  var FROM_CONTENT = ['button', 'link', 'heading', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'radio', 'checkbox', 'switch', 'cell', 'columnheader', 'row', 'treeitem', 'tooltip', 'listitem'];
  var labelsOf = function (el) {
    var out = [];
    if (el.id) { var ls = document.querySelectorAll('label[for="' + el.id.replace(/"/g, '\\"') + '"]'); for (var i = 0; i < ls.length; i++) out.push(ls[i]); }
    for (var p = el.parentElement; p; p = p.parentElement) if (tag(p) === 'label') out.push(p);
    return out;
  };
  var contentText = function (el) {
    var s = '';
    var walk = function (n) {
      if (n.nodeType === 3) { s += n.nodeValue; return; }
      if (n.nodeType !== 1 || n.getAttribute('aria-hidden') === 'true') return;
      if (tag(n) === 'img') { s += ' ' + (n.getAttribute('alt') || '') + ' '; return; }
      if (['input', 'select', 'textarea'].indexOf(tag(n)) >= 0 && n !== el) return;
      for (var c = n.firstChild; c; c = c.nextSibling) walk(c);
      if (/^(div|p|li|tr|h[1-6]|section|br)$/.test(tag(n))) s += ' ';
    };
    walk(el);
    return norm(s);
  };
  var nameOf = function (el, role) {
    var by = el.getAttribute('aria-labelledby');
    if (by) return norm(by.split(/\s+/).map(function (id) { var x = document.getElementById(id); return x ? contentText(x) : ''; }).join(' '));
    var al = el.getAttribute('aria-label');
    if (al && norm(al)) return norm(al);
    var t = tag(el);
    if (t === 'input' || t === 'select' || t === 'textarea') {
      var type = (el.getAttribute('type') || '').toLowerCase();
      if (t === 'input' && ['button', 'submit', 'reset'].indexOf(type) >= 0) return norm(el.value || (type === 'submit' ? 'Submit' : type === 'reset' ? 'Reset' : ''));
      var ls = labelsOf(el);
      if (ls.length) return norm(ls.map(contentText).join(' '));
      return norm(el.getAttribute('title') || el.getAttribute('placeholder') || '');
    }
    // a button (the app's switch is one) inside or beside its label is named by the label, as a browser does
    if (t === 'button') { var lb = labelsOf(el); if (lb.length) return norm(lb.map(contentText).join(' ')); }
    if (t === 'img') return norm(el.getAttribute('alt') || el.getAttribute('title') || '');
    if (t === 'fieldset') { var lg = el.querySelector('legend'); if (lg) return contentText(lg); }
    if (FROM_CONTENT.indexOf(role) >= 0) { var c = contentText(el); if (c) return c; }
    return norm(el.getAttribute('title') || '');
  };
  var SKIP = { script: 1, style: 1, noscript: 1, head: 1, template: 1, title: 1, meta: 1, link: 1 };
  var under = function (root) { var a = root.querySelectorAll('*'); var out = []; for (var i = 0; i < a.length; i++) if (!SKIP[tag(a[i])]) out.push(a[i]); return out; };
  var byText = function (root, p, exact) {
    var cands = under(root).filter(function (e) {
      var t = tag(e);
      if (t === 'input' && ['button', 'submit', 'reset'].indexOf((e.getAttribute('type') || '').toLowerCase()) >= 0) return test(e.value, p, exact);
      return test(e.textContent, p, exact);
    });
    return cands.filter(function (e) { for (var i = 0; i < cands.length; i++) if (cands[i] !== e && e.contains(cands[i])) return false; return true; });
  };
  var byLabel = function (root, p, exact) {
    var out = [];
    under(root).forEach(function (e) {
      var t = tag(e);
      if (t === 'label' && test(contentText(e), p, exact)) {
        var c = e.htmlFor ? document.getElementById(e.htmlFor) : e.querySelector('button,input,select,textarea');
        if (c) out.push(c);
      } else if (e.hasAttribute('aria-label') && test(e.getAttribute('aria-label'), p, exact)) out.push(e);
      else if (e.hasAttribute('aria-labelledby') && test(nameOf(e, roleOf(e)), p, exact)) out.push(e);
    });
    return out;
  };
  var xpath = function (root, s) {
    var r = document.evaluate(s, root, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null); var out = [];
    for (var i = 0; i < r.snapshotLength; i++) if (r.snapshotItem(i).nodeType === 1) out.push(r.snapshotItem(i));
    return out;
  };
  var run = function (roots, steps) {
    var set = roots;
    steps.forEach(function (s) {
      var next = [];
      var add = function (list) { list.forEach(function (e) { if (next.indexOf(e) < 0) next.push(e); }); };
      if (s.k === 'css') set.forEach(function (r) { add(Array.prototype.slice.call(r.querySelectorAll(s.s))); });
      else if (s.k === 'xpath') set.forEach(function (r) { add(xpath(r, s.s)); });
      else if (s.k === 'role') set.forEach(function (r) { add(under(r).filter(function (e) { var ro = roleOf(e); return ro === s.role && !hidden(e) && (!s.name || test(nameOf(e, ro), s.name, s.exact)); })); });
      else if (s.k === 'text') set.forEach(function (r) { add(byText(r, s.t, s.exact)); });
      else if (s.k === 'placeholder') set.forEach(function (r) { add(under(r).filter(function (e) { return e.hasAttribute('placeholder') && test(e.getAttribute('placeholder'), s.t, s.exact); })); });
      else if (s.k === 'label') set.forEach(function (r) { add(byLabel(r, s.t, s.exact)); });
      else if (s.k === 'testid') set.forEach(function (r) { add(under(r).filter(function (e) { return e.getAttribute('data-testid') === s.t; })); });
      else if (s.k === 'hasText') add(set.filter(function (e) { return test(e.textContent, s.t, false); }));
      else if (s.k === 'hasNotText') add(set.filter(function (e) { return !test(e.textContent, s.t, false); }));
      else if (s.k === 'has') add(set.filter(function (e) { return run([e], s.steps).length > 0; }));
      else if (s.k === 'nth') { var x = s.n < 0 ? set[set.length + s.n] : set[s.n]; if (x) add([x]); }
      else if (s.k === 'or') { add(set); add(run([document], s.steps)); }
      next.sort(function (a, b) { return a === b ? 0 : a.compareDocumentPosition(b) & 4 ? -1 : 1; });
      // or: the first match is the first VISIBLE one of either side (a hidden match of one side never hides the other)
      if (s.k === 'or') next = next.filter(function (e) { return !hidden(e); }).concat(next.filter(hidden));
      set = next;
    });
    return set;
  };
  return run([document], steps).filter(function (e) { return e !== document; });
}`;

/** The page JavaScript that records each fetch and XHR answer (url, status, time) and each page error, once per document. */
export const RECORDER = String.raw`
  if (!window.__izziIos) {
    var rec = window.__izziIos = { net: [], errors: [] };
    var keep = function (url, status) { rec.net.push({ url: String(url), status: Number(status), at: Date.now() }); if (rec.net.length > 400) rec.net.shift(); };
    var f = window.fetch;
    if (f) window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : input && input.url;
      return f.call(this, input, init).then(function (r) { keep(r.url || url, r.status); return r; }, function (e) { keep(url, 0); throw e; });
    };
    var open = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (m, url) { this.__izziUrl = url; return open.apply(this, arguments); };
    var send = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function () { var x = this; x.addEventListener('loadend', function () { keep(x.responseURL || x.__izziUrl, x.status); }); return send.apply(this, arguments); };
    window.addEventListener('error', function (e) { rec.errors.push(String(e.message || e.error || 'error')); });
    window.addEventListener('unhandledrejection', function (e) { rec.errors.push(String(e.reason && e.reason.message || e.reason)); });
  }
  return true;`;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const POLL_MS = 250;
export const DEFAULT_TIMEOUT = 30_000;

/** A JS function (or source) called in the page with its argument(s); the answer comes back through the async callback. */
export const callScript = (fn: unknown, argc: number): string => {
  const src = typeof fn === 'function' ? fn.toString() : `function () { return (${String(fn)}); }`;
  // the arguments of the script itself, kept before the inner function (whose own `arguments` are empty)
  const args = Array.from({ length: argc }, (_, i) => `a[${i}]`).join(', ');
  return `var a = arguments, cb = a[a.length - 1]; Promise.resolve().then(function () { return (${src})(${args}); }).then(function (v) { cb({ v: v === undefined ? null : v }); }, function (e) { cb({ e: String(e && e.message || e) }); });`;
};

const KEYS: Record<string, string> = {
  Enter: '\uE007', Escape: '\uE00C', Tab: '\uE004', Backspace: '\uE003', Delete: '\uE017', ArrowUp: '\uE013', ArrowDown: '\uE015',
  ArrowLeft: '\uE012', ArrowRight: '\uE014', Home: '\uE011', End: '\uE010', PageUp: '\uE00E', PageDown: '\uE00F', Space: ' ',
};
/** A Playwright key name as the WebDriver key value (W3C table); one character stands for itself. */
export const keyValue = (key: string): string => {
  if (KEYS[key]) return KEYS[key];
  if ([...key].length === 1) return key;
  throw new Error(`ios shim: keyboard.press: no WebDriver key for «${key}»`);
};

// ---------------------------------------------------------------- Locator

type WaitState = 'visible' | 'hidden' | 'attached' | 'detached';
type RoleOpts = { name?: string | RegExp; exact?: boolean };
type TextOpts = { exact?: boolean };
type FilterOpts = { hasText?: string | RegExp; hasNotText?: string | RegExp; has?: IosLocator };

/**
 * Pure: the driver refused because the page drew the element anew, or cannot act on it yet: nothing was done with it. The call is
 * then made again on the element the locator names NOW, up to its timeout, as Playwright does by itself. What the page's own code
 * threw is never this.
 */
export const redrawn = (e: unknown): boolean => {
  // WebdriverIO keeps «stale element reference» in the NAME of the error and only the driver's sentence in its message
  const said = `${(e as Error)?.name ?? ''}: ${String((e as Error)?.message ?? e)}`;
  return !(e instanceof TimeoutError) && !said.includes(PAGE_THREW) && /stale element|does not exist in cache|no longer attached|not (?:currently )?(?:interactable|visible)/i.test(said);
};
const PAGE_THREW = 'evaluate threw in the page';

export class IosLocator {
  constructor(readonly page: IosPage, readonly steps: Step[]) {}

  private with(...more: Step[]): IosLocator { return new IosLocator(this.page, [...this.steps, ...more]); }
  toString(): string { return `ios locator ${JSON.stringify(this.steps)}`; }

  // ---- chains
  locator(selector: string): IosLocator { return this.with(selectorStep(selector)); }
  getByRole(role: string, o: RoleOpts = {}): IosLocator { return this.with(roleStep(role, o)); }
  getByText(t: string | RegExp, o: TextOpts = {}): IosLocator { return this.with({ k: 'text', t: pat(t), exact: o.exact }); }
  getByLabel(t: string | RegExp, o: TextOpts = {}): IosLocator { return this.with({ k: 'label', t: pat(t), exact: o.exact }); }
  getByPlaceholder(t: string | RegExp, o: TextOpts = {}): IosLocator { return this.with({ k: 'placeholder', t: pat(t), exact: o.exact }); }
  getByTestId(t: string): IosLocator { return this.with({ k: 'testid', t }); }
  filter(o: FilterOpts): IosLocator {
    const s: Step[] = [];
    if (o.hasText !== undefined) s.push({ k: 'hasText', t: pat(o.hasText) });
    if (o.hasNotText !== undefined) s.push({ k: 'hasNotText', t: pat(o.hasNotText) });
    if (o.has) s.push({ k: 'has', steps: o.has.steps });
    return this.with(...s);
  }
  /** Matches when either side matches: the union of both, its visible elements first (document order), then the hidden ones. */
  or(other: IosLocator): IosLocator { return this.with({ k: 'or', steps: other.steps }); }
  first(): IosLocator { return this.with({ k: 'nth', n: 0 }); }
  last(): IosLocator { return this.with({ k: 'nth', n: -1 }); }
  nth(n: number): IosLocator { return this.with({ k: 'nth', n }); }

  // ---- reads
  /** Every matching element now: one executeScript of the resolver. */
  async refs(): Promise<string[]> {
    const out = await this.page.driver.executeScript(`return (${RESOLVE})(arguments[0]);`, [this.steps]);
    return (Array.isArray(out) ? out : []).map(elementId);
  }
  async count(): Promise<number> { return (await this.refs()).length; }
  async all(): Promise<IosLocator[]> { const n = await this.count(); return Array.from({ length: n }, (_, i) => this.nth(i)); }
  /** Now, not in time: no element = false. */
  async isVisible(): Promise<boolean> {
    return this.page.settled(`isVisible ${this}`, async () => {
      const [id] = await this.refs();
      return id ? this.seen(id) : false;
    });
  }
  async isEnabled(o: { timeout?: number } = {}): Promise<boolean> { return this.on(o.timeout, async (id) => Boolean(await this.page.driver.isElementEnabled(id))); }
  async isDisabled(o: { timeout?: number } = {}): Promise<boolean> { return !(await this.isEnabled(o)); }
  async isEditable(o: { timeout?: number } = {}): Promise<boolean> {
    return this.on(o.timeout, async (id) => Boolean(await this.page.driver.isElementEnabled(id)) && !(await this.page.driver.getElementProperty(id, 'readOnly')));
  }
  async isChecked(o: { timeout?: number } = {}): Promise<boolean> {
    return this.on(o.timeout, async (id) => Boolean(await this.page.driver.executeScript(`var e = arguments[0]; return e.checked === true || e.getAttribute('aria-checked') === 'true';`, [this.ref(id)])));
  }
  async innerText(o: { timeout?: number } = {}): Promise<string> { return this.on(o.timeout, async (id) => String(await this.page.driver.getElementText(id))); }
  async allInnerTexts(): Promise<string[]> {
    return this.page.settled(`allInnerTexts ${this}`, async () => { const out: string[] = []; for (const id of await this.refs()) out.push(String(await this.page.driver.getElementText(id))); return out; });
  }
  async textContent(o: { timeout?: number } = {}): Promise<string | null> {
    return this.on(o.timeout, async (id) => (await this.page.driver.executeScript('return arguments[0].textContent;', [this.ref(id)])) as string | null);
  }
  async inputValue(o: { timeout?: number } = {}): Promise<string> { return this.on(o.timeout, async (id) => String((await this.page.driver.getElementProperty(id, 'value')) ?? '')); }
  async getAttribute(name: string, o: { timeout?: number } = {}): Promise<string | null> { return this.on(o.timeout, (id) => this.page.driver.getElementAttribute(id, name)); }
  async evaluate<R = unknown>(fn: (el: any, arg?: any) => R | Promise<R>, arg?: unknown, o: { timeout?: number } = {}): Promise<R> {
    return this.on(o.timeout, (id) => this.page.callIn(fn, [this.ref(id), arg]) as Promise<R>);
  }
  async evaluateAll<R = unknown>(fn: (els: any[], arg?: any) => R | Promise<R>, arg?: unknown): Promise<R> {
    return this.page.settled(`evaluateAll ${this}`, async () => this.page.callIn(fn, [(await this.refs()).map((id) => this.ref(id)), arg]) as Promise<R>);
  }

  // ---- waits and actions
  async waitFor(o: { state?: WaitState; timeout?: number } = {}): Promise<void> {
    const state = o.state ?? 'visible';
    await this.page.until(`waitFor ${state} ${this}`, o.timeout, async () => {
      const ids = await this.refs();
      if (state === 'attached') return ids.length > 0;
      if (state === 'detached') return ids.length === 0;
      const shown = ids.length > 0 && (await this.seen(ids[0]));
      return state === 'visible' ? shown : !shown;
    });
  }
  async click(o: { timeout?: number; force?: boolean } = {}): Promise<void> {
    let last = '';
    await this.page.until(`click ${this}`, o.timeout, async () => {
      const [id] = await this.refs();
      if (!id) { last = 'no element'; return false; }
      if (!o.force && !(await this.seen(id))) { last = 'not visible'; return false; }
      if (!o.force && !(await this.page.driver.isElementEnabled(id))) { last = 'not enabled'; return false; }
      await this.page.driver.executeScript(`arguments[0].scrollIntoView({ block: 'center', inline: 'center' });`, [this.ref(id)]);
      if ((await this.page.driver.executeScript(TAP_IN_PAGE, [this.ref(id), true])) === true) return true;
      try { await this.page.driver.elementClick(id); return true; } catch (e) { last = String((e as Error)?.message ?? e).slice(0, 160); }
      // the driver judges by its own look, which is wrong about some buttons: seen, enabled and on top by ours, the button is pressed
      if (!NOT_BY_DRIVER.test(last)) return false;
      const tap = await this.page.driver.executeScript(TAP_IN_PAGE, [this.ref(id), false]);
      if (tap !== true) last = `at its middle stands ${String(tap)}; ${last}`;
      return tap === true;
    }, () => last);
    await this.page.syncUrl();
  }
  async check(o: { timeout?: number } = {}): Promise<void> { if (!(await this.isChecked(o))) await this.click(o); }
  async fill(value: string, o: { timeout?: number } = {}): Promise<void> {
    // a field drawn anew in the middle is filled from the clear again, so nothing is typed twice; one the CLEAR itself draws anew each time
    // would never be typed into, so from the third try the value is set in one go
    let tries = 0;
    await this.on(o.timeout, async (id) => {
      tries += 1;
      if (tries > 2) { await this.page.driver.executeScript(FILL_IN_PAGE, [this.ref(id), value]); return; }
      try { await this.page.driver.elementClear(id); } catch (e) {
        if (!NOT_BY_DRIVER.test(String((e as Error)?.message ?? e))) throw e;
        await this.page.driver.executeScript(FILL_IN_PAGE, [this.ref(id), value]); // seen and enabled by our own look: filled as Playwright fills
        return;
      }
      // React keeps its own value: an input event after the clear makes it read the empty field, then the typing counts
      await this.page.driver.executeScript(INPUT_EVENT, [this.ref(id)]);
      if (value !== '') await this.page.driver.elementSendKeys(id, value);
    }, true);
  }
  async blur(o: { timeout?: number } = {}): Promise<void> { await this.on(o.timeout, (id) => this.page.driver.executeScript('arguments[0].blur();', [this.ref(id)])); }
  async scrollIntoViewIfNeeded(o: { timeout?: number } = {}): Promise<void> {
    await this.on(o.timeout, (id) => this.page.driver.executeScript(`arguments[0].scrollIntoView({ block: 'center', inline: 'center' });`, [this.ref(id)]));
  }
  async selectOption(value: string | { label?: string; value?: string }, o: { timeout?: number } = {}): Promise<string[]> {
    const want = typeof value === 'string' ? { value } : value;
    const got = await this.on(o.timeout, (id) => this.page.driver.executeScript(SELECT_OPTION, [this.ref(id), want]), true);
    if (got === null) throw new Error(`ios shim: selectOption: no option ${JSON.stringify(want)} in ${this}`);
    return [String(got)];
  }
  async setInputFiles(): Promise<never> { throw new IosNeeds(NEEDS_MEMBERS['Locator.setInputFiles'], 'Locator.setInputFiles'); }

  // ---- helpers
  ref(id: string): ElementRef { return { [ELEMENT_KEY]: id, ELEMENT: id }; }
  async seen(id: string): Promise<boolean> { return Boolean(await this.page.driver.executeScript(SEEN, [this.ref(id)])); }
  /** `act` on the first element once it is attached (`ready`: visible and enabled too, what Playwright waits for before it acts). */
  async on<R>(timeout: number | undefined, act: (id: string) => Promise<R>, ready = false): Promise<R> {
    let out!: R;
    await this.page.until(`${ready ? 'act on' : 'resolve'} ${this}`, timeout, async () => {
      const [id] = await this.refs();
      if (!id) return false;
      if (ready && !((await this.seen(id)) && (await this.page.driver.isElementEnabled(id)))) return false;
      out = await act(id);
      return true;
    });
    return out;
  }
}

/**
 * Is the element seen, by the rule Playwright applies on the other two targets: it has a box and is not `visibility: hidden`; one
 * with `display: contents` is seen by its children. The driver's own answer (isElementDisplayed) said «not visible» for 30 s about
 * buttons the same walk pressed on Android.
 */
export const SEEN = `var box = function (r) { return r.width > 0 && r.height > 0; };
  var seen = function (e) {
    var c = getComputedStyle(e);
    if (c.display === 'contents') {
      for (var n = e.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 1 && seen(n)) return true;
        if (n.nodeType === 3) { var g = document.createRange(); g.selectNodeContents(n); if (g.getBoundingClientRect && box(g.getBoundingClientRect())) return true; }
      }
      return false;
    }
    if (e.checkVisibility && !e.checkVisibility()) return false;
    return c.visibility === 'visible' && box(e.getBoundingClientRect());
  };
  return seen(arguments[0]);`;
/**
 * A button that opens a menu listens to the press of a finger (pointerdown), and the driver's click sends mouse events alone: no menu
 * ever opened. Such a button gets the whole tap from the page; the driver's click on top of it would be refused, because an open menu
 * lets nothing under it be pressed. The second argument false: another
 * element gets a click, when it is what stands on top at its middle, else says what does. False = no such button.
 * The app remembers the last press of a finger and lets no layer take the second tap of a double tap (justOpened.ts). A click with no
 * press before it was judged by an OLD press, that of the last menu: it «began before the layer opened», so every button of the dialog
 * stayed dead (26.12: the sign-out warning, the removal of an order and of a template). So each click of the driver has its press; only
 * the app's memory of it hears it (the capture of the document): a drawer would ask to hold a finger that is not there.
 */
const TAP_IN_PAGE = `var e = arguments[0], menu = e.closest('[aria-haspopup="menu"]'), b = menu || e;
  var r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  var at = { bubbles: true, cancelable: true, composed: true, button: 0, clientX: x, clientY: y };
  if (menu) {
    var P = window.PointerEvent || MouseEvent, finger = Object.assign({ pointerId: 1, pointerType: 'touch', isPrimary: true }, at);
    b.dispatchEvent(new P('pointerdown', finger)); b.dispatchEvent(new P('pointerup', finger));
  } else {
    if (arguments[1]) {
      var heard = function (ev) { ev.stopImmediatePropagation(); };
      document.addEventListener('pointerdown', heard, true);
      b.dispatchEvent(new (window.PointerEvent || MouseEvent)('pointerdown', Object.assign({ pointerId: 1, pointerType: 'touch', isPrimary: true }, at)));
      document.removeEventListener('pointerdown', heard, true);
      return false;
    }
    var top = document.elementFromPoint(x, y), field = document.activeElement;
    // the open keyboard has moved the page past its edge and no scroll brings the button back: it is closed as a person does, and the click comes again
    if (!top && field && field !== document.body) field.blur();
    if (!top || !b.contains(top)) return (top ? '<' + top.tagName.toLowerCase() + ' class="' + String(top.getAttribute('class')).slice(0, 80) + '">' : 'nothing') + ' (' + Math.round(x) + ',' + Math.round(y) + ' of ' + innerWidth + 'x' + innerHeight + ')';
    b = top;
  }
  b.dispatchEvent(new MouseEvent('click', at));
  return true;`;
/** What Playwright's own fill does: focus, the whole value at once, one input event. */
const FILL_IN_PAGE = `var e = arguments[0]; e.focus();
  var proto = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(e, arguments[1]);
  e.dispatchEvent(new Event('input', { bubbles: true }));`;
/** The driver refuses by its own look at the element; nothing was done with it. */
const NOT_BY_DRIVER = /not (?:currently )?(?:interactable|visible)/i;
const INPUT_EVENT = `arguments[0].dispatchEvent(new Event('input', { bubbles: true }));`;
const SELECT_OPTION = `var s = arguments[0], w = arguments[1];
  var o = Array.prototype.find.call(s.options, function (x) { return w.label !== undefined ? x.label === w.label || x.text.trim() === w.label : x.value === w.value; });
  if (!o) return null;
  var set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, o.value);
  s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true }));
  return o.value;`;

function selectorStep(selector: string): Step {
  if (selector.startsWith('xpath=')) return { k: 'xpath', s: selector.slice(6) };
  if (selector.startsWith('//') || selector.startsWith('..')) return { k: 'xpath', s: selector };
  if (selector.startsWith('css=')) return { k: 'css', s: selector.slice(4) };
  if (/^(?:text|role|id|data-testid)=|^internal:/.test(selector) || /:has-text\(|>>/.test(selector)) throw new Error(`ios shim: the Playwright selector «${selector}» is not in the shim (css, xpath= and the getBy* calls are)`);
  return { k: 'css', s: selector };
}
const roleStep = (role: string, o: RoleOpts): Step => ({ k: 'role', role, ...(o.name !== undefined ? { name: pat(o.name) } : {}), exact: o.exact });

// ---------------------------------------------------------------- Page

export type IosResponse = { url(): string; ok(): boolean; status(): number; request(): never; text(): never; json(): never };
const response = (r: { url: string; status: number }): IosResponse => ({
  url: () => r.url,
  ok: () => r.status >= 200 && r.status < 300,
  status: () => r.status,
  request: () => { throw new IosNeeds(NEEDS_MEMBERS['Response.request'], 'Response.request'); },
  text: () => { throw new IosNeeds(NEEDS_MEMBERS['Response.text'], 'Response.text'); },
  json: () => { throw new IosNeeds(NEEDS_MEMBERS['Response.json'], 'Response.json'); },
});

export type IosPageOptions = { origin?: string; now?: () => number; sleep?: (ms: number) => Promise<void>; writeFile?: (file: string, data: Buffer) => void; log?: (line: string) => void };

/** The app page of the iOS simulator, over one WebDriver session in the WEBVIEW context. */
export class IosPage {
  readonly isIos = true;
  private current = '';
  private inits: string[] = [];
  private errorHandlers: Array<(e: Error) => void> = [];
  readonly viewport: { width: number; height: number } | null = null;
  readonly keyboard: { press: (key: string) => Promise<void> };
  /** `move`, `down` and `up` are one finger: WebDriver keeps it where it is between the calls, until `up` lets it go. */
  readonly mouse: { click: (x: number, y: number) => Promise<void>; move: (x: number, y: number, opts?: { steps?: number }) => Promise<void>; down: () => Promise<void>; up: () => Promise<void> };
  private readonly now: () => number;
  private readonly nap: (ms: number) => Promise<void>;

  constructor(readonly driver: WebDriverClient, readonly opts: IosPageOptions = {}) {
    this.now = opts.now ?? Date.now;
    this.nap = opts.sleep ?? sleep;
    this.keyboard = {
      press: async (key: string) => {
        const v = keyValue(key);
        await this.driver.performActions([{ type: 'key', id: 'keyboard', actions: [{ type: 'keyDown', value: v }, { type: 'keyUp', value: v }] }]);
        await this.driver.releaseActions();
        await this.syncUrl();
      },
    };
    const finger = (actions: Record<string, unknown>[]) => this.driver.performActions([{ type: 'pointer', id: 'finger', parameters: { pointerType: 'touch' }, actions }]);
    this.mouse = {
      move: async (x: number, y: number, opts: { steps?: number } = {}) => { await finger([{ type: 'pointerMove', duration: 16 * (opts.steps ?? 1), origin: 'viewport', x: Math.round(x), y: Math.round(y) }]); },
      down: async () => { await finger([{ type: 'pointerDown', button: 0 }]); },
      up: async () => { await finger([{ type: 'pointerUp', button: 0 }]); await this.driver.releaseActions(); await this.syncUrl(); },
      click: async (x: number, y: number) => {
        await this.driver.performActions([{ type: 'pointer', id: 'finger', parameters: { pointerType: 'touch' }, actions: [
          { type: 'pointerMove', duration: 0, origin: 'viewport', x: Math.round(x), y: Math.round(y) },
          { type: 'pointerDown', button: 0 }, { type: 'pause', duration: 80 }, { type: 'pointerUp', button: 0 },
        ] }]);
        await this.driver.releaseActions();
        await this.syncUrl();
      },
    };
    eyeIosPage(this);
  }

  // ---- url (Playwright's url() is synchronous: the shim answers with the URL it read after the last action)
  url(): string { return this.current; }
  async syncUrl(): Promise<string> {
    this.current = String(await this.driver.getUrl());
    if (this.errorHandlers.length) await this.drainErrors();
    return this.current;
  }
  /** The base a path is read against: the app's own origin (capacitor://localhost), or the dry run's page. */
  resolve(to: string): string {
    const base = this.current && !this.current.startsWith('about:') ? this.current : (this.opts.origin ?? 'capacitor://localhost/');
    return new URL(to, base).href;
  }

  // ---- navigation
  async goto(to: string, o: { timeout?: number } = {}): Promise<null> {
    const url = this.resolve(to);
    await this.driver.navigateTo(url);
    await this.loaded(o.timeout ?? 60_000, () => this.driver.executeScript('window.location.assign(arguments[0]);', [url]));
    return null;
  }
  async reload(o: { timeout?: number } = {}): Promise<null> { await this.driver.refresh(); await this.loaded(o.timeout ?? 60_000, () => this.driver.executeScript('window.location.reload();', [])); return null; }
  async goBack(): Promise<null> { await this.driver.back(); await this.nap(300); await this.syncUrl(); return null; }
  /**
   * After a full load: the document is a NEW one (it has no recorder) and complete; the recorder and the init scripts run again. The
   * driver may answer before the page went, and a walk then filled a form that was about to go: a page that stays for 10 s is sent
   * once more by `again`.
   */
  async loaded(timeout: number, again: () => Promise<unknown>): Promise<void> {
    const since = this.now();
    let sent = false;
    await this.until('the page load', timeout, async () => {
      const at = await this.driver.executeScript(`return window.__izziIos ? 'the old page' : document.readyState;`, []);
      if (at === 'the old page' && !sent && this.now() - since >= 10_000) { sent = true; await again(); }
      return at === 'complete';
    });
    await this.start();
  }
  /** The recorder of answers and errors, then every init script, in the document now on view. */
  async start(): Promise<void> {
    await this.driver.executeScript(RECORDER, []);
    for (const s of this.inits) await this.driver.executeScript(s, []).catch(() => null);
    await this.syncUrl();
  }
  async waitForURL(want: string | RegExp | ((u: URL) => boolean), o: { timeout?: number } = {}): Promise<void> {
    const hit = (href: string) => (typeof want === 'function' ? want(new URL(href)) : want instanceof RegExp ? want.test(href) : href === want || href === this.resolve(want));
    await this.until(`waitForURL ${String(want)}`, o.timeout, async () => hit(await this.syncUrl()));
  }
  async waitForTimeout(ms: number): Promise<void> { await this.nap(ms); await this.syncUrl(); }

  // ---- the page
  async evaluate<R = unknown>(fn: ((arg?: any) => R | Promise<R>) | string, arg?: unknown): Promise<R> {
    const r = (await this.callIn(fn, [arg])) as R;
    await this.syncUrl();
    return r;
  }
  async callIn(fn: unknown, args: unknown[]): Promise<unknown> {
    const out = (await this.driver.executeAsyncScript(callScript(fn, args.length), args)) as { v?: unknown; e?: string } | null;
    if (out && typeof out === 'object' && 'e' in out && out.e !== undefined) throw new Error(`ios shim: ${PAGE_THREW}: ${out.e}`);
    return out?.v ?? null;
  }
  async addInitScript(fn: ((arg?: any) => unknown) | string, arg?: unknown): Promise<void> {
    const src = typeof fn === 'function' ? `(${fn.toString()})(${JSON.stringify(arg ?? null)});` : String(fn);
    this.inits.push(src);
    await this.driver.executeScript(src, []).catch(() => null);
  }
  /** The app WebView keeps the device's size: the walk's phone frame is recorded, nothing is resized. */
  async setViewportSize(size: { width: number; height: number }): Promise<void> { (this as { viewport: unknown }).viewport = size; }
  async screenshot(o: { path?: string; fullPage?: boolean } = {}): Promise<Buffer> {
    const png = Buffer.from(String(await this.driver.takeScreenshot()), 'base64');
    if (o.path) (this.opts.writeFile ?? fs.writeFileSync)(o.path, png);
    return png;
  }

  // ---- locators
  locator(selector: string): IosLocator { return new IosLocator(this, [selectorStep(selector)]); }
  getByRole(role: string, o: RoleOpts = {}): IosLocator { return new IosLocator(this, [roleStep(role, o)]); }
  getByText(t: string | RegExp, o: TextOpts = {}): IosLocator { return new IosLocator(this, [{ k: 'text', t: pat(t), exact: o.exact }]); }
  getByLabel(t: string | RegExp, o: TextOpts = {}): IosLocator { return new IosLocator(this, [{ k: 'label', t: pat(t), exact: o.exact }]); }
  getByPlaceholder(t: string | RegExp, o: TextOpts = {}): IosLocator { return new IosLocator(this, [{ k: 'placeholder', t: pat(t), exact: o.exact }]); }
  getByTestId(t: string): IosLocator { return new IosLocator(this, [{ k: 'testid', t }]); }

  // ---- events: page errors come from the recorder; the network events are a needs kind
  on(event: string, handler: (e: any) => void): this {
    if (event === 'pageerror') { this.errorHandlers.push(handler); return this; }
    if (event === 'response' || event === 'request') throw new IosNeeds('network-read', `Page.on('${event}')`);
    throw new IosNeeds('android-shell', `Page.on('${event}')`);
  }
  off(event: string, handler: (e: any) => void): this {
    if (event === 'pageerror') this.errorHandlers = this.errorHandlers.filter((h) => h !== handler);
    return this;
  }
  private async drainErrors(): Promise<void> {
    const got = await this.driver.executeScript('var r = window.__izziIos; if (!r) return []; var e = r.errors; r.errors = []; return e;', []).catch(() => []);
    for (const m of Array.isArray(got) ? got : []) for (const h of this.errorHandlers) h(new Error(String(m)));
  }
  /** An answer the app got after this call (the recorder's fetch and XHR log): url, ok and status are read; the body is not. */
  async waitForResponse(pred: string | RegExp | ((r: IosResponse) => boolean | Promise<boolean>), o: { timeout?: number } = {}): Promise<IosResponse> {
    const since = this.now() - 50;
    const seen = new Set<string>();
    let hit: IosResponse | null = null;
    await this.until(`waitForResponse ${String(pred)}`, o.timeout, async () => {
      const net = await this.driver.executeScript('var r = window.__izziIos; return r ? r.net : null;', []);
      if (net === null) await this.driver.executeScript(RECORDER, []);
      for (const r of (Array.isArray(net) ? net : []) as Array<{ url: string; status: number; at: number }>) {
        const key = `${r.at}|${r.url}|${r.status}`;
        if (r.at < since || seen.has(key)) continue;
        seen.add(key);
        const res = response(r);
        const ok = typeof pred === 'function' ? await pred(res) : pred instanceof RegExp ? pred.test(r.url) : r.url === pred || r.url.includes(pred);
        if (ok) { hit = res; return true; }
      }
      return false;
    });
    return hit!;
  }

  // ---- what WebDriver cannot do on the app WebView
  context(): never { throw new IosNeeds(NEEDS_MEMBERS['Page.context'], 'Page.context'); }
  waitForEvent(event: string): never { throw new IosNeeds(event === 'download' ? 'download' : event === 'page' ? 'external-app' : 'android-shell', `Page.waitForEvent('${event}')`); }
  close(): never { throw new IosNeeds(NEEDS_MEMBERS['Page.close'], 'Page.close'); }

  /** `read` once; anew while the page draws its elements between the look and the read. */
  async settled<R>(what: string, read: () => Promise<R>): Promise<R> {
    let out!: R;
    await this.until(what, undefined, async () => { out = await read(); return true; });
    return out;
  }

  /** Polls `check` until it holds or the timeout (default 30 s) runs out; the timeout names what it waited for. An element drawn anew is «not yet». */
  async until(what: string, timeout: number | undefined, check: () => Promise<boolean>, why?: () => string): Promise<void> {
    const limit = timeout ?? DEFAULT_TIMEOUT;
    const end = this.now() + limit;
    for (;;) {
      let drawn = '';
      try { if (await check()) return; } catch (e) { if (!redrawn(e)) throw e; drawn = String((e as Error)?.message ?? e).slice(0, 160); }
      const say = drawn || why?.();
      if (this.now() >= end) throw new TimeoutError(`ios shim: Timeout ${limit}ms exceeded: ${what}${say ? ` (${say})` : ''}`);
      await this.nap(POLL_MS);
    }
  }
}

// the recorder of every step (release/eye.ts) stands here and nowhere else: off with no KIT_EYE, and then nothing of the shim changes
eyeIos({ Page: IosPage, Locator: IosLocator, look: async (l: IosLocator) => (await l.page.driver.executeScript(`var e = (${RESOLVE})(arguments[0])[0]; ${LOOK}`, [l.steps])) as Seen | null });
