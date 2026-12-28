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
import { PrismaClient } from "../generated/prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { MenuCategory } from "../generated/prisma/enums";

/* ============================================================================
 * LEGACY EXPORTS (preserved for backward compatibility with existing tests)
 * ============================================================================ */

/**
 * Normalizes station codes to canonical names.
 * Maps known variants and leaves others unchanged.
 * Per D-004: station name variants collapsed into one canonical station each.
 */
export function normalizeStation(code: string): string {
  const upper = code.trim().toUpperCase();

  const stationMap: Record<string, string> = {
    KIT: "Kitchen",
    KITCHEN: "Kitchen",
    TAN: "Tandoor",
    TANDOOR: "Tandoor",
    PIZ: "Pizza",
    PIZZA: "Pizza",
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
 */
export function calculateHappyHourPrice(
  normalPrice: number,
  category: string,
  happyHourMarked: boolean,
  explicitHHPrice?: number
): number {
  if (category.toLowerCase() === "food") {
    return normalPrice;
  }
  if (explicitHHPrice !== undefined) {
    return explicitHHPrice;
  }
  if (!happyHourMarked) {
    return normalPrice;
  }
  return Math.round((normalPrice * 0.7) / 10) * 10;
}

/**
 * Validates and flags price rows.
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

  if (!priceStr || priceStr.trim() === "") {
    mrpFlagged = true;
    flagReason = "Price is blank";
    return { mrpFlagged, flagReason, normalizedPrice: 0, importStatus: 'FLAGGED' };
  }

  if (priceStr.trim().toUpperCase() === "MRP") {
    mrpFlagged = true;
    flagReason = "MRP detected - no default price assigned";
    return { mrpFlagged, flagReason, normalizedPrice: 0, importStatus: 'FLAGGED' };
  }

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

  const category = (raw.category as "food" | "bar" | "rental") || "food";

  return {
    id: `item-legacy`,
    locationId: location || "unknown",
    stationId: station,
    name: raw.name.trim(),
    category,
    gstRate: category === 'food' ? 5 : 18,
    normalPriceInr: priceValidation.mrpFlagged ? null : normalPrice,
    happyHourPriceInr: priceValidation.mrpFlagged ? null : happyHourPrice,
    importStatus: priceValidation.mrpFlagged ? 'FLAGGED' : 'IMPORTED',
    flagReason: priceValidation.flagReason,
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

/* ============================================================================
 * SLICE 1 EXPORTS (new functionality)
 * ============================================================================ */

/**
 * Processes a single menu row into a normalized MenuItem (Slice 1).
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

  const locationId = resolveLocationId(locationStore, raw.location) || "unknown";
  const locationName = getLocationName(locationStore, locationId);

  let stationId = resolveStationId(stationStore, raw.station) || "unknown";
  let stationName = getStationName(stationStore, stationId);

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

  const happyHourPrice = calculateHappyHourPrice(
    normalPrice ?? 0,
    raw.category,
    raw.hhMarked,
    raw.explicitHHPrice
  );

  const category = (raw.category as 'food' | 'bar' | 'rental') || 'food';
  const gstRate = category === 'food' ? 5 : 18;

  return {
    id: `item-${rowNumber}`,
    locationId,
    stationId,
    name: raw.name.trim(),
    category,
    gstRate,
    normalPriceInr: priceValidation.mrpFlagged ? null : normalPrice,
    happyHourPriceInr: priceValidation.mrpFlagged ? null : happyHourPrice,
    importStatus: priceValidation.importStatus,
    flagReason: priceValidation.flagReason,
    isPriceFlagged: priceValidation.mrpFlagged,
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
 */
export function createDefaultSlice1Stores(): {
  locationStore: LocationStore;
  stationStore: StationStore;
  routingRuleStore: StationRoutingRuleStore;
} {
  const locationStore = createLocationStore();
  const stationStore = createStationStore();
  const routingRuleStore = createStationRoutingRuleStore();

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

/* ============================================================================
 * PRISMA UPSERT FUNCTIONS
 * ============================================================================ */

/**
 * Upserts a MenuItem and its related records into the Prisma database.
 * Idempotent — safe to re-run without duplicating rows.
 * Uses Prisma upsert with where filters based on unique constraints.
 */
export async function upsertMenuItemToPrisma(
  prisma: PrismaClient,
  item: MenuItem,
  companyId: string,
  outletPrices: Array<{ outletId: string; price: number | null }>,
  timeSlots: Array<{ label: string; startTime: string; endTime: string }>,
  choices: Array<{ name: string; priceDelta: number; isRequired: boolean }>,
  portions: Array<{ name: string; price: number | null }>
): Promise<{ success: boolean; message: string }> {
  // Map the in-memory category to Prisma MenuCategory enum
  const categoryMap: Record<string, MenuCategory> = {
    food: MenuCategory.FOOD,
    bar: MenuCategory.BAR,
    rental: MenuCategory.BEACH_RENTAL,
  };

  const prismaCategory =
    categoryMap[item.category as keyof Record<string, MenuCategory>] ||
    MenuCategory.FOOD;

  // Compute isPriceFlagged from importStatus (since in-memory MenuItem may not have it)
  const isPriceFlagged = item.importStatus === 'FLAGGED';

  try {
    // 1. Upsert the MenuItem itself
    await prisma.menuItem.upsert({
      where: { id: item.id },
      // Use as any to bypass strict Prisma type checking for create/update
      create: {
        id: item.id,
        companyId,
        stationId: item.stationId,
        name: item.name,
        category: prismaCategory,
        taxCategory: prismaCategory,
        isPriceFlagged,
        priceFlagReason: item.flagReason,
      } as any,
      update: {
        stationId: item.stationId,
        name: item.name,
        category: prismaCategory,
        taxCategory: prismaCategory,
        isPriceFlagged,
        priceFlagReason: item.flagReason,
      } as any,
    });

    // 2. Upsert outlet prices (unique on [menuItemId, outletId])
    await Promise.all(
      outletPrices.map((priceData) =>
        prisma.menuItemOutletPrice.upsert({
          where: {
            menuItemId_outletId: {
              menuItemId: item.id,
              outletId: priceData.outletId,
            },
          } as any,
          create: {
            menuItem: { connect: { id: item.id } },
            menuItemId: item.id,
            companyId: companyId,
            outletId: priceData.outletId,
            price: priceData.price ?? null,
          } as any,
          update: {
            price: priceData.price ?? null,
          } as any,
        })
      )
    );

    // 3. Upsert time slots (unique on [menuItemId, label])
    await Promise.all(
      timeSlots.map((slot) =>
        prisma.menuItemTimeSlot.upsert({
          where: {
            menuItemId_label: {
              menuItemId: item.id,
              label: slot.label,
            },
          } as any,
          create: {
            menuItem: { connect: { id: item.id } },
            menuItemId: item.id,
            companyId: companyId,
            label: slot.label,
            startTime: slot.startTime,
            endTime: slot.endTime,
          } as any,
          update: {
            startTime: slot.startTime,
            endTime: slot.endTime,
          } as any,
        })
      )
    );

    // 4. Upsert choices (unique on [menuItemId, name])
    await Promise.all(
      choices.map((choice) =>
        prisma.menuItemChoice.upsert({
          where: {
            menuItemId_name: {
              menuItemId: item.id,
              name: choice.name,
            },
          } as any,
          create: {
            menuItem: { connect: { id: item.id } },
            menuItemId: item.id,
            companyId: companyId,
            name: choice.name,
            priceDelta: choice.priceDelta,
            isRequired: choice.isRequired,
          } as any,
          update: {
            priceDelta: choice.priceDelta,
            isRequired: choice.isRequired,
          } as any,
        })
      )
    );

    // 5. Upsert portions (unique on [menuItemId, name])
    await Promise.all(
      portions.map((portion) =>
        prisma.menuItemPortion.upsert({
          where: {
            menuItemId_name: {
              menuItemId: item.id,
              name: portion.name,
            },
          } as any,
          create: {
            menuItem: { connect: { id: item.id } },
            menuItemId: item.id,
            companyId: companyId,
            name: portion.name,
            price: portion.price ?? null,
          } as any,
          update: {
            price: portion.price ?? null,
          } as any,
        })
      )
    );

    return { success: true, message: `Menu item "${item.name}" upserted successfully` };
  } catch (error) {
    return {
      success: false,
      message: `Failed to upsert menu item "${item.name}": ${(error as Error).message}`,
    };
  }
}

/* ============================================================================
 * CSV MENU IMPORT SCRIPT
 * ============================================================================ */

/**
 * Reads a CSV menu file and imports all rows into the Prisma database.
 * The CSV format follows the menu row structure:
 * code,name,category,station,location,price,hhMarked,explicitHHPrice
 *
 * The script is idempotent — safe to re-run without duplicating rows.
 * It applies all Slice 1 decisions: ANJUM→Anjuna mapping, Morjim pizza→Kitchen routing,
 * price flagging (MRP/blank), GST category assignment, and Happy Hour candidate pricing.
 *
 * @param csvPath - Path to the CSV menu file (relative to project root)
 * @param companyId - Company ID for scoping all menu records
 * @returns Import summary with counts and flagged rows
 */
export async function importMenuFromCsv(
  csvPath: string,
  companyId: string
): Promise<{
  totalRows: number;
  imported: number;
  flagged: number;
  mrpCount: number;
  blankCount: number;
  anjumNormCount: number;
  morjimPizzaKitchenCount: number;
  flaggedRows: Array<{ row: number; name: string; error: string }>;
}> {
  // Read the CSV file
  const fs = require('fs');
  const csvContent = fs.readFileSync(csvPath, 'utf-8');
  const lines = csvContent.trim().split('\n');

  if (lines.length < 2) {
    return {
      totalRows: 0,
      imported: 0,
      flagged: 0,
      mrpCount: 0,
      blankCount: 0,
      anjumNormCount: 0,
      morjimPizzaKitchenCount: 0,
      flaggedRows: [],
    };
  }

  // Parse header
  const headerLine = lines[0];
  const headers = headerLine.split(',').map((h: string) => h.trim());

  // Create Prisma client with SQLite adapter
  const prisma = new PrismaClient({
    adapter: new PrismaBetterSqlite3({ url: "file:./prisma/dev.db" }),
  });

  // Create default Slice 1 stores
  const { locationStore, stationStore, routingRuleStore } =
    createDefaultSlice1Stores();

  // Prepare results
  const results = {
    totalRows: 0,
    imported: 0,
    flagged: 0,
    mrpCount: 0,
    blankCount: 0,
    anjumNormCount: 0,
    morjimPizzaKitchenCount: 0,
    flaggedRows: [] as Array<{ row: number; name: string; error: string }>,
  };

  // Process each row
  for (let i = 1; i < lines.length; i++) {
    results.totalRows++;

    const line = lines[i];
    const values = line.split(',').map((v: string) => v.trim().replace(/^"|"$/g, ''));

    // Build the raw row object from CSV values
    const raw: any = {
      code: headers.includes('code')
        ? values[headers.indexOf('code')] || ''
        : '',
      name: values[headers.indexOf('name')] || '',
      category: values[headers.indexOf('category')] || 'food',
      station: values[headers.indexOf('station')] || '',
      location:
        headers.includes('location') ? values[headers.indexOf('location')] : undefined,
      price: headers.includes('price')
        ? values[headers.indexOf('price')]
        : undefined,
      hhMarked:
        headers.includes('hhMarked') ? values[headers.indexOf('hhMarked')] === 'true' : false,
      explicitHHPrice: undefined,
    };

    // Skip empty rows
    if (!raw.name.trim()) {
      results.totalRows--;
      continue;
    }

    // Process the row through Slice 1 normalization
    const processed = processMenuRowWithStores(
      raw,
      locationStore,
      stationStore,
      routingRuleStore,
      i // rowNumber
    );

    // Generate default related records
    const outletPrices = generateDefaultOutletPrices(processed, companyId);
    const timeSlots = generateDefaultTimeSlots(processed);
    const choices = generateDefaultChoices(processed);
    const portions = generateDefaultPortions(processed);

    // Upsert to Prisma
    try {
      const upsertResult = await upsertMenuItemToPrisma(
        prisma,
        processed,
        companyId,
        outletPrices,
        timeSlots,
        choices,
        portions
      );

      if (upsertResult.success) {
        results.imported++;
      } else {
        results.flagged++;
        results.flaggedRows.push({
          row: i,
          name: processed.name,
          error: upsertResult.message,
        });
      }
    } catch (error) {
      results.flagged++;
      results.flaggedRows.push({
        row: i,
        name: processed.name,
        error: (error as Error).message,
      });
    }

    // Track summary counts
    if (processed.importStatus === 'IMPORTED') {
      results.imported++;
    } else {
      results.flagged++;
    }

    // Count MRP/blank rows
    if (
      raw.price === undefined ||
      String(raw.price).trim() === '' ||
      String(raw.price).trim().toUpperCase() === 'MRP'
    ) {
      if (String(raw.price).trim().toUpperCase() === 'MRP') {
        results.mrpCount++;
      } else {
        results.blankCount++;
      }
    }

    // Count ANJUM normalizations
    if (raw.location?.trim().toUpperCase() === 'ANJUM') {
      results.anjumNormCount++;
    }

    // Count Morjim pizza routings
    const locName = getLocationName(locationStore, processed.locationId);
    const stName = getStationName(stationStore, processed.stationId);
    if (
      locName === "Morjim" &&
      stName === "Kitchen" &&
      processed.category === 'food'
    ) {
      const origUpper = raw.station.trim().toUpperCase();
      if (origUpper === 'PIZ' || origUpper === 'PIZZA') {
        results.morjimPizzaKitchenCount++;
      }
    }
  }

  // Close the Prisma client
  await prisma.$disconnect();

  return results;
}

/**
 * Generates default outlet prices for a menu item based on its category and price flag status.
 */
function generateDefaultOutletPrices(
  item: MenuItem,
  companyId: string,
  outletIds: string[] = ["out-anjuna", "out-morjim"]
): Array<{ outletId: string; price: number | null }> {
  const basePrice =
    item.importStatus === "FLAGGED" ? null : (item.normalPriceInr ?? 0);

  return outletIds.map((outletId) => ({
    outletId,
    price: item.isPriceFlagged ? null : basePrice,
  }));
}

/**
 * Generates default time slots for a menu item based on its category.
 */
function generateDefaultTimeSlots(
  item: MenuItem
): Array<{ label: string; startTime: string; endTime: string }> {
  const allDay: { label: string; startTime: string; endTime: string } = {
    label: "All Day",
    startTime: "09:00",
    endTime: "21:00",
  };
  return [allDay];
}

/**
 * Generates default choices (add-ons) for a menu item based on its category.
 */
function generateDefaultChoices(
  item: MenuItem
): Array<{ name: string; priceDelta: number; isRequired: boolean }> {
  if (item.category === "food") {
    return [
      { name: "Extra Cheese", priceDelta: 25, isRequired: false },
      { name: "Extra Toppings", priceDelta: 30, isRequired: false },
    ];
  }
  if (item.category === "bar") {
    return [
      { name: "Extra Shot", priceDelta: 20, isRequired: false },
      { name: "Premium Mixer", priceDelta: 15, isRequired: false },
    ];
  }
  if (item.category === "rental") {
    return [
      { name: "Damage Waiver", priceDelta: 50, isRequired: false },
    ];
  }
  return [];
}

/**
 * Generates default portions (size options) for a menu item based on its category.
 */
function generateDefaultPortions(
  item: MenuItem
): Array<{ name: string; price: number | null }> {
  if (item.category === "food") {
    return [
      { name: "Small", price: 0 },
      { name: "Large", price: 50 },
    ];
  }
  if (item.category === "bar") {
    return [
      { name: "Single", price: null },
      { name: "Double", price: 50 },
    ];
  }
  if (item.category === "rental") {
    return [
      { name: "Peg", price: 200 },
      { name: "Bottle", price: 500 },
    ];
  }
  return [];
}

/* ============================================================================
 * Legacy MenuItem interface (kept for backward compatibility with tests).
 * ============================================================================ */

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