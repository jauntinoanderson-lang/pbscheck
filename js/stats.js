// Simple, honest statistics for a personal (n-of-1) A-B-A food experiment.
// We compare daily primary scores between two phases with:
//  - mean difference and % change
//  - a two-sided permutation (randomization) test on the difference in means
//  - Welch's t-test as a cross-check
// Caveats are always shown: days are not independent, the person is not blinded,
// and symptoms drift on their own.

export function mean(a) { return a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN; }
export function sd(a) {
  if (a.length < 2) return NaN;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1));
}

// Deterministic PRNG so the same data always gives the same p-value.
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function permutationTest(a, b, iters = 10000) {
  const obs = Math.abs(mean(a) - mean(b));
  const all = a.concat(b);
  const na = a.length;
  const rnd = mulberry32(12345 + all.length);
  let extreme = 0;
  const arr = all.slice();
  for (let i = 0; i < iters; i++) {
    for (let j = arr.length - 1; j > 0; j--) {
      const k = Math.floor(rnd() * (j + 1));
      [arr[j], arr[k]] = [arr[k], arr[j]];
    }
    let sa = 0, sb = 0;
    for (let j = 0; j < arr.length; j++) j < na ? (sa += arr[j]) : (sb += arr[j]);
    if (Math.abs(sa / na - sb / (arr.length - na)) >= obs - 1e-12) extreme++;
  }
  return (extreme + 1) / (iters + 1);
}

// Regularized incomplete beta (for Student t CDF), Numerical Recipes style.
function betacf(a, b, x) {
  const MAXIT = 200, EPS = 3e-12, FPMIN = 1e-300;
  let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d; let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}
function lgamma(z) {
  const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lgamma(1 - z);
  z -= 1; let x = c[0];
  for (let i = 1; i < g + 2; i++) x += c[i] / (z + i);
  const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}
function ibeta(x, a, b) {
  if (x <= 0) return 0; if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}
export function welch(a, b) {
  const va = sd(a) ** 2 / a.length, vb = sd(b) ** 2 / b.length;
  const se = Math.sqrt(va + vb);
  if (!(se > 0)) return { t: NaN, df: NaN, p: mean(a) === mean(b) ? 1 : 0 };
  const t = (mean(a) - mean(b)) / se;
  const df = (va + vb) ** 2 / (va ** 2 / (a.length - 1) + vb ** 2 / (b.length - 1));
  const p = ibeta(df / (df + t * t), df / 2, 0.5);
  return { t, df, p };
}

export const MIN_DAYS = 5;

// Compare two phases. Lower score = fewer symptoms.
export function compare(nameA, a, nameB, b) {
  const out = { nameA, nameB, nA: a.length, nB: b.length, meanA: mean(a), meanB: mean(b) };
  if (a.length < MIN_DAYS || b.length < MIN_DAYS) {
    out.verdict = "not-enough";
    out.text = `Not enough days yet: need at least ${MIN_DAYS} check-ins in each phase (you have ${a.length} and ${b.length}).`;
    return out;
  }
  out.diff = out.meanB - out.meanA;
  out.pct = out.meanA !== 0 ? (out.diff / out.meanA) * 100 : NaN;
  out.pPerm = permutationTest(a, b);
  out.welch = welch(a, b);
  const dir = out.diff < 0 ? "lower" : "higher";
  const size = Math.abs(out.diff);
  if (out.pPerm < 0.05) {
    out.verdict = out.diff < 0 ? "better" : "worse";
    out.text = `Your symptom score was ${dir} during ${nameB} than ${nameA} (by ${fmt(size)} points on average). A difference this big would rarely appear by chance alone (${pText(out.pPerm)}).`;
  } else {
    out.verdict = "unclear";
    out.text = size < 0.05 ? `No change: your average score was about the same during ${nameB} as during ${nameA} (${pText(out.pPerm)}).` : `No clear change. Your score was ${fmt(size)} points ${dir} during ${nameB}, but a difference this size could easily be day-to-day noise (${pText(out.pPerm)}).`;
  }
  return out;
}

export function fmt(x, d = 1) { return Number.isFinite(x) ? x.toFixed(d) : "–"; }
export function fmtP(p) { return p < 0.001 ? "< 0.001" : p.toFixed(3); }
export function pText(p) { return p < 0.001 ? "p < 0.001" : "p = " + p.toFixed(3); }
