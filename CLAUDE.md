# Working in this repo

## Before every push, and before naming a PR
Run `scripts/pr-state.sh <branch>` (no argument = the current branch).

- **STOP** (exit 1): that branch's PR is already merged or closed. Never push there.
  Make a new branch from the latest `main` and open a new PR.
- **OK**: safe to push. After pushing, send Lindsay the PR link.

Why: Lindsay often merges as soon as a PR is green, so a PR opened earlier in the
same chat may already be merged. Pushes to its branch then go nowhere, and green
checks on GitHub don't show it (a merged PR's last commit still reports "success").
It happened Nov 15, Nov 16 and Dec 8, 2026. Don't use a PR's checks as a stand-in
for its state; look the state up.
