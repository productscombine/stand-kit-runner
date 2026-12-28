// The end of the p77 walks (tests-parallel-walks-can-fail-2312). p77 kept every error of a flow in its evidence and ended
// green, and the probes p77m, p77o, p77s and p77t only wrote what they saw, so the verdict of a build counted five walks as
// passed whatever they met. Each of them ends here now, after its evidence is saved. The other walks end through orderWalk
// (ordersWalk.ts) or outWalk (shellWalk.ts); scripts/standPassLock.test.mjs is red on a walk that ends through none.
// Pure: no page, no file, no account.

/** One flow of p77 or one named check of a probe, as its evidence file holds it. */
export type P77Result = { name: string; result: 'PASS' | 'FAIL' | 'NOT EXERCISED'; note?: string; /** what stood on the screen when a flow fell: the path and the short text */ saw?: string };

/**
 * May seat 2 add people (the action employee.add)? Its role is named by the plan of the fill script, the role's rights by its
 * preset. Written out here because the runner of the release kit has no src/; standPassLock.test.mjs holds it to both.
 */
export const SEAT2_MAY_ADD: boolean = false;

const KNOWN = ['PASS', 'FAIL', 'NOT EXERCISED'];
const firstLine = (s?: string): string => String(s ?? '').trim().split(/\r?\n/)[0];
/** A timeout of the driver says which locator it waited for lines below its first one («  - waiting for getByText('…')»). */
const waitedFor = (s?: string): string => {
  // eslint-disable-next-line no-control-regex
  const m = String(s ?? '').replace(/\u001b\[\d+m/g, '').match(/\n[\s-]*(waiting for [^\n]+)/);
  return m ? ` (${m[1].trim().slice(0, 200)})` : '';
};

/** A named check of a probe. `note` = what was seen, kept on a PASS too. */
export const p77Check = (name: string, pass: boolean, note?: string): P77Result => ({ name, result: pass ? 'PASS' : 'FAIL', note });

/** Throws ONE error naming every FAIL with the first line of its note, the locator a timeout waited for and what stood on the screen, a result it does not know, or a walk that checked nothing. */
export function p77Verdict(list: readonly P77Result[], walk = 'p77'): void {
  const bad = list.filter((r) => r.result === 'FAIL' || !KNOWN.includes(r.result));
  if (bad.length) {
    const named = bad.map((r) => `${r.name}: ${r.result === 'FAIL' ? '' : `unknown result «${r.result}» `}${firstLine(r.note) || 'no note'}${waitedFor(r.note)}${r.saw ? ` [saw ${r.saw.slice(0, 200)}]` : ''}`);
    throw new Error(`${walk}: ${bad.length} of ${list.length} failed: ${named.join('; ')}`);
  }
  if (!list.length) throw new Error(`${walk}: no check ran; a green must have checked something`);
}
