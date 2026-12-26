/**
 * Slice 1 Tests — Sunset Shacks LLP POS & Menu Import
 * Tests: order-time Happy Hour pricing, GST split, tab items,
 * partial payments, menu import with stores, station routing,
 * location normalization, report generation.
 */

import { describe, it, expect, beforeEach } from "vitest";
import {
  processMenuRowWithStores,
  createDefaultSlice1Stores,
  generateMenuImportReport,
  normalizeStation,
  normalizeLocation,
  calculateHappyHourPrice,
  validatePrice,
} from "../services/menu-import.service";
import {
  calculateOrderTimePricing,
} from "../services/happy-hour.service";
import {
  createSlice1Context,
  createTab,
  addTabItems,
  processPayment,
  getTabDetails,
  formatBillSummary,
} from "../services/tab.service";
import {
  calculateSlice1ItemTaxAndTotal,
  calculateSlice1TabSummary,
  formatSlice1BillGSTLine,
  formatINR,
  GST_RATES,
} from "../services/tax-calculation.service";
import { MenuItem } from "../models/MenuItem";
import { HappyHourConfigStore, createHappyHourConfigStore, setHappyHourConfig } from "../models/HappyHourConfig";
import { StationStore } from "../models/Station";

// ============================================================================
// Helper: create a seeded menu item for testing
// ============================================================================
function makeMenuItem(overrides: Partial<MenuItem> = {}): MenuItem {
  return {
    id: "item-test-1",
    locationId: "loc-anjuna",
    stationId: "stn-bar",
    name: "Gin Tonic",
    category: "bar",
    gstRate: 18,
    normalPriceInr: 200,
    happyHourPriceInr: 140,
    importStatus: "IMPORTED",
    flagReason: undefined,
    rawCode: "BAR001",
    rawName: "Gin Tonic",
    rawStation: "BAR",
    rawLocation: "ANJUM",
    rawPrice: "200",
    hhMarked: true,
    explicitHHPrice: undefined,
    rowNumber: 1,
    ...overrides,
  };
}

// ============================================================================
// GST Rates
// ============================================================================
describe("Slice 1 - GST Rates (D-006)", () => {
  it("should have correct GST rates configured", () => {
    expect(GST_RATES.food).toBe(5);
    expect(GST_RATES.bar).toBe(18);
    expect(GST_RATES.rental).toBe(18);
  });
});

// ============================================================================
// Order-Time Happy Hour Pricing (D-002, D-010)
// ============================================================================
describe("Slice 1 - Order-Time Happy Hour Pricing", () => {
  let hhConfigStore: HappyHourConfigStore;

  beforeEach(() => {
    hhConfigStore = createHappyHourConfigStore();
    setHappyHourConfig(hhConfigStore, {
      id: "hh-test",
      locationId: "loc-anjuna",
      startTime: "17:00",
      endTime: "20:00",
      isActive: true,
    });
  });

  it("should lock HAPPY_HOUR price for bar item ordered before cutoff", () => {
    const item = makeMenuItem({ category: "bar", hhMarked: true, normalPriceInr: 200 });
    const orderedAt = new Date("2026-12-26T17:30:00"); // 5:30 PM, within HH window

    const result = calculateOrderTimePricing(item, orderedAt, hhConfigStore);

    expect(result.pricingTier).toBe("HAPPY_HOUR");
    expect(result.unitPriceInr).toBe(140); // 70% of 200 = 140, rounded to nearest 10
    expect(result.reason).toContain("Happy Hour window");
  });

  it("should lock NORMAL price for bar item ordered at/after cutoff", () => {
    const item = makeMenuItem({ category: "bar", hhMarked: true, normalPriceInr: 200 });
    const orderedAt = new Date("2026-12-26T20:00:00"); // exactly 8:00 PM, at cutoff

    const result = calculateOrderTimePricing(item, orderedAt, hhConfigStore);

    expect(result.pricingTier).toBe("NORMAL");
    expect(result.unitPriceInr).toBe(200); // normal price
    expect(result.reason).toContain("at or after Happy Hour cutoff");
  });

  it("should lock NORMAL price for bar item ordered after cutoff", () => {
    const item = makeMenuItem({ category: "bar", hhMarked: true, normalPriceInr: 200 });
    const orderedAt = new Date("2026-12-26T20:01:00"); // 8:01 PM, after cutoff

    const result = calculateOrderTimePricing(item, orderedAt, hhConfigStore);

    expect(result.pricingTier).toBe("NORMAL");
    expect(result.unitPriceInr).toBe(200);
  });

  it("should always price food items as NORMAL regardless of order time", () => {
    const item = makeMenuItem({ category: "food", hhMarked: true, normalPriceInr: 120 });
    const orderedAt = new Date("2026-12-26T17:30:00"); // within HH window

    const result = calculateOrderTimePricing(item, orderedAt, hhConfigStore);

    expect(result.pricingTier).toBe("NORMAL");
    expect(result.unitPriceInr).toBe(120); // normal price, HH ignored
    expect(result.reason).toContain("excluded from Happy Hour");
  });

  it("should price bar items without HH mark as NORMAL", () => {
    const item = makeMenuItem({ category: "bar", hhMarked: false, normalPriceInr: 300 });
    const orderedAt = new Date("2026-12-26T17:30:00"); // within HH window

    const result = calculateOrderTimePricing(item, orderedAt, hhConfigStore);

    expect(result.pricingTier).toBe("NORMAL");
    expect(result.unitPriceInr).toBe(300);
  });

  it("should use explicit HH price when provided", () => {
    const item = makeMenuItem({
      category: "bar",
      hhMarked: true,
      normalPriceInr: 200,
      explicitHHPrice: 120,
    });
    const orderedAt = new Date("2026-12-26T17:30:00");

    const result = calculateOrderTimePricing(item, orderedAt, hhConfigStore);

    expect(result.pricingTier).toBe("HAPPY_HOUR");
    expect(result.unitPriceInr).toBe(120);
  });

  it("should handle HH window crossing - item before cutoff stays HH even if tab closes after", () => {
    const item = makeMenuItem({ category: "bar", hhMarked: true, normalPriceInr: 200 });
    const orderedAt = new Date("2026-12-26T17:45:00"); // 5:45 PM, within HH

    const result = calculateOrderTimePricing(item, orderedAt, hhConfigStore);

    expect(result.pricingTier).toBe("HAPPY_HOUR");
    expect(result.unitPriceInr).toBe(140);
    // Even though the tab might close at 7:00 PM (after HH cutoff),
    // this item's price stays locked at HH rate
  });

  it("should return NORMAL when HH config is not active", () => {
    setHappyHourConfig(hhConfigStore, {
      id: "hh-inactive",
      locationId: "loc-anjuna",
      startTime: "17:00",
      endTime: "20:00",
      isActive: false,
    });
    const item = makeMenuItem({ category: "bar", hhMarked: true, normalPriceInr: 200 });
    const orderedAt = new Date("2026-12-26T17:30:00");

    const result = calculateOrderTimePricing(item, orderedAt, hhConfigStore);

    expect(result.pricingTier).toBe("NORMAL");
    expect(result.unitPriceInr).toBe(200);
  });
});

// ============================================================================
// GST Calculation (Slice 1)
// ============================================================================
describe("Slice 1 - GST Calculation", () => {
  it("should calculate 5% GST for food items", () => {
    const result = calculateSlice1ItemTaxAndTotal(100, "food");
    expect(result.gstRate).toBe(5);
    expect(result.gstAmount).toBe(5);
    expect(result.total).toBe(105);
  });

  it("should calculate 18% GST for bar items", () => {
    const result = calculateSlice1ItemTaxAndTotal(200, "bar");
    expect(result.gstRate).toBe(18);
    expect(result.gstAmount).toBe(36);
    expect(result.total).toBe(236);
  });

  it("should calculate 18% GST for rental items", () => {
    const result = calculateSlice1ItemTaxAndTotal(500, "rental");
    expect(result.gstRate).toBe(18);
    expect(result.gstAmount).toBe(90);
    expect(result.total).toBe(590);
  });

  it("should calculate tab summary with GST split", () => {
    const items = [
      {
        category: "food" as const,
        quantity: 2,
        unitPriceInr: 120,
        gstAmount: 6,
        lineTotalInr: 240, // 120 * 2 (price-only, no GST)
        lineGstInr: 12,    // 6 * 2
      },
      {
        category: "bar" as const,
        quantity: 1,
        unitPriceInr: 140,
        gstAmount: 25,
        lineTotalInr: 140, // price-only
        lineGstInr: 25,
      },
      {
        category: "rental" as const,
        quantity: 1,
        unitPriceInr: 300,
        gstAmount: 54,
        lineTotalInr: 300, // price-only
        lineGstInr: 54,
      },
    ];

    const summary = calculateSlice1TabSummary(items, 0);

    expect(summary.subtotalInr).toBe(680); // 240 + 140 + 300
    expect(summary.gstFoodInr).toBe(12);
    expect(summary.gstBarInr).toBe(25);
    expect(summary.gstRentalInr).toBe(54);
    expect(summary.gstTotalInr).toBe(91); // 12 + 25 + 54
    expect(summary.grandTotalInr).toBe(771); // 680 + 91
    expect(summary.balanceDueInr).toBe(771); // 0 paid
    expect(summary.status).toBe("OPEN");
  });

  it("should calculate balance due with partial payment", () => {
    const items = [
      {
        category: "food" as const,
        quantity: 1,
        unitPriceInr: 100,
        gstAmount: 5,
        lineTotalInr: 100, // price-only
        lineGstInr: 5,
      },
    ];

    const summary = calculateSlice1TabSummary(items, 0);

    expect(summary.grandTotalInr).toBe(105); // 100 + 5
    expect(summary.balanceDueInr).toBe(105); // 0 paid
    expect(summary.status).toBe("OPEN");
  });

  it("should format single GST line per D-009", () => {
    const line = formatSlice1BillGSTLine(91, "singleGSTLine");
    expect(line).toBe("GST: ₹91.00");
  });

  it("should format INR only per D-008", () => {
    expect(formatINR(150.5)).toBe("₹150.50");
    expect(formatINR(0)).toBe("₹0.00");
    expect(formatINR(1000)).toBe("₹1000.00");
    expect(formatINR(50)).not.toContain("$");
  });
});

// ============================================================================
// Menu Import with Stores (D-003, D-004, D-005)
// ============================================================================
describe("Slice 1 - Menu Import with Stores", () => {
  let locationStore: ReturnType<typeof createDefaultSlice1Stores>["locationStore"];
  let stationStore: ReturnType<typeof createDefaultSlice1Stores>["stationStore"];
  let routingRuleStore: ReturnType<typeof createDefaultSlice1Stores>["routingRuleStore"];

  beforeEach(() => {
    ({ locationStore, stationStore, routingRuleStore } =
      createDefaultSlice1Stores());
  });

  it("should map ANJUM location to Anjuna (D-004)", () => {
    const raw = {
      code: "ITEM001",
      name: "Butter Naan",
      category: "food",
      station: "KIT",
      location: "ANJUM",
      price: "120",
      hhMarked: false,
    };

    const result = processMenuRowWithStores(
      raw,
      locationStore,
      stationStore,
      routingRuleStore,
      1
    );

    expect(result.locationId).toBe("loc-anjuna");
    expect(result.rawLocation).toBe("ANJUM");
  });

  it("should collapse station variants (D-004)", () => {
    const raw = {
      code: "ITEM002",
      name: "Chicken Tikka",
      category: "food",
      station: "TAN",
      location: "MORJIM",
      price: "350",
      hhMarked: false,
    };

    const result = processMenuRowWithStores(
      raw,
      locationStore,
      stationStore,
      routingRuleStore,
      2
    );

    expect(result.stationId).toBe("stn-tandoor");
  });

  it("should route Morjim pizza to Kitchen (D-005)", () => {
    const raw = {
      code: "PIZ001",
      name: "Margherita Pizza",
      category: "food",
      station: "PIZ",
      location: "MORJIM",
      price: "250",
      hhMarked: false,
    };

    const result = processMenuRowWithStores(
      raw,
      locationStore,
      stationStore,
      routingRuleStore,
      3
    );

    expect(result.stationId).toBe("stn-kitchen");
  });

  it("should NOT route non-Morjim pizza to Kitchen", () => {
    const raw = {
      code: "PIZ003",
      name: "Veg Pizza",
      category: "food",
      station: "PIZ",
      location: "ANJUM",
      price: "280",
      hhMarked: false,
    };

    const result = processMenuRowWithStores(
      raw,
      locationStore,
      stationStore,
      routingRuleStore,
      4
    );

    expect(result.stationId).toBe("stn-pizza");
  });

  it("should flag MRP price with null normal price (D-003)", () => {
    const raw = {
      code: "BAR005",
      name: "Old Monk Rum",
      category: "bar",
      station: "BAR",
      location: "MORJIM",
      price: "MRP",
      hhMarked: true,
    };

    const result = processMenuRowWithStores(
      raw,
      locationStore,
      stationStore,
      routingRuleStore,
      5
    );

    expect(result.importStatus).toBe("FLAGGED");
    expect(result.normalPriceInr).toBeNull();
    expect(result.happyHourPriceInr).toBeNull();
    expect(result.flagReason).toContain("MRP");
  });

  it("should flag blank price with null normal price (D-003)", () => {
    const raw = {
      code: "BAR006",
      name: "Vodka",
      category: "bar",
      station: "BAR",
      location: "CAMPAL",
      price: "",
      hhMarked: false,
    };

    const result = processMenuRowWithStores(
      raw,
      locationStore,
      stationStore,
      routingRuleStore,
      6
    );

    expect(result.importStatus).toBe("FLAGGED");
    expect(result.normalPriceInr).toBeNull();
    expect(result.flagReason).toContain("blank");
  });

  it("should import valid priced item", () => {
    const raw = {
      code: "BAR001",
      name: "Gin Tonic",
      category: "bar",
      station: "BAR",
      location: "ANJUM",
      price: "200",
      hhMarked: true,
    };

    const result = processMenuRowWithStores(
      raw,
      locationStore,
      stationStore,
      routingRuleStore,
      7
    );

    expect(result.importStatus).toBe("IMPORTED");
    expect(result.normalPriceInr).toBe(200);
    expect(result.happyHourPriceInr).toBe(140); // 70% of 200 rounded to nearest 10
  });

  it("should compute HH candidate price for bar items", () => {
    const raw = {
      code: "BAR002",
      name: "Whiskey",
      category: "bar",
      station: "BAR",
      location: "MORJIM",
      price: "300",
      hhMarked: true,
    };

    const result = processMenuRowWithStores(
      raw,
      locationStore,
      stationStore,
      routingRuleStore,
      8
    );

    expect(result.happyHourPriceInr).toBe(210); // 70% of 300 = 210, rounded to nearest 10
  });

  it("should ignore HH on food items", () => {
    const raw = {
      code: "FOOD001",
      name: "Butter Naan",
      category: "food",
      station: "TAN",
      location: "MORJIM",
      price: "120",
      hhMarked: true,
    };

    const result = processMenuRowWithStores(
      raw,
      locationStore,
      stationStore,
      routingRuleStore,
      9
    );

    expect(result.happyHourPriceInr).toBe(120); // normal price, HH ignored
  });
});

// ============================================================================
// Menu Import Report Generation
// ============================================================================
describe("Slice 1 - Menu Import Report", () => {
  let locationStore: ReturnType<typeof createDefaultSlice1Stores>["locationStore"];
  let stationStore: ReturnType<typeof createDefaultSlice1Stores>["stationStore"];
  let routingRuleStore: ReturnType<typeof createDefaultSlice1Stores>["routingRuleStore"];

  beforeEach(() => {
    ({ locationStore, stationStore, routingRuleStore } =
      createDefaultSlice1Stores());
  });

  it("should generate report with all rows (imported + flagged = total)", () => {
    const rawRows = [
      { code: "BAR001", name: "Gin Tonic", category: "bar", station: "BAR", location: "ANJUM", price: "200", hhMarked: true },
      { code: "BAR005", name: "Old Monk Rum", category: "bar", station: "BAR", location: "MORJIM", price: "MRP", hhMarked: true },
      { code: "BAR006", name: "Vodka", category: "bar", station: "BAR", location: "CAMPAL", price: "", hhMarked: false },
      { code: "FOOD001", name: "Butter Naan", category: "food", station: "TAN", location: "MORJIM", price: "120", hhMarked: false },
    ];

    const items = rawRows.map((row, idx) =>
      processMenuRowWithStores(row, locationStore, stationStore, routingRuleStore, idx + 1)
    );

    const { markdown, csv } = generateMenuImportReport(items, locationStore, stationStore);

    // Check summary counts
    expect(markdown).toContain("Total rows processed:** 4");
    expect(markdown).toContain("Imported:** 2");
    expect(markdown).toContain("Flagged:** 2");
    expect(markdown).toContain('"MRP" rows:** 1');
    expect(markdown).toContain("Blank-price rows:** 1");

    // Check CSV row count (header + 4 data rows)
    const csvLines = csv.trim().split("\n");
    expect(csvLines.length).toBe(5); // 1 header + 4 rows

    // Check all rows appear in markdown
    expect(markdown).toContain("Gin Tonic");
    expect(markdown).toContain("Old Monk Rum");
    expect(markdown).toContain("Vodka");
    expect(markdown).toContain("Butter Naan");
  });
});

// ============================================================================
// Tab & Billing (Slice 1)
// ============================================================================
describe("Slice 1 - Tab & Billing", () => {
  let hhConfigStore: HappyHourConfigStore;
  let stationStore: StationStore;
  let menuItemById: Map<string, MenuItem>;
  let ctx: ReturnType<typeof createSlice1Context>;

  beforeEach(() => {
    hhConfigStore = createHappyHourConfigStore();
    setHappyHourConfig(hhConfigStore, {
      id: "hh-test",
      locationId: "loc-anjuna",
      startTime: "17:00",
      endTime: "20:00",
      isActive: true,
    });

    const stores = createDefaultSlice1Stores();
    stationStore = stores.stationStore;

    // Create menu items directly in the map
    menuItemById = new Map();
    menuItemById.set("item-gin", {
      id: "item-gin",
      locationId: "loc-anjuna",
      stationId: "stn-bar",
      name: "Gin Tonic",
      category: "bar",
      gstRate: 18,
      normalPriceInr: 200,
      happyHourPriceInr: 140,
      importStatus: "IMPORTED",
      flagReason: undefined,
      rawCode: "BAR001",
      rawName: "Gin Tonic",
      rawStation: "BAR",
      rawLocation: "ANJUM",
      rawPrice: "200",
      hhMarked: true,
      explicitHHPrice: undefined,
      rowNumber: 1,
    });
    menuItemById.set("item-naan", {
      id: "item-naan",
      locationId: "loc-anjuna",
      stationId: "stn-tandoor",
      name: "Butter Naan",
      category: "food",
      gstRate: 5,
      normalPriceInr: 120,
      happyHourPriceInr: 120,
      importStatus: "IMPORTED",
      flagReason: undefined,
      rawCode: "FOOD001",
      rawName: "Butter Naan",
      rawStation: "TAN",
      rawLocation: "MORJIM",
      rawPrice: "120",
      hhMarked: true,
      explicitHHPrice: undefined,
      rowNumber: 2,
    });

    ctx = createSlice1Context(hhConfigStore, stationStore, menuItemById);
  });

  it("should create a tab with INR currency and OPEN status", () => {
    const tab = createTab(ctx, "loc-anjuna", "Table 5");

    expect(tab.currency).toBe("INR");
    expect(tab.status).toBe("OPEN");
    expect(tab.locationId).toBe("loc-anjuna");
    expect(tab.tableOrBedRef).toBe("Table 5");
    expect(tab.amountPaidInr).toBe(0);
    expect(tab.balanceDueInr).toBe(0);
  });

  it("should add items with order-time Happy Hour pricing", () => {
    const tab = createTab(ctx, "loc-anjuna", "Table 5");

    // Gin Tonic ordered at 5:45 PM (within HH window) → HH price ₹140
    const result = addTabItems(ctx, tab.id, [
      { menuItemId: "item-gin", quantity: 1, orderedAt: new Date("2026-12-26T17:45:00") },
    ]);

    expect(result.tabItems[0]!.pricingTier).toBe("HAPPY_HOUR");
    expect(result.tabItems[0]!.unitPriceInr).toBe(140);
    expect(result.tabItems[0]!.appliedGstRate).toBe(18);
    expect(result.summary.grandTotalInr).toBe(165); // 140 + 25 GST
  });

  it("should add food items as NORMAL pricing even during HH window", () => {
    const tab = createTab(ctx, "loc-anjuna", "Table 5");

    // Butter Naan ordered at 5:45 PM (within HH window) → NORMAL price ₹120
    const result = addTabItems(ctx, tab.id, [
      { menuItemId: "item-naan", quantity: 2, orderedAt: new Date("2026-12-26T17:45:00") },
    ]);

    expect(result.tabItems[0]!.pricingTier).toBe("NORMAL");
    expect(result.tabItems[0]!.unitPriceInr).toBe(120);
    expect(result.tabItems[0]!.appliedGstRate).toBe(5);
    expect(result.summary.gstFoodInr).toBe(12); // 6 * 2
    expect(result.summary.grandTotalInr).toBe(252); // 120*2 + 12 GST
  });

  it("should process partial payment and keep tab OPEN (D-007)", () => {
    const tab = createTab(ctx, "loc-anjuna", "Table 5");

    addTabItems(ctx, tab.id, [
      { menuItemId: "item-gin", quantity: 1, orderedAt: new Date("2026-12-26T17:45:00") },
    ]);

    // Grand total is ₹165, pay ₹100 partial
    const payment = processPayment(ctx, tab.id, 100);

    expect(payment.amountPaidInr).toBe(100);
    expect(payment.balanceDueInr).toBe(65);
    expect(payment.status).toBe("OPEN");
  });

  it("should process full payment and mark tab CLOSED with zero balance due", () => {
    const tab = createTab(ctx, "loc-anjuna", "Table 5");

    addTabItems(ctx, tab.id, [
      { menuItemId: "item-gin", quantity: 1, orderedAt: new Date("2026-12-26T17:45:00") },
    ]);

    // Grand total is ₹165, pay in full
    const payment = processPayment(ctx, tab.id, 165);

    expect(payment.amountPaidInr).toBe(165);
    expect(payment.balanceDueInr).toBe(0);
    expect(payment.status).toBe("CLOSED");
    expect(tab.status).toBe("CLOSED");
  });

  it("should match Design Document §3 crossing example with no retroactive repricing", () => {
    // Happy Hour ends 6:00 PM per the §3 example
    setHappyHourConfig(hhConfigStore, {
      id: "hh-test",
      locationId: "loc-anjuna",
      startTime: "17:00",
      endTime: "18:00",
      isActive: true,
    });

    menuItemById.set("item-whiskey", {
      id: "item-whiskey",
      locationId: "loc-anjuna",
      stationId: "stn-bar",
      name: "Whiskey",
      category: "bar",
      gstRate: 18,
      normalPriceInr: 300,
      happyHourPriceInr: 210,
      importStatus: "IMPORTED",
      flagReason: undefined,
      rawCode: "BAR002",
      rawName: "Whiskey",
      rawStation: "BAR",
      rawLocation: "ANJUM",
      rawPrice: "300",
      hhMarked: true,
      explicitHHPrice: undefined,
      rowNumber: 3,
    });

    const tab = createTab(ctx, "loc-anjuna", "Table 7");

    addTabItems(ctx, tab.id, [
      { menuItemId: "item-gin", quantity: 1, orderedAt: new Date("2026-12-26T17:45:00") }, // 5:45 PM
      { menuItemId: "item-whiskey", quantity: 1, orderedAt: new Date("2026-12-26T18:15:00") }, // 6:15 PM
      { menuItemId: "item-naan", quantity: 1, orderedAt: new Date("2026-12-26T17:50:00") }, // 5:50 PM
    ]);

    const totalsBeforePrint = {
      subtotalInr: tab.subtotalInr,
      gstTotalInr: tab.gstTotalInr,
      grandTotalInr: tab.grandTotalInr,
    };

    // Bill printed at 7:00 PM (after the 6:00 PM cutoff)
    const details = getTabDetails(ctx, tab.id);
    const byName = new Map(details.items.map((i) => [i.menuItemName, i]));

    // Prices locked at order time; 7:00 PM print time does not reprice anything
    expect(byName.get("Gin Tonic")!.pricingTier).toBe("HAPPY_HOUR");
    expect(byName.get("Gin Tonic")!.unitPriceInr).toBe(140);
    expect(byName.get("Whiskey")!.pricingTier).toBe("NORMAL");
    expect(byName.get("Whiskey")!.unitPriceInr).toBe(300);
    expect(byName.get("Butter Naan")!.pricingTier).toBe("NORMAL");
    expect(byName.get("Butter Naan")!.unitPriceInr).toBe(120);

    // Totals: subtotal 140 + 300 + 120 = 560; GST 25 + 54 + 6 = 85; grand total 645
    expect(details.tab.subtotalInr).toBe(560);
    expect(details.tab.gstTotalInr).toBe(85);
    expect(details.tab.grandTotalInr).toBe(645);
    expect(details.gstLine).toBe("GST: ₹85.00");
    expect({
      subtotalInr: details.tab.subtotalInr,
      gstTotalInr: details.tab.gstTotalInr,
      grandTotalInr: details.tab.grandTotalInr,
    }).toEqual(totalsBeforePrint);
  });

  it("should reject payment exceeding balance due", () => {
    const tab = createTab(ctx, "loc-anjuna", "Table 5");

    addTabItems(ctx, tab.id, [
      { menuItemId: "item-gin", quantity: 1, orderedAt: new Date("2026-12-26T17:45:00") },
    ]);

    // Grand total ₹165, try to pay ₹200
    expect(() => processPayment(ctx, tab.id, 200)).toThrow(/exceeds balance due/);
  });

  it("should reject non-positive payment", () => {
    const tab = createTab(ctx, "loc-anjuna", "Table 5");

    expect(() => processPayment(ctx, tab.id, 0)).toThrow(/must be positive/);
    expect(() => processPayment(ctx, tab.id, -50)).toThrow(/must be positive/);
  });

  it("should get tab details with single GST line (D-009)", () => {
    const tab = createTab(ctx, "loc-anjuna", "Table 5");

    addTabItems(ctx, tab.id, [
      { menuItemId: "item-naan", quantity: 2, orderedAt: new Date("2026-12-26T17:45:00") },
      { menuItemId: "item-gin", quantity: 1, orderedAt: new Date("2026-12-26T18:30:00") },
    ]);

    const details = getTabDetails(ctx, tab.id);

    // Single combined GST line on printed bill
    expect(details.gstLine).toMatch(/^GST: ₹/);
    expect(details.gstLine).not.toContain("Food:");
    expect(details.gstLine).not.toContain("Bar:");

    // Internal rate-wise split available
    const summary = formatBillSummary(details.tab);
    expect(summary.gstBreakdownInternal.food).toBe("₹12.00");
    expect(summary.gstBreakdownInternal.bar).toBe("₹25.00");
  });

  it("should format bill summary correctly", () => {
    const tab = createTab(ctx, "loc-anjuna", "Table 5");

    addTabItems(ctx, tab.id, [
      { menuItemId: "item-gin", quantity: 1, orderedAt: new Date("2026-12-26T17:45:00") },
    ]);

    const summary = formatBillSummary(tab);

    expect(summary.subtotal).toBe("₹140.00");
    expect(summary.gstLine).toBe("GST: ₹25.00");
    expect(summary.grandTotal).toBe("₹165.00");
    expect(summary.amountPaid).toBe("₹0.00");
    expect(summary.balanceDue).toBe("₹165.00");
    expect(summary.status).toBe("OPEN");
  });

  it("should reject ordering flagged menu item", () => {
    // Add a flagged item to the map
    menuItemById.set("item-mrp", {
      id: "item-mrp",
      locationId: "loc-morjim",
      stationId: "stn-bar",
      name: "Old Monk Rum",
      category: "bar",
      gstRate: 18,
      normalPriceInr: null,
      happyHourPriceInr: null,
      importStatus: "FLAGGED",
      flagReason: "MRP detected - no default price assigned",
      rawCode: "BAR005",
      rawName: "Old Monk Rum",
      rawStation: "BAR",
      rawLocation: "MORJIM",
      rawPrice: "MRP",
      hhMarked: true,
      explicitHHPrice: undefined,
      rowNumber: 3,
    });

    const tab = createTab(ctx, "loc-morjim", "Bed 3");

    expect(() =>
      addTabItems(ctx, tab.id, [
        { menuItemId: "item-mrp", quantity: 1, orderedAt: new Date("2026-12-26T17:45:00") },
      ])
    ).toThrow(/flagged and cannot be ordered/);
  });
});

// ============================================================================
// Legacy functions still work (backward compatibility)
// ============================================================================
describe("Slice 1 - Legacy Backward Compatibility", () => {
  it("normalizeStation should still map variants", () => {
    expect(normalizeStation("KIT")).toBe("Kitchen");
    expect(normalizeStation("TAN")).toBe("Tandoor");
    expect(normalizeStation("PIZ")).toBe("Pizza");
    expect(normalizeStation("ANJUM")).toBe("Anjuna");
  });

  it("normalizeLocation should still map MORJIM and ANJUM", () => {
    expect(normalizeLocation("MORJIM")).toBe("Morjim");
    expect(normalizeLocation("ANJUM")).toBe("Anjuna");
  });

  it("calculateHappyHourPrice should still work", () => {
    expect(calculateHappyHourPrice(200, "bar", true, undefined)).toBe(140);
    expect(calculateHappyHourPrice(200, "food", true, undefined)).toBe(200);
  });

  it("validatePrice should still flag MRP and blank", () => {
    expect(validatePrice("MRP").mrpFlagged).toBe(true);
    expect(validatePrice("").mrpFlagged).toBe(true);
    expect(validatePrice("150").mrpFlagged).toBe(false);
  });
});
