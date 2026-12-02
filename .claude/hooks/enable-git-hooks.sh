#!/bin/sh
# Claude Code SessionStart hook: turn on this repo's git hooks (husky) for anyone who
# hasn't run `npm i` since the hooks were added. Git never enables a repo's hooks by
# itself; `npm i` does, through the `prepare` script. Quiet, and never blocks a session.
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
if [ "$(git config --local core.hooksPath)" = ".husky/_" ] && [ -d node_modules/husky ]; then
  exit 0
fi
command -v npm >/dev/null 2>&1 || exit 0
if npm install --no-audit --no-fund --loglevel=error >/dev/null 2>&1; then
  echo "Ran npm install: git hooks (lint, commitlint, commit template) are now enabled."
else
  echo "Couldn't run npm install; run it yourself to enable the git hooks."
fi
exit 0
