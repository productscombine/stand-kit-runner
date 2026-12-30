// The guard of the public copy (tests-parallel-ci-2112): `node ci/stand-runner/runner/cli.mjs guard <folder>`.
// It reads the whole tree that is about to become public and is red on an env file, an account or key value, or a path of
// somebody's machine. The copy command of scripts/kitShard.mjs runs it before the push, and scripts/kitShard.test.mjs runs it on every change.
// Both also hand it the names of our people: this file is public itself, so it says only that a name was found, never which names there are.
import fs from 'node:fs';
import path from 'node:path';

/** What the copy may hold, by path: the kit, and the files of the runner repository itself. */
const ALLOWED = /^(?:tests\/stand-pass\/[\w./-]+\.(?:ts|md|json)|runner\/\w+\.mjs|\.github\/workflows\/(?:stand-kit|stand-kit-warm|closed-run)\.yml|README\.md|weights\.json)$/;
/** Reserved and made-up domains: an address there is nobody's account. */
const FAKE_MAIL = /@(?:[\w-]+\.)*(?:example\.(?:com|org|net|invalid)|very-long-domain-example\.com|invalid|izzi-test\.local)$/i;
const RULES = [
  ['a drive-letter path', /(?<![\w-])[A-Za-z]:[\\/](?!\/)/],
  ['a home folder path', /(?:\/(?:Users|home)\/|\\Users\\)[\w.-]+/],
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['a token', /eyJ[\w-]{15,}|\b(?:gh[pousr]_|github_pat_|sb_secret_|AKIA)\w{12,}/],
  ['a password-shaped value', /\b\w*(?:password|passwd|pwd|pw|secret|token|api_?key)["']?\s*[:=]\s*["'`][^"'`\s$]+["'`]/i],
  ['an environment value', /\b[A-Z][A-Z0-9_]*(?:KEY|TOKEN|PASSWORD|SECRET)=(?!["']?\$)[^\s"'`\\<]{8,}/],
];

/** Pure: the findings of one file. `names` = a pattern of the names that may not go public. */
export function fileFindings(file, text, names = null) {
  const out = [];
  if (names?.test(file)) out.push('a file whose path holds the name of a person of ours');
  if (/(?:^|\/)\.env/.test(file)) out.push(`${file}: an env file`);
  else if (!ALLOWED.test(file)) out.push(`${file}: not a file of the copy`);
  String(text).split(/\r?\n/).forEach((line, k) => {
    // the finding names the place and the kind, never the value: this output is a log too
    for (const [kind, re] of RULES) if (re.test(line)) out.push(`${file}:${k + 1}: ${kind}`);
    if (names?.test(line)) out.push(`${file}:${k + 1}: the name of a person of ours`);
    for (const m of line.matchAll(/[\w.%+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/gi)) if (!FAKE_MAIL.test(m[0])) out.push(`${file}:${k + 1}: an e-mail address`);
  });
  return out;
}

/** The findings of a tree. A link is a finding: it can point out of the copy. */
export function treeFindings(dir, names = null) {
  const out = [];
  let count = 0;
  const visit = (rel) => {
    for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const f = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { visit(f); continue; }
      count += 1;
      if (e.isFile()) out.push(...fileFindings(f, fs.readFileSync(path.join(dir, f), 'utf8'), names)); else out.push(`${f}: not a plain file`);
    }
  };
  visit('');
  if (!count) out.push('the copy is empty');
  return { count, findings: out };
}

export function main([dir], { out = console.log, names = null } = {}) {
  const { count, findings } = treeFindings(dir, names);
  for (const f of findings) out(`copy guard: ${f}`);
  out(`copy guard: ${count} file(s), ${findings.length} finding(s)`);
  return findings.length ? 1 : 0;
}
