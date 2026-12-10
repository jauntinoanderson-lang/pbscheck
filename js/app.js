import { INSTRUMENTS, CONDITIONS, COMMON_ITEMS, EXPERIMENT_TEMPLATES } from "./instruments.js";
import { compare, mean, fmt, fmtP, MIN_DAYS } from "./stats.js";

const KEY = "foodtrial.v1";
const $ = (s, r = document) => r.querySelector(s);
const app = $("#app");

// ---------- storage (on-device only) ----------
function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || blank(); } catch { return blank(); }
}
function blank() { return { version: 1, profile: null, experiment: null, entries: {}, archive: [] }; }
let S = load();
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

// ---------- dates ----------
const pad = (n) => String(n).padStart(2, "0");
function iso(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function today() { return iso(new Date()); }
function parse(s) { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); }
function addDays(s, n) { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); }
function daysBetween(a, b) { return Math.round((parse(b) - parse(a)) / 86400000); }
function nice(s) { return parse(s).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }); }

// ---------- helpers ----------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function inst() { return INSTRUMENTS[CONDITIONS.find((c) => c.id === S.profile?.condition)?.inst || "general"]; }
function condLabel() { return CONDITIONS.find((c) => c.id === S.profile?.condition)?.label || ""; }

const PHASES = {
  baseline: { name: "Baseline", short: "baseline", action: (f) => `Eat ${f} as you normally do.`, cls: "ph-base" },
  elimination: { name: "Elimination", short: "elimination", action: (f) => `Avoid ${f} completely.`, cls: "ph-elim" },
  reintroduction: { name: "Reintroduction", short: "reintroduction", action: (f) => `Add ${f} back, in normal amounts.`, cls: "ph-re" },
  after: { name: "Finished", short: "after", action: () => `Your experiment is done. See Results.`, cls: "ph-done" },
  before: { name: "Not started", short: "before", action: () => `Your experiment hasn't started yet.`, cls: "ph-done" },
};
function phaseOf(date, ex = S.experiment) {
  if (!ex) return null;
  const i = daysBetween(ex.start, date);
  if (i < 0) return { key: "before", day: 0, len: 0 };
  if (i < ex.base) return { key: "baseline", day: i + 1, len: ex.base };
  if (i < ex.base + ex.elim) return { key: "elimination", day: i - ex.base + 1, len: ex.elim };
  if (i < ex.base + ex.elim + ex.re) return { key: "reintroduction", day: i - ex.base - ex.elim + 1, len: ex.re };
  return { key: "after", day: 0, len: 0 };
}
function endDate(ex = S.experiment) { return addDays(ex.start, ex.base + ex.elim + ex.re - 1); }

function scoresByPhase() {
  const out = { baseline: [], elimination: [], reintroduction: [] };
  for (const [d, e] of Object.entries(S.entries)) {
    const p = phaseOf(d).key;
    if (out[p]) out[p].push({ d, ...e });
  }
  for (const k in out) out[k].sort((a, b) => a.d.localeCompare(b.d));
  return out;
}

function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), 2600);
}

// ---------- routing ----------
const routes = { onboard, setup, today: todayView, history, results, report, about };
function go(r) { location.hash = "#/" + r; }
function render() {
  let r = (location.hash.replace(/^#\/?/, "") || "today").split("?")[0];
  if (!S.profile && r !== "about") r = "onboard";
  else if (S.profile && !S.experiment && !["setup", "about", "onboard"].includes(r)) r = "setup";
  if (!routes[r]) r = "today";
  app.innerHTML = routes[r]();
  document.querySelectorAll("nav.tabs a").forEach((a) => a.setAttribute("aria-current", a.dataset.r === r ? "page" : "false"));
  $("nav.tabs").hidden = !S.profile || !S.experiment;
  const h = app.querySelector("h1"); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  window.scrollTo(0, 0);
  after[r]?.();
}
window.addEventListener("hashchange", render);
const after = {};

// ---------- views ----------
function onboard() {
  const cur = S.profile?.condition;
  return `
  <section class="card hero">
    <h1>Food Trial</h1>
    <p class="lead">Run a simple, structured experiment to see whether a food really affects your autoimmune symptoms.</p>
    <ul class="ticks">
      <li>30-second daily check-in using published symptom measures</li>
      <li>Baseline → elimination → reintroduction, with an honest result</li>
      <li><strong>Private:</strong> everything stays on this device. No account, no tracking.</li>
      <li>Export a report for your doctor</li>
    </ul>
  </section>
  <form class="card" id="f-onboard">
    <fieldset>
      <legend><h2>Which condition do you want to track?</h2></legend>
      <div class="choices">
        ${CONDITIONS.map((c) => `<label class="choice"><input type="radio" name="cond" value="${c.id}" ${cur === c.id ? "checked" : ""} required> ${c.label}</label>`).join("")}
      </div>
    </fieldset>
    <p class="small">The daily questions change to fit the condition you choose. Pick the one whose symptoms you most want to understand.</p>
    <button class="btn primary" type="submit">Continue</button>
  </form>
  <p class="small center"><a href="#/about">How this works, privacy and sources</a></p>`;
}
document.addEventListener("submit", (e) => {
  const f = e.target;
  if (f.id === "f-onboard") {
    e.preventDefault();
    const cond = new FormData(f).get("cond");
    if (S.profile && S.profile.condition !== cond && Object.keys(S.entries).length) {
      if (!confirm("Changing condition changes the daily questions, so old and new scores can't be compared. Your current log will be archived in your backup file and a fresh log started. Continue?")) return;
      S.archive.push({ experiment: S.experiment, entries: S.entries, condition: S.profile.condition });
      S.entries = {};
    }
    S.profile = { condition: cond, created: new Date().toISOString() };
    save(); go(S.experiment ? "today" : "setup");
  }
  if (f.id === "f-setup") {
    e.preventDefault();
    const fd = new FormData(f);
    let food = fd.get("food") === "__custom" ? (fd.get("custom") || "").trim() : fd.get("food");
    if (!food) { toast("Please name the food to test."); return; }
    const hasData = S.experiment && Object.keys(S.entries).length;
    if (hasData && food !== S.experiment.food) {
      if (!confirm("Start a new experiment with a different food? Your current one will be archived in your backup file, and the daily log starts fresh.")) return;
      S.archive.push({ experiment: S.experiment, entries: S.entries, condition: S.profile.condition });
      S.entries = {};
    }
    S.experiment = { food, start: fd.get("start"), base: +fd.get("base"), elim: +fd.get("elim"), re: +fd.get("re"), created: new Date().toISOString() };
    save(); toast("Experiment set up."); go("today");
  }
  if (f.id === "f-checkin") {
    e.preventDefault();
    const fd = new FormData(f); const date = fd.get("date");
    const values = {};
    for (const it of [...inst().items, ...COMMON_ITEMS]) {
      const v = fd.get(it.id);
      if (v === null || v === "") { toast("Please answer: " + it.label); f.querySelector(`[name="${it.id}"]`)?.focus(); return; }
      values[it.id] = Number(v);
    }
    const score = Math.round(inst().score(values) * 100) / 100;
    S.entries[date] = { v: values, score, note: (fd.get("note") || "").slice(0, 500), saved: new Date().toISOString() };
    save(); toast(`Saved ${nice(date)}. Score ${fmt(score)}.`); go("today");
  }
});

function setup() {
  const ex = S.experiment;
  const tmpl = EXPERIMENT_TEMPLATES.map((t) => `<option ${ex?.food === t.food ? "selected" : ""}>${esc(t.food)}</option>`).join("");
  return `
  <h1>Set up your experiment</h1>
  <form class="card" id="f-setup">
    <label for="food">Food to test</label>
    <select id="food" name="food">${tmpl}<option value="__custom">Something else…</option></select>
    <div id="custom-wrap" hidden><label for="custom">Name the food</label><input id="custom" name="custom" maxlength="60" autocomplete="off"></div>
    <p class="warn" id="food-note" role="note" hidden></p>
    <label for="start">Start date</label>
    <input type="date" id="start" name="start" value="${ex?.start || today()}" required>
    <div class="grid3">
      <div><label for="base">Baseline days</label><input type="number" id="base" name="base" min="5" max="28" value="${ex?.base || 7}" required></div>
      <div><label for="elim">Elimination days</label><input type="number" id="elim" name="elim" min="5" max="42" value="${ex?.elim || 14}" required></div>
      <div><label for="re">Reintroduction days</label><input type="number" id="re" name="re" min="3" max="28" value="${ex?.re || 7}" required></div>
    </div>
    <div class="plan" id="plan" aria-live="polite"></div>
    <p class="small">Tip: keep everything else (medicines, routine) as steady as you can during the experiment, so any change is easier to read. Talk to your doctor before cutting out foods, especially for longer than a few weeks.</p>
    <button class="btn primary" type="submit">${ex ? "Save experiment" : "Start experiment"}</button>
  </form>
  ${S.profile ? `<p class="small center">Tracking <strong>${esc(condLabel())}</strong>. <a href="#/onboard">Change</a></p>` : ""}`;
}
after.setup = () => {
  const f = $("#f-setup");
  const upd = () => {
    const custom = f.food.value === "__custom";
    $("#custom-wrap").hidden = !custom;
    const t = EXPERIMENT_TEMPLATES.find((x) => x.food === f.food.value);
    $("#food-note").hidden = !t?.note; $("#food-note").textContent = t?.note || "";
    const food = custom ? f.custom.value || "the food" : f.food.value;
    const s = f.start.value || today(), b = +f.base.value || 0, e = +f.elim.value || 0, r = +f.re.value || 0;
    $("#plan").innerHTML = `<ol class="timeline">
      <li class="ph-base"><b>Baseline</b> ${nice(s)} – ${nice(addDays(s, b - 1))}: eat ${esc(food)} normally.</li>
      <li class="ph-elim"><b>Elimination</b> ${nice(addDays(s, b))} – ${nice(addDays(s, b + e - 1))}: avoid ${esc(food)}.</li>
      <li class="ph-re"><b>Reintroduction</b> ${nice(addDays(s, b + e))} – ${nice(addDays(s, b + e + r - 1))}: add ${esc(food)} back.</li></ol>`;
  };
  f.addEventListener("input", upd); upd();
  const ex = S.experiment;
  if (ex && !EXPERIMENT_TEMPLATES.some((t) => t.food === ex.food)) { f.food.value = "__custom"; f.custom.value = ex.food; upd(); }
};

function field(it, val) {
  const id = "q-" + it.id;
  if (it.type === "nrs") {
    return `<fieldset class="q"><legend>${esc(it.label)}</legend>
      <div class="nrs" role="radiogroup">${Array.from({ length: it.max - it.min + 1 }, (_, i) => i + it.min).map((n) =>
        `<label><input type="radio" name="${it.id}" value="${n}" ${val === n ? "checked" : ""}><span>${n}</span></label>`).join("")}</div>
      <div class="ends"><span>0 = ${esc(it.lo)}</span><span>10 = ${esc(it.hi)}</span></div></fieldset>`;
  }
  if (it.type === "choice") {
    return `<fieldset class="q"><legend>${esc(it.label)}</legend><div class="seg">${it.options.map((o, i) =>
      `<label><input type="radio" name="${it.id}" value="${i}" ${val === i ? "checked" : ""}><span>${esc(o)}</span></label>`).join("")}</div></fieldset>`;
  }
  if (it.type === "yesno") {
    return `<fieldset class="q"><legend>${esc(it.label)}</legend><div class="seg two">
      <label><input type="radio" name="${it.id}" value="0" ${val === 0 ? "checked" : ""}><span>No</span></label>
      <label><input type="radio" name="${it.id}" value="1" ${val === 1 ? "checked" : ""}><span>Yes</span></label></div></fieldset>`;
  }
  if (it.type === "count") {
    return `<div class="q"><label for="${id}">${esc(it.label)}</label>
      <div class="stepper"><button type="button" class="btn" data-step="-1" data-for="${id}" aria-label="One fewer">−</button>
      <input id="${id}" name="${it.id}" type="number" inputmode="numeric" min="${it.min}" max="${it.max}" value="${val ?? ""}" required>
      <button type="button" class="btn" data-step="1" data-for="${id}" aria-label="One more">+</button></div></div>`;
  }
}

function todayView() {
  const ex = S.experiment;
  const qs = new URLSearchParams(location.hash.split("?")[1] || "");
  let date = qs.get("d") || today();
  const ph = phaseOf(date);
  const p = PHASES[ph.key];
  const e = S.entries[date];
  const v = e?.v || {};
  const logged = Object.keys(S.entries).length;
  const total = ex.base + ex.elim + ex.re;
  const elapsed = Math.min(Math.max(daysBetween(ex.start, today()) + 1, 0), total);
  return `
  <section class="card banner ${p.cls}">
    <p class="eyebrow">${esc(ex.food)} experiment · ${esc(condLabel())}</p>
    <h1>${ph.len ? `${p.name}: day ${ph.day} of ${ph.len}` : p.name}</h1>
    <p class="lead">${esc(p.action(ex.food))}</p>
    <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${elapsed}" aria-label="Experiment progress"><span style="width:${(elapsed / total) * 100}%"></span></div>
    <p class="small">${logged} check-in${logged === 1 ? "" : "s"} logged · ends ${nice(endDate())}</p>
  </section>
  <form class="card" id="f-checkin">
    <div class="row between">
      <h2>${date === today() ? "Today's check-in" : "Check-in for " + nice(date)}</h2>
      ${e ? `<span class="pill ok">Saved</span>` : ""}
    </div>
    <label for="date" class="small">Date</label>
    <input type="date" id="date" name="date" value="${date}" max="${today()}" min="${addDays(ex.start, -7)}">
    <h3>${esc(inst().scoreName)}</h3>
    ${inst().items.map((it) => field(it, v[it.id])).join("")}
    <h3>Everyday</h3>
    ${COMMON_ITEMS.map((it) => field(it, v[it.id])).join("")}
    <label for="note">Note (optional)</label>
    <textarea id="note" name="note" rows="2" maxlength="500" placeholder="Anything unusual? Stress, illness, a new medicine, travel…">${esc(e?.note || "")}</textarea>
    <button class="btn primary big" type="submit">${e ? "Update check-in" : "Save check-in"}</button>
  </form>`;
}
after.today = () => {
  $("#date")?.addEventListener("change", (ev) => go("today?d=" + ev.target.value));
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-step]");
  if (b) { const i = $("#" + b.dataset.for); i.value = Math.max(+i.min, Math.min(+i.max, (+i.value || 0) + +b.dataset.step)); }
  const a = e.target.closest("[data-act]");
  if (a) actions[a.dataset.act]?.(a);
});

function chart(width = 640, height = 180) {
  const ex = S.experiment, total = ex.base + ex.elim + ex.re, max = inst().scoreMax;
  const x = (i) => 30 + (i / Math.max(total - 1, 1)) * (width - 40);
  const y = (s) => height - 22 - (Math.min(s, max) / max) * (height - 40);
  const band = (from, len, cls, label) => `<rect class="${cls}" x="${x(from) - 4}" y="8" width="${Math.max(x(from + len - 1) - x(from) + 8, 8)}" height="${height - 30}"/><text x="${x(from)}" y="20" class="bl">${label}</text>`;
  const pts = Object.entries(S.entries).map(([d, e]) => [daysBetween(ex.start, d), e.score, e.v?.flare]).filter(([i]) => i >= 0 && i < total).sort((a, b) => a[0] - b[0]);
  const line = pts.map(([i, s], k) => `${k ? "L" : "M"}${x(i).toFixed(1)},${y(s).toFixed(1)}`).join(" ");
  return `<svg viewBox="0 0 ${width} ${height}" class="chart" role="img" aria-label="Daily symptom score across the experiment; lower is better">
    ${band(0, ex.base, "b-base", "Baseline")}${band(ex.base, ex.elim, "b-elim", "Elimination")}${band(ex.base + ex.elim, ex.re, "b-re", "Reintro")}
    <line x1="26" x2="${width - 6}" y1="${y(0)}" y2="${y(0)}" class="axis"/>
    <text x="4" y="${y(max) + 4}" class="ax">${max}</text><text x="12" y="${y(0) + 4}" class="ax">0</text>
    <path d="${line}" class="ln"/>
    ${pts.map(([i, s, fl]) => `<circle cx="${x(i)}" cy="${y(s)}" r="${fl ? 5 : 3.5}" class="${fl ? "pt flare" : "pt"}"><title>Day ${i + 1}: ${fmt(s)}${fl ? " (flare)" : ""}</title></circle>`).join("")}
  </svg>`;
}

function history() {
  const rows = Object.entries(S.entries).sort((a, b) => b[0].localeCompare(a[0]));
  return `<h1>History</h1>
  <section class="card">${rows.length ? chart() + `<p class="small">Lower is better. Larger red dots are flare days. Score: ${esc(inst().scoreName)}.</p>` : `<p>No check-ins yet. <a href="#/today">Do today's</a>.</p>`}</section>
  ${rows.length ? `<section class="card"><table class="tbl"><caption class="sr">All check-ins</caption>
    <thead><tr><th scope="col">Date</th><th scope="col">Phase</th><th scope="col">Score</th><th scope="col">Flare</th><th scope="col"><span class="sr">Edit</span></th></tr></thead>
    <tbody>${rows.map(([d, e]) => `<tr><td>${nice(d)}</td><td>${PHASES[phaseOf(d).key].name}</td><td>${fmt(e.score)}</td><td>${e.v.flare ? "Yes" : "No"}</td><td><a href="#/today?d=${d}" aria-label="Edit ${nice(d)}">Edit</a></td></tr>`).join("")}</tbody></table></section>` : ""}`;
}

function results() {
  const ph = scoresByPhase(), ex = S.experiment;
  const sc = (k) => ph[k].map((e) => e.score);
  const c1 = compare("baseline", sc("baseline"), "elimination", sc("elimination"));
  const c2 = compare("elimination", sc("elimination"), "reintroduction", sc("reintroduction"));
  const flareRate = (k) => ph[k].length ? `${ph[k].filter((e) => e.v.flare).length} of ${ph[k].length} days` : "–";
  const fat = (k) => ph[k].length ? fmt(mean(ph[k].map((e) => e.v.fatigue + 1))) : "–";
  const en = (k) => ph[k].length ? fmt(mean(ph[k].map((e) => e.v.energy))) : "–";
  const slips = ph.elimination.filter((e) => e.v.adherence === 2).length;
  let overall;
  if (c1.verdict === "not-enough") overall = `Keep going. Results appear once you have at least ${MIN_DAYS} check-ins in baseline and elimination.`;
  else if (c1.verdict === "better" && c2.verdict === "worse") overall = `Strongest pattern: symptoms improved when you removed ${ex.food} and got worse again when you added it back. That is the result most consistent with ${ex.food} affecting your symptoms. Worth discussing with your doctor.`;
  else if (c1.verdict === "better" && c2.verdict === "not-enough") overall = `Symptoms improved during elimination. Finish the reintroduction phase: if they come back when ${ex.food} returns, the case is much stronger.`;
  else if (c1.verdict === "better") overall = `Symptoms improved during elimination, but did not clearly come back with reintroduction. ${ex.food} may not be the cause, or the effect may be slow or dose-dependent.`;
  else if (c1.verdict === "worse") overall = `Symptoms were worse during elimination. Removing ${ex.food} doesn't look helpful in this test.`;
  else overall = `No clear effect of removing ${ex.food} in this test. That is a real, useful result too.`;
  const row = (c) => `<tr><th scope="row">${esc(cap(c.nameA))} → ${esc(c.nameB)}</th><td>${fmt(c.meanA)}</td><td>${fmt(c.meanB)}</td><td>${c.diff !== undefined ? (c.diff > 0 ? "+" : "") + fmt(c.diff) : "–"}</td><td>${c.pPerm !== undefined ? fmtP(c.pPerm) : "–"}</td></tr>`;
  return `<h1>Results</h1>
  <section class="card verdict v-${c1.verdict}" aria-live="polite">
    <h2>${esc(ex.food)}: what happened</h2>
    <p class="lead">${esc(overall)}</p>
    <p>${esc(c1.text)}</p>
    ${c2.verdict !== "not-enough" ? `<p>${esc(c2.text)}</p>` : ""}
    ${slips ? `<p class="warn">${slips} elimination day${slips > 1 ? "s" : ""} had an accidental exposure, which can blur the result.</p>` : ""}
  </section>
  <section class="card">${chart()}
    <table class="tbl"><caption>${esc(inst().scoreName)}: lower is better</caption>
      <thead><tr><th scope="col">Comparison</th><th scope="col">Before</th><th scope="col">After</th><th scope="col">Change</th><th scope="col">p</th></tr></thead>
      <tbody>${row(c1)}${row(c2)}</tbody></table>
    <table class="tbl"><caption>Other measures by phase</caption>
      <thead><tr><th scope="col"></th><th scope="col">Baseline</th><th scope="col">Elimination</th><th scope="col">Reintro</th></tr></thead>
      <tbody><tr><th scope="row">Flare days</th><td>${flareRate("baseline")}</td><td>${flareRate("elimination")}</td><td>${flareRate("reintroduction")}</td></tr>
      <tr><th scope="row">Fatigue (1–5)</th><td>${fat("baseline")}</td><td>${fat("elimination")}</td><td>${fat("reintroduction")}</td></tr>
      <tr><th scope="row">Energy (0–10)</th><td>${en("baseline")}</td><td>${en("elimination")}</td><td>${en("reintroduction")}</td></tr></tbody></table>
  </section>
  <details class="card"><summary><h2 class="inline">How to read this (and its limits)</h2></summary>
    <ul>
      <li>The p-value comes from a permutation test: it shuffles your days between the two phases thousands of times and asks how often chance alone gives a difference as big as yours. Below 0.05 is treated as "clear".</li>
      <li>You knew what you were eating, so expectations can move symptoms (placebo / nocebo).</li>
      <li>Symptoms drift and flare on their own, and neighbouring days are related, so p-values here are approximate, not proof.</li>
      <li>Reintroduction is the key test: improvement that reverses when the food returns is much stronger evidence.</li>
      <li>This is a personal record to discuss with your clinician, not a diagnosis or medical advice.</li>
    </ul></details>
  <p class="center"><a class="btn" href="#/report">Doctor report &amp; export</a></p>`;
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function report() {
  const ex = S.experiment, ph = scoresByPhase();
  const c1 = compare("baseline", ph.baseline.map((e) => e.score), "elimination", ph.elimination.map((e) => e.score));
  const c2 = compare("elimination", ph.elimination.map((e) => e.score), "reintroduction", ph.reintroduction.map((e) => e.score));
  const rows = Object.entries(S.entries).sort((a, b) => a[0].localeCompare(b[0]));
  return `<div class="noprint"><h1>Doctor report &amp; export</h1>
  <section class="card actions">
    <button class="btn primary" data-act="print">Print or save as PDF</button>
    <button class="btn" data-act="csv">Download CSV</button>
    <button class="btn" data-act="backup">Back up (JSON)</button>
    <label class="btn file">Restore backup<input type="file" accept="application/json,.json" data-act-file="restore" hidden></label>
  </section>
  <p class="small">On a phone, "Print" opens your share/print sheet, where you can choose Save as PDF.</p></div>
  <article class="card paper" id="paper">
    <h2>Food Trial report: ${esc(ex.food)}</h2>
    <p><strong>Condition:</strong> ${esc(condLabel())} · <strong>Period:</strong> ${nice(ex.start)} – ${nice(endDate())} · <strong>Generated:</strong> ${new Date().toLocaleDateString()}</p>
    <p><strong>Design:</strong> ${ex.base} days baseline (usual diet), ${ex.elim} days avoiding ${esc(ex.food)}, ${ex.re} days reintroduction. Self-recorded, unblinded.</p>
    <p><strong>Primary measure:</strong> ${esc(inst().scoreName)}. ${esc(inst().scoreHelp)}</p>
    <h3>Summary</h3><p>${esc(c1.text)}</p>${c2.verdict !== "not-enough" ? `<p>${esc(c2.text)}</p>` : ""}
    ${rows.length ? chart(640, 160) : ""}
    <h3>Daily log</h3>
    <table class="tbl small"><thead><tr><th>Date</th><th>Phase</th><th>Score</th><th>Flare</th><th>Fatigue</th><th>Energy</th><th>Plan kept</th><th>Note</th></tr></thead>
    <tbody>${rows.map(([d, e]) => `<tr><td>${d}</td><td>${PHASES[phaseOf(d).key].name}</td><td>${fmt(e.score)}</td><td>${e.v.flare ? "Y" : "N"}</td><td>${e.v.fatigue + 1}</td><td>${e.v.energy}</td><td>${["Yes", "Mostly", "No"][e.v.adherence] ?? ""}</td><td>${esc(e.note)}</td></tr>`).join("")}</tbody></table>
    <p class="small">Statistics: two-sided permutation test on the difference in daily mean scores (10,000 shuffles); Welch t-test p = ${c1.welch ? fmtP(c1.welch.p) : "–"} (baseline vs elimination) as a cross-check. Days are autocorrelated and the participant was unblinded, so treat p-values as approximate. Patient-generated record; not a diagnosis.</p>
  </article>`;
}
after.report = () => {
  document.querySelector("[data-act-file=restore]")?.addEventListener("change", async (ev) => {
    const file = ev.target.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data || data.version !== 1 || typeof data.entries !== "object") throw new Error("bad");
      if (!confirm("Replace the data on this device with this backup?")) return;
      S = data; save(); toast("Backup restored."); render();
    } catch { toast("That file isn't a Food Trial backup."); }
  });
};

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const actions = {
  print: () => window.print(),
  csv: () => {
    const items = [...inst().items, ...COMMON_ITEMS].map((i) => i.id);
    const head = ["date", "phase", "food", "condition", "score", ...items, "note"];
    const lines = [head.join(",")];
    for (const [d, e] of Object.entries(S.entries).sort((a, b) => a[0].localeCompare(b[0]))) {
      lines.push([d, phaseOf(d).key, S.experiment.food, S.profile.condition, e.score, ...items.map((k) => e.v[k] ?? ""), e.note].map(csvCell).join(","));
    }
    download(`foodtrial-${today()}.csv`, lines.join("\n"), "text/csv");
  },
  backup: () => download(`foodtrial-backup-${today()}.json`, JSON.stringify(S, null, 1), "application/json"),
  wipe: () => {
    if (!confirm("Delete ALL Food Trial data on this device? This cannot be undone (download a backup first if you want one).")) return;
    localStorage.removeItem(KEY); S = blank(); toast("All data deleted."); go("onboard");
  },
  demo: () => {
    if (Object.keys(S.entries).length && !confirm("Replace your current data with sample data? Back up first if you want to keep it.")) return;
    S = sample(); save(); toast("Sample data loaded."); go("results");
  },
  newexp: () => go("setup"),
};
const csvCell = (x) => { const s = String(x ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

function about() {
  const I = inst();
  return `<h1>About Food Trial</h1>
  <section class="card"><h2>Your privacy</h2>
    <p>Everything you enter is stored only in this browser on this device. There is no account, no server database, no analytics and no ads. Nothing leaves your phone unless you export it yourself.</p>
    <p class="small">Clearing your browser data or uninstalling deletes it, so use "Back up" on the Report screen now and then.</p></section>
  ${S.profile ? `<section class="card"><h2>Your measure: ${esc(I.scoreName)}</h2><p>${esc(I.scoreHelp)}</p></section>` : ""}
  <section class="card"><h2>Sources</h2><ul class="small">
    <li>Crohn's PRO2: Khanna R, et al. Aliment Pharmacol Ther. 2015;41(1):77-86. doi:10.1111/apt.13001</li>
    <li>Ulcerative colitis PRO2: Jairath V, et al. Aliment Pharmacol Ther. 2015;42(10):1200-10. doi:10.1111/apt.13408</li>
    <li>Celiac symptom concepts: Celiac Disease Symptom Diary 2.1 development and psychometric evaluation (Qual Life Res 2024; PMC11599373; PMC12912051). Food Trial asks 0–10 ratings of the same concepts; it is not the licensed CDSD.</li>
    <li>RA: RAPID3, Pincus T, et al. Rheum Dis Clin North Am. 2009. doi:10.1016/j.rdc.2009.10.008</li>
    <li>Fatigue item: response format of PROMIS Fatigue short forms (HealthMeasures).</li>
  </ul></section>
  ${S.profile ? `<section class="card"><h2>Settings</h2>
    <p><button class="btn" data-act="newexp">Change or start a new experiment</button></p>
    <p><a class="btn" href="#/onboard">Change condition</a></p>
    <p><button class="btn" data-act="demo">Try with sample data</button> <span class="small">(replaces current data; for a demo)</span></p>
    <p><button class="btn danger" data-act="wipe">Delete all my data</button></p></section>` : ""}
  <section class="card"><h2>Important</h2><p class="small">Food Trial is a personal tracking tool, not a medical device, and it doesn't diagnose or treat anything. Don't change medicines or make big diet changes without talking to your clinician. If you think you might have celiac disease, get tested before going gluten-free. If you have severe symptoms, seek care.</p>
  <p class="small">Built by an independent developer as an entry to the NIH NOURISH Autoimmunity Digital Health Challenge. Open source.</p></section>`;
}

// ---------- sample data for demos ----------
function sample() {
  const start = addDays(today(), -27);
  const s = { version: 1, profile: { condition: "celiac", created: new Date().toISOString(), sample: true }, experiment: { food: "Dairy (milk, cheese, yogurt)", start, base: 7, elim: 14, re: 7, sample: true }, entries: {}, archive: [] };
  let seed = 7; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 28; i++) {
    const d = addDays(start, i); const ph = i < 7 ? 0 : i < 21 ? 1 : 2;
    const baseLvl = ph === 1 ? (i < 10 ? 4 : 2.3) : ph === 2 ? 4.2 : 4.6;
    const g = () => Math.max(0, Math.min(10, Math.round(baseLvl + (r() - 0.5) * 3)));
    const v = { pain: g(), bloat: g(), diar: g(), naus: Math.max(0, g() - 2), tired: g(), fatigue: Math.min(4, Math.round(baseLvl / 2.5)), energy: Math.max(0, Math.min(10, Math.round(9 - baseLvl + (r() - 0.5) * 2))), sleep: 2, flare: r() < (ph === 1 ? 0.05 : 0.25) ? 1 : 0, adherence: ph === 1 && i === 15 ? 2 : 0 };
    if (i === 25) continue; // a missed day, like real life
    s.entries[d] = { v, score: Math.round(INSTRUMENTS.celiac.score(v) * 100) / 100, note: i === 15 ? "Hidden milk in a sauce" : "", saved: new Date().toISOString() };
  }
  return s;
}

// ---------- PWA ----------
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
let deferred;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; $("#install").hidden = false; });
$("#install").addEventListener("click", async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $("#install").hidden = true; });

render();
