# Decision Log — Sunset Shacks LLP

All decisions, client answers, and working assumptions are tracked here with their date, status, and source.

| ID | Date | Topic | Status | Decision / Working Assumption | Source / Contact | Impact & Notes |
|---|---|---|---|---|---|---|
| D-001 | 2026-12-23 | Single Point of Contact (SPOC) | Confirmed | Ansh Patel named as single point of contact for Sunset Shacks LLP. | Marissa Fernandes (Operations Manager) | All client clarifications and status notes route through Ansh. |
| D-002 | 2026-12-23 | Happy hour pricing | Confirmed | For **bar items** marked `"HH"` without a specific price, charge **70% of the normal price**, rounded to the nearest **₹10**. **Food items** are excluded from happy hour (ignore `"HH"` on food items). Happy Hour eligibility is evaluated strictly by each item's `ordered_at` timestamp (locked per item at order time), **not** by bill-print or tab-close time. | Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm; clarified 26 Dec 2026) | Apply during menu import & order-time pricing calculation. |
| D-003 | 2026-12-23 | Price formats (`MRP` / blank) | Assumed (Pending) | Do **not** load a default price. Flag rows marked `"MRP"` or blank for Sunset Shacks manual review. | Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm) | Surface flagged rows in the menu import report. Track in Friday 6 pm status note. |
| D-004 | 2026-12-23 | Duplicate codes & station variants | Assumed (Pending) | Map `"ANJUM"` to **`Anjuna`**. Collapse station name variants (e.g., `KIT`/`Kitchen`, `TAN`/`Tandoor`, `PIZ`/`Pizza`) into one canonical station each. | Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm) | Revisit once client confirms final naming. Track in Friday 6 pm status note. |
| D-005 | 2026-12-23 | Pizza routing at Morjim | Assumed (Pending) | Route Morjim pizza items to the **`Kitchen`** station for now (no dedicated pizza oven at Morjim). | Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm) | Track in Friday 6 pm status note until finalized. |
| D-006 | 2026-12-23 | GST rates | Confirmed | **Food:** 5% · **Bar:** 18% · **Beach rentals:** 18%. | Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm) | Apply per item category during billing/tax calculation. |
| D-007 | 2026-12-23 | Part payment | Confirmed | Allowed. The tab stays **open** with the remaining balance due. | Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm) | Tab status must support partial settlement and running balance. |
| D-008 | 2026-12-23 | Foreign currency | Confirmed | **Not supported.** Cards only; bill displays the **INR (₹)** amount only. | Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm) | No multi-currency conversion or display on bills. |
| D-009 | 2026-12-23 | Bill layout (GST display) | Assumed (Pending) | Display a **single `GST` line** on the printed tab bill until Sunset Shacks decides whether to split by tax rate. | Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm) | Track in Friday 6 pm status note until finalized. |
| D-010 | 2026-12-26 | Happy hour cutoff times | Assumed (Pending) | Exact Happy Hour start and end cutoff times stored as **configurable settings** rather than hardcoded until Sunset Shacks confirms the official window. Applied at order time via each item's `ordered_at` timestamp. | Marissa Fernandes (Email, 26 Dec 2026) | Configure per location; keep configurable so window can change without code change. |
| CR-001 | 2026-12-30 | QR Code Sunbed Self-Ordering | Deferred to Later Phase (Confirmed by Marissa Fernandes) | Add a QR code on each sunbed so guests can browse the menu and place orders directly from their mobile devices. | Joaquim Fernandes (Owner, Sunset Shacks LLP, message, 30 Dec 2026, 10:05 am) | Date Confirmed: 2026-12-30. QR self-ordering is **not** part of this release. Slice 1 stays strictly as approved in Design Document v1.1, with captains taking orders per section 5.1. Idea is preserved for a future phase so it is not lost. Slice 1 keeps sunbed references (`table_or_bed_ref`) and order records (`tabs`, `tab_items`) clean and structured so a future QR ordering feature can plug in without rework. |
| CR-002 | 2026-12-30 | Fixed-Price "Beach Party" Gate Entry Pass (2 Drinks Included) | Deferred to Post-Slice 1 (Approved by Marissa Fernandes, Operations Manager) | Fixed-price seasonal entry pass sold at the gate for Christmas and New Year with two included drinks. | Marissa Fernandes (Operations Manager, Email, 30 Dec 2026) | Slice 1 Impact: None — do not move or delay any Slice 1 deliverables. Interim Measure (New Year's Eve): Simple manual wristband or token workflow at the gate. Agreed Post-Slice 1 Scope & Working Assumptions: GST Assumption: Taxed at the bar rate of 18% pending formal confirmation (while Food 5%, Bar 18%, and Beach Rentals 18% remain unchanged). Happy Hour Exclusion: Happy Hour drinks are not included in the pass. Payment & Currency: Cards only, with amounts displayed in INR (₹). Preliminary Effort Estimate: 3–4 working days (schema/API, walk-up gate sale flow, real-time 2-drink redemption tracking, and testing). |

## Client Reconfirmation — 2026-12-25 (Marissa Fernandes, Operations Manager, Email dated 25 Dec 2026)
Marissa reconfirmed keeping the four working assumptions as they stand, pending joint review of the full row-by-row menu import report and the sample printed tab bill:
- **D-003:** Price formats (`MRP` / blank) — do not load a default price; flag for manual review.
- **D-004:** Duplicate codes & station variants — `ANJUM` → `Anjuna`; collapse station variants.
- **D-005:** Pizza routing at Morjim — route Morjim pizza items to `Kitchen`.
- **D-009:** Bill layout (GST display) — single combined `GST` line on the printed bill.
Status of all four remains **Assumed (Pending)** until the joint review.

## Approval Blockers Resolved — 2026-12-26 (Marissa Fernandes, Operations Manager, Email dated 26 Dec 2026)
The following Slice 1 approval blockers were addressed in the Design Document (v1.1) without building past Slice 1 (build freeze remains active):
- **D-002 clarified:** Happy Hour is evaluated strictly by each item's `ordered_at` timestamp (locked per item at order time), never by bill-print or tab-close time. Bar items only; food always `NORMAL`.
- **Happy Hour crossing rule:** Bar items ordered before cutoff lock `HAPPY_HOUR` price; bar items ordered at/after cutoff lock `NORMAL` price. Bill sums each line at its locked `unit_price_inr` — no retroactive repricing. Concrete example documented in Design Document §3.
- **D-006 / D-009 confirmed:** Internal GST rates Food `5%`, Bar `18%`, Rental `18%`. Printed bill shows one combined `GST` line; DB stores `gst_food_inr`, `gst_bar_inr`, `gst_rental_inr` separately.
- **D-008 confirmed:** Payments are card-only in INR (`₹`); no foreign currency conversion, acceptance, or display.
- **D-010 added:** Exact Happy Hour start/end cutoff times are configurable settings (not hardcoded) pending client confirmation of the official window.

## Formal Approval — 2026-12-26 (Marissa Fernandes, Operations Manager, Email dated 26 Dec 2026)
Marissa Fernandes formally **approved Design Document v1.1** and **authorized building Slice 1 only**. Build freeze remains active — no Slice 2 features, extra dashboards, multi-currency support, split-GST bill toggles, or unapproved enhancements shall be implemented until further written approval.

## Open Items for Friday Status Update
- **D-003:** Confirm final handling/pricing for `"MRP"` and blank menu rows.
- **D-004:** Confirm canonical station names and `"ANJUM"` → `"Anjuna"` mapping.
- **D-005:** Confirm permanent routing for Morjim pizza items.
- **D-009:** Confirm whether the final printed bill should show a single `GST` line or rate-wise breakdown (5% / 18%).
  

## Open Items for Friday Status Update

- **D-003:** Confirm final handling/pricing for "MRP" and blank menu rows.
- **D-004:** Confirm canonical station names and "ANJUM" → "Anjuna" mapping.
- **D-005:** Confirm permanent routing for Morjim pizza items.
- **D-009:** Confirm whether the final printed bill should show a single GST line or rate-wise breakdown (5% / 18%).

## D-011 – Happy Hour Time Windows

**Status:** Open

The client confirmed that Happy Hour time windows have not yet been decided. Until further confirmation, the existing Happy Hour marking on the tab bill must remain unchanged.

## D-012 – Happy Hour Pricing Across Outlets

**Status:** Working Assumption

Until the client confirms otherwise, the team will assume that the same Happy Hour pricing rules apply across all four outlets.

## D-013 – Happy Hour Drinks and Beach Party Pass

**Status:** Confirmed

Happy Hour drinks are not included in the beach party pass. This is consistent with the client's previous clarification under CR-002.
