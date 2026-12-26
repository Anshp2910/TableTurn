# Sample Printed Tab Bill — Sunset Shacks LLP

**Prepared for:** Marissa Fernandes, Operations Manager, Sunset Shacks LLP  
**Prepared by:** Ansh Patel (Single Point of Contact)  
**Date:** 25 Dec 2026  
**Purpose:** Client review — demonstrates a single mixed guest order with food, bar (Happy Hour), and beach rental, GST, INR-only formatting, cards only, and a partial payment leaving the tab OPEN.

---

## Printed Tab Bill (guest-facing)

```
========================================
          SUNSET SHACKS LLP
     Beach Shack • Morjim, Goa
     TableTurn — Tab Bill
========================================

Tab #: TAB-0001          Date: 25 Dec 2026
Guest: Walk-in guest     Server: Ansh Patel
Payment: Cards only      Currency: INR (₹)

----------------------------------------
 ITEM                         CAT   QTY   PRICE   TOTAL
----------------------------------------
 Butter Naan                  food    2   ₹120.00  ₹240.00
 Gin Tonic (Happy Hour)       bar     1   ₹140.00  ₹140.00
    ^ HH = 70% of ₹200 rounded to nearest ₹10
 Beach Umbrella             rental    1   ₹300.00  ₹300.00
----------------------------------------
 Subtotal (ex-GST)                             ₹680.00
 GST (combined line, 5%/18%)                   ₹ 91.00
----------------------------------------
 GRAND TOTAL (₹)                               ₹771.00
----------------------------------------
 Amount Paid (Card)                           ₹400.00
 Balance Due (₹)                              ₹371.00
----------------------------------------
 TAB STATUS: OPEN (partial payment — balance due)

 Thank you! Please quote Tab # TAB-0001 for settlement.
========================================
```

---

## Bill details

| Item | Category | Qty | Price (₹) | GST rate | GST (₹) | Line total (₹) |
|---|---|---:|---:|---:|---:|---:|
| Butter Naan | food | 2 | 120.00 | 5% | 12.00 | 252.00 |
| Gin Tonic (Happy Hour) | bar | 1 | 140.00 | 18% | 25.00 | 165.00 |
| Beach Umbrella | rental | 1 | 300.00 | 18% | 54.00 | 354.00 |
| **Totals** | | | **680.00** | | **91.00** | **771.00** |

### Payments
| Field | Amount (₹) |
|---|---:|
| Grand Total (₹) | 771.00 |
| Amount Paid (₹) — Card | 400.00 |
| Balance Due (₹) | 371.00 |
| Tab Status | OPEN |

---

## Internal / debug (not printed on guest bill)

Per decision D-009, the printed bill shows a **single combined GST line** (₹91.00). Internally, the 5% and 18% GST totals are stored separately:

| GST rate | Category | GST total (₹) |
|---:|---|---:|
| 5% | Food | 12.00 |
| 18% | Bar | 25.00 |
| 18% | Beach rental | 54.00 |
| **Combined** | | **91.00** |

### Notes (decisions applied)
- **D-002 Happy Hour:** Gin Tonic is a `bar` item marked `HH` with no explicit HH price → 70% of ₹200 = ₹140, rounded to nearest ₹10. Food items ignore `HH`.
- **D-006 GST:** Food 5% · Bar 18% · Beach rental 18%.
- **D-007 Part payment:** ₹400 card payment applied; tab stays **OPEN** with ₹371 balance due.
- **D-008 Foreign currency:** Not supported — INR (₹) only, cards only.
- **D-009 Bill layout:** Single combined `GST` line on the printed bill; rate-wise split stored internally (shown above for reference).

---

*Generated 25 Dec 2026 for client review. Pending joint review of the full menu import report and this sample printed tab bill.*
