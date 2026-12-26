# Decision Log — Sunset Shacks LLP

All decisions, client answers, and working assumptions are tracked here with their date, status, and source.

| ID | Date | Topic | Status | Decision / Working Assumption | Source / Contact | Impact & Notes |
|---|---|---|---|---|---|---|
| D-001 | 2026-12-23 | Single Point of Contact (SPOC) | Confirmed | Ansh Patel named as single point of contact for Sunset Shacks LLP. | Marissa Fernandes (Operations Manager) | All client clarifications and status notes route through Ansh. |
| D-002 | 2026-12-23 | Happy hour pricing | Confirmed | For **bar items** marked `"HH"` without a specific price, charge **70% of the normal price**, rounded to the nearest **₹10**. **Food items** are excluded from happy hour (ignore `"HH"` on food items). | Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm) | Apply during menu import & pricing calculation. |
| D-003 | 2026-12-23 | Price formats (`MRP` / blank) | Assumed (Pending) | Do **not** load a default price. Flag rows marked `"MRP"` or blank for Sunset Shacks manual review. | Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm) | Surface flagged rows in the menu import report. Track in Friday 6 pm status note. |
| D-004 | 2026-12-23 | Duplicate codes & station variants | Assumed (Pending) | Map `"ANJUM"` to **`Anjuna`**. Collapse station name variants (e.g., `KIT`/`Kitchen`, `TAN`/`Tandoor`, `PIZ`/`Pizza`) into one canonical station each. | Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm) | Revisit once client confirms final naming. Track in Friday 6 pm status note. |
| D-005 | 2026-12-23 | Pizza routing at Morjim | Assumed (Pending) | Route Morjim pizza items to the **`Kitchen`** station for now (no dedicated pizza oven at Morjim). | Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm) | Track in Friday 6 pm status note until finalized. |
| D-006 | 2026-12-23 | GST rates | Confirmed | **Food:** 5% · **Bar:** 18% · **Beach rentals:** 18%. | Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm) | Apply per item category during billing/tax calculation. |
| D-007 | 2026-12-23 | Part payment | Confirmed | Allowed. The tab stays **open** with the remaining balance due. | Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm) | Tab status must support partial settlement and running balance. |
| D-008 | 2026-12-23 | Foreign currency | Confirmed | **Not supported.** Cards only; bill displays the **INR (₹)** amount only. | Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm) | No multi-currency conversion or display on bills. |
| D-009 | 2026-12-23 | Bill layout (GST display) | Assumed (Pending) | Display a **single `GST` line** on the printed tab bill until Sunset Shacks decides whether to split by tax rate. | Marissa Fernandes (Email, 23 Dec 2026, 2:20 pm) | Track in Friday 6 pm status note until finalized. |

## Client Reconfirmation — 2026-12-25 (Marissa Fernandes, Operations Manager, Email dated 25 Dec 2026)
Marissa reconfirmed keeping the four working assumptions as they stand, pending joint review of the full row-by-row menu import report and the sample printed tab bill:
- **D-003:** Price formats (`MRP` / blank) — do not load a default price; flag for manual review.
- **D-004:** Duplicate codes & station variants — `ANJUM` → `Anjuna`; collapse station variants.
- **D-005:** Pizza routing at Morjim — route Morjim pizza items to `Kitchen`.
- **D-009:** Bill layout (GST display) — single combined `GST` line on the printed bill.
Status of all four remains **Assumed (Pending)** until the joint review.

## Open Items for Friday Status Update
- **D-003:** Confirm final handling/pricing for `"MRP"` and blank menu rows.
- **D-004:** Confirm canonical station names and `"ANJUM"` → `"Anjuna"` mapping.
- **D-005:** Confirm permanent routing for Morjim pizza items.
- **D-009:** Confirm whether the final printed bill should show a single `GST` line or rate-wise breakdown (5% / 18%).