// release: THE WIDTH LOOP of the release kit (kit-merge-1-4-p3-2212, rules 919). Builds 1-4 never set 320 or 360 and 10 of
// the 12 late 1.4 finds were in the code since build 3: every kit spec runs at 320 and 412 css px as well as at its own
// width, each width its own test title (`<title> [w320]`) and its own evidence folder. No playwright import here: the
// runners (shards.ts, apk-full/passRun.ts) read it under plain node.
import fs from 'node:fs';
import path from 'node:path';

/** 0 = the spec's own width (it sets nothing), then the two widths of the loop. */
export const KIT_WIDTHS: readonly number[] = [0, 320, 412];
/** The height that goes with a loop width (a phone of that width). */
export const KIT_HEIGHT: Record<number, number> = { 320: 640, 412: 915 };
export const widthLabel = (w: number): string => (w ? `w${w}` : 'own');
/** A width as KIT_WIDTHS names it: own or the css px. */
export const widthArg = (w: number): string => (w ? String(w) : 'own');

/** «own,320,412» (KIT_WIDTHS, shards.ts --widths) to the widths it names; empty = the whole loop. */
export function parseWidths(text: string | undefined = process.env.KIT_WIDTHS): number[] {
  if (!text?.trim()) return [...KIT_WIDTHS];
  const out = text.split(',').map((x) => x.trim()).filter(Boolean).map((x) => (x === 'own' ? 0 : Number(x)));
  if (!out.length || out.some((n) => !Number.isInteger(n) || n < 0 || (n > 0 && n < 200))) throw new Error(`release kit: KIT_WIDTHS «${text}» is not a list of own and css widths (own,320,412)`);
  return [...new Set(out)];
}

/** The evidence folder of a width: the base folder for its own width, <base>/w<width> for a loop width. */
export const widthDir = (base: string, w: number): string => (w ? path.join(base, widthLabel(w)) : base);

/**
 * Open the evidence folder of a width. A loop width starts from what the run's steps before it left in the base folder
 * (fresh.json of passRun seed, the *-state.json of an earlier phase) when its own folder has none yet, so the chains
 * between shards hold at every width.
 */
export function openWidthDir(base: string, w: number): string {
  const dir = widthDir(base, w);
  fs.mkdirSync(dir, { recursive: true });
  if (w && fs.existsSync(base)) {
    for (const f of fs.readdirSync(base).filter((x) => /^(fresh|.+-state)\.json$/.test(x))) if (!fs.existsSync(path.join(dir, f))) fs.copyFileSync(path.join(base, f), path.join(dir, f));
  }
  return dir;
}
