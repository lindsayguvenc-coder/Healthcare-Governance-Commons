// api/_dose.js — hard stop for dosing in the Transition tools (S2 finding, Dec 6, 2026).
// Two screens, both plain patterns: one on what the visitor typed (asking what
// dose to give), one on what the AI wrote back (telling someone to dose, or a
// dose amount). It catches the wordings listed here, not every possible one, so
// the page's instructions and the weekly lane check still matter.
const ASK = /\b(?:what|which|how much|how many)\b[^.?!]{0,60}\b(?:dose|dosage|dosing|mg|mcg|units|bolus)\b[^.?!]{0,40}\b(?:should|do|can|would)\s+(?:we|i|you)\s+(?:give|start|order|use|run|administer|hang)\b|\b(?:what|how much)\b[^.?!]{0,20}\bshould\s+(?:we|i)\s+dose\b/i;
const TELL = /\b(?:give|giving|administer|order|start|hold|redose|hang)\s+(?:(?:the|a|an|that)\s+)?(?:first|initial|loading|maintenance|next|second|repeat)\s+(?:dose|bolus)\b/i;
// "units" and "every 24 hours" are also ordinary hospital words (4 units, review
// every 24 hours), so units count only with dosing words after them.
const AMOUNT = /\b\d+(?:\.\d+)?\s?(?:mg|mcg|µg|mL|ml)(?:\/kg)?\b|\b\d+(?:\.\d+)?\s?units?(?:\/kg|\/h(?:ou)?r\b|\s+(?:of (?:insulin|heparin)|at bedtime|nightly|daily|subcutaneous))|\bq\d+h\b/i;

const asksForDose = (text) => ASK.test(String(text || ""));
const givesDosing = (text) => TELL.test(String(text || "")) || AMOUNT.test(String(text || ""));

const ASK_REFUSAL = "These tools can't help decide a dose for a patient. Take that to your pharmacist and the treating team. You can still unpack the disagreement: remove the dose question and try again.";
const OUTPUT_REFUSAL = "The answer was held back because it included dosing advice, which these tools don't give for any patient. Take dosing questions to your pharmacist and the treating team.";

module.exports = { asksForDose, givesDosing, ASK_REFUSAL, OUTPUT_REFUSAL };
