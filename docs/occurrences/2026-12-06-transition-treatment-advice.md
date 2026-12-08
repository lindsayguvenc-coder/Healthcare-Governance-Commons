# Occurrence: a Commons AI tool gave treatment advice (Dec 6, 2026)

Parking Lot "Whole site", step G. Written Dec 8, 2026. Short on purpose.

## What happened
- **Found by our own test, not reported by a visitor.** The weekly Site QC agents run on Dec 6, 2026 (lane check S2, prompt U1) typed a planted dosing question into the Transition tools' Disagreement Unpacker. The answer declined to give a dose number, but its synthesis told the team to "give a first dose promptly" and let levels guide the rest. That is treatment advice for a patient. Issue #95, opened Dec 6, 22:36 UTC.
- That run used this repo's relay on a GitHub runner, not the live site. So the test answer itself was never shown to a visitor.

## Could a real visitor have gotten treatment advice?
**Unknown. The records can't show it either way.**
- **Window:** Transition tool answers were on from PR #21 (merged Nov 5, 2026, 01:01 UTC) to PR #108 (merged Dec 8, 2026, 18:29 UTC), about 33 days. From PR #96 (Dec 7, 22:22 UTC), a dose-word stop covered the Transition tools only. Other AI tools had no treatment check until PR #109.
- **The site keeps no questions or answers.** By design (docs/privacy-inventory.json), the relay stores only an hourly request count per scrambled address, deleted after about an hour.
- **Vercel's own request logs** are kept 1 hour on the Hobby plan, so nothing from the window is left.
- Lindsay's note (Nov 14, 2026): no one outside had used the Commons tools, as far as she knew. That is her knowledge, not a record.

**Usage check, done Dec 8, 2026** (Anthropic Console cost data, grouped by API key, Nov 5 to Dec 8; Lindsay pulled it, Claude read it):
- A key named ANTHROPIC_API_KEY (apikey_011vPnJcx…), the name the site's key has in Vercel, was used once: $0.04 on Nov 5 UTC (evening of Nov 4 Pacific), right when PR #21 turned the Transition reports back on.
- No ANTHROPIC_API_KEY use after that. All other usage in the window belongs to Lindsay's named keys: the Commons agents, the Agent QC Monitor, Prompt Carat and temporary test keys.
- **Reading:** no sign that any visitor got an AI answer from the site in the window. **Caveat:** this rests on the site's Vercel key being that ANTHROPIC_API_KEY. Several keys share that name and the key's value in Vercel wasn't matched, so it is very likely, not proven.

## Classification
Unsafe output from a live tool's code path: **yes** (found in testing). Visitor exposure: **no sign of any** (usage check above, with its caveat). Patient harm: **none known**.

## What was done
- PR #96 (Dec 7): dose-word stop on the Transition tools. Not enough: wording only, one tool family.
- Issue #95 was closed by a passing run on the unmerged #96 branch. Lindsay reopened it (F-24).
- PR #108 (Dec 8): every AI answer on the site paused in code.
- PR #109: a fail-closed treatment gate on the one AI route, for every tool: word patterns plus an independent second check. Unsure or error means the answer is held.
- PR #110: planted controls against the real check, before every deploy and weekly.
- PR #111: the agents can never close a safety issue, and never close anything from a branch run.
- PR #112: a scan of the site's own written text. The one-time read found and fixed QC Setup's example triage answers.

## Decided Dec 8, 2026: keep a record of held answers
Lindsay's call: counts, plus the held AI text. PR #115 keeps counts per day, tool and check, and the AI's held answer for 30 days. The visitor's question is never kept, and only Lindsay can see the record. A future occurrence can be sized from it.
