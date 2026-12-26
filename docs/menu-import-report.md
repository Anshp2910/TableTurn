# Menu Import Report — Sunset Shacks LLP

## Summary

- **Total rows processed:** 20
- **Imported:** 18
- **Flagged:** 2
- **"MRP" rows:** 1
- **Blank-price rows:** 1
- **ANJUM → Anjuna normalizations:** 7
- **Morjim pizza → Kitchen routings:** 2

---

## Row-by-Row Validation Report

All rows are listed (valid and flagged). No rows are omitted.

| Row # | Original Location → Normalized Location | Item Name & Category | Original Station → Routed Station | Normal Price (INR) | HH Marker & Calculated HH Price (INR) | Import Status | Flag / Review Notes |
|---|---|---|---|---|---|---|---|
| 1 | MORJIM → Morjim | Butter Naan (food) | TAN → Tandoor | ₹120.00 | HH (ignored — food) / N/A — food excluded | IMPORTED | — |
| 2 | ANJUM → Anjuna | Chicken Tikka (food) | TAN → Tandoor | ₹350.00 | — / N/A — food excluded | IMPORTED | — |
| 3 | CAMPAL → CAMPAL | Paneer Butter Masala (food) | KIT → Kitchen | ₹280.00 | — / N/A — food excluded | IMPORTED | — |
| 4 | MORJIM → Morjim | Veg Pulao (food) | KITCHEN → Kitchen | ₹180.00 | HH (ignored — food) / N/A — food excluded | IMPORTED | — |
| 5 | MORJIM → Morjim | Grilled Fish (food) | KIT → Kitchen | ₹450.00 | — / N/A — food excluded | IMPORTED | — |
| 6 | ANJUM → Anjuna | Tandoori Chicken (food) | TAN → Tandoor | ₹420.00 | HH (ignored — food) / N/A — food excluded | IMPORTED | — |
| 7 | ANJUM → Anjuna | Gin Tonic (bar) | BAR → BAR | ₹200.00 | HH / ₹140.00 | IMPORTED | — |
| 8 | MORJIM → Morjim | Whiskey (bar) | BAR → BAR | ₹300.00 | HH / ₹210.00 | IMPORTED | — |
| 9 | CAMPAL → CAMPAL | Mojito (bar) | BAR → BAR | ₹150.00 | — / N/A | IMPORTED | — |
| 10 | ANJUM → Anjuna | Beer (bar) | BAR → BAR | ₹180.00 | HH / ₹130.00 | IMPORTED | — |
| 11 | MORJIM → Morjim | Old Monk Rum (bar) | BAR → BAR | ₹0.00 | — / — (flagged — no price) | FLAGGED | MRP detected - no default price assigned |
| 12 | CAMPAL → CAMPAL | Vodka (bar) | BAR → BAR | ₹0.00 | — / — (flagged — no price) | FLAGGED | Price is blank |
| 13 | MORJIM → Morjim | Kingfisher (bar) | BAR → BAR | ₹120.00 | HH / ₹80.00 | IMPORTED | — |
| 14 | ANJUM → Anjuna | White Rum (bar) | BAR → BAR | ₹220.00 | HH / ₹150.00 | IMPORTED | — |
| 15 | ANJUM → Anjuna | Beach Umbrella (rental) | KIT → Kitchen | ₹300.00 | — / N/A | IMPORTED | — |
| 16 | MORJIM → Morjim | Sunbed (rental) | KITCHEN → Kitchen | ₹500.00 | — / N/A | IMPORTED | — |
| 17 | CAMPAL → CAMPAL | Plastic Chair (rental) | KIT → Kitchen | ₹100.00 | — / N/A | IMPORTED | — |
| 18 | MORJIM → Morjim | Margherita Pizza (food) | PIZ → Kitchen | ₹250.00 | — / N/A — food excluded | IMPORTED | — |
| 19 | MORJIM → Morjim | Pepperoni Pizza (food) | PIZZA → Kitchen | ₹320.00 | — / N/A — food excluded | IMPORTED | — |
| 20 | ANJUM → Anjuna | Veg Pizza (food) | PIZ → Pizza | ₹280.00 | — / N/A — food excluded | IMPORTED | — |

---

### Methodology & Notes
- Source dataset run through the existing menu importer (`processMenuRow` in `src/services/menu-import.service.ts`). No application logic was modified.
- `ANJUM` location is normalized to `Anjuna` (decision D-004).
- Station variants are collapsed: `KIT`/`KITCHEN` → `Kitchen`, `TAN`/`TANDOOR` → `Tandoor`, `PIZ`/`PIZZA` → `Pizza` (decision D-004).
- Morjim pizza items are routed to the `Kitchen` station per decision D-005 (applied as a report-level routing step; `processMenuRow` itself leaves `Pizza` as `Pizza`).
- Happy Hour (per D-002): bar items marked `HH` without an explicit price are charged 70% of normal price, rounded to the nearest ₹10 via `Math.round((normalPrice * 0.7) / 10) * 10`. Food items ignore `HH` entirely (`N/A — food excluded`).
- `MRP` and blank-price rows are flagged with **no default price loaded** (decision D-003). They require manual review by Sunset Shacks before import.

Generated: 2026-12-25 | Prepared for: Marissa Fernandes, Operations Manager, Sunset Shacks LLP
