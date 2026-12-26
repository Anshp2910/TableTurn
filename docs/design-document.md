# Design Document — Sunset Shacks LLP (POS & Menu Import)

**Version:** 1.0  
**Date:** 26 December 2026  
**Deadline:** 28 December 2026  
**Author / SPOC:** Ansh Patel  
**Client Contact:** Marissa Fernandes, Operations Manager, Sunset Shacks LLP  
**Status:** Slice 1 Frozen — Pending Client Approval  

---

## 1. Overview & Scope
This document defines the data model, menu file ingestion pipeline, measurable acceptance targets (Section 4), and key risks for **Sunset Shacks LLP**. Development is intentionally paused after the first vertical slice pending formal approval from Marissa Fernandes.

All rules below reflect the **Decision Log (`docs/decision-log.md`)** updated through **26 December 2026**:

- **Confirmed rules:** `D-001` (SPOC), `D-002` (Happy Hour bar-only, 70% rounded to nearest ₹10), `D-006` (GST: Food 5%, Bar 18%, Beach Rentals 18%), `D-007` (part payments keep tab `OPEN`), `D-008` (INR-only card billing, no foreign currency).
- **Working assumptions (configurable, pending final sign-off):** `D-003` (flag `"MRP"` / blank prices, no default price), `D-004` (`"ANJUM"` → `Anjuna`, collapse station variants), `D-005` (Morjim pizza → `Kitchen`), `D-009` (single combined `GST` line on printed tab bill).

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
- `quantity` (Integer)
- `unit_price_inr` (Decimal — normal or happy hour price)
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

## 3. Menu File Loading Pipeline

Each import run is idempotent, auditable, and produces both a database load and a row-by-row validation report (`docs/menu-import-report.md` and `docs/menu-import-report.csv`).

1. **Read & Preserve Raw Row**
   - Ingest every row sequentially with its original `Row #`, location string, station string, item name, category, raw price string, and `HH` marker.
2. **Location & Station Normalization (`D-004`, `D-005`)**
   - Trim whitespace and normalize case.
   - Map `"ANJUM"` → `Anjuna`.
   - Collapse station variants (`KIT`/`Kitchen` → `Kitchen`, `TAN`/`Tandoor` → `Tandoor`, `PIZ`/`Pizza` → `Pizza`).
   - Apply `station_routing_rules`: route Morjim pizza items to `Kitchen`.
3. **Price Validation (`D-003`)**
   - If the price cell is `"MRP"` (case-insensitive) or blank/empty:
     - Set `normal_price_inr = null`.
     - Do **not** assign a default or fallback price.
     - Set `import_status = 'FLAGGED'` and record the exact `flag_reason`.
   - Otherwise parse numeric value in INR (`₹`).
4. **Happy Hour (`HH`) Calculation (`D-002`)**
   - If `category === 'bar'` and marked `"HH"` with no explicit HH price:
     - `happy_hour_price_inr = Math.round((normal_price_inr * 0.7) / 10) * 10`
   - If `category === 'food'`:
     - Ignore `"HH"` completely; leave `happy_hour_price_inr = null`.
5. **GST Assignment (`D-006`)**
   - `food` → `5%` (`0.05`)
   - `bar` → `18%` (`0.18`)
   - `rental` → `18%` (`0.18`)
6. **Report Generation**
   - Export every processed row (both `IMPORTED` and `FLAGGED`) to CSV and Markdown with summary totals: total rows, imported count, flagged count, `"MRP"` count, blank-price count, `ANJUM` normalizations, and Morjim pizza → `Kitchen` routings.

---

## 4. Measurable Acceptance Targets

| # | Target Area | Measurable Acceptance Criterion | Verification Method |
|---|---|---|---|
| 1 | **Price flagging (`D-003`)** | **100%** of `"MRP"` and blank-price rows are marked `FLAGGED` with **0** default prices inserted. | Automated unit tests + full row-by-row import report audit. |
| 2 | **Happy Hour math (`D-002`)** | **100%** of `bar` items marked `HH` without an explicit price match `Math.round((normal_price * 0.7) / 10) * 10`; **0%** of `food` items receive a Happy Hour discount. | Unit tests on boundary prices + import report spot-check. |
| 3 | **Normalization & routing (`D-004`, `D-005`)** | **100%** of `"ANJUM"` rows map to `Anjuna`, **0** duplicate station records created for known variants, and **100%** of Morjim pizza items route to `Kitchen`. | Database uniqueness checks + import report verification. |
| 4 | **GST accuracy (`D-006`, `D-009`)** | **0.00 INR** variance on 5% (food), 18% (bar), and 18% (rental) tax math; printed tab bill displays **exactly 1** combined `GST` line while DB stores rate-wise totals separately. | Unit tests + sample printed tab bill inspection. |
| 5 | **Part payments & currency (`D-007`, `D-008`)** | Partial payment < `grand_total_inr` leaves tab status as `OPEN` with exact `balance_due_inr`; **0** non-INR currency symbols or conversion fields appear on printed bills. | Billing integration test + sample printed tab bill review. |
| 6 | **Import traceability** | **100%** of rows in the source menu file appear in the exported row-by-row report (`imported + flagged === total rows`). | Row-count reconciliation check on every import run. |

---

## 5. Risks & Mitigations

| ID | Risk | Severity | Impact | Mitigation |
|---|---|---|---|---|
| R-001 | **Pending client decisions (`D-003`, `D-004`, `D-005`, `D-009`) change after Slice 1** | High | Rework in routing, pricing, or printed bill layout. | Keep station routing rules in DB config (`station_routing_rules`), store rate-wise GST separately (`gst_food_inr`, `gst_bar_inr`, `gst_rental_inr`), and isolate bill rendering so switching to split GST lines requires only a template toggle. |
| R-002 | **Missing prices (`MRP` / blank) delay go-live** | Medium | Flagged items cannot be ordered on live POS tabs. | Never guess or load defaults. Surface all flagged rows cleanly in `docs/menu-import-report.csv` for Marissa's team to fill in and re-import safely. |
| R-003 | **Inconsistent future menu uploads (new typos/station codes)** | Medium | Unmapped stations or duplicate menu records. | Maintain explicit `aliases` tables for locations and stations; log and flag any unrecognized code during import instead of silently creating duplicates. |
| R-004 | **Scope creep past Slice 1 before approval** | Medium | Building features on unapproved assumptions. | Enforce strict build freeze after Slice 1 until Marissa approves this document. |

---

## 6. Build Freeze & Next Checkpoint

- **Build Status:** Frozen at **Slice 1** (no commits past Slice 1 until written approval).
- **Review Deliverable:** Share link + short summary of this document with Marissa Fernandes by **28 December 2026**, followed by joint review of the menu import report and sample tab bill on **Friday, 1 January 2027 (6 pm)**.

---

## 7. Related Deliverables (already pushed to GitHub)

| Deliverable | Path | Description |
|---|---|---|
| Decision Log update | `DECISION_LOG.md` | Marissa's 2026-12-25 reconfirmation of `D-003`, `D-004`, `D-005`, `D-009` |
| Menu Import Report (Markdown) | `docs/menu-import-report.md` | Full row-by-row validation report — 20 rows, 18 imported / 2 flagged |
| Menu Import Report (CSV) | `docs/menu-import-report.csv` | CSV mirror of the report |
| Sample Tab Bill (Markdown) | `docs/sample-tab-bill.md` | Mixed guest order with GST, INR-only, partial payment, tab OPEN |
| Sample Tab Bill (HTML) | `docs/sample-tab-bill.html` | Printable receipt with internal/debug GST breakdown |
