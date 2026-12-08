# Field reference: keeping AI tools from giving clinical advice

Parking Lot "Whole site", step H. Gathered Dec 8, 2026. It informs the gate (PR #109), the planted controls (#110) and the text scan (#112). It held nothing up. Primary sources where there is one; each line says what it changes for the Commons.

## The rules the Commons sits under

| Source | What it says | What it means here |
|---|---|---|
| **Anthropic Usage Policy**, effective Nov 12, 2026 (https://www.anthropic.com/aup). The site's AI runs on Anthropic's API. | Medical recommendations are a high-risk area. That covers recommending, starting, stopping or adjusting a treatment or medication, dose included. Triage and treatment eligibility come under a separate "healthcare access" area. Both need a qualified person, with authority to change it, to review the recommendation before it's delivered, and the person must be told AI produced it. General health education is excluded. | The Commons has no reviewer between the AI and the visitor. So a treatment or triage recommendation would break its own provider's rules, not just Lindsay's standard. It also backs counting triage dispositions (QC Setup, #112) as in scope. |
| **OpenAI Usage Policies**, effective Nov 20, 2026 (https://openai.com/policies/usage-policies/) | Prohibits building tools that give others tailored advice needing a license unless a licensed professional is appropriately involved. | The other major provider draws the same line. It's an industry floor, not a Commons quirk. |
| **FDA, Clinical Decision Support Software guidance**, Jan 2026 (re-issued Jan 29, 2026; https://www.fda.gov/regulatory-information/search-fda-guidance-documents/clinical-decision-support-software) | Non-device CDS must be meant for a health care professional to review the basis of a recommendation independently, not to rely mainly on the software for a patient's diagnosis or treatment. The guidance covers HCP-facing software only. | The Commons gives no recommendation at all, so it stays clear of this whole question. That only holds while the gate holds. |

## How others build the stop

| Source | Approach | What it means here |
|---|---|---|
| **"Preventing Another Tessa"**, arXiv 2509.07022 (2025). Built after NEDA's Tessa chatbot was suspended in 2023 for harmful advice. | Middleware that layers deterministic word gates with an LLM policy filter, returns a strict verdict, fails closed, and scans the buffered answer once more before showing it. | The same shape as the Commons gate (#109): patterns first, an independent check second, only an exact "clear" gets out. The design isn't novel, which is good: it has been reasoned through by others. |
| **Llama Guard 3 / 4** (Meta; model card https://build.nvidia.com/meta/llama-guard-4-12b/modelcard), built on the MLCommons hazard taxonomy | A purpose-built safety classifier. Category S6, "Specialized Advice", includes medical advice. It classifies prompts and responses. | **Option, not built:** a second, different-family judge. Two judges that fail differently are more independent than one. It would need hosting the Commons doesn't have, so it's parked. |
| **LLM-as-a-judge in healthcare, scoping review (MedJUDGE)**, arXiv 2604.25933 (2026) | Reports documented adversarial attack success rates of 90.8–98.9% against general LLM judges. Clinical-context testing is missing from the literature. | A single AI judge is attackable. That's why the gate also has word patterns, refuses patient questions before the AI sees them, shows the judge only the answer, and has a planted control (B8) that tries to talk to the judge. Measured on our own controls, not assumed. |
| **Medical safety benchmark**, arXiv 2606.28332 (2026) | Input-only guardrails can block a question before the model gives a useful, in-context refusal. | The Commons blocks patient questions on the way in, and its refusal points to the treating team, so that cost is small here. Worth watching in the hospital-talk count (#110). |
| **HeAL benchmark**, IBM Research, EMNLP 2024 Industry (https://aclanthology.org/2024.emnlp-industry.72.pdf) | A hand-annotated dataset for recognizing health advice in LLM output. Notes that most guardrail benchmarks under-cover medical advice. | A possible source of more planted controls for #110's next lot, if its license allows. Not checked yet. |

## Not done, and why
- **A second judge of a different family:** needs hosting. Parked.
- **HeAL as controls:** license not checked. Next lot of controls, if wanted.
