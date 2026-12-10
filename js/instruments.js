// Food Trial — condition-specific daily symptom measures.
// Each condition gets a short daily "primary score" built from published,
// validated patient-reported outcome (PRO) items where those items are in the
// public domain, or from 0–10 ratings of the symptom concepts a validated
// (licensed) instrument covers. Higher score = worse symptoms, always.
//
// Sources (see README.md for full citations):
//  - Crohn's PRO2: Khanna R et al. Aliment Pharmacol Ther 2015;41:77-86. doi:10.1111/apt.13001
//  - UC PRO2: Jairath V et al. Aliment Pharmacol Ther 2015;42:1200-10. doi:10.1111/apt.13408
//  - Celiac concepts: CDSD 2.1 (abdominal pain, bloating, diarrhea, nausea, tiredness),
//    psychometric evaluation 2026, PMC12912051. CeD PRO uses 0–10 daily ratings (Leffler 2015, Gastroenterology).
//  - RA: RAPID3 pain + patient global 0–10 (Pincus T et al., Rheum Dis Clin N Am 2009, doi:10.1016/j.rdc.2009.10.008).
//  - General: 0–10 pain intensity (PROMIS Global pain item format) + 0–10 patient global.
//  - Fatigue (all): single 5-point fatigue item modeled on PROMIS Fatigue response format.

const NRS = (id, label, lo = "None", hi = "Worst imaginable") =>
  ({ id, type: "nrs", min: 0, max: 10, label, lo, hi });

export const INSTRUMENTS = {
  crohns: {
    name: "Crohn's disease",
    scoreName: "PRO2 (Crohn's)",
    scoreHelp: "Daily PRO2 = 2 × liquid/very soft stools + 5 × abdominal pain (0–3). From the Crohn's Disease Activity Index diary items (Khanna 2015). Remission range: stools ≤ 1.5/day and pain ≤ 1 on average.",
    items: [
      { id: "sf", type: "count", min: 0, max: 30, label: "How many liquid or very soft stools today?" },
      { id: "ap", type: "choice", label: "Abdominal pain today", options: ["None", "Mild", "Moderate", "Severe"] },
    ],
    score: (v) => 2 * num(v.sf) + 5 * num(v.ap),
    scoreMax: 75,
  },
  uc: {
    name: "Ulcerative colitis",
    scoreName: "PRO2 (UC)",
    scoreHelp: "Daily PRO2 = stool frequency subscore (0–3) + rectal bleeding subscore (0–3), the patient-reported items of the Mayo score (Jairath 2015). Range 0–6.",
    items: [
      { id: "sf", type: "choice", label: "Stools today compared with your normal", options: ["Normal number", "1–2 more than normal", "3–4 more than normal", "5 or more than normal"] },
      { id: "rb", type: "choice", label: "Blood in stool today", options: ["None", "Streaks, less than half the time", "Obvious blood most of the time", "Blood alone passed"] },
    ],
    score: (v) => num(v.sf) + num(v.rb),
    scoreMax: 6,
  },
  celiac: {
    name: "Celiac disease",
    scoreName: "Celiac symptom score",
    scoreHelp: "Average of five 0–10 ratings covering the core celiac symptom concepts used by the FDA-reviewed Celiac Disease Symptom Diary (abdominal pain, bloating, diarrhea, nausea, tiredness). Not the licensed CDSD itself.",
    items: [
      NRS("pain", "Abdominal pain today"),
      NRS("bloat", "Bloating today"),
      NRS("diar", "Diarrhea / loose stools today"),
      NRS("naus", "Nausea today"),
      NRS("tired", "Tiredness today"),
    ],
    score: (v) => avg([v.pain, v.bloat, v.diar, v.naus, v.tired]),
    scoreMax: 10,
  },
  ra: {
    name: "Rheumatoid arthritis",
    scoreName: "Pain + global (RAPID3 parts)",
    scoreHelp: "Sum of 0–10 pain and 0–10 patient global estimate, two of the three patient-reported parts of RAPID3 (Pincus). Range 0–20. Function is not asked daily.",
    items: [
      NRS("pain", "How much pain have you had today?"),
      NRS("global", "Considering everything, how is your arthritis affecting you today?", "Very well", "Very poorly"),
    ],
    score: (v) => num(v.pain) + num(v.global),
    scoreMax: 20,
  },
  general: {
    name: "Other autoimmune",
    scoreName: "Pain + global score",
    scoreHelp: "Sum of 0–10 pain intensity and 0–10 patient global rating of how the condition is affecting you today. Range 0–20.",
    items: [
      NRS("pain", "Your average pain today"),
      NRS("global", "Overall, how much is your condition affecting you today?", "Not at all", "Extremely"),
    ],
    score: (v) => num(v.pain) + num(v.global),
    scoreMax: 20,
  },
};

// Conditions shown at onboarding → which instrument they use.
export const CONDITIONS = [
  { id: "celiac", label: "Celiac disease", inst: "celiac" },
  { id: "crohns", label: "Crohn's disease", inst: "crohns" },
  { id: "uc", label: "Ulcerative colitis", inst: "uc" },
  { id: "ra", label: "Rheumatoid arthritis", inst: "ra" },
  { id: "lupus", label: "Lupus (SLE)", inst: "general" },
  { id: "hashimotos", label: "Hashimoto's thyroiditis", inst: "general" },
  { id: "psoriasis", label: "Psoriasis / psoriatic arthritis", inst: "general" },
  { id: "ms", label: "Multiple sclerosis", inst: "general" },
  { id: "other", label: "Another autoimmune condition", inst: "general" },
];

// Items asked every day for everyone.
export const COMMON_ITEMS = [
  { id: "fatigue", type: "choice", label: "How fatigued were you today?", options: ["Not at all", "A little bit", "Somewhat", "Quite a bit", "Very much"] },
  { id: "energy", type: "nrs", min: 0, max: 10, label: "Energy today", lo: "None", hi: "Full energy" },
  { id: "sleep", type: "choice", label: "Sleep quality last night", options: ["Very good", "Good", "Fair", "Poor", "Very poor"] },
  { id: "flare", type: "yesno", label: "Did you have a flare today?" },
  { id: "adherence", type: "choice", label: "Did you follow today's plan for the test food?", options: ["Yes, fully", "Mostly", "No / accidental exposure"] },
];

export const EXPERIMENT_TEMPLATES = [
  { food: "Gluten", note: "If you have NOT been diagnosed with celiac disease, get tested BEFORE removing gluten: testing needs you to be eating it." },
  { food: "Dairy (milk, cheese, yogurt)" },
  { food: "Added sugar" },
  { food: "Nightshades (tomato, potato, peppers, eggplant)" },
  { food: "Alcohol" },
  { food: "Ultra-processed foods" },
  { food: "Eggs" },
  { food: "Soy" },
];

function num(x) { const n = Number(x); return Number.isFinite(n) ? n : 0; }
function avg(arr) { const v = arr.map(Number).filter(Number.isFinite); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; }
