# Change Request — CR-001: QR Code Sunbed Self-Ordering

**Logged:** 2026-12-30  
**Source:** Joaquim Fernandes (Owner, Sunset Shacks LLP) — message dated 30 Dec 2026, 10:05 am  
**Status:** Pending Approval / Out of Scope for Slice 1  
**Design Document Reference:** v1.1 (Slice 1 frozen; build freeze active)

---

## Summary & Current Status

This request proposes placing a QR code on each sunbed so guests can browse the menu and place orders directly from their mobile devices. 

- **Current status:** Logged as **out of scope for Slice 1**. No code, database migrations, routes, or UI have been built.
- **Next step:** Formal scoping and approval from Marissa Fernandes (Operations Manager) and Joaquim Fernandes is required before any work can begin. This work must wait until Slice 1 is completed and approved.

---

## Planned Data Model Impact (Post-Slice 1)

Once Slice 1 is approved and this feature is scoped, the following changes are planned. All mappings reuse existing Slice 1 infrastructure where possible.

### QR Token

- Each sunbed receives a **unique, non-guessable QR token** (e.g., a UUID or short code).
- The token is mapped to `location_id` + `table_or_bed_ref` (the sunbed ID, matching the existing `tabs.table_or_bed_ref` field).
- QR codes are printed per-sunbed and remain static for the season; a new code is generated if a sunbed is moved or re-assigned.

### Order Submission Flow

1. Guest scans the sunbed QR code → mobile web page opens with the menu for that sunbed's location.
2. Guest selects items → order is submitted as a **new tab** (or attached to the existing `OPEN` tab for that `table_or_bed_ref` if one exists).
3. The submitted order creates a `tab` with:
   - `location_id` from the QR token mapping
   - `table_or_bed_ref` = sunbed ID
   - `status` = `OPEN`
4. `tab_items` are created with:
   - `ordered_at` = exact order submission timestamp (determines Happy Hour eligibility per `D-002`)
   - `pricing_tier` locked at `ordered_at` (HAPPY_HOUR / NORMAL)
   - `unit_price_inr` locked at `ordered_at` (never repriced at bill-print)
   - `menu_item_id` referencing the existing `menu_items` table
5. GST is calculated per item category:
   - **Food:** 5%
   - **Bar:** 18%
   - **Rental:** 18%
   - Internal breakdown stored in `gst_food_inr`, `gst_bar_inr`, `gst_rental_inr`; printed bill shows one combined `GST` line per `D-009`.
6. The tab remains `OPEN` with a `balance_due_inr` per `D-007` (part payments allowed).
7. Payment is **card-only in INR (`₹`)** per `D-008` — guests pay at the counter/waiter after placing the QR order.

### Reuse of Existing Slice 1 Infrastructure

| Slice 1 Element | How it supports CR-001 |
|---|---|
| `tabs.table_or_bed_ref` | Sunbed ID stored here; QR token maps to it |
| `tab_items.ordered_at` | Order timestamp locked for Happy Hour pricing (`D-002`) |
| `station_routing_rules` | Morjim pizza → `Kitchen` routing already configured (`D-005`) |
| GST rates (`gst_food_inr`, `gst_bar_inr`, `gst_rental_inr`) | Already stored; combined `GST` line on printed bill (`D-009`) |
| Card‑only INR payments (`D-008`) | Payment flow unchanged — guests still pay at counter/waiter |

No Slice 1 schema, routes, or business logic needs to be reworked. The new QR flow is an additive layer that reuses existing tables and rules.

---

## Key Risks & Open Questions for Client

| # | Risk / Question | Detail |
|---|---|---|
| 1 | **Spam / accidental duplicate orders** | Guests may scan multiple times or accidentally double-tap. Requires: guest confirmation screen before submission, rate limiting per sunbed/guest, or a staff approval toggle in the admin panel. |
| 2 | **Flagged `MRP` / blank-price items must be hidden** | Menu items flagged as `"MRP"` or blank price (`flag_reason` = `"MRP — manual price required"` or `"Blank price — manual price required"`) must **not** appear on the public guest QR menu. The menu displayed via QR should only show items with a valid `normal_price_inr`. |
| 3 | **Payment flow: QR ordering stay order‑only?** | Per `D-008`, payments are card-only in INR (`₹`) at the counter/waiter. Should QR ordering remain **order‑only** (guest places order, pays at counter), or should the QR flow include integrated payment (e.g., link to a payment page)? Client decision needed. |

---

## Slice 1 Compatibility

✅ **Confirmed:** The existing Slice 1 data model and rules cleanly support this feature in a future phase without reworking Slice 1:

- `tabs.table_or_bed_ref` already captures the sunbed/location reference.
- `tab_items.ordered_at` already locks pricing at order time for Happy Hour (`D-002`).
- `station_routing_rules` already routes Morjim pizza items to `Kitchen` (`D-005`).
- GST breakdown (`gst_food_inr`, `gst_bar_inr`, `gst_rental_inr`) is already stored; the printed bill already shows one combined `GST` line (`D-009`).
- Card‑only INR payments (`D-008`) remain the payment method — QR ordering is order‑only, no currency changes.

**No Slice 1 application code, tests, or schema files were modified.** This change request is documentation-only for now, pending formal approval.

---

## Related Deliverables

- **Decision Log update:** `DECISION_LOG.md` — CR-001 entry added (2026-12-30)
- **Change Request document:** `docs/change-requests/CR-001-qr-sunbed-ordering.md` — this file
- **Design Document:** `docs/design-document.md` — Slice 1 scope; build freeze remains active