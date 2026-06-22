# DOMAIN_SPEC — Detailer Performance & Appraisal Tracker

> **Status:** Verified against the source workbook `Copy of STOP Meeting Template for Detailing.xlsx`
> (sheets: `Description`, `Junior Detailer-Vasuki`, `Senior Detailer-Tinesh`, `Senior Detailer-Janagan`).
> This file is the **single source of truth** for the scoring engine. Where the original Build Prompt and
> the actual spreadsheet differ, **the spreadsheet wins** and the difference is called out below.

---

## 1. Rubric bands (verified from the `Description` sheet)

Bands are **inclusive** on both ends. Input is either a **COUNT** (integer issues/discussions) or **HOURS** (hours delayed).

### A — `QC1`, `PRESENTATION` ("Latest Set") — input = COUNT
| min | max | percent |
|----:|----:|--------:|
| 0   | 0   | 1.00 |
| 1   | 5   | 0.80 |
| 6   | 10  | 0.60 |
| 11  | 15  | 0.40 |
| 16  | 20  | 0.20 |
| 21  | ∞   | 0.00 |

### B — `RFI_PREPARATION` — input = COUNT
| min | max | percent |
|----:|----:|--------:|
| 0   | 0   | 1.00 |
| 1   | 2   | 0.80 |
| 3   | 4   | 0.60 |
| 5   | 6   | 0.40 |
| 7   | 8   | 0.20 |
| 9   | ∞   | 0.00 |

### C — `QC2`, `EXTERNAL_ERROR`, `RFI_NOT_CAPTURED` — input = COUNT
| min | max | percent |
|----:|----:|--------:|
| 0   | 0   | 1.00 |
| 1   | 2   | 0.50 |
| 3   | ∞   | 0.00 |

### D — `TIMELINE` — input = HOURS delayed = `max(0, detailing_minutes − estimate_minutes) / 60`
The `Description` sheet stores these bounds as **Excel day-fractions** (`6.94e-4` day = 1 min, `0.08333` day = 2 h, …).
Re-expressed in hours, with minute granularity, the boundaries are:
| condition (hours delayed `h`) | percent |
|---|--------:|
| `h == 0`            | 1.00 |
| `0 < h ≤ 2`         | 0.80 |
| `2 < h ≤ 4`         | 0.60 |
| `4 < h ≤ 6`         | 0.40 |
| `6 < h ≤ 8`         | 0.20 |
| `h > 8`             | 0.00 |

> Implementation note: the smallest meaningful increment is **1 minute** (the sheet's lowest non-zero band starts at
> 1 minute). Compare in **minutes** internally to avoid float drift: `0`, `1..120`, `121..240`, `241..360`, `361..480`, `>480`.

### E — `ERROR_DISCUSSION` (Senior secondary) — input = COUNT of discussions in the period
| condition | percent |
|---|--------:|
| `count == 0` | 0.00 |
| `count ≥ 1`  | 1.00 |

---

## 2. KRA weightings by detailer level (verified)

### Junior — per shop drawing (Σ weight = 0.90)
| KRA           | rubric | weight |
|---------------|:------:|-------:|
| QC1           | A      | 0.55 |
| QC2           | C      | 0.20 |
| PRESENTATION  | A      | 0.05 |
| TIMELINE      | D      | 0.10 |

`drawingScore = Σ(band% × weight)` ∈ [0, 0.90].

### Senior — per shop drawing (Σ weight = 1.00)
| KRA              | rubric | weight |
|------------------|:------:|-------:|
| EXTERNAL_ERROR   | C      | 0.45 |
| RFI_NOT_CAPTURED | C      | 0.45 |
| TIMELINE         | D      | 0.10 |

`drawingScore = Σ(band% × weight)` ∈ [0, 1.00].

---

## 3. Rollup (verified from the actual cell formulas — NOTE: differs slightly from Build Prompt §4.3)

The Build Prompt described `drawings → period → MONTH → year`. The **actual sheet skips an explicit month
average** and averages period values directly into the year. We reproduce the **sheet**:

```
drawingScore           = Σ(band% × weight)                         (per shop drawing)
periodShopAverage      = mean(drawingScore for drawings in the 15-day window)
yearlyShopAverage      = mean(periodShopAverage over all non-empty periods)   # Excel AVERAGE skips blanks
```

- **Junior** (verified `=B2+D2`, `B2=AVERAGE(B4:C27)`):
  - `yearlyShop` ∈ [0, 0.90] (mean of period averages; each already out of 0.90)
  - `rfiPeriod`  = mean(band%B of RFI entries in that period) ∈ [0,1]
  - `yearlyRfi`  = mean(rfiPeriod over non-empty periods) ∈ [0,1]
  - **`yearlyTotal = yearlyShop + yearlyRfi × 0.10`** ∈ [0, 1.00]  *(the "+D2", which is RFI scaled to /10%)*

- **Senior** (verified `=C27*0.8 + F27*0.1`, `C27=average(C3:D26)`, `F27=AVERAGE(F3:F26)`):
  - `yearlyShop` ∈ [0, 1.00] (mean of period averages; each already out of 1.00)
  - `edPeriod`   = band%E(count of discussions in period) ∈ {0,1}
  - `yearlyEd`   = mean(edPeriod over non-empty periods) ∈ [0,1]
  - **`yearlyTotal = yearlyShop × 0.80 + yearlyEd × 0.10`** ∈ [0, 0.90]

> ⚠ **Faithful-but-flagged:** Junior totals to **100%** while Senior totals to **90%** in the source sheet
> (Senior has no 10% slice for the third lever). This is preserved exactly but driven by a **per-role formula
> config** (`role_score_formula`) so the business owner can correct it later without code changes.

> 🐞 **Source bug NOT reproduced:** several Senior `External Error` cells use `IFS(..., C36>=A26, 0%)` —
> they reference the *next* row `C36` instead of their own `C35`. Our engine evaluates each metric against
> **its own** raw value. This is a faithful-to-intent fix, documented here so cached Excel values that relied
> on the bug may differ by the affected metric.

---

## 4. Regression fixtures (cached values lifted directly from the workbook)

These MUST pass in `packages/scoring` unit tests.

### Junior drawing scores (Vasuki 2026, period "Apr 16–30")
| QC1 | QC2 | Pres | Timeline h | expected drawingScore |
|----:|----:|-----:|-----------:|----------------------:|
| 0   | 0   | 0    | 0          | 0.90 |
| 15  | 4   | 49   | 0          | 0.32 |
| 15  | 3   | 18   | 0          | 0.33 |
| 13  | 0   | 15   | 0          | 0.54 |
| 9   | 0   | 15   | 0          | 0.65 |

- period "Apr 01–15" average (two perfect drawings) = **0.90**
- period "Apr 16–30" average = mean(0.32, 0.33, 0.54, 0.65) = **0.46**
- `yearlyShop` = mean(0.90, 0.46) = **0.68**;  RFI absent ⇒ `yearlyTotal` = **0.68**

### Senior drawing score (Tinesh 2026, all-zero counts, on-time)
| ExtErr | RFI_NC | Timeline h | expected drawingScore |
|-------:|-------:|-----------:|----------------------:|
| 0      | 0      | 0          | 1.00 |

- Error Discussion: 1 discussion in period ⇒ 100%.
- Example yearly (shopAvg 0.99318, ED 1.0): `0.99318×0.8 + 1.0×0.1` = **0.89454** (matches cell `R1`).

### Band boundary cases (must each be asserted)
- COUNT/A: 0→1.0, 1→0.8, 5→0.8, 6→0.6, 10→0.6, 11→0.4, 15→0.4, 16→0.2, 20→0.2, 21→0.0, 999→0.0
- COUNT/C: 0→1.0, 1→0.5, 2→0.5, 3→0.0
- COUNT/B: 0→1.0, 2→0.8, 4→0.6, 6→0.4, 8→0.2, 9→0.0
- TIMELINE: 0min→1.0, 1min→0.8, 120min→0.8, 121min→0.6, 240min→0.6, 360min→0.4, 480min→0.2, 481min→0.0
- ERROR_DISCUSSION: 0→0.0, 1→1.0, 5→1.0

---

## 5. Seed entities (from the workbook)
- **Employees:** Vasuki (JUNIOR), Tinesh (SENIOR), Janagan (SENIOR).
- **Projects:** Tasman East, Glen, DLAHP, 850 Turk.
- **Fiscal year:** April → March. Two 15-day periods/month ⇒ `period_index` 1..24.
  - index 1 = Apr 01–15, 2 = Apr 16–30, 3 = May 01–15, … 23 = Mar 01–15, 24 = Mar 16–31.
- **Core values (display tags only):** Attitude, Win-Win-Win, Ownership, Proactiveness, Integrity.
- **Reviewer initials seen:** TN.
- **Revisions seen:** R0, R1, R2, R3, R6, R7.
