// pass-1-4-b7-narrow: the layout measure of one screen state, run inside the page. Extends the AUDIT of the b7 full web crawl
// (element boxes) with the glyph boxes of passFunnel: text rects per text node, clipped by their scrolling ancestors, compared
// within one layer (a fixed bar over scrolled content is not an overlap). Visible = the point of the rect hits the element.
import type { Page } from '@playwright/test';

export const AUDIT = () => {
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  type R = { l: number; t: number; r: number; b: number };
  const out: any[] = [];
  const styleOf = new Map<Element, CSSStyleDeclaration>();
  const cs = (e: Element) => { let s = styleOf.get(e); if (!s) { s = getComputedStyle(e); styleOf.set(e, s); } return s; };
  const shown = (el: Element) => { for (let e: Element | null = el; e; e = e.parentElement) { const s = cs(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) return false; if (s.clip !== 'auto' && s.position === 'absolute') return false; } return true; };
  const layer = (el: Element) => { for (let e: Element | null = el; e && e !== document.body; e = e.parentElement) { const s = cs(e); if (s.position === 'fixed' || s.position === 'sticky' || e.getAttribute('role') === 'dialog') return e; } return document.body; };
  const hit = (el: Element, q: R) => [0.15, 0.5, 0.85].some((f) => { const x = q.l + (q.r - q.l) * f, y = (q.t + q.b) / 2; if (x < 0 || y < 0 || x >= vw || y >= vh) return false; const h = document.elementFromPoint(x, y); return !!h && (el.contains(h) || h.contains(el)); });
  /** The visible part of a rect, and how an ancestor that cannot be scrolled cuts it. */
  const clip = (el: Element, q: R) => {
    const c = { ...q }; let cut = 0, cutY = 0, hscroll = false, how = '';
    for (let e: Element | null = el; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const s = cs(e); if (s.position === 'fixed') { /* a fixed box still clips its own children */ }
      const b = e.getBoundingClientRect();
      if (s.overflowX !== 'visible') {
        const scroll = (s.overflowX === 'auto' || s.overflowX === 'scroll') && e.scrollWidth > e.clientWidth + 1;
        const lost = Math.max(0, c.r - b.right) + Math.max(0, b.left - c.l);
        if (scroll) hscroll = true; else if (!hscroll && lost > cut) { cut = lost; how = s.textOverflow === 'ellipsis' ? 'ellipsis' : 'hidden'; }
        c.l = Math.max(c.l, b.left); c.r = Math.min(c.r, b.right);
      }
      if (s.overflowY !== 'visible') {
        const scroll = (s.overflowY === 'auto' || s.overflowY === 'scroll') && e.scrollHeight > e.clientHeight + 1;
        if (!scroll) { const lost = Math.max(0, c.b - b.bottom) + Math.max(0, b.top - c.t); if (lost > cutY) cutY = lost; if ((s as any).webkitLineClamp && (s as any).webkitLineClamp !== 'none') how = how || 'clamp'; }
        c.t = Math.max(c.t, b.top); c.b = Math.min(c.b, b.bottom);
      }
      if (s.position === 'fixed') break;
    }
    return { c, cut, cutY, hscroll, how };
  };
  const short = (t: string) => t.trim().replace(/\s+/g, ' ').slice(0, 70);
  const add = (kind: string, a: string, px: number, b = '', y = 0, extra = '') => out.push({ kind, a, b, px: Math.round(px * 10) / 10, y: Math.round(y), extra });

  if (document.documentElement.scrollWidth > vw + 1) add('page-hscroll', 'document', document.documentElement.scrollWidth - vw);
  for (const e of document.querySelectorAll('body *')) {
    const s = cs(e); if ((s.overflowY === 'auto' || s.overflowY === 'scroll') && e.clientWidth > vw * 0.7 && e.clientHeight > vh * 0.5 && e.scrollWidth > e.clientWidth + 1 && shown(e)) add('screen-hscroll', short(e.textContent || e.tagName), e.scrollWidth - e.clientWidth);
  }

  // text
  // near: how much two lines of this text that stand one under the other share by themselves (the signs' box is taller than the line)
  const texts: { el: Element; node: Node; text: string; q: R; layer: Element; near: number }[] = [];
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const s = (n.textContent || ''); const el = n.parentElement!; if (!s.trim() || !el || ['SCRIPT', 'STYLE', 'OPTION', 'TEXTAREA', 'NOSCRIPT'].includes(el.tagName) || !shown(el)) continue;
    const rg = document.createRange(); rg.selectNodeContents(n);
    let seen = false;
    for (const d of rg.getClientRects()) {
      if (d.width < 2 || d.height < 4) continue;
      const q = { l: d.left, t: d.top, r: d.right, b: d.bottom };
      const k = clip(el, q); if (k.c.r - k.c.l < 1 || k.c.b - k.c.t < 1) continue;
      if (!hit(el, k.c)) continue;
      seen = true;
      if (k.cut > 1.5) add(k.how === 'ellipsis' ? 'ellipsis' : 'clipped-x', short(s), k.cut, '', q.t);
      if (k.cutY > 3.5) add(k.how === 'clamp' ? 'clamp' : 'clipped-y', short(s), k.cutY, '', q.t);
      if (!k.hscroll && (q.r > vw + 1 || q.l < -1) && k.cut <= 1.5) add('offscreen', short(s), Math.max(q.r - vw, -q.l), '', q.t);
      texts.push({ el, node: n, text: short(s), q: k.c, layer: layer(el), near: Math.max(0, d.height - (parseFloat(cs(el).lineHeight) || d.height)) });
    }
    if (!seen) continue;
    // a word broken across two lines (cut mid-word); a break after a hyphen or slash is normal; a word longer than its line (with its
    // own hyphen) has to break: word-long, told in the log; a word the whole screen would hold, in a column under 70 % of it: the column is narrow, word-narrow, told in the log too (the rule of 1.5)
    const re = /[^\s\-/‐–—.,@_+()«»]{2,}/g; let m: RegExpExecArray | null;
    while ((m = re.exec(s))) {
      const w = document.createRange(); w.setStart(n, m.index); w.setEnd(n, m.index + m[0].length);
      const rs = [...w.getClientRects()].filter((r) => r.width > 1);
      if (rs.length > 1 && Math.abs(rs[0].top - rs[rs.length - 1].top) > 4) {
        const tail = /[-‐]/.test(s[m.index + m[0].length] ?? '') ? 1 : 0; const all = document.createRange(); all.setStart(n, m.index); all.setEnd(n, m.index + m[0].length + tail);
        const need = [...all.getClientRects()].reduce((x, r) => x + r.width, 0);
        let box: Element = el; while (box.parentElement && /^inline/.test(cs(box).display) && !/flex|grid/.test(cs(box).display)) box = box.parentElement;
        const own = cs(box); const room = box.clientWidth - parseFloat(own.paddingLeft) - parseFloat(own.paddingRight);
        add(need <= room - 0.5 ? 'word-broken' : need <= vw && box.clientWidth < 0.7 * vw ? 'word-narrow' : 'word-long', m[0], rs[0].width, short(s), rs[0].top, `needs ${Math.round(need)} of ${Math.round(room)} px`); break;
      }
    }
  }
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
    const a = texts[i], b = texts[j]; if (a.node === b.node || a.layer !== b.layer) continue;
    const w = Math.min(a.q.r, b.q.r) - Math.max(a.q.l, b.q.l), h = Math.min(a.q.b, b.q.b) - Math.max(a.q.t, b.q.t);
    if (w > 1.5 && h > 4 + Math.max(a.near, b.near)) add('overlap-text', a.text, w, b.text, a.q.t, `h ${Math.round(h)}`);
  }

  // controls
  const SEL = 'button,a[href],input:not([type=hidden]):not([type=file]),select,textarea,[role=button],[role=tab],[role=switch],[role=checkbox],[role=radio],[role=combobox]';
  const name = (e: Element) => short(e.getAttribute('aria-label') || e.textContent || (e as HTMLInputElement).placeholder || e.getAttribute('title') || (e.tagName + ' ' + (e.getAttribute('type') || e.getAttribute('role') || '')));
  const ctr = [...document.querySelectorAll(SEL)].filter(shown).map((e) => {
    const d = e.getBoundingClientRect(); const q = { l: d.left, t: d.top, r: d.right, b: d.bottom };
    const k = clip(e.parentElement || e, q); return { e, d, q: k.c, layer: layer(e) };
  }).filter((x) => x.d.width > 2 && x.d.height > 2 && x.q.r - x.q.l > 2 && x.q.b - x.q.t > 2 && hit(x.e, x.q));
  const inside = (a: R, b: R) => a.l >= b.l - 1 && a.r <= b.r + 1 && a.t >= b.t - 1 && a.b <= b.b + 1;
  for (let i = 0; i < ctr.length; i++) for (let j = i + 1; j < ctr.length; j++) {
    const a = ctr[i], b = ctr[j]; if (a.layer !== b.layer || a.e.contains(b.e) || b.e.contains(a.e) || inside(a.q, b.q) || inside(b.q, a.q)) continue;
    const w = Math.min(a.q.r, b.q.r) - Math.max(a.q.l, b.q.l), h = Math.min(a.q.b, b.q.b) - Math.max(a.q.t, b.q.t);
    if (w > 2 && h > 2) add('overlap-control', name(a.e), w, name(b.e), a.q.t, `h ${Math.round(h)}`);
  }
  for (const c of ctr) for (const t of texts) {
    if (c.layer !== t.layer || c.e.contains(t.el) || t.el.contains(c.e) || inside(t.q, c.q)) continue;
    const w = Math.min(c.q.r, t.q.r) - Math.max(c.q.l, t.q.l), h = Math.min(c.q.b, t.q.b) - Math.max(c.q.t, t.q.t);
    if (w > 2 && h > 4) add('overlap-text-control', t.text, w, name(c.e), t.q.t, `h ${Math.round(h)}`);
  }
  for (const c of ctr) {
    if (c.d.right > vw + 1 || c.d.left < -1) { if (!clip(c.e.parentElement || c.e, { l: c.d.left, t: c.d.top, r: c.d.right, b: c.d.bottom }).hscroll) add('control-offscreen', name(c.e), Math.max(c.d.right - vw, -c.d.left), '', c.d.top); }
    const tag = c.e.tagName;
    if (tag === 'INPUT' && (c.e as HTMLInputElement).placeholder && !(c.e as HTMLInputElement).value) {
      const inp = c.e as HTMLInputElement; const s = cs(inp); const g = document.createElement('canvas').getContext('2d')!; g.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      const need = g.measureText(inp.placeholder).width, have = inp.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
      if (['text', 'search', 'tel', 'email', ''].includes(inp.type) && need > have + 2) add('placeholder-cut', inp.placeholder, need - have, '', c.d.top);
    }
    const button = tag === 'BUTTON' || /^(button|tab)$/.test(c.e.getAttribute('role') || '') || (tag === 'A' && c.d.height > 20);
    if (button && !/^(switch|checkbox|radio)$/.test(c.e.getAttribute('role') || '') && c.d.height < 39.5) {
      // a taller hit area (pseudo element) counts: 20 px above and below the middle still press this control
      const x = (c.d.left + c.d.right) / 2, y = (c.d.top + c.d.bottom) / 2;
      const taller = [y - 19.5, y + 19.5].every((yy) => { const h = document.elementFromPoint(x, yy); return !!h && c.e.contains(h); });
      if (!taller) add('button-low', name(c.e), c.d.height, '', c.d.top, `${Math.round(c.d.width)}x${Math.round(c.d.height)}`);
    }
  }
  return out;
};

/** Audits the state at every scroll position of its scrollers; returns the findings once each, and saves a shot per new defect kind. */
export async function auditScreen(p: Page, shot: (suffix: string) => Promise<string>) {
  const found = new Map<string, any>();
  const main = await shot('');
  const metric = await p.evaluate(() => {
    const els = [document.scrollingElement!, ...document.querySelectorAll('body *')].filter((e) => e.scrollHeight > e.clientHeight + 8 && e.clientHeight > 200 && (e === document.scrollingElement || /auto|scroll/.test(getComputedStyle(e).overflowY)));
    els.forEach((e, i) => { e.setAttribute('data-narrow-sc', String(i)); e.scrollTop = 0; });
    return els.map((e) => ({ max: e.scrollHeight - e.clientHeight, step: Math.max(150, e.clientHeight - 360) }));
  });
  const steps = Math.min(16, 1 + Math.max(0, ...metric.map((m) => Math.ceil(m.max / m.step))));
  let shots = 0;
  for (let k = 0; k < steps; k++) {
    if (k) { await p.evaluate(({ k, metric }) => metric.forEach((m, i) => { const e = document.querySelector(`[data-narrow-sc="${i}"]`); if (e) e.scrollTop = Math.min(m.max, m.step * k); }), { k, metric }); await p.waitForTimeout(250); }
    const list = await p.evaluate(AUDIT);
    const fresh = list.filter((f) => !found.has(`${f.kind}|${f.a}|${f.b}`));
    let file = k ? '' : main;
    if (fresh.some((f) => !['button-low', 'ellipsis', 'clamp'].includes(f.kind)) && shots < 6) { file = await shot('-s' + k); shots++; }
    for (const f of fresh) found.set(`${f.kind}|${f.a}|${f.b}`, { ...f, shot: file || main });
  }
  await p.evaluate(() => document.querySelectorAll('[data-narrow-sc]').forEach((e) => { e.scrollTop = 0; e.removeAttribute('data-narrow-sc'); }));
  return [...found.values()];
}
