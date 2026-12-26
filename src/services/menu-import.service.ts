/**
 * Menu Import Service — Slice 1
 * Handles normalization, Happy Hour candidate pricing, price validation,
 * station mapping/routing, flagging, and row-by-row report generation.
 *
 * Per D-002: Happy Hour candidate price computed for bar items marked HH
 * (70% of normal rounded to nearest ₹10, or explicit HH price).
 * Per D-003: "MRP" or blank prices → normal_price_inr = null, import_status = FLAGGED.
 * Per D-004: "ANJUM" → Anjuna; station variants collapsed.
 * Per D-005: Morjim pizza items routed to Kitchen via station_routing_rules.
 *
 * Backward-compatible: original processMenuRow, validatePrice, etc. are preserved.
 * New Slice 1 functions: processMenuRowWithStores, generateMenuImportReport, etc.
 */

import {
  LocationStore,
  addLocation,
  resolveLocationId,
  getLocationName,
  createLocationStore,
} from "../models/Location";
import {
  StationStore,
  addStation,
  resolveStationId,
  getStationName,
  createStationStore,
} from "../models/Station";
import {
  StationRoutingRuleStore,
  addRoutingRule,
  resolveTargetStationId,
  createStationRoutingRuleStore,
} from "../models/StationRoutingRule";
import {
  MenuItem,
  MenuItemStore,
  addMenuItem,
  createMenuItemStore,
} from "../models/MenuItem";

/**
 * ============================================================================
 * LEGACY EXPORTS (preserved for backward compatibility with existing tests)
 * ============================================================================

/**
 * Normalizes station codes to canonical names.
 * Maps known variants and leaves others unchanged.
 * Per D-004: station name variants collapsed into one canonical station each.
 */
export function normalizeStation(code: string): string {
  const upper = code.trim().toUpperCase();

  const stationMap: Record<string, string> = {
    // Kitchen variants
    KIT: "Kitchen",
    KITCHEN: "Kitchen",

    // Tandoor variants
    TAN: "Tandoor",
    TANDOOR: "Tandoor",

    // Pizza variants
    PIZ: "Pizza",
    PIZZA: "Pizza",

    // Anjuna/Anjuna mapping (station code ANJUM also appears as station in some data)
    ANJUM: "Anjuna",
    ANJUNA: "Anjuna",
  };

  return stationMap[upper] || code;
}

/**
 * Maps a raw location code to a human-readable name.
 * Currently supports Morjim mapping.
 * Per D-004: "ANJUM" → "Anjuna".
 */
export function normalizeLocation(code?: string): string | undefined {
  if (!code) return undefined;
  const upper = code.trim().toUpperCase();
  if (upper === "MORJIM") return "Morjim";
  if (upper === "ANJUM") return "Anjuna";
  return code;
}

/**
 * Happy hour candidate price calculation per decision D-002.
 * This computes the candidate HH price stored on the menu item.
 * Actual order-time pricing is decided by happy-hour.service.ts using ordered_at.
 *
 * - Bar items with "HH" (no explicit HH price): 70% of normal, rounded to nearest ₹10
 * - Food items: ignore "HH" completely
 * - If explicit HH price is provided, use that instead
 */
export function calculateHappyHourPrice(
  normalPrice: number,
  category: string,
  happyHourMarked: boolean,
  explicitHHPrice?: number
): number {
  // Food items: ignore "HH" completely per D-002 (even with explicit HH price)
  if (category.toLowerCase() === "food") {
    return normalPrice;
  }

  // If explicit HH price is provided, use it
  if (explicitHHPrice !== undefined) {
    return explicitHHPrice;
  }

  // If HH is not marked, return normal price
  if (!happyHourMarked) {
    return normalPrice;
  }

  // Bar items: 70% of normal price, rounded to nearest ₹10
  return Math.round((normalPrice * 0.7) / 10) * 10;
}

/**
 * Validates and flags price rows.
 * - "MRP" (case-insensitive) or blank/empty → flagged
 * - No default price assigned — marked for manual review
 * Per D-003: Do NOT load a default price.
 */
export function validatePrice(
  rawPrice: string | number | undefined
): {
  mrpFlagged: boolean;
  flagReason?: string | undefined;
  normalizedPrice: number;
  importStatus: 'IMPORTED' | 'FLAGGED';
} {
  let price: number;
  let mrpFlagged = false;
  let flagReason: string | undefined;

  const priceStr = typeof rawPrice === "number" ? String(rawPrice) : (rawPrice || "");

  // Check for blank/empty
  if (!priceStr || priceStr.trim() === "") {
    mrpFlagged = true;
    flagReason = "Price is blank";
    return { mrpFlagged, flagReason, normalizedPrice: 0, importStatus: 'FLAGGED' };
  }

  // Check for "MRP" (case-insensitive)
  if (priceStr.trim().toUpperCase() === "MRP") {
    mrpFlagged = true;
    flagReason = "MRP detected - no default price assigned";
    return { mrpFlagged, flagReason, normalizedPrice: 0, importStatus: 'FLAGGED' };
  }

  // It's a numeric price
  price = parseFloat(priceStr);
  if (isNaN(price)) {
    mrpFlagged = true;
    flagReason = `Invalid price format: "${priceStr}"`;
    return { mrpFlagged, flagReason, normalizedPrice: 0, importStatus: 'FLAGGED' };
  }

  return { mrpFlagged, flagReason: undefined, normalizedPrice: price, importStatus: 'IMPORTED' };
}

/**
 * Processes a single menu row into a normalized MenuItem (legacy signature).
 * Applies all decisions from 2026-12-23.
 * Preserved for backward compatibility with existing tests.
 *
 * Note: This legacy version does NOT integrate with location/station stores
 * or routing rules. Use processMenuRowWithStores for full Slice 1 functionality.
 */
export function processMenuRow(
  raw: {
    code: string;
    name: string;
    category: string;
    station: string;
    location?: string;
    price: string | number | undefined;
    hhMarked: boolean;
    explicitHHPrice?: number;
  }
): MenuItem {
  const priceValidation = validatePrice(raw.price);
  const normalPrice = priceValidation.normalizedPrice;
  const station = normalizeStation(raw.station);
  const location = normalizeLocation(raw.location);
  const happyHourPrice = calculateHappyHourPrice(
    normalPrice,
    raw.category,
    raw.hhMarked,
    raw.explicitHHPrice
  );

  // Determine category
  const category = (raw.category as "food" | "bar" | "rental") || "food";

  return {
    id: `item-legacy`,
    locationId: location || "unknown",
    stationId: station,
    name: raw.name.trim(),
    category,
    gstRate: category === 'food' ? 5 : 18,
    // Per D-003: MRP/blank rows must not receive a default price
    normalPriceInr: priceValidation.mrpFlagged ? null : normalPrice,
    happyHourPriceInr: priceValidation.mrpFlagged ? null : happyHourPrice,
    importStatus: priceValidation.mrpFlagged ? 'FLAGGED' : 'IMPORTED',
    flagReason: priceValidation.flagReason,
    // Raw input preserved for audit/report
    rawCode: raw.code.trim(),
    rawName: raw.name.trim(),
    rawStation: raw.station.trim(),
    rawLocation: raw.location,
    rawPrice: raw.price,
    hhMarked: !!raw.hhMarked,
    explicitHHPrice: raw.explicitHHPrice,
    rowNumber: 0,
  } as MenuItem;
}

/**
 * ============================================================================
 * SLICE 1 EXPORTS (new functionality)
 * ============================================================================

/**
 * Processes a single menu row into a normalized MenuItem (Slice 1).
 * Integrates with location/station stores and routing rules.
 * Applies all Slice 1 decisions from the Design Document v1.1.
 *
 * @param raw - Raw input row
 * @param locationStore - Location store for ANJUM→Anjuna mapping
 * @param stationStore - Station store for variant collapsing
 * @param routingRuleStore - Station routing rules for Morjim pizza→Kitchen
 * @param rowNumber - Original row number for report
 */
export function processMenuRowWithStores(
  raw: {
    code: string;
    name: string;
    category: string;
    station: string;
    location?: string;
    price: string | number | undefined;
    hhMarked: boolean;
    explicitHHPrice?: number;
  },
  locationStore: LocationStore,
  stationStore: StationStore,
  routingRuleStore: StationRoutingRuleStore,
  rowNumber: number
): MenuItem {
  const priceValidation = validatePrice(raw.price);
  const normalPrice = priceValidation.normalizedPrice;

  // Resolve location via store (ANJUM → Anjuna per D-004)
  const locationId = resolveLocationId(locationStore, raw.location) || "unknown";
  const locationName = getLocationName(locationStore, locationId);

  // Resolve station via store (collapse variants per D-004)
  let stationId = resolveStationId(stationStore, raw.station) || "unknown";
  let stationName = getStationName(stationStore, stationId);

  // Apply routing rules: Morjim pizza → Kitchen per D-005
  const isPizza =
    raw.station.trim().toUpperCase() === "PIZ" ||
    raw.station.trim().toUpperCase() === "PIZZA" ||
    stationName === "Pizza";
  const isMorjim = locationName === "Morjim";
  const isFood = raw.category.toLowerCase() === "food";

  if (isPizza && isMorjim && isFood) {
    const routedStationId = resolveTargetStationId(
      routingRuleStore,
      locationId,
      "pizza"
    );
    if (routedStationId) {
      stationId = routedStationId;
      stationName = getStationName(stationStore, stationId);
    }
  }

  // Compute candidate Happy Hour price (D-002)
  const happyHourPrice = calculateHappyHourPrice(
    normalPrice ?? 0,
    raw.category,
    raw.hhMarked,
    raw.explicitHHPrice
  );

  // Determine GST rate per D-006
  const category = (raw.category as 'food' | 'bar' | 'rental') || 'food';
  const gstRate = category === 'food' ? 5 : 18;

  return {
    id: `item-${rowNumber}`,
    locationId,
    stationId,
    name: raw.name.trim(),
    category,
    gstRate,
    // Per D-003: MRP/blank → null price, no default assigned
    normalPriceInr: priceValidation.mrpFlagged ? null : normalPrice,
    happyHourPriceInr: priceValidation.mrpFlagged ? null : happyHourPrice,
    importStatus: priceValidation.importStatus,
    flagReason: priceValidation.flagReason,
    // Raw input preserved for audit/report
    rawCode: raw.code.trim(),
    rawName: raw.name.trim(),
    rawStation: raw.station.trim(),
    rawLocation: raw.location,
    rawPrice: raw.price,
    hhMarked: !!raw.hhMarked,
    explicitHHPrice: raw.explicitHHPrice,
    rowNumber,
  };
}

/**
 * Creates default stores pre-seeded with Slice 1 reference data.
 * Locations: Anjuna (ANJ, alias ANJUM), Morjim (MOR).
 * Stations: Kitchen (KIT), Tandoor (TAN), Pizza (PIZ), Bar (BAR).
 * Routing rule: Morjim pizza → Kitchen (D-005).
 */
export function createDefaultSlice1Stores(): {
  locationStore: LocationStore;
  stationStore: StationStore;
  routingRuleStore: StationRoutingRuleStore;
} {
  const locationStore = createLocationStore();
  const stationStore = createStationStore();
  const routingRuleStore = createStationRoutingRuleStore();

  // Seed locations (D-004: ANJUM → Anjuna)
  addLocation(locationStore, {
    id: "loc-anjuna",
    code: "ANJ",
    name: "Anjuna",
    aliases: ["ANJUM", "ANJUNA"],
  });
  addLocation(locationStore, {
    id: "loc-morjim",
    code: "MOR",
    name: "Morjim",
    aliases: ["MORJIM"],
  });

  // Seed stations (D-004: variant collapsing)
  addStation(stationStore, {
    id: "stn-kitchen",
    code: "KIT",
    name: "Kitchen",
    aliases: ["KIT", "Kitchen"],
  });
  addStation(stationStore, {
    id: "stn-tandoor",
    code: "TAN",
    name: "Tandoor",
    aliases: ["TAN", "Tandoor"],
  });
  addStation(stationStore, {
    id: "stn-pizza",
    code: "PIZ",
    name: "Pizza",
    aliases: ["PIZ", "Pizza"],
  });
  addStation(stationStore, {
    id: "stn-bar",
    code: "BAR",
    name: "Bar",
    aliases: ["BAR"],
  });

  // Seed routing rule: Morjim pizza → Kitchen (D-005)
  addRoutingRule(routingRuleStore, {
    id: "rule-morjim-pizza-kitchen",
    locationId: "loc-morjim",
    sourceCategoryOrStation: "pizza",
    targetStationId: "stn-kitchen",
    isActive: true,
  });

  return { locationStore, stationStore, routingRuleStore };
}

/**
 * Generates a row-by-row validation report from processed menu items.
 * Every row is listed (valid and flagged). No rows omitted.
 * Returns both Markdown and CSV representations.
 */
export function generateMenuImportReport(
  items: MenuItem[],
  locationStore: LocationStore,
  stationStore: StationStore
): { markdown: string; csv: string } {
  let imported = 0;
  let flagged = 0;
  let mrpCount = 0;
  let blankCount = 0;
  let anjumNormCount = 0;
  let morjimPizzaKitchenCount = 0;

  const lines: string[] = [];
  lines.push("# Menu Import Report — Sunset Shacks LLP");
  lines.push("");
  lines.push("## Summary");
  lines.push("");

  // First pass: compute summary counts
  for (const item of items) {
    if (item.importStatus === 'IMPORTED') imported++; else flagged++;

    if (
      item.rawPrice === undefined ||
      item.rawPrice === null ||
      String(item.rawPrice).trim() === ""
    ) {
      blankCount++;
    } else if (String(item.rawPrice).trim().toUpperCase() === "MRP") {
      mrpCount++;
    }

    if (item.rawLocation?.trim().toUpperCase() === "ANJUM") anjumNormCount++;

    const locName = getLocationName(locationStore, item.locationId);
    const stName = getStationName(stationStore, item.stationId);
    if (locName === "Morjim" && stName === "Kitchen" && item.category === 'food') {
      const origUpper = item.rawStation.trim().toUpperCase();
      if (origUpper === "PIZ" || origUpper === "PIZZA") {
        morjimPizzaKitchenCount++;
      }
    }
  }

  lines.push(`- **Total rows processed:** ${items.length}`);
  lines.push(`- **Imported:** ${imported}`);
  lines.push(`- **Flagged:** ${flagged}`);
  lines.push(`- **"MRP" rows:** ${mrpCount}`);
  lines.push(`- **Blank-price rows:** ${blankCount}`);
  lines.push(`- **ANJUM → Anjuna normalizations:** ${anjumNormCount}`);
  lines.push(`- **Morjim pizza → Kitchen routings:** ${morjimPizzaKitchenCount}`);
  lines.push("");
  lines.push("---");
  lines.push("");
  lines.push("## Row-by-Row Validation Report");
  lines.push("");
  lines.push("All rows are listed (valid and flagged). No rows are omitted.");
  lines.push("");
  lines.push(
    "| Row # | Original Location → Normalized Location | Item Name & Category | Original Station → Routed Station | Normal Price (INR) | HH Marker & Calculated HH Price (INR) | Import Status | Flag / Review Notes |"
  );
  lines.push(
    "|---|---|---|---|---|---|---|---|"
  );

  const csvRows: string[] = [];
  const csvHeader =
    "Row #,Original Location,Normalized Location,Item Name,Category,Original Station,Routed Station,Normal Price (INR),HH Marker,Calculated HH Price (INR),Import Status,Flag / Review Notes";

  for (const item of items) {
    const locName = getLocationName(locationStore, item.locationId);
    const stName = getStationName(stationStore, item.stationId);
    const rawLoc = item.rawLocation || "—";
    const normLoc = locName;

    // HH display
    let hhMarker: string;
    let hhPrice: string;
    if (item.importStatus === 'FLAGGED') {
      hhMarker = "—";
      hhPrice = "— (flagged — no price)";
    } else if (item.category === 'food') {
      hhMarker = item.hhMarked ? "HH (ignored — food)" : "—";
      hhPrice = "N/A — food excluded";
    } else if (item.category === 'bar' && item.hhMarked) {
      hhMarker = "HH";
      hhPrice = `₹${(item.happyHourPriceInr ?? 0).toFixed(2)}`;
    } else {
      hhMarker = "—";
      hhPrice = "N/A";
    }

    const flag = item.importStatus === 'FLAGGED'
      ? (item.flagReason ?? "Price requires manual review")
      : "—";

    lines.push(
      `| ${item.rowNumber} | ${rawLoc} → ${normLoc} | ${item.name} (${item.category}) | ${item.rawStation} → ${stName} | ₹${(item.normalPriceInr ?? 0).toFixed(2)} | ${hhMarker} / ${hhPrice} | ${item.importStatus} | ${flag} |`
    );

    csvRows.push(
      [
        item.rowNumber,
        `"${rawLoc}"`,
        `"${normLoc}"`,
        `"${item.name}"`,
        item.category,
        `"${item.rawStation}"`,
        `"${stName}"`,
        (item.normalPriceInr ?? 0).toFixed(2),
        `"${hhMarker}"`,
        `"${hhPrice}"`,
        item.importStatus,
        `"${flag}"`,
      ].join(",")
    );
  }

  lines.push("");
  lines.push("---");
  lines.push("");
  lines.push("### Methodology & Notes");
  lines.push("- Source dataset run through the menu importer (`processMenuRowWithStores` in `src/services/menu-import.service.ts`).");
  lines.push("- `ANJUM` location is normalized to `Anjuna` (decision D-004).");
  lines.push("- Station variants are collapsed: `KIT`/`KITCHEN` → `Kitchen`, `TAN`/`TANDOOR` → `Tandoor`, `PIZ`/`PIZZA` → `Pizza` (decision D-004).");
  lines.push("- Morjim pizza items are routed to the `Kitchen` station per decision D-005 via `station_routing_rules`.");
  lines.push("- Happy Hour (per D-002): bar items marked `HH` without an explicit price are charged 70% of normal price, rounded to the nearest ₹10 via `Math.round((normalPrice * 0.7) / 10) * 10`. Food items ignore `HH` entirely (`N/A — food excluded`).");
  lines.push("- `MRP` and blank-price rows are flagged with **no default price loaded** (decision D-003). They require manual review by Sunset Shacks before import.");
  lines.push("");
  lines.push("Generated: 2026-12-26 | Prepared for: Marissa Fernandes, Operations Manager, Sunset Shacks LLP");

  const csv = [csvHeader, ...csvRows].join("\n") + "\n";
  return { markdown: lines.join("\n"), csv };
}

/**
 * Gets the bill layout preference.
 * Defaults to single GST line per D-009.
 */
export function getBillLayout(): string {
  return "singleGSTLine";
}

/**
 * Normalizes the SPOC name from client config.
 */
export function getSPOCName(): string {
  return "Ansh Patel";
}

/**
 * Legacy MenuItem interface (kept for backward compatibility with tests).
 * The new Slice 1 MenuItem interface is defined in src/models/MenuItem.ts.
 */
interface LegacyMenuItem {
  code: string;
  name: string;
  category: string;
  station: string;
  normalPrice: number;
  happyHourMarked: boolean;
  explicitHHPrice?: number;
  location?: string;
  mrpFlagged: boolean;
  flagReason?: string;
}
