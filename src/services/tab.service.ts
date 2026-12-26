/**
 * Tab Service — Slice 1
 * Tab/billing operations with order-time Happy Hour pricing and GST split.
 * Internal GST stored rate-wise (gstFoodInr, gstBarInr, gstRentalInr);
 * printed bill shows single combined GST line per D-009.
 * Per D-007: partial payments keep tab OPEN.
 * Per D-008: currency fixed to INR, cards only.
 */

import {
  Tab,
  TabStore,
  createTabStore,
  addTab,
} from "../models/Tab";
import {
  TabItem,
  TabItemStore,
  createTabItemStore,
  addTabItem,
} from "../models/TabItem";
import {
  Payment,
  PaymentStore,
  createPaymentStore,
  addPayment,
} from "../models/Payment";
import {
  calculateSlice1ItemTaxAndTotal,
  calculateSlice1TabSummary,
  formatSlice1BillGSTLine,
  formatINR,
} from "./tax-calculation.service";
import { calculateOrderTimePricing } from "./happy-hour.service";
import { MenuItem } from "../models/MenuItem";
import { HappyHourConfigStore } from "../models/HappyHourConfig";
import { StationStore, getStationName } from "../models/Station";

/**
 * Slice 1 Tab/Bill context — holds all in-memory stores.
 */
export interface Slice1Context {
  tabStore: TabStore;
  tabItemStore: TabItemStore;
  paymentStore: PaymentStore;
  hhConfigStore: HappyHourConfigStore;
  menuItemById: Map<string, MenuItem>;
  stationStore: StationStore;
}

/**
 * Creates a new Slice 1 context with empty stores.
 */
export function createSlice1Context(
  hhConfigStore: HappyHourConfigStore,
  stationStore: StationStore,
  menuItemById: Map<string, MenuItem>
): Slice1Context {
  return {
    tabStore: createTabStore(),
    tabItemStore: createTabItemStore(),
    paymentStore: createPaymentStore(),
    hhConfigStore,
    stationStore,
    menuItemById,
  };
}

/**
 * Creates a new tab.
 * Per D-008: currency fixed to INR.
 * Per D-007: status starts as OPEN.
 */
export function createTab(
  ctx: Slice1Context,
  locationId: string,
  tableOrBedRef: string
): Tab {
  const now = new Date();
  const tab: Tab = {
    id: `tab-${crypto.randomUUID().slice(0, 8)}`,
    locationId,
    tableOrBedRef,
    status: "OPEN",
    currency: "INR",
    subtotalInr: 0,
    gstFoodInr: 0,
    gstBarInr: 0,
    gstRentalInr: 0,
    gstTotalInr: 0,
    grandTotalInr: 0,
    amountPaidInr: 0,
    balanceDueInr: 0,
    createdAt: now,
    updatedAt: now,
  };
  addTab(ctx.tabStore, tab);
  return tab;
}

/**
 * Adds items to a tab with order-time Happy Hour pricing.
 * Per D-002: pricing_tier and unit_price_inr locked at ordered_at timestamp.
 * Never repriced at bill-print or tab-close time.
 *
 * @param items - Each item must include orderedAt (required timestamp)
 */
export function addTabItems(
  ctx: Slice1Context,
  tabId: string,
  items: Array<{
    menuItemId: string;
    quantity: number;
    orderedAt: Date; // required — exact order time
  }>
): { tabId: string; tabItems: TabItem[]; summary: ReturnType<typeof calculateSlice1TabSummary> } {
  const tab = ctx.tabStore.byId.get(tabId);
  if (!tab) {
    throw new Error(`Tab not found: ${tabId}`);
  }
  if (tab.status === "CLOSED") {
    throw new Error(`Tab is closed and cannot accept new items: ${tabId}`);
  }

  const tabItemResults: TabItem[] = [];

  for (const input of items) {
    if (
      !(input.orderedAt instanceof Date) ||
      Number.isNaN(input.orderedAt.getTime())
    ) {
      throw new Error("A valid orderedAt timestamp is required for each item");
    }
    if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
      throw new Error("Quantity must be a positive integer");
    }

    const menuItem = ctx.menuItemById.get(input.menuItemId);
    if (!menuItem) {
      throw new Error(`Menu item not found: ${input.menuItemId}`);
    }
    if (menuItem.importStatus === 'FLAGGED' || menuItem.normalPriceInr === null) {
      throw new Error(`Menu item "${menuItem.name}" is flagged and cannot be ordered (no price)`);
    }

    // Order-time Happy Hour pricing per D-002 / D-010
    const pricing = calculateOrderTimePricing(
      menuItem,
      input.orderedAt,
      ctx.hhConfigStore
    );

    const { gstRate, gstAmount, total } = calculateSlice1ItemTaxAndTotal(
      pricing.unitPriceInr,
      menuItem.category
    );

    const stationName = getStationName(ctx.stationStore, menuItem.stationId);

    const tabItem: TabItem = {
      id: `ti-${crypto.randomUUID().slice(0, 8)}`,
      tabId,
      menuItemId: input.menuItemId,
      routedStationId: menuItem.stationId,
      quantity: input.quantity,
      orderedAt: input.orderedAt,
      pricingTier: pricing.pricingTier,
      unitPriceInr: pricing.unitPriceInr,
      appliedGstRate: gstRate,
      lineTotalInr: pricing.unitPriceInr * input.quantity, // price-only subtotal
      lineGstInr: gstAmount * input.quantity,
    };

    addTabItem(ctx.tabItemStore, tabItem);
    tabItemResults.push(tabItem);
  }

  // Recalculate tab summary with ALL items (existing + new)
  const allTabItems = ctx.tabItemStore.byTab.get(tabId) || [];
  const calcAllItems = allTabItems.map((ti) => {
    const menuItem = ctx.menuItemById.get(ti.menuItemId);
    return {
      category: menuItem!.category as 'food' | 'bar' | 'rental',
      quantity: ti.quantity,
      unitPriceInr: ti.unitPriceInr,
      gstAmount: ti.lineGstInr / ti.quantity, // per-unit GST
      lineTotalInr: ti.lineTotalInr,
      lineGstInr: ti.lineGstInr,
    };
  });

  const summary = calculateSlice1TabSummary(calcAllItems, tab.amountPaidInr);

  // Update tab totals
  tab.subtotalInr = summary.subtotalInr;
  tab.gstFoodInr = summary.gstFoodInr;
  tab.gstBarInr = summary.gstBarInr;
  tab.gstRentalInr = summary.gstRentalInr;
  tab.gstTotalInr = summary.gstTotalInr;
  tab.grandTotalInr = summary.grandTotalInr;
  tab.balanceDueInr = summary.balanceDueInr;
  tab.status = summary.status;
  tab.updatedAt = new Date();

  return { tabId, tabItems: tabItemResults, summary };
}

/**
 * Processes a partial or full payment on a tab.
 * Per D-007: tab stays OPEN with remaining balance due.
 * Per D-008: card-only, INR only.
 */
export function processPayment(
  ctx: Slice1Context,
  tabId: string,
  amountInr: number
): {
  tabId: string;
  amountPaidInr: number;
  balanceDueInr: number;
  status: 'OPEN' | 'CLOSED';
  note: string;
} {
  const tab = ctx.tabStore.byId.get(tabId);
  if (!tab) {
    throw new Error(`Tab not found: ${tabId}`);
  }

  if (
    typeof amountInr !== "number" ||
    !Number.isFinite(amountInr) ||
    amountInr <= 0
  ) {
    throw new Error("Payment amount must be positive");
  }

  if (amountInr > tab.balanceDueInr + 1e-9) {
    throw new Error(
      `Payment exceeds balance due. Balance due: ${formatINR(tab.balanceDueInr)}`
    );
  }

  const now = new Date();
  const payment: Payment = {
    id: `pay-${crypto.randomUUID().slice(0, 8)}`,
    tabId,
    method: "CARD",
    currency: "INR",
    amountInr,
    paidAt: now,
  };
  addPayment(ctx.paymentStore, payment);

  tab.amountPaidInr = Math.round((tab.amountPaidInr + amountInr) * 100) / 100;
  tab.balanceDueInr = Math.round((tab.grandTotalInr - tab.amountPaidInr) * 100) / 100;
  tab.updatedAt = now;

  // Per D-007: partial payment keeps tab OPEN with remaining balance due.
  // Once the balance reaches zero, the tab is fully settled and CLOSED.
  const status: 'OPEN' | 'CLOSED' = tab.balanceDueInr > 0 ? "OPEN" : "CLOSED";
  tab.status = status;

  return {
    tabId,
    amountPaidInr: tab.amountPaidInr,
    balanceDueInr: tab.balanceDueInr,
    status,
    note:
      status === "OPEN"
        ? "Partial payment recorded. Tab remains OPEN with balance due per D-007."
        : "Full payment recorded. Tab CLOSED with zero balance due.",
  };
}

/**
 * Gets tab details with all items and bill format.
 * Printed bill shows single combined GST line per D-009.
 * Internal rate-wise GST stored separately.
 */
export function getTabDetails(
  ctx: Slice1Context,
  tabId: string
): {
  tab: Tab;
  items: Array<TabItem & { menuItemName: string; stationName: string }>;
  gstLine: string;
} {
  const tab = ctx.tabStore.byId.get(tabId);
  if (!tab) {
    throw new Error(`Tab not found: ${tabId}`);
  }

  const items = ctx.tabItemStore.byTab.get(tabId) || [];

  // Enrich items with menu item details
  const enrichedItems = items.map((ti) => {
    const menuItem = ctx.menuItemById.get(ti.menuItemId);
    return {
      ...ti,
      menuItemName: menuItem?.name ?? "Unknown",
      stationName: getStationName(ctx.stationStore, ti.routedStationId),
    };
  });

  const gstLine = formatSlice1BillGSTLine(tab.gstTotalInr, "singleGSTLine");

  return { tab, items: enrichedItems, gstLine };
}

/**
 * Formats the bill summary for display/printing.
 * Single GST line per D-009; rate-wise split available internally.
 */
export function formatBillSummary(tab: Tab): {
  subtotal: string;
  gstLine: string;
  grandTotal: string;
  amountPaid: string;
  balanceDue: string;
  status: string;
  gstBreakdownInternal: {
    food: string;
    bar: string;
    rental: string;
  };
} {
  return {
    subtotal: formatINR(tab.subtotalInr),
    gstLine: formatSlice1BillGSTLine(tab.gstTotalInr, "singleGSTLine"),
    grandTotal: formatINR(tab.grandTotalInr),
    amountPaid: formatINR(tab.amountPaidInr),
    balanceDue: formatINR(tab.balanceDueInr),
    status: tab.status,
    gstBreakdownInternal: {
      food: formatINR(tab.gstFoodInr),
      bar: formatINR(tab.gstBarInr),
      rental: formatINR(tab.gstRentalInr),
    },
  };
}
