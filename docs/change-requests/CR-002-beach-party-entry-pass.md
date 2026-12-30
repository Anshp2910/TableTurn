# Change Request — CR-002: Fixed-Price "Beach Party" Gate Entry Pass (2 Drinks Included)

**Logged:** 2026-12-30  
**Source:** Marissa Fernandes (Operations Manager, Sunset Shacks LLP) — email dated 30 Dec 2026  
**Status:** Deferred to Post-Slice 1 (Approved 30 Dec 2026)  
**Design Document Reference:** v1.1 (Slice 1 frozen; build freeze active)

---

## 1. What Changes (Post-Slice 1 Scope)

### Catalog / Schema (Deferred to Post-Slice 1)

| Area | Impact | Status |
|---|---|---|
| **New product type** | `entry_passes` table with fields: `id` (PK), `code` (unique gate-scannable code), `fixed_price_inr` (Decimal), `drinks_included` (Integer, default `2`), `drinks_redeemed` (Integer, default `0`), `status` (Enum: `ACTIVE`, `REDEEMED`, `REFUNDED`, `EXPIRED`), `valid_from`, `valid_to`, `created_at`, `updated_at`. | **Deferred** — no DB schema change in Slice 1. |
| **Menu-item linking** | Existing `menu_items` remain unchanged. No new menu items or flags added in Slice 1. | **Deferred** — Slice 1 unaffected. |
| **Gate sale UI** | New "walk-up" card-only INR sale flow at the gate, **completely separate** from the captain-managed `OPEN` table/sunbed tabs that Slice 1 builds. No overlap in UI or API. | **Deferred** — interim manual workflow for NYE only (see below). |

### Interim Measure — New Year's Eve (Manual Wristband/Token Workflow)

Until the post-Slice 1 automated system is delivered, the following manual workflow will be used for New Year's Eve:

- **Staff** at the gate issues a physical wristband or token to each guest paying the fixed entry fee.
- **Wristband/token** is marked "2 drinks included" and linked to a simple log (paper or basic spreadsheet) tracking each guest's wristband ID and drink redemption count.
- **Bar staff** validates the wristband/token before serving an included drink, crosses off one count per drink served.
- **Third drink**: Staff informs guest "2 drinks included — additional drinks are extra," and charges normally via the Slice 1 bar tab flow.
- **No automated `drinks_redeemed` counter** — relies on staff diligence for NYE only.
- **Post-Slice 1**: This manual workflow is replaced by the automated `entry_passes` table, `drinks_redeemed` counter, and real-time validation described in the original CR-002 scope.

### Bar Redemption (Post-Slice 1 — When Automated System Delivered)

- **Bar staff** scans `pass_code` or looks up by `pass_id` in the automated system.
- **System** validates: `status = ACTIVE` AND `drinks_redeemed < drinks_included` (2).
- **One drink** redeemed: `drinks_redeemed` incremented to 1, the drink is rung up on the tab **without additional charge** (the cost is covered by the gate entry fee).
- **Second drink** redeemed: `drinks_redeemed` incremented to 2, no further charge.
- **Third+ attempt**: System blocks redemption; staff informs guest "2 drinks included — additional drinks are extra."
- **Redemption tracking**: Each redemption creates a `drink_redemptions` record linking `pass_id` → `menu_item_id` → `tab_id`, with `redeemed_at` timestamp.
- **Happy Hour exclusion**: Included drinks are **not** subject to `ordered_at` HH rules (`D-002`). They are a fixed entitlement; HH pricing does not apply.

### Billing & GST (Working Assumption)

- **GST Assumption (18% bar rate)**: The `fixed_price_inr` for the beach party pass is assumed to be taxed at the **bar rate of 18%**, pending formal confirmation. This means:
  - The pass price displays as all-inclusive or with a 18% GST breakdown, consistent with Slice 1's confirmed bar GST rate.
  - Food items and beach rentals remain at their respective rates (Food `5%`, Beach Rentals `18%`) — unchanged from Slice 1.
- **Happy Hour Exclusion**: Happy Hour drinks are **not** included in the pass. The pass provides exactly 2 non-HH drinks.
- **Payment & Currency**: **Cards only**, with amounts displayed in **INR (`₹`)** per `D-008`. No foreign currency conversion.
- **Decision point**: This 18% bar rate assumption is the working default for post-Slice 1 development. Formal confirmation from Sunset Shacks is still welcome but will not block Slice 1 delivery.

---

## 2. Estimated Effort (Post-Slice 1, Deferred)

| Area | Rough Effort | Notes |
|---|---|---|
| **Schema / Prisma** | ~0.5 day | New `entry_passes` table only if/when work begins post-Slice 1. |
| **Gate sale API + UI** | ~1.0 day | Card terminal integration, unique code generation, "walk-up" frontend — deferred until post-Slice 1. |
| **Redemption logic** | ~1.0 day | Staff-facing redemption endpoint, `drinks_redeemed` counter validation, Happy Hour exclusion logic — deferred. |
| **GST classification** | ~0.5 day (research/confirm only) | Working assumption: 18% bar rate. No code change needed in Slice 1. |
| **Testing (unit + E2E)** | ~1.0 day | Pass creation, redemption flow (1st/2nd drink / block), edge cases — deferred. |
| **Documentation + handoff** | ~0.5 day | Decision log update, design notes, client confirmation — already complete. |
| **Total preliminary estimate** | **~5.0 days** | **All estimates deferred to post-Slice 1.** |
| **Interim NYE effort** | **~0.25 day** | Manual wristband/token workflow setup (already noted above; minimal time for NYE). |

**Key point**: The 3–4 working day effort estimate from Marissa's email refers to the **post-Slice 1** delivery once the build freeze is lifted and the team can focus on CR-002 as a dedicated release. Slice 1 is zero impact.

---

## 3. Key Risks (Post-Slice 1, Deferred)

| # | Risk | Detail | Mitigation / Note |
|---|---|---|---|
| 1 | **GST classification** | If formal confirmation later assigns a different rate (e.g., "mixed" or all-inclusive), the 18% assumption would need updating. | Working assumption is 18% bar rate; document the assumption and update later if needed. Low risk since Slice 1 is unaffcted. |
| 2 | **Double redemption / fraud** | Guests could attempt to claim more than 2 drinks. | In automated system: `drinks_redeemed` counter hard blocks at 2. For NYE manual workflow: staff diligence. |
| 3 | **Happy Hour interaction** | Unclear whether included drinks restrict premium/bar items or bypass `ordered_at` HH rules. | Documented decision: **Happy Hour drinks are NOT included in the pass.** This is fixed and does not change. |
| 4 | **Timeline slip** | Post-Slice 1 work could delay the Q1 2027 release if not properly scoped. | **Recommendation**: CR-002 is explicitly deferred; Slice 1 delivery on track. Post-Slice 1 target is Q1 2027 or as capacity allows. |

---

## 4. What Moves Out (Trade-Off if Pulled Into Slice 1)

| Deferred Item | Impact if Removed |
|---|---|
| **Menu-import polishing** (100% price flagging, import report audit) | The 2 flagged rows from `D-003` would remain unfixed longer; import report would lack full audit completeness. |
| **Happy Hour cutoff configurability** (`D-010`) | Configurable start/end times would remain as hardcoded defaults pending client confirmation. |
| **Printed bill GST line finalisation** (`D-009`) | Single combined `GST` line would be postponed. |
| **Testing buffer** (full E2E test suite for Slice 1 acceptance criteria) | Unit/integration tests for Slice 1 would be trimmed. |
| **Documentation sign-off** (Design Document v1.1 circulation to Marissa by 28 Dec) | Already complete; no impact from CR-002 deferral. |

### Recommendation

**Keep Slice 1 unchanged and deliver `CR-002` as a dedicated post-Slice 1 release.** 

- Slice 1 is formally approved and build-frozen. The interim manual wristband/token workflow for New Year's Eve provides the gate entry pass functionality immediately without any code or schema changes.
- The agreed working assumptions (18% bar GST, Happy Hour exclusion, card-only INR) are recorded and can be implemented in the post-Slice 1 release with ~3–4 working days of effort.
- This approach protects Slice 1's acceptance targets, preserves the build freeze, and still provides Sunset Shacks with a Christmas/New Year gate entry mechanism and a clear path to the automated system in Q1 2027.

---

## Related Deliverables

- **Decision Log update:** `DECISION_LOG.md` — CR-002 entry updated (2026-12-30, Deferred to Post-Slice 1)
- **Change Request document:** `docs/change-requests/CR-002-beach-party-entry-pass.md` — this file, updated with approved decision
- **Design Document:** `docs/design-document.md` — Slice 1 scope; build freeze remains active
- **Menu Import Report:** `docs/menu-import-report.md` / `docs/menu-import-report.csv` — 2 flagged rows (`D-003`) remain pending client review (unchanged by CR-002 decision)

---

## 2. Estimated Effort (Preliminary)

| Area | Rough Effort | Notes |
|---|---|---|
| **Schema / Prisma** | ~0.5 day | New `entry_passes` table (and optional `menu_items.is_eligible_for_pass`). |
| **Gate sale API + UI** | ~1.0 day | Card terminal integration, unique code generation, basic "walk-up" frontend. |
| **Redemption logic** | ~1.0 day | Staff-facing redemption endpoint, `drinks_redeemed` counter validation, no HH rule interaction (or explicit HH mapping). |
| **GST classification** | ~0.5 day (research/confirm only) | Requires Sunset Shacks confirmation — no code until rate is decided. |
| **Testing (unit + E2E)** | ~1.5 day | Pass creation, redemption flow (1st/2nd drink / 3rd-block), edge cases (double redemption, expired pass, refund). |
| **Documentation + handoff** | ~0.5 day | Decision log update, design notes, client confirmation. |
| **Total preliminary estimate** | **~5.0 days** | **All estimates preliminary; GST confirmation is the critical path item.** |

**Critical path**: GST rate/classification must be confirmed by Sunset Shacks before any schema or code work begins. If the decision is "all-inclusive price (Option A)," effort drops by ~0.5 day (no per-drink GST calculation). If "per-drink GST (Option B)," the full estimate applies.

---

## 3. Key Risks

| # | Risk | Detail | Mitigation / Note |
|---|---|---|---|
| 1 | **GST ambiguity** | Incorrect tax classification if bundled entry + drink rate is not formally confirmed before coding. Could lead to retroactive billing corrections or audit issues. | **Must** obtain Sunset Shacks sign-off on GST treatment (Option A / B / C) by 1 Jan 2027. Flag as go/no-go gate. |
| 2 | **Double redemption / fraud** | Guests could potentially claim more than 2 drinks across different bar stations without real-time counter syncing. | Redemption logic must check `drinks_redeemed` in real time (central DB). Wristband/QR code must be tied to a single `pass_id`; no sharing across guests. |
| 3 | **Happy Hour interaction** | Unclear whether included drinks restrict premium/bar items or bypass `ordered_at` HH rules. If a guest redeems an "included drink" at 5:50 PM (before HH cutoff), does HH pricing apply on top? | Decision needed: (a) included drinks are **HH-exempt** (fixed entitlement), or (b) they follow standard `ordered_at` HH rules. Document and code accordingly. |
| 4 | **Timeline slip** | Tight turnaround before New Year (`1 Jan 2027`) risks delaying or destabilizing Slice 1 if started too early. | **Recommendation**: Keep Slice 1 unchanged and deliver CR-002 as a dedicated post-Slice 1 release. If New Year's Eve is urgent, consider a **temporary manual workflow** (staff hand-writes pass codes in a log, no automated tracking) for NYE only. |

---

## 4. What Moves Out (Trade-Off if Pulled Into Slice 1)

If Sunset Shacks chooses to prioritize `CR-002` immediately and pull it into the Slice 1 release, the following Slice 1 deliverables would need to be deferred or removed from the current scope:

| Deferred Item | Impact if Removed |
|---|---|
| **Menu-import polishing** (100% price flagging, import report audit) | The 2 flagged rows from `D-003` would remain unfixed longer; import report would lack full audit completeness. |
| **Happy Hour cutoff configurability** (`D-010`) | Configurable start/end times would remain as hardcoded defaults pending client confirmation. |
| **Printed bill GST line finalisation** (`D-009`) | Single combined `GST` line would be postponed; rate-wise breakdown might be implemented early if CR-002 GST work takes priority. |
| **Testing buffer** (full E2E test suite for Slice 1 acceptance criteria) | Unit/integration tests for Slice 1 would be trimmed; the "measurable acceptance targets" in Design Document §6 would have reduced coverage until CR-002 is complete. |
| **Documentation sign-off** (Design Document v1.1 circulation to Marissa by 28 Dec) | Circulation could be delayed by 1–2 days while CR-002 impact assessment is drafted. |

### Recommendation

**Keep Slice 1 unchanged and deliver `CR-002` as a dedicated post-Slice 1 release.** 

- Slice 1 is formally approved and build-frozen; introducing a new seasonal gate entry pass with unconfirmed GST treatment risks scope creep and potential delays to the already-vetted Slice 1 acceptance criteria.
- If New Year's Eve is time-sensitive, a **manual gate workflow** (staff hand-writes pass codes in a pre-approved log, no automated redemption tracking) can be deployed for NYE only, with the automated system delivered in Q1 2027.
- This approach protects Slice 1's acceptance targets, preserves the build freeze, and still provides Sunset Shacks with a Christmas/New Year gate entry mechanism without destabilising the release.

---

## Related Deliverables

- **Decision Log update:** `DECISION_LOG.md` — CR-002 entry added (2026-12-30)
- **Change Request document:** `docs/change-requests/CR-002-beach-party-entry-pass.md` — this file
- **Design Document:** `docs/design-document.md` — Slice 1 scope; build freeze remains active
- **Menu Import Report:** `docs/menu-import-report.md` / `docs/menu-import-report.csv` — 2 flagged rows (`D-003`) remain pending client review (unchanged by CR-002)