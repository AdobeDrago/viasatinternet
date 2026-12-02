/*
 * Pull request check (hard gate): the description must link the branch preview, as AGENTS.md
 * requires: https://{branch}--viasatinternet--adobedrago.aem.page/{path}
 * Runs in CI on pull_request events (re-runs when the description is edited).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = 'viasatinternet--adobedrago.aem.page';

/** EDS turns a branch name into a hostname label: lowercase, non-alphanumerics become "-". */
export function previewHost(branch) {
  const label = branch.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `${label}--${SITE}`;
}

/**
 * @param {string} body pull request description
 * @param {string} branch head branch name
 * @returns {string[]} problems, empty when the description has a preview link
 */
export function previewIssues(body, branch) {
  const host = previewHost(branch);
  const links = (body || '').match(/https:\/\/[^\s<>()[\]"'`]+/g) || [];
  const found = links.some((link) => {
    try {
      return new URL(link).hostname.toLowerCase() === host;
    } catch {
      return false;
    }
  });
  return found ? [] : [`Add a branch preview link to the PR description, e.g. https://${host}/`];
}

function main() {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  if (!event.pull_request) throw new Error('pr-checks needs a pull_request event.');
  const issues = previewIssues(event.pull_request.body, event.pull_request.head.ref);
  if (issues.length) {
    process.stderr.write(`${issues.join('\n')}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
