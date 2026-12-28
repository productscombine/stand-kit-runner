// release: the shards of the release kit (kit-merge-1-4-2112). One spec file = one shard <folder>:<stem>, run alone by its
// folder's config (SPEC=<file>); its screens are the tags in the spec (shard.ts). From the repo root:
//   node --experimental-strip-types tests/stand-pass/release/shards.ts [--screens a,b] [--widths 320,412] [--dry]
//   (no flag)   every shard at every width of the loop (widths.ts: own, 320, 412), its screens and the command that runs
//               it alone at that width (KIT_WIDTHS=<w>: one process per width, each width its own evidence folder)
//   --screens   only the shards that walk one of these units of docs/project-map.json (the screens a change touched)
//   --widths    only these widths of the loop (own,320,412)
//   --groups    one line per GROUP (groups.ts: what one machine runs by itself, group.ts) and width: id, lane, width, its steps
//               and its screens; --screens picks the groups that walk a touched screen, --widths limits the widths
//   --dry       each picked shard alone at every picked width with P58_CDP_URL + P58_DRY_URL (a throwaway desktop Chrome):
//               green when each printed «KIT START <shard> … dry <width> css <innerWidth>» for each width, a loop width
//               with exactly that innerWidth. Placeholder account files and a placeholder env are made here in a temp folder:
//               no secret is read, no laptop path is named and the stand is never asked (shard.ts skips the walk itself).
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMain } from '../../../scripts/lib/isMain.mjs';
import { GROUPS, type Group, type Step } from './groups.ts';
import { parseWidths, widthArg, widthLabel } from './widths.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const FOLDERS = ['apk', 'apk-full', 'web', 'web-full'].filter((f) => fs.existsSync(path.join(HERE, f, 'playwright.config.ts')));
export type Shard = { name: string; folder: string; file: string; screens: string[] };

/** Every spec of the kit: a file of a folder that takes its `test` from ../shard; screens = the tags it names. */
export function shards(): Shard[] {
  const out: Shard[] = [];
  for (const folder of FOLDERS) {
    for (const file of fs.readdirSync(path.join(HERE, folder)).filter((f) => f.endsWith('.ts')).sort()) {
      const text = fs.readFileSync(path.join(HERE, folder, file), 'utf8');
      if (!/from '(\.\.\/)+shard(\.ts)?'/.test(text)) continue;
      const screens = [...new Set([...text.matchAll(/tag: \[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/'@([\w-]+)'/g)].map((x) => x[1])))];
      out.push({ name: `${folder}:${file.replace(/\.ts$/, '')}`, folder, file, screens });
    }
  }
  return out;
}

export const command = (s: Pick<Shard, 'folder' | 'file'>, w: number): string => `KIT_WIDTHS=${widthArg(w)} SPEC=${s.file} npx playwright test -c tests/stand-pass/release/${s.folder}/playwright.config.ts`;

/** The placeholder world of a dry run: account files by name with throwaway values, an env that points nowhere. */
export function dryWorld(): NodeJS.ProcessEnv {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-dry-'));
  const fake = (name: string) => JSON.stringify({ email: `dry-${name}@example.invalid`, password: crypto.randomBytes(9).toString('hex'), studioId: 'dry' });
  for (const sub of ['pair', 'fresh/dry', 'studio']) fs.mkdirSync(path.join(dir, sub), { recursive: true });
  for (const name of ['ntowner2', 'seat2-cred', 'stress']) for (const sub of ['pair', 'fresh/dry', 'studio']) fs.writeFileSync(path.join(dir, sub, `${name}.json`), fake(name));
  fs.writeFileSync(path.join(dir, 'studio', 'ids.json'), '{}');
  fs.writeFileSync(path.join(dir, 'env'), 'STAGING_SUPABASE_URL=http://127.0.0.1:9\nSTAGING_SUPABASE_ANON_KEY=dry\nSTAGING_WORKER_URL=http://127.0.0.1:9/staging\n');
  return { STAND_PASS_SECRETS: path.join(dir, 'pair'), STAND_PASS_ENV: path.join(dir, 'env'), STAND_PASS_OUT: path.join(dir, 'out'), PASS_PW_OUT: path.join(dir, 'pw'), FRESH: 'dry', P14_STUDIO: path.join(dir, 'studio') };
}

/** The env of a step in one word: no space inside, so a line of the runner splits by spaces. «-» = none. */
export const stepEnv = (s: Pick<Step, 'env'>): string => Object.entries(s.env).map(([k, v]) => `${k}=${v.trim().replace(/\s+/g, '_')}`).join(',') || '-';

/** The screens a group walks: those of its shards. */
export function groupScreens(g: Group, all: Shard[] = shards()): string[] {
  const names = new Set(g.steps.map((s) => s.shard));
  return [...new Set(all.filter((s) => names.has(s.name)).flatMap((s) => s.screens))];
}

function main(argv: string[]): number {
  const at = argv.indexOf('--screens');
  const want = at >= 0 ? String(argv[at + 1] ?? '').split(',').filter(Boolean) : [];
  const picked = shards().filter((s) => !want.length || s.screens.some((x) => want.includes(x)));
  const wi = argv.indexOf('--widths');
  const widths = parseWidths(wi >= 0 ? String(argv[wi + 1] ?? '') : '');
  if (argv.includes('--groups')) {
    const all = shards();
    for (const g of GROUPS) {
      const screens = groupScreens(g, all);
      if (want.length && !screens.some((x) => want.includes(x))) continue;
      for (const w of widths) console.log(`${g.id}\t${g.lane}\t${widthLabel(w)}\t${g.steps.map((s) => (Object.keys(s.env).length ? `${s.shard}[${stepEnv(s)}]` : s.shard)).join(' ')}\t${screens.join(',')}`);
    }
    return 0;
  }
  if (!argv.includes('--dry')) { for (const s of picked) for (const w of widths) console.log(`${s.name}\t${widthLabel(w)}\t${s.screens.join(',')}\t${command(s, w)}`); return 0; }
  if (!process.env.P58_CDP_URL) { console.log('shards: --dry needs P58_CDP_URL (a throwaway Chrome with --remote-debugging-port) and P58_DRY_URL'); return 2; }
  const env = { ...process.env, ...dryWorld() };
  let bad = 0;
  for (const s of picked) {
    // one process per shard holds every picked width in dry: the walk is skipped, so no evidence folder is written
    const r = spawnSync(process.execPath, [path.join(ROOT, 'node_modules/@playwright/test/cli.js'), 'test', '-c', `tests/stand-pass/release/${s.folder}/playwright.config.ts`], { cwd: ROOT, env: { ...env, SPEC: s.file, KIT_WIDTHS: widths.map(widthArg).join(',') }, encoding: 'utf8', timeout: 600_000 });
    const all = `${r.stdout}${r.stderr}`;
    for (const w of widths) {
      const css = [...all.matchAll(new RegExp(`KIT START ${s.name} \\S+ dry ${widthLabel(w)} css (\\d+) `, 'g'))].map((m) => Number(m[1]));
      const ok = css.length > 0 && (!w || css.every((c) => c === w));
      if (!ok) bad += 1;
      console.log(`DRY ${s.name} ${widthLabel(w)} ${ok ? `STARTED css ${css.join(',')}` : `NOT STARTED (exit ${r.status}, css ${css.join(',') || 'none'})\n${all.split('\n').slice(-15).join('\n')}`}`);
    }
  }
  const runs = picked.length * widths.length;
  console.log(`DRY ${bad ? 'RED' : 'GREEN'}: ${runs - bad} of ${runs} shard width(s) started (${picked.length} shard(s) at ${widths.map(widthLabel).join(', ')})`);
  return bad ? 1 : 0;
}

// not process.exit(): it cuts what a slow reader has not taken yet, and a list that lost its tail reads as a whole one
if (isMain(import.meta.url)) process.exitCode = main(process.argv.slice(2));
