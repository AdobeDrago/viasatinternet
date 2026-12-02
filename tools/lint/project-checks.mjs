/*
 * Project checks (hard gate): repo rules that ESLint and stylelint can't express.
 * Runs in `npm run lint`, in CI, and on commit with --staged (reading the staged copies).
 *   node tools/lint/project-checks.mjs            all tracked files
 *   node tools/lint/project-checks.mjs --staged   files in the commit being made
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const VENDORED = 'scripts/aem.js';
// SHA-256 of the vendored EDS runtime. Updating aem.js is a deliberate, separately reviewed
// change: replace this hash in the same commit.
const VENDORED_SHA256 = '786e8019b14b4c0bee9df38a3162f129c04310d9d00e7a6dd326c7e5830c84ae';

const LOCAL_FILES = /(^|\/)(node_modules|coverage)\/|(^|\/)\.DS_Store$|(^|\/)\.env(\..+)?$/;
const ENV_EXAMPLES = /(^|\/)\.env\.(example|sample)$/;
const CONFLICT = /^(<{7} |={7}$|>{7} |\|{7} )/m;

/**
 * Lists problems in the given files.
 * @param {string[]} files repo-relative paths
 * @param {(file: string) => Buffer|null} read file contents, or null when deleted
 * @returns {string[]} one message per problem
 */
export default function projectIssues(files, read) {
  const issues = [];
  files.forEach((file) => {
    if (LOCAL_FILES.test(file) && !ENV_EXAMPLES.test(file)) {
      issues.push(`${file}: local or generated file; don't commit it.`);
    }
    const bytes = read(file);
    if (file === VENDORED) {
      const hash = bytes && createHash('sha256').update(bytes).digest('hex');
      if (hash !== VENDORED_SHA256) {
        issues.push(`${file}: vendored EDS runtime was changed or deleted. Don't edit it; see AGENTS.md.`);
      }
    }
    if (!bytes || bytes.includes(0)) return; // deleted or binary
    const text = bytes.toString('utf8');
    if (CONFLICT.test(text)) issues.push(`${file}: unresolved merge conflict markers.`);
    if (file === 'package.json') {
      try {
        const pkg = JSON.parse(text);
        const runtime = Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies });
        if (runtime.length) {
          issues.push(`${file}: devDependencies only (no build step); move ${runtime.join(', ')}.`);
        }
      } catch {
        issues.push(`${file}: invalid JSON.`);
      }
    }
  });
  return issues;
}

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

function stagedRead(file) {
  try {
    return execFileSync('git', ['show', `:${file}`], { maxBuffer: 64 * 1024 * 1024 });
  } catch {
    return null; // deleted in this commit
  }
}

function worktreeRead(file) {
  try {
    return readFileSync(file);
  } catch {
    return null;
  }
}

function main() {
  const staged = process.argv.includes('--staged');
  const files = (staged
    ? git('diff', '--cached', '--name-only', '--diff-filter=ACMRD')
    : git('ls-files')).split('\n').filter(Boolean);
  const issues = projectIssues(files, staged ? stagedRead : worktreeRead);
  if (issues.length) {
    process.stderr.write(`Project checks failed:\n${issues.map((i) => `  - ${i}`).join('\n')}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
