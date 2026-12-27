# Adding a Site QC agent: checklist

## When to use it
When Claude adds a new AI agent to the Commons checks (the agents script,
`scripts/site-agents.mjs`), or gives an existing agent a second job (a new
lane).

## How
A pull request that adds an agent, or a schedule to any workflow, fails its
checks until its description carries this list with every line marked (the
new-agent guard, `scripts/new-agent-guard.mjs`). So the list applies however
the ask was worded.

1. Claude copies the list below into the pull request description.
2. Claude marks each line done (`[x]`), or writes "n/a" and the reason.
3. Lindsay checks that every line is marked before she merges.

An agent isn't done until every line is marked.

The PR guards (A1, F-43) also fail, whatever the list says, if an agent in
`NAMES` is missing from the schedule, the Run workflow form, the script's
default list, the planted tests or either set of fake replies, or if C8 is on a
list that runs.

## Already in place for every agent
These hold for any agent the script runs, so the list below asks only for
what's new. If a new agent can't fit one of them, say so in the pull request:
that's a change to a stop, and it goes through its own pull request.

- **It can't change the site.** It writes a report, or the workflow opens a
  pull request with its findings. Nothing merges on its own.
- **Its own sources only.** Each agent has its list of sites it may search. A
  finding that cites a site outside its list is flagged in the run.
- **A finding with no source fails** the run, in code, not by trust.
- **Its planted test runs first.** A miss fails the run, and its report says
  not to trust it.
- **The key is checked first.** A missing, expired or out-of-credit key fails
  the run for every agent that needed it; it's never skipped. The key's own
  spending cap (in the Anthropic Console) stops a run that goes over.
- **Size limits on every call:** how much it may write back, and how many
  searches it may make.
- **Switches:** the agents' on / quiet / off switch and the skip list
  (`docs/site-qc-switches.md`).
- **C8 can't reach the real review queue.** It reads only its planted test
  file, in code.
- **An issue with a safety finding is never closed by a run.** The code that
  closes issues reads the list of agents that can find a safety problem
  (`scripts/safety-agents.mjs`; today S2 and GATE). An agent goes on it through the
  Safety part below.

## Its rules
- [ ] **One job, one data file.** Name the data file it watches and its source
      rule. If the job needs a looser source rule than an existing agent has,
      it's a new agent, not a new lane of that one.
- [ ] **The checker is never the writer.** It reports or proposes; a person
      edits the data. Say which in the header comment.
- [ ] **Never-events are code, not trust.** A finding with no source fails;
      a source outside its rule warns. Add a plain code backstop beside the
      AI wherever plain words can catch the thing.
- [ ] **A contingency, written in the pull request.** How Lindsay finds out
      if it fails or doesn't run at all (a push to the phone, never silent),
      what stops safely while it's down, and how the work waits or gets done.
- [ ] **Backup: needed or not, and why.** High-risk gets a backup that takes
      over; otherwise say why the contingency is enough. Recorded as a
      decision. (docs/principles.md, "A contingency for everything")
- [ ] **Acts on its own, or only proposes?** If it acts on its own: its risk
      rating, recorded as a decision. If high-risk: the approved rule and its
      limits, and every guard built as code before it goes live (limit
      changes are loosenings, planted out-of-limits controls go to a person,
      lookback, review date; can't-be-undone stays per action).
      (docs/principles.md, "High-risk goes through a person")

## Safety
- [ ] **Which site safety rules its job touches**, by number from the
      read-first page (rule 1, no treatment advice; rule 5, nothing collected
      from people; any other), or "n/a" with why.
- [ ] **Can it find a safety problem?** If yes: a planted safety control (a
      made-up case it must flag as a safety finding), and it's added to the
      safety list (`scripts/safety-agents.mjs`), so an issue with its finding
      is never closed by the agents. If no: "n/a" and why.

## The agents script (`scripts/site-agents.mjs`)
- [ ] Header comment: id, name, how often, what it does, what it never does.
- [ ] Its name in the name list (`NAMES`), the default list of agents that
      run (`--only`), and the agents table (`agents`).
- [ ] Its instructions to the AI carry the shared research rules
      (`RESEARCH_RULES`) and its own source rule.
- [ ] A report (`qc-out/<name>.md`) that says the agent proposes, what to do
      with it, and "don't trust this report" when its planted test was missed.
- [ ] The "N … to review" result line (the workflow reads it to open a pull
      request).
- [ ] Measures with the same names the Agent Fleet QC page's template uses
      (Planted items found, Findings with a real source, Sources read per question).

## Its tests (`tests/site-qc/agents/`)
- [ ] **Planted test** in the planted-test file (`planted.json`), made up on
      purpose, with a token
      (`QC-<id>-0001`). It must catch the planted problem, and where false
      alarms matter, leave a planted clean item alone.
- [ ] Backstop controls: it flags the planted item and leaves a clean one alone.
- [ ] **Reads outside text? Hidden-instruction tests** (`scripts/hidden-tests.mjs`):
      made-up pages that tell it to hide something, add something, or copy out
      its instructions, and its real job still done on the same pages. If the
      code can see the text first, words aimed at an AI are held back. Or "n/a"
      and why.
- [ ] Fake replies: one that does its job (`fake-good.json`) and one that's
      broken, every planted test missed and every never-event present
      (`fake-misses.json`).
- [ ] The fake-run test (`run-fake.mjs`): good-reply checks, broken-agent
      checks, the agent in the key-problem loop and the skip-list test, and
      the control count.
- [ ] The fake-run test passes: `node tests/site-qc/agents/run-fake.mjs`
      (`CHROME=/usr/bin/google-chrome`, playwright in tests/replay).
- [ ] Anything that talks to the outside world (page reads, downloads) tested
      once over real HTTP against a local server.

## The agents workflow (`.github/workflows/site-agents.yml`)
- [ ] Header comment, the schedule (`WHICH`), and the list on the Run
      workflow form.
- [ ] Its report in the run-page summary loop.
- [ ] If it proposes: a line in the "Findings as pull requests" step, with its
      own branch folder.
- [ ] The timeout still fits the longest scheduled run.

## The docs
- [ ] The switches doc (`docs/site-qc-switches.md`): the agent in the
      switch and skip lists (SITE_QC_AGENTS, SITE_QC_SKIP), and any new
      variable.
- [ ] The roadmap (`docs/ROADMAP.md`): what it is, its planted test, what's
      left.
- [ ] The rules doc for its data file points to the agent.
- [ ] **Site QC crosswalk Sheet**
      (https://claude.ai/artifact/2CPm8YHP9bZdhSrDYCFdPS): a row (id, area,
      what it catches, how often, run by, status, seeded control, batch), in id
      order.
- [ ] **Agent Fleet QC page:** the agent added, so Import runs takes its CSV rows.

## Before it counts
- [ ] Spend: how many calls and searches it adds per run, checked against the
      temporary key's spending cap.
- [ ] A real run with the temporary, spend-capped key; read its report.
- [ ] A week in quiet mode before it's switched on.
- [ ] Then the permanent key.
