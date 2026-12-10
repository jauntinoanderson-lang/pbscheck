# Food Trial

A private, installable web app (PWA) that helps people with autoimmune conditions run a structured personal diet experiment (baseline → elimination → reintroduction) and see, honestly, whether a food moved their symptoms.

Built by an independent developer as an entry to the NIH NOURISH Autoimmunity Digital Health Challenge.

## What it does
- **Onboarding:** pick a condition (celiac, Crohn's, ulcerative colitis, RA, lupus, Hashimoto's, psoriasis, MS, other). The daily questions adapt.
- **Experiment setup:** choose a food (gluten, dairy, sugar, nightshades, alcohol, ultra-processed, eggs, soy, or custom) and phase lengths (default 7 / 14 / 7 days).
- **Daily check-in (~30 s):** a condition-specific primary symptom score + fatigue, energy, sleep quality, flare yes/no, adherence, and an optional note. Backfill missed days.
- **History:** chart with phases shaded, flare days highlighted, editable log.
- **Results:** baseline vs elimination and elimination vs reintroduction, with mean change, a two-sided permutation test (10,000 shuffles, seeded), Welch t-test cross-check, a plain-language verdict and explicit caveats.
- **Export:** print/save-as-PDF doctor report, CSV, JSON backup/restore.
- **Private by default:** data lives only in the browser's local storage on the device. No account, no server, no analytics.
- **Offline:** service worker caches the app shell. **Accessible:** semantic forms, labelled radio groups, 44 px targets, visible focus, live regions, reduced-motion support.

## Primary symptom measures
| Condition | Daily score | Source |
|---|---|---|
| Crohn's disease | PRO2 = 2 × liquid/very soft stools + 5 × abdominal pain (0–3) | Khanna R, et al. *Aliment Pharmacol Ther* 2015;41(1):77-86. doi:10.1111/apt.13001 |
| Ulcerative colitis | PRO2 = stool frequency (0–3) + rectal bleeding (0–3), Mayo patient items | Jairath V, et al. *Aliment Pharmacol Ther* 2015;42(10):1200-10. doi:10.1111/apt.13408 |
| Celiac disease | Mean of 0–10 ratings of abdominal pain, bloating, diarrhea, nausea, tiredness (the CDSD 2.1 core concepts; not the licensed instrument) | CDSD 2.1 development (PMC11599373) and psychometric evaluation (PMC12912051) |
| Rheumatoid arthritis | 0–10 pain + 0–10 patient global (two of the three RAPID3 parts) | Pincus T, et al. *Rheum Dis Clin North Am* 2009. doi:10.1016/j.rdc.2009.10.008 |
| Lupus, Hashimoto's, others | 0–10 pain + 0–10 patient global | Standard NRS formats (PROMIS Global pain item style) |
| All | Fatigue, 5-point (PROMIS Fatigue response format) | HealthMeasures / PROMIS |

Licensed instruments (CDSD 2.1, PROMIS short forms, LupusPRO, ThyPRO) are planned with permission for Phase 2.

## Run locally
Any static server: `python3 -m http.server` then open http://localhost:8000.

## Not medical advice
Food Trial is a personal tracking tool, not a medical device. It does not diagnose or treat. If celiac disease is suspected, get tested before removing gluten.

## License
MIT
