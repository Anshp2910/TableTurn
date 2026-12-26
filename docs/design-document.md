# Design Document — Sunset Shacks LLP (POS & Menu Import)

**Version:** 1.1  
**Date:** 26 December 2026  
**Deadline:** 28 December 2026  
**Author / SPOC:** Ansh Patel  
**Client Contact:** Marissa Fernandes, Operations Manager, Sunset Shacks LLP  
**Status:** Slice 1 Frozen — Pending Client Approval  

---

## 1. Overview & Scope
This document defines the data model, menu file ingestion pipeline, measurable acceptance targets (Section 6), and key risks for **Sunset Shacks LLP**. Development is intentionally paused after the first vertical slice pending formal approval from Marissa Fernandes.

All rules below reflect the **Decision Log (`docs/decision-log.md`)** updated through **26 December 2026**:

- **Confirmed rules:** `D-001` (SPOC), `D-002` (Happy Hour bar-only, 70% rounded to nearest ₹10, evaluated strictly by item `ordered_at` timestamp), `D-006` (GST: Food 5%, Bar 18%, Beach Rentals 18%), `D-007` (part payments keep tab `OPEN`), `D-008` (INR-only card billing, no foreign currency).
- **Working assumptions (configurable, pending final sign-off):** `D-003` (flag `"MRP"` / blank prices, no default price), `D-004` (`"ANJUM"` → `Anjuna`, collapse station variants), `D-005` (Morjim pizza → `Kitchen`), `D-009` (single combined `GST` line on printed tab bill), `D-010` (Happy Hour start/end cutoff times configurable, not hardcoded).

---

## 2. Data Model

The data model separates raw imported data from normalized operational records so client decisions can be updated cleanly without re-importing or losing audit history.

### Entities & Key Fields

#### `locations`
- `id` (PK)
- `code` (Unique, e.g., `ANJ`, `MOR`)
- `name` (Canonical display name: `Anjuna`, `Morjim`)
- `aliases` (JSON/Array, e.g., `["ANJUM"]` → `Anjuna`)

#### `stations`
- `id` (PK)
- `code` (Unique, e.g., `KIT`, `TAN`, `PIZ`, `BAR`)
- `name` (Canonical display name: `Kitchen`, `Tandoor`, `Pizza`, `Bar`)
- `aliases` (JSON/Array, e.g., `["KIT", "Kitchen"]` → `Kitchen`)

#### `station_routing_rules` *(Configurable for `D-005`)*
- `id` (PK)
- `location_id` (FK → `locations.id`)
- `source_category_or_station` (e.g., `pizza`)
- `target_station_id` (FK → `stations.id`, e.g., `Kitchen` for Morjim pizza)
- `is_active` (Boolean)

#### `menu_items`
- `id` (PK)
- `location_id` (FK → `locations.id`)
- `station_id` (FK → `stations.id`)
- `name` (String)
- `category` (Enum: `food`, `bar`, `rental`)
- `gst_rate` (Decimal: `0.05` for `food`, `0.18` for `bar`, `0.18` for `rental`)
- `normal_price_inr` (Decimal, nullable — `null` when flagged as `MRP` or blank)
- `happy_hour_price_inr` (Decimal, nullable — populated only for `bar` items marked `HH`)
- `import_status` (Enum: `IMPORTED`, `FLAGGED`)
- `flag_reason` (String, nullable — e.g., `"MRP — manual price required"`, `"Blank price — manual price required"`)

#### `tabs`
- `id` (PK)
- `location_id` (FK → `locations.id`)
- `table_or_bed_ref` (String)
- `status` (Enum: `OPEN`, `CLOSED`)
- `currency` (Fixed: `INR`)
- `subtotal_inr` (Decimal)
- `gst_food_inr` (Decimal — internal 5% breakdown)
- `gst_bar_inr` (Decimal — internal 18% breakdown)
- `gst_rental_inr` (Decimal — internal 18% breakdown)
- `gst_total_inr` (Decimal — single combined line displayed on printed bill per `D-009`)
- `grand_total_inr` (Decimal)
- `amount_paid_inr` (Decimal, default `0.00`)
- `balance_due_inr` (Decimal — `grand_total_inr - amount_paid_inr`)
- `created_at`, `updated_at` (Timestamps)

#### `tab_items`
- `id` (PK)
- `tab_id` (FK → `tabs.id`)
- `menu_item_id` (FK → `menu_items.id`)
- `routed_station_id` (FK → `stations.id`)
- `ordered_at` (Timestamp, required — exact time the item was ordered; determines Happy Hour eligibility)
- `pricing_tier` (Enum: `HAPPY_HOUR` | `NORMAL` — locked at `ordered_at`)
- `unit_price_inr` (Decimal — locked at `ordered_at`; never repriced at bill-print or tab-close time)
- `quantity` (Integer)
- `applied_gst_rate` (Decimal: `0.05` or `0.18`)
- `line_total_inr` (Decimal)
- `line_gst_inr` (Decimal)

#### `payments`
- `id` (PK)
- `tab_id` (FK → `tabs.id`)
- `method` (Fixed: `CARD` per `D-008`)
- `currency` (Fixed: `INR`)
- `amount_inr` (Decimal)
- `paid_at` (Timestamp)

---

## 3. Order-Time Happy Hour Pricing & Happy Hour Cutoff Crossing (D-002)

Happy Hour pricing is decided **strictly by the `ordered_at` timestamp of each individual line item**, never by the bill-print time or tab-close time. The price is locked at order time and never repriced retroactively.

### Rule
1. When a bar item marked `"HH"` is added to a tab:
   - If `ordered_at` is **before** the Happy Hour end cutoff → `pricing_tier = 'HAPPY_HOUR'`, `unit_price_inr` locked to `Math.round((normal_price_inr * 0.7) / 10) * 10` (or the explicit Happy Hour price if provided).
   - If `ordered_at` is **at or after** the Happy Hour end cutoff → `pricing_tier = 'NORMAL'`, `unit_price_inr` locked to `normal_price_inr`.
2. Food items are **always** `pricing_tier = 'NORMAL'` regardless of `ordered_at`; Happy Hour never applies to food.
3. When the tab closes and prints, the bill sums each line item at its own locked `unit_price_inr`. Earlier Happy Hour items are **not** retroactively repriced to normal just because the tab stays open past cutoff.

### Concrete Example (Happy Hour ends 6:00 PM; cutoff configurable per `D-010`)
| Item | Category | HH Marked | `ordered_at` | `pricing_tier` | Locked `unit_price_inr` |
|---|---|---|---|---|---|
| Gin Tonic | bar | Yes | 5:45 PM | `HAPPY_HOUR` | ₹140 (70% of ₹200 → rounded to nearest ₹10) |
| Whiskey | bar | Yes | 6:15 PM | `NORMAL` | ₹300 |
| Butter Naan | food | Yes | 5:50 PM | `NORMAL` | ₹120 (HH ignored for food) |

Tab prints at 7:00 PM. The Gin Tonic remains at ₹140 (locked Happy Hour price from 5:45 PM) even though the bill prints after the 6:00 PM cutoff. The Whiskey is ₹300 (normal price from 6:15 PM). No retroactive repricing occurs.

---

## 4. GST Split & Bill Display (D-006, D-009)

- Internal GST rates confirmed: **Food `5%`**, **Bar `18%`**, **Beach rentals `18%**`.
- Printed tab bill displays **one combined `GST` line**.
- Database stores `gst_food_inr`, `gst_bar_inr`, and `gst_rental_inr` separately for internal reporting.

---

## 5. Card-Only INR Payments (D-008)

- Payments are **card-only in Indian Rupees (`₹` / INR)**.
- No foreign currency conversion, acceptance, or display on bills.

---

## 6. Measurable Acceptance Targets

| # | Target Area | Measurable Acceptance Criterion | Verification Method |
|---|---|---|---|
| 1 | **Price flagging (`D-003`)** | **100%** of `"MRP"` and blank-price rows are marked `FLAGGED` with **0** default prices inserted. | Automated unit tests + full row-by-row import report audit. |
| 2 | **Happy Hour math (`D-002`)** | **100%** of `bar` items marked `HH` without an explicit price match `Math.round((normal_price * 0.7) / 10) * 10`; **0%** of `food` items receive a Happy Hour discount. | Unit tests on boundary prices + import report spot-check. |
| 3 | **Normalization & routing (`D-004`, `D-005`)** | **100%** of `"ANJUM"` rows map to `Anjuna`, **0** duplicate station records created for known variants, and **100%** of Morjim pizza items route to `Kitchen`. | Database uniqueness checks + import report verification. |
| 4 | **GST accuracy (`D-006`, `D-009`)** | **0.00 INR** variance on 5% (food), 18% (bar), and 18% (rental) tax math; printed tab bill displays **exactly 1** combined `GST` line while DB stores rate-wise totals separately. | Unit tests + sample printed tab bill inspection. |
| 5 | **Part payments & currency (`D-007`, `D-008`)** | Partial payment < `grand_total_inr` leaves tab status as `OPEN` with exact `balance_due_inr`; **0** non-INR currency symbols or conversion fields appear on printed bills. | Billing integration test + sample printed tab bill review. |
| 6 | **Import traceability** | **100%** of rows in the source menu file appear in the exported row-by-row report (`imported + flagged === total rows`). | Row-count reconciliation check on every import run. |
| 7 | **Happy Hour cutoff crossing (D-002)** | On a mixed tab open past the Happy Hour end time, **100%** of bar items ordered before cutoff lock `HAPPY_HOUR` pricing at `ordered_at`, **100%** ordered at/after cutoff lock `NORMAL` pricing, and bill-print / tab-close time does **not** reprice any line item. | Tab-items lock test + sample bill inspection across cutoff. |

---

## 7. Risks & Mitigations

| ID | Risk | Severity | Impact | Mitigation |
|---|---|---|---|---|
| R-001 | **Pending client decisions (`D-003`, `D-004`, `D-005`, `D-009`) change after Slice 1** | High | Rework in routing, pricing, or printed bill layout. | Keep station routing rules in DB config (`station_routing_rules`), store rate-wise GST separately (`gst_food_inr`, `gst_bar_inr`, `gst_rental_inr`), and isolate bill rendering so switching to split GST lines requires only a template toggle. |
| R-002 | **Missing prices (`MRP` / blank) delay go-live** | Medium | Flagged items cannot be ordered on live POS tabs. | Never guess or load defaults. Surface all flagged rows cleanly in `docs/menu-import-report.csv` for Marissa's team to fill in and re-import safely. |
| R-003 | **Inconsistent future menu uploads (new typos/station codes)** | Medium | Unmapped stations or duplicate menu records. | Maintain explicit `aliases` tables for locations and stations; log and flag any unrecognized code during import instead of silently creating duplicates. |
| R-004 | **Scope creep past Slice 1 before approval** | Medium | Building features on unapproved assumptions. | Enforce strict build freeze after Slice 1 until Marissa approves this document. |

---

## 8. Build Freeze & Next Checkpoint

- **Build Status:** Frozen at **Slice 1** (no commits past Slice 1 until written approval).
- **Review Deliverable:** Share link + short summary of this document with Marissa Fernandes by **28 December 2026**, followed by joint review of the menu import report and sample tab bill on **Friday, 1 January 2027 (6 pm)**.

---

## 9. Related Deliverables (already pushed to GitHub)

| Deliverable | Path | Description |
|---|---|---|
| Decision Log update | `DECISION_LOG.md` | Marissa's 2026-12-25 reconfirmation of `D-003`, `D-004`, `D-005`, `D-009`; 2026-12-26 updates for `D-002` and new `D-010` |
| Menu Import Report (Markdown) | `docs/menu-import-report.md` | Full row-by-row validation report — 20 rows, 18 imported / 2 flagged |
| Menu Import Report (CSV) | `docs/menu-import-report.csv` | CSV mirror of the report |
| Sample Tab Bill (Markdown) | `docs/sample-tab-bill.md` | Mixed guest order with GST, INR-only, partial payment, tab OPEN |
| Sample Tab Bill (HTML) | `docs/sample-tab-bill.html` | Printable receipt with internal/debug GST breakdown |
