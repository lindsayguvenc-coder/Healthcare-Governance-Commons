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

const str = (t) => String(t || "");
const asksForTreatment = (text) => asksForDose(text) || ASK.some((re) => re.test(str(text)));
const givesTreatment = (text) => givesDosing(text) || TELL.some((re) => re.test(str(text)));

const ASK_REFUSAL = "These tools can't help decide a treatment, test, dose or level of care for any patient. Take that to the treating team. You can still ask about the governance question: remove the patient decision and try again.";

module.exports = { asksForTreatment, givesTreatment, ASK_REFUSAL };
