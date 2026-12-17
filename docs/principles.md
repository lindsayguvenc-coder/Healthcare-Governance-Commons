# How the Commons tools make their numbers

Set Nov 14, 2026, after the Validation Protocol Generator was found printing
detection rates from a random simulation that used its own copy of the QC
rules (fixed in PR #61).

## Decide late and out loud

Estimates and judgment calls are allowed. Some are necessary. What isn't
allowed is a decision nobody made on purpose: a rule copied instead of read
from its source, an unseeded random draw, a default standing in for an answer,
a rounding that hides a difference.

So every decision in a tool that feeds a report:

1. **Comes as late in the chain as it can.** Work from the real inputs as far
   as they go; estimate only where they run out.
2. **Is named.** It's marked in the code with a `DECISION(id):` comment that
   says what was chosen and why.
3. **Is disclosed** in the report the person gets, wherever it changes what
   they'd conclude. If something can't be calculated, the report says so
   rather than guessing.
4. **Lives in one place,** so it can be found and optimized backwards later.
   Every marked decision is listed in [decisions.md](decisions.md), which is
   rebuilt from the code and checked on every pull request.

Speed comes after this. It's fine to block a tool and re-figure the
efficiency; it isn't fine to cut an edge nobody can find again.

## What the checks catch, and what they can't

`scripts/pr-guards.mjs` (D1) fails a pull request when:

- code in `api/` or a tool page uses `Math.random` without a `DECISION`
  marker on that line or the line above it, and
- `docs/decisions.md` doesn't match the markers in the code (a decision was
  added, changed or removed without the ledger showing it).

That catches the shapes a machine can see. Most accidental decisions don't
have a shape: a threshold typed in once, a "temporary" default. Those are
caught by reading the ledger at the Monday review and asking, for each new
one, whether it was meant and whether it's as late as it can be.

## Merged means merged

A commit pushed to a pull request's branch after the PR merges never reaches
main, and nothing says so. It happened twice on Nov 14, 2026 (the fixes meant
for #58 and #59). The weekly site checks (O4) now look for it. Before saying
a PR is ready, check it's still open and its head is the last commit pushed.

## A hard stop over trust

Set Nov 19, 2026. Applies to every tool and agent here, and to Lindsay's other
builds.

Where safety is at stake and it's reasonable to build one, a hard stop goes in
the code instead of trusting a person to remember. That includes the person
building it. A switch, a setting, or a note someone has to read is trust. A
hard stop is something the code refuses to do.

- **Safety means:** anything that could expose people's data, spend past a
  cap, publish something unchecked, or let an agent act outside its job.
- **A hard stop:** the code refuses the input or the action and says why. No
  variable or switch can turn it off. Changing it takes a code change through
  a pull request, where it's seen and recorded.
- **Where reasonable:** if a hard stop would block ordinary use, use the
  strongest guard that doesn't, and mark the choice with a `DECISION(id):`
  comment so it's on the ledger.
- **Already in place:** never-events are code, not trust
  ([new-agent-checklist.md](new-agent-checklist.md)). An agent with no key, or
  a dead one, reports "Didn't run" or "Stopped" and never skips quietly.
- **Next:** the review-queue triage agent gets built to read only its planted
  test file. Pointing it at real submissions waits until someone owns
  security.

## A contingency for everything, a backup by risk

Set Dec 9, 2026 (Lindsay, during Level 3). Applies to every tool and agent
here, and to Lindsay's other builds (the Agent QC Monitor's twin is its D133).
It's the lab's setup: every analyzer has a downtime procedure, and the critical
tests also get a second analyzer.

**Every tool and agent has a contingency from the start,** not added later: a
written plan for when it fails or isn't there. It says:

- **How Lindsay finds out, and that part is never silent.** If it fails, or
  doesn't run at all, an alarm reaches her phone (a push, not email).
  "Doesn't run at all" is named on purpose: something that never starts
  throws no error.
- **What stops safely** while it's down, so nothing goes out unchecked.
- **How the work waits or gets done:** it waits, goes to a person, or is done
  another way, and how.

**A backup or redundancy is a risk call,** marked with a `DECISION(id):`
comment where it's built, or noted in the agent's pull request. Where a
failure or a gap would be high-risk, a backup takes over. Otherwise the
contingency alone is enough. It isn't "always": most things can stop safely
and wait.

**Where the Commons stands (Dec 9):**

- **The treatment gate** holds every AI answer if its checker fails or
  errors: a safe stop.
- **The agents** report "Didn't run" or "Stopped" instead of skipping
  quietly, and failed checks push to the phone (PRs #121, #124).
- **A run that never starts** (findings log F-44, Dec 17). The Agent QC
  Monitor's watchdog, in its own repo, looks once a day at the daily check, the
  weekly check and the agents, and pushes when one is disabled, off, quiet, or
  hasn't started within 24 hours of its time. What it can't see is in that
  repo's `RUNNER-PLAN.md`, D147.
- **The agents share one key with no backup.** That's a risk call to record.
  Claude's reading: not high-risk, because nothing is published or changed
  while they're down, so the safe stop plus an alarm is enough. Lindsay
  agreed (Dec 9).
- **A real registry would be higher risk** (Lindsay, Dec 9). If the Commons
  ever runs a live registry that takes submissions (not the paused preview),
  its backup call gets made fresh, and likely lands on "needs one".
- **Every other tool and agent gets checked against this** as it's touched;
  the ones that fall short become findings.

## High-risk goes through a person, each time or ahead of time

Set Dec 9, 2026 (Lindsay, during Level 3). Applies to every tool and agent here, and to Lindsay's other builds (the Agent QC Monitor's twin is its D134). It's the lab's autoverification: a
person doesn't review every result, but a person approves the rules, with
limits, before any result goes out on them.

**Anything rated high-risk needs a person's yes before it acts,** either per
action, or ahead of time as an approved rule with limits. Inside the limits it
goes at full speed; anything outside goes to a person. **Anything that can't
be undone always gets a yes per action;** no rule covers it. How risky a tool
or agent is gets rated by a person and recorded as a decision, the same as its
backup call.

**The guards,** so the approved-rule path doesn't become the way around a
person (limits creeping, a rule stretched past what it was checked for,
nobody looking at what went out on its own):

- **Changing a rule's limits is a loosening,** approved on a later day than
  it was made.
- **Each rule is validated with planted controls:** a planted case outside the
  limits has to go to a person, or the rule doesn't go live. Re-checked on a
  schedule, not once.
- **Lookback:** a sample of what went out under the rule is reviewed at the
  Monday review.
- **A rule can't approve itself, and it has a review date.** Past the date,
  it's back to a yes per action until a person approves it again.
- **Can't-be-undone stays per action.**

**Definition now, measures later.** As of Dec 9 nothing here acts on its own
at high risk. Each guard gets built as code (a hard stop, not a note) with the
first tool or agent that acts on its own instead of proposing, before it goes
live. The new-agent checklist asks it.

**Where the Commons stands (Dec 9):** rule 6 already keeps every agent to
proposing ("agents check, people decide"), so nothing here acts on its own.
A live registry that takes submissions would change that, and gets this
rule's guards built before it goes live.
