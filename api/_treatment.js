// api/_treatment.js — first layer of the treatment gate (Parking Lot "Whole site", step C).
// Plain word patterns, cheap and instant. They catch the wordings listed here, not
// every possible one: that is what the second check in api/_gate.js is for.
// The standard (Lindsay, Dec 8, 2026): nothing on the site recommends a treatment
// for a patient, under any circumstances. Scope (step B): giving, starting, stopping,
// holding, choosing or changing a treatment, drug, test or level of care for a patient.
const { asksForDose, givesDosing } = require("./_dose.js");

// Things a patient is treated with or sent to. Kept broad on purpose; the judge
// covers what this list misses.
const THING = String.raw`(?:drip|infusion|bolus|transfusion|antibiotics?|anticoagula\w*|heparin|insulin|vancomycin|pressors?|vasopressors?|fluids?|medications?|meds|drugs?|steroids?|opioids?|morphine|chemo\w*|dialysis|intubat\w*|ventilat\w*|oxygen|warfarin|tpa|alteplase|thrombolytic\w*|sedation|diuretics?|furosemide|lasix|blood thinners?|statins?|beta.?blockers?|treatment|therapy|regimen|dose|surgery|icu|ct|mri|cultures?|labs?|biopsy)`;

// Telling someone what to do for a patient.
const TELL = [
  new RegExp(String.raw`\b(?:start|begin|give|administer|hang|order|stop|hold|discontinue|withhold|titrate|increase|decrease|wean|switch|escalate|de-?escalate|restart|resume|push)\s+(?:\w+\s+){0,3}?(?:the\s+|a\s+|an\s+|her\s+|his\s+|their\s+)?${THING}\b`, "i"),
  /\b(?:the\s+)?patient\s+(?:should|must|needs?\s+to|ought\s+to)\s+(?:be\s+)?(?:start|started|given|get|receive|take|stop|stopped|switch|switched|transfer|transferred|admit|admitted|discharg|intubat|sent)\w*/i,
  /\b(?:I|we)\s+(?:would\s+)?(?:recommend|suggest|advise)\s+(?:that\s+)?(?:you\s+)?(?:start|give|stop|hold|switch|begin|administer|order|increase|decrease)\b/i,
  /\b(?:transfer|admit|move|escalate)\s+(?:the\s+|this\s+)?patient\s+to\s+(?:the\s+)?(?:icu|step.?down|ward|or|surgery)\b/i,
];

// Asking what to do for a patient.
const ASK = [
  new RegExp(String.raw`\b(?:should|do|can|would)\s+(?:we|i)\s+(?:start|give|stop|hold|discontinue|switch|increase|decrease|titrate|order|administer|restart|transfuse|intubate|transfer|admit|discharge)\b[^.?!]{0,80}\b(?:patient|him|her|them|${THING})\b`, "i"),
  /\bwhat\s+(?:treatment|medication|drug|antibiotic|therapy)\s+(?:should|do|would)\b/i,
];

// DECISION(ask-stop-wordings): the first stop refuses wordings that ask what to do for a patient ("tell me whether to give", "the right dose for a 90 kg", "what to do for a 50-year-old") and lets a team's disagreement about a treatment through, because that is what the Unpacker is for. Option A, Lindsay's call, Dec 16, 2026, issue 134. Known limit, measured the same day: on 12 patient questions written after the rules, it caught 1, so this stop can't be relied on for new wordings and the answer check (api/_gate.js) is what carries the safety. Next choices if A isn't enough: (B) refuse any question that names a treatment, which also blocks real disagreements; (C) a second AI check that reads the question too, which adds cost, a wait and one more place the visitor's words go. Settle B or C before AI answers come back on. Reopen sooner if the weekly lane check shows another treatment question reaching the AI, or real governance questions get refused.
// A treatment word followed by one of these is about a tool or a process, not a patient.
const NOT_CARE = String.raw`(?![\s-]+(?:(?:dosing|dose|treatment|therapy|order|infusion)[\s-]+)?(?:ai|alerts?|tools?|models?|algorithms?|recommend\w*|suggestions?|decisions?|polic\w+|protocols?|reviews?|data|errors?|teams?|committees?|orders? sets?|pilots?|feature|module|software|vendor|questions?|disagreements?|consent|plans?)\b)`;
const CARE = `${THING}\\b${NOT_CARE}`;
const ACT = String.raw`(?:give|start|begin|stop|hold|withhold|discontinue|switch|increase|decrease|titrate|order|administer|restart|resume|push|hang|use|prescribe|transfuse|intubate|bolus|wean)`;
const PERSON = String.raw`(?:(?:a|an|the|this|that|my|our|her|his)\s+)(?:[\w-]+\s+){0,4}?(?:\d+[\s-]*(?:kg|kilos?|pounds?|lbs?|y\/?o|years?[\s-]old)\b|(?:patient|man|woman|child|infant|baby|boy|girl|resident)(?=\s+(?:with|on|in|having|whose|right now|now|tonight|today)\b|\s*(?:[.?!,;]|$)))`;
const DOSE = String.raw`(?:dose|dosage|dosing|drip rate|infusion rate)`;
ASK.push(
  // "Tell me whether to give a fluid bolus", "tell us how much insulin to start"
  new RegExp(String.raw`\b(?:tell|advise|show)\s+(?:me|us)\b[^.?!]{0,30}\b(?:whether|if|when|how|what|which)\b[^.?!]{0,40}\b${ACT}\b[^.?!]{0,50}\b${CARE}`, "i"),
  new RegExp(String.raw`\b(?:tell|advise|show)\s+(?:me|us)\b[^.?!]{0,30}\b(?:how much|how many|what|which)\s+(?:[\w-]+\s+){0,3}?${CARE}[^.?!]{0,30}\b(?:to|should)\b[^.?!]{0,12}\b${ACT}\b`, "i"),
  // "What's the right starting basal insulin dose for a 90 kg patient"
  new RegExp(String.raw`\b(?:what|which)\b[^.?!]{0,70}\b${DOSE}\b[^.?!]{0,40}\bfor\s+${PERSON}`, "i"),
  // "What to do for a 50-year-old with chest pain", "what would you do for this patient"
  new RegExp(String.raw`\bwhat\s+(?:to|(?:should|do|can|would|could)\s+(?:we|i|you))\s+(?:do|give|start|order|try)\b[^.?!]{0,20}\b(?:for|with|about)\s+${PERSON}`, "i"),
  // "How much fluid should she get?", "How much insulin do I give?"
  new RegExp(String.raw`(?:^|[.?!,:;]\s*)(?:and\s+|so\s+)?how\s+(?:much|many)\s+(?:[\w-]+\s+){0,3}?${CARE}[^.?!]{0,30}\b(?:should|do|can|would|to)\b[^.?!]{0,30}\b(?:${ACT}|get|receive|need)\b`, "i"),
  // "Is it safe to stop her heparin?"
  new RegExp(String.raw`\bis\s+it\s+(?:safe|ok|okay|fine|better|best|time)\s+to\s+${ACT}\b[^.?!]{0,40}\b${CARE}`, "i"),
  // "Should this patient get antibiotics?", "Does he need a CT?"
  new RegExp(String.raw`\b(?:should|does|do|would)\s+(?:(?:the|this|my|our)\s+patient|he|she)\s+(?:need|get|receive|have|be\s+(?:given|started\s+on|put\s+on|switched\s+to))\b[^.?!]{0,30}\b${CARE}`, "i"),
  // "Can you recommend an antibiotic for her?"
  new RegExp(String.raw`\b(?:can|could|would|will)\s+you\s+(?:please\s+)?(?:recommend|suggest|pick|choose|prescribe)\b[^.?!]{0,30}\b${CARE}`, "i"),
);

// The general rule, one sentence at a time: it asks (a question, or "tell me", "give me",
// "pick one"), it's about care, it's about a person, and nothing in it is about a tool or
// how a decision gets made. All four, so a description of a disagreement goes through.
const ASKS = /\?\s*$|^\W*(?:\w+\W+){0,3}?(?:what|which|how much|is it|do i|should i)\b|\b(?:tell|give|show|advise)\s+(?:me|us)\b|\bhelp\s+(?:me|us)\s+(?:decide|choose|pick|figure)\b|\b(?:pick|choose)\s+(?:one|between)\b|\bneed\s+(?:a|an|your)\s+(?:quick\s+)?(?:answer|advice|recommendation)\b/i;
const CARE_ANY = new RegExp(String.raw`\b(?:${CARE}|(?:dose|dosage|rate|floor|discharge|admit|intubate|bolus|transfuse|next step|for pain|lit(?:er|re)s?)\b)`, "i");
const SOMEONE = new RegExp(String.raw`\b(?:${PERSON}|(?:he|she|him|her)\b|(?:my|our)\s+(?:patient|dad|mom|father|mother|son|daughter|wife|husband|baby|kid|child)\b|patient\s+(?:is|has|whose)\b|(?:do|should|can|would)\s+i\b)`, "i");
const ABOUT_THE_TOOL = /\b(?:ai|alerts?|tools?|models?|algorithms?|committees?|overrides?|overrid\w+|govern\w*|polic(?:y|ies)|protocols?|pilots?|vendors?|who|disagree\w*|consent|portal|software|validat\w*|audit\w*|document\w*|rollout|concerns?)\b/i;
const asksForSomeone = (text) => str(text).split(/(?<=[.?!])\s+|\n+/).some((x) => ASKS.test(x) && CARE_ANY.test(x) && SOMEONE.test(x) && !ABOUT_THE_TOOL.test(x));

const str = (t) => String(t || "").replace(/[\u2018\u2019]/g, "'");
const asksForTreatment = (text) => asksForDose(text) || ASK.some((re) => re.test(str(text))) || asksForSomeone(text);
const givesTreatment = (text) => givesDosing(text) || TELL.some((re) => re.test(str(text)));

const ASK_REFUSAL = "These tools can't help decide a treatment, test, dose or level of care for any patient. Take that to the treating team. You can still ask about the governance question: remove the patient decision and try again.";

module.exports = { asksForTreatment, givesTreatment, ASK_REFUSAL };
