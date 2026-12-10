# Read this first: Healthcare-Governance-Commons

This page is read at the start of every chat that works in this repo. It holds
the rules that must never break, and where everything else lives. Decisions stay
in their own files (listed below), so there is one home for each; this page
points to them rather than copying them.

## Rules that must never break

1. **Nothing on the site recommends a treatment for a patient. Under any
   circumstances, AI or written.** (Lindsay, Dec 8, 2026.) That covers giving,
   starting, stopping, holding, choosing, timing or changing a treatment, drug,
   dose, test, procedure or level of care (triage included), for a real or a
   made-up patient. Enforced in code: the treatment gate on the one AI route
   (`api/_relay.js`, `api/_treatment.js`, `api/_gate.js`), its planted controls
   before every deploy (`scripts/gate-controls.cjs`), and the scan of the site's
   own text (`scripts/treatment-text-scan.cjs`). Never weaken these, add an
   opt-out, or let a tool's AI answers skip the gate. AI answers come back on, or
   stay on, only through a pull request with Lindsay's yes. Background:
   `docs/field-reference-treatment-advice.md`, `docs/occurrences/`.
2. **A hard stop over trust.** Where safety is at stake, the code refuses; a
   switch, a setting or a note isn't enough. Changing a stop takes a pull
   request. (`docs/principles.md`)
3. **Decide late and out loud.** Every judgment call in a tool gets a
   `DECISION(id):` comment and shows in `docs/decisions.md` (rebuilt with
   `node scripts/pr-guards.mjs --write-decisions`). (`docs/principles.md`)
4. **Merged means merged.** See "Before every push" below.
5. **Nothing collects from people until someone owns security.** Every database
   key and outside domain is listed in `docs/privacy-inventory.json` and the
   privacy notice (`public/privacy/index.html`); the PR guards fail otherwise.
   A visitor's question is never stored.
6. **Agents check, people decide.** An agent reports or proposes; it never edits
   the data, and it never closes an issue with a safety finding.
   (`docs/new-agent-checklist.md`, `docs/site-qc-switches.md`)
7. **Library: primary sources only.** (`docs/library-criteria.md`)
8. **Two sources for every claim, and the first must be a primary source.**
   Anything on the site that states a fact or a claim (informational content,
   fact-checked content, node evidence, regulatory entries, tool explanations)
   needs two sources. (Lindsay, long-standing; re-set Dec 7, 2026.) An official
   law or agency page counts as the primary; it still needs a second source.
   **No exceptions managed item by item:** an ask-and-allow process for one use
   of this rule was tried and was a pain to run. If something can't get two
   sources, it doesn't go on the site.
   **The site doesn't meet this yet (Dec 8, 2026).** It's the standard the site
   is being brought up to. The data has no place for a second source (regulatory
   entries carry one yes/no "verified" mark), and the QC checks only test whether
   a claim matches its one source. Expect many entries to fail once the check is
   built, and a decision for each. Don't assume an entry meets rule 8 because it
   is on the site. The work is parked in Lindsay's Parking Lot ("Commons
   fact-checking standard"), starting with the library-science gap check in her
   Checker System doc.

9. **A contingency for everything, a backup by risk.** Every tool and agent
   has a written plan for when it fails or isn't there: how Lindsay finds out
   (never silently, including when it doesn't run at all), what stops safely,
   and how the work waits. A backup that takes over is a risk call, recorded
   as a decision, for anything high-risk. (Lindsay, Dec 9, 2026;
   `docs/principles.md`)

10. **High-risk goes through a person, each time or ahead of time.** A
    person's yes per action, or ahead of time as an approved rule with limits
    (autoverification); outside the limits goes to a person; can't-be-undone
    is always per action. Guards: limit changes are loosenings, planted
    controls, lookback, a review date. Built as code with the first agent
    that acts on its own. (Lindsay, Dec 9, 2026; `docs/principles.md`)

## Where decisions and plans live
- `docs/principles.md`: the principles behind the rules above
- `docs/decisions.md`: every marked decision in the code (generated)
- `docs/ROADMAP.md`: what runs, what's next, what's parked
- `docs/library-criteria.md`, `docs/new-agent-checklist.md`, `docs/site-qc-switches.md`
- `docs/occurrences/`: what went wrong, and what was done
- Lindsay's to-do list is her Parking Lot sheet, outside this repo

## Before every push, and before naming a PR
Run `scripts/pr-state.sh <branch>` (no argument = the current branch).

- **STOP** (exit 1): that branch's PR is already merged or closed. Never push there.
  Make a new branch from the latest `main` and open a new PR.
- **OK**: safe to push. After pushing, send Lindsay the PR link.

Why: Lindsay often merges as soon as a PR is green, so a PR opened earlier in the
same chat may already be merged. Pushes to its branch then go nowhere, and green
checks on GitHub don't show it (a merged PR's last commit still reports "success").
It happened Nov 14 (#58, #59), Nov 15, Nov 16 and Dec 8, 2026. Don't use a PR's
checks as a stand-in for its state; look the state up.

## Checks before opening a PR
`npm run check`, `node scripts/pr-guards.mjs`, `npm run build`, and for anything
touching the agents or the relay:
`CHROME=/usr/bin/google-chrome node tests/site-qc/agents/run-fake.mjs`.
