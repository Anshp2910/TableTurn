# Friday, 1 January 2027 (6 pm) Review Checklist
## Sunset Shacks LLP — Joint Review with Marissa Fernandes

---

## 1. Menu Import Report (`docs/menu-import-report.md` / `.csv`)

**Summary Counts:**
- [ ] **Total rows** in source menu file: _____
- [ ] **Imported rows** (successfully processed): _____
- [ ] **Flagged rows** (manual price required): _____
- [ ] **`MRP` count**: _____ (rows marked `"MRP — manual price required"`)
- [ ] **Blank-price count**: _____ (rows with no price at all)

**Flagged Rows — Action Required:**
- [ ] Review each flagged row and supply the correct INR price
- [ ] Verify no `MRP` or blank-price items remain in the imported set without a price
- [ ] Confirm the final import report shows: `imported + flagged === total rows`

**Flagged Rows Detail (from `docs/menu-import-report.csv`):**
| Row | Menu Item | Category | Flag Reason | Required Action |
|---|---|---|---|---|
| ... | ... | ... | ... | ... |
| ... | ... | ... | ... | ... |

---

## 2. Sample Printed Tab Bill

**Confirm the following are correct in the printed tab bill (`docs/sample-tab-bill.html` / `.md`):**

- [ ] **INR-only (`₹`) card billing** — no foreign currency symbols, no conversion fields
- [ ] **Internal GST breakdown:**
  - [ ] Food rate: **5%**
  - [ ] Bar rate: **18%**
  - [ ] Beach rentals rate: **18%**
- [ ] **One combined `GST` line** displayed on the printed bill (rate-wise totals stored separately in DB, but bill shows one line per `D-009`)
- [ ] **Partial payment** leaves tab status as `OPEN` with exact `balance_due_inr` shown
- [ ] **No retroactive Happy Hour repricing** — each line item kept at its locked `unit_price_inr`

---

## 3. Open Decisions to Sign Off (`docs/decision-log.md`)

**Confirm the following open decisions are resolved or documented:**

- [ ] **`D-003`**: Price formats (`MRP` / blank) — no default price loaded; flagged rows for manual review. Prices to be supplied by Sunset Shacks team.
- [ ] **`D-004`**: `"ANJUM"` → `"Anjuna"` mapping confirmed; station name variants collapsed (`KIT`/`Kitchen`, `TAN`/`Tandoor`, `PIZ`/`Pizza`).
- [ ] **`D-005`**: Morjim pizza items routed to `Kitchen` station (no dedicated pizza oven at Morjim).
- [ ] **`D-009`**: Printed bill displays **one combined `GST`** line (rate-wise breakdown stored in DB separately).
- [ ] **`D-010`**: Exact Happy Hour start/end cutoff times stored as **configurable settings** (not hardcoded), pending client confirmation of official window.

**If any decision remains "Assumed (Pending)," note it under "Open Items" for the review meeting.**

---

## 4. Deferred Change Requests

**`CR-001` — QR Code Sunbed Self-Ordering:**
- [ ] QR self-ordering is **deferred to a later phase** — not part of this release.
- [ ] Idea is preserved; Slice 1 `table_or_bed_ref` and `tab_items` structure are clean and will support a future QR plug-in without rework.
- [ ] No application code, routes, or UI built for this release.

**`CR-002` — Fixed-Price "Beach Party" Gate Entry Pass (2 Drinks Included):**
- [ ] Deferred to post-Slice 1 (approved 30 Dec 2026).
- [ ] **Interim NYE measure**: Manual wristband/token workflow at the gate (staff log, 2-drink counter, no automated redemption).
- [ ] **Working assumptions** (for post-Slice 1 delivery):
  - GST: **18% bar rate** (pending formal confirmation; Food `5%`, Bar `18%`, Beach Rentals `18%` unchanged)
  - Happy Hour: **Excluded** from the pass — HH drinks are not included.
  - Payment: **Cards only**, amounts in **INR (`₹`)** per `D-008`.
  - Effort: **~3–4 working days** (schema/API, walk-up gate sale flow, real-time 2-drink redemption tracking, testing).
- [ ] No Slice 1 deliverables were moved or reprioritized.

---

## Review Meeting Notes

**Date:** Friday, 1 January 2027  
**Time:** 6:00 pm  
**Participants:** Ansh Patel, Marissa Fernandes (Operations Manager)

**Items for Discussion / Decision:**
1. Final menu import prices for flagged `MRP` / blank-price rows
2. Confirmation of all open decisions (`D-003` through `D-010`)
3. Agreement on deferred CR-001 and CR-002 scope and timing
4. Any additional items...

**Sign-Off:** ________________________ (Marissa Fernandes)

---
*This checklist is derived from the Design Document v1.1, Decision Log, and Change Request documentation. All Slice 1 acceptance targets remain unchanged.*