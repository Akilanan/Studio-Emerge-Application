# DOMAIN_SPEC — Detailer Performance & Appraisal Tracker

> **Public portfolio note:** This document contains a configurable scoring model based on an employer-provided reference rubric. The workbook and employee-level records are not included. Confirm with the employer that the rubric bands, weights, and formulas may be published before sharing this repository as a portfolio sample.

---

## 1. Example rubric bands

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
The `Description` sheet stores these bounds as **spreadsheet day-fractions** (`6.94e-4` day = 1 min, `0.08333` day = 2 h, …).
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

## 2. Example role-based KRA weightings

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

## 3. Period and annual rollup

The demonstration separates raw inputs, 15-day period aggregates, and annual outputs:

```
drawingScore          = Σ(band% × weight)                         (per shop drawing)
periodShopAverage     = mean(drawingScore for drawings in a 15-day window)
yearlyShopAverage     = mean(periodShopAverage over non-empty periods)
```

The sample configuration demonstrates role-specific annual formulas:

- **Junior:** `yearlyTotal = yearlyShop + yearlyRfi × 0.10`
- **Senior:** `yearlyTotal = yearlyShop × 0.80 + yearlyEd × 0.10`

Role formulas are configuration, not scoring-engine code. The example values and role formulas are based on an employer-provided reference rubric; obtain permission before publishing or reusing employer-specific rules. They are not validated for use by another organization.

---
## 4. Synthetic regression fixtures

The test suite uses deterministic synthetic inputs to exercise each band and role formula. These examples are generated for this public documentation; they do not reproduce employee appraisals.

### Junior drawing examples

| QC1 | QC2 | Presentation | Timeline delayed (h) | Expected drawing score |
|----:|----:|-------------:|---------------------:|------------------------:|
| 0 | 0 | 0 | 0 | 0.90 |
| 1 | 1 | 3 | 1.5 | 0.66 |
| 6 | 2 | 7 | 3 | 0.52 |
| 11 | 3 | 12 | 5 | 0.28 |
| 21 | 4 | 21 | 9 | 0.00 |

For a sample annual rollup with period averages of 0.90 and 0.66, the mean shop score is 0.78. With no RFI entries, the sample total remains 0.78.

### Senior drawing example

An all-zero synthetic input with no delay produces a drawing score of 1.00 under the example bands. One synthetic error-discussion entry maps to a 1.00 discussion score. With a sample shop average of 0.90, the example annual formula yields `0.90 × 0.80 + 1.00 × 0.10 = 0.82`.

### Band boundary cases

- COUNT/A: 0→1.0, 1→0.8, 5→0.8, 6→0.6, 10→0.6, 11→0.4, 15→0.4, 16→0.2, 20→0.2, 21→0.0, 999→0.0
- COUNT/C: 0→1.0, 1→0.5, 2→0.5, 3→0.0
- COUNT/B: 0→1.0, 2→0.8, 4→0.6, 6→0.4, 8→0.2, 9→0.0
- TIMELINE: 0min→1.0, 1min→0.8, 120min→0.8, 121min→0.6, 240min→0.6, 360min→0.4, 480min→0.2, 481min→0.0
- ERROR_DISCUSSION: 0→0.0, 1→1.0, 5→1.0

---
## 5. Synthetic seed entities

- **Employees:** Demo Architect 01–05 and Demo Detailer 01–05.
- **Projects:** Sample Project A–D.
- **Clients:** Demo Client A–E and Internal Demo.
- **Fiscal year:** April → March. Two 15-day periods/month ⇒ `period_index` 1..24.
  - index 1 = Apr 01–15, 2 = Apr 16–30, 3 = May 01–15, … 23 = Mar 01–15, 24 = Mar 16–31.
- **Reviewer identity:** synthetic demo account only.

All names and labels in the public demo are fictitious. Do not add real employee names, customer/client details, work descriptions, or internal performance records.