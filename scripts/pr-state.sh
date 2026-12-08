#!/usr/bin/env bash
# scripts/pr-state.sh [branch]: is it safe to push to this branch?
# Run before every push and before naming or reporting a PR (CLAUDE.md).
# Lindsay often merges right away, so a PR opened earlier in the same chat may
# already be merged; a push to its branch then goes nowhere (Nov 15, Nov 16 and
# Dec 8, 2026). Exit 0 = safe; exit 1 = STOP, start a new branch and a new PR.
set -euo pipefail
branch="${1:-$(git rev-parse --abbrev-ref HEAD)}"
repo="$(git remote get-url origin | sed -E 's#^.*github\.com[:/]##; s#\.git$##')"
owner="${repo%%/*}"
json="$(gh api "repos/$repo/pulls?head=$owner:$branch&state=all&per_page=50")"

open="$(jq -r '[.[] | select(.state == "open")][0] | if . == null then "" else "#\(.number) \(.head.sha)" end' <<<"$json")"
if [ -n "$open" ]; then
  num="${open%% *}"; sha="${open##* }"
  local_sha="$(git rev-parse "$branch" 2>/dev/null || echo "")"
  echo "OK: PR $num is open for '$branch'."
  if [ -n "$local_sha" ] && [ "$local_sha" != "$sha" ]; then
    echo "    Its head on GitHub is ${sha:0:7}; this clone is at ${local_sha:0:7}. Push, then check again."
  fi
  exit 0
fi

closed="$(jq -r '[.[] | select(.state == "closed") | "#\(.number) " + (if .merged_at then "merged" else "closed" end)] | join(", ")' <<<"$json")"
if [ -n "$closed" ]; then
  echo "STOP: '$branch' belongs to PR $closed. Don't push here."
  echo "      Make a new branch from the latest main and open a new PR."
  exit 1
fi

echo "OK: no PR for '$branch' yet. Push it and open one."
