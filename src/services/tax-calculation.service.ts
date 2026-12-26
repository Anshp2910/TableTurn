/**
 * Tax Calculation Service — Slice 1
 * Applies GST rates per decision D-006 and handles tab/bill calculations.
 * Internal GST stored rate-wise (gstFoodInr, gstBarInr, gstRentalInr);
 * printed bill shows single combined GST line per D-009.
 * Per D-008: currency fixed to INR, no foreign currency.
 *
 * Backward-compatible: original calculateTabItems, calculateTabSummary,
 * formatBillGSTLine are preserved. New Slice 1 functions added alongside.
 */

/** GST rates per decision D-006: Food 5%, Bar 18%, Beach rentals 18% */
export const GST_RATES = {
  food: 5,
  bar: 18,
  rental: 18,
};

/**
 * ============================================================================
 * LEGACY EXPORTS (preserved for backward compatibility with existing tests)
 * ============================================================================

/**
 * Calculates the GST amount and total for a single item.
 * Stores rate-wise tax internally but returns combined total.
 */
export function calculateItemTaxAndTotal(
  price: number,
  category: string
): { gstRate: number; gstAmount: number; total: number } {
  const rate = GST_RATES[category as "food" | "bar" | "rental"] || 18;
  const gstAmount = Math.round((price * rate) / 100); // Round to nearest paisa
  const total = price + gstAmount;
  return { gstRate: rate, gstAmount, total };
}

/**
 * Calculates all tab items with GST applied (legacy signature).
 * Internal storage includes rate-wise tax, but output uses single GST line per D-009.
 */
export function calculateTabItems(
  items: Array<{
    menuItemCode: string;
    name: string;
    category: string;
    station: string;
    quantity: number;
    normalPrice: number; // Already happy-hour adjusted price
  }>
): any[] {
  return items.map((item) => {
    const { gstRate, gstAmount, total } = calculateItemTaxAndTotal(
      item.normalPrice,
      item.category
    );

    return {
      menuItemCode: item.menuItemCode,
      name: item.name,
      category: item.category,
      station: item.station,
      quantity: item.quantity,
      normalPrice: item.normalPrice,
      gstRate,
      gstAmount,
      total,
    };
  });
}

/**
 * Calculates the tab summary with partial payment support per decision D-007.
 * Tab stays 'open' with remaining balance due.
 */
export function calculateTabSummary(
  tabItems: any[],
  amountPaid: number = 0
) {
  const subtotal = tabItems.reduce(
    (sum: number, item: any) => sum + item.total * item.quantity,
    0
  );
  const totalGST = tabItems.reduce(
    (sum: number, item: any) => sum + item.gstAmount * item.quantity,
    0
  );
  const grandTotal = subtotal + totalGST;
  const balanceDue = grandTotal - amountPaid;

  // Per D-007: partial payments keep tab 'open'
  const status =
    amountPaid > 0 && amountPaid < grandTotal ? "open" : "open";

  return {
    subtotal,
    totalGST,
    grandTotal,
    balanceDue,
    status,
  };
}

/**
 * Generates the bill display string (legacy signature).
 * Renders a single combined GST line per D-009,
 * unless rate-wise breakdown is configured.
 */
export function formatBillGSTLine(
  tabItems: any[],
  billLayout: string = "singleGSTLine"
): string {
  const totalGST = tabItems.reduce(
    (sum: number, item: any) => sum + item.gstAmount * item.quantity,
    0
  );

  if (billLayout === "rateWiseBreakdown") {
    const foodGST = tabItems
      .filter((i: any) => i.category === "food")
      .reduce((sum: number, item: any) => sum + item.gstAmount * item.quantity, 0);
    const barGST = tabItems
      .filter((i: any) => i.category === "bar")
      .reduce((sum: number, item: any) => sum + item.gstAmount * item.quantity, 0);
    const rentalGST = tabItems
      .filter((i: any) => i.category === "rental")
      .reduce((sum: number, item: any) => sum + item.gstAmount * item.quantity, 0);

    return `GST (5% / 18% / 18%): ₹${totalGST.toFixed(2)} (Food: ₹${foodGST}, Bar: ₹${barGST}, Rental: ₹${rentalGST})`;
  }

  // Single GST line (default per D-009)
  return `GST: ₹${totalGST.toFixed(2)}`;
}

/**
 * Formats currency in INR (₹) only per D-008.
 * No foreign currency conversion or display.
 */
export function formatINR(amount: number): string {
  return `₹${amount.toFixed(2)}`;
}

/**
 * ============================================================================
 * SLICE 1 EXPORTS (new functionality)
 * ============================================================================

/**
 * Calculates the GST amount and total for a single Slice 1 tab item.
 * Returns rate-wise tax for internal storage.
 */
export function calculateSlice1ItemTaxAndTotal(
  price: number,
  category: 'food' | 'bar' | 'rental'
): { gstRate: number; gstAmount: number; total: number } {
  const rate = GST_RATES[category];
  const gstAmount = Math.round((price * rate) / 100);
  const total = price + gstAmount;
  return { gstRate: rate, gstAmount, total };
}

/**
 * Calculates all Slice 1 tab items with GST applied.
 * Each item keeps its own locked unit_price_inr (order-time Happy Hour).
 * Internal storage includes rate-wise tax; output uses single GST line per D-009.
 */
export function calculateSlice1TabItems(
  items: Array<{
    menuItemId: string;
    name: string;
    category: 'food' | 'bar' | 'rental';
    station: string;
    quantity: number;
    unitPriceInr: number; // Already order-time Happy Hour adjusted price
  }>
): Array<{
  menuItemId: string;
  name: string;
  category: 'food' | 'bar' | 'rental';
  station: string;
  quantity: number;
  unitPriceInr: number;
  gstRate: number;
  gstAmount: number;
  lineTotalInr: number;
  lineGstInr: number;
}> {
  return items.map((item) => {
    const { gstRate, gstAmount, total } = calculateSlice1ItemTaxAndTotal(
      item.unitPriceInr,
      item.category
    );

    return {
      menuItemId: item.menuItemId,
      name: item.name,
      category: item.category,
      station: item.station,
      quantity: item.quantity,
      unitPriceInr: item.unitPriceInr,
      gstRate,
      gstAmount,
      lineTotalInr: item.unitPriceInr * item.quantity,
      lineGstInr: gstAmount * item.quantity,
    };
  });
}

/**
 * Calculates the Slice 1 tab summary with partial payment support per D-007.
 * Tab stays 'OPEN' with remaining balance due.
 * GST stored rate-wise internally (gstFoodInr, gstBarInr, gstRentalInr).
 */
export function calculateSlice1TabSummary(
  tabItems: Array<{
    category: 'food' | 'bar' | 'rental';
    quantity: number;
    unitPriceInr: number;
    gstAmount: number;
    lineTotalInr: number;
    lineGstInr: number;
  }>,
  amountPaid: number = 0
): {
  subtotalInr: number;
  gstFoodInr: number;
  gstBarInr: number;
  gstRentalInr: number;
  gstTotalInr: number;
  grandTotalInr: number;
  balanceDueInr: number;
  status: 'OPEN';
} {
  const subtotalInr = tabItems.reduce(
    (sum, item) => sum + item.lineTotalInr,
    0
  );

  const gstFoodInr = tabItems
    .filter((i) => i.category === 'food')
    .reduce((sum, item) => sum + item.lineGstInr, 0);

  const gstBarInr = tabItems
    .filter((i) => i.category === 'bar')
    .reduce((sum, item) => sum + item.lineGstInr, 0);

  const gstRentalInr = tabItems
    .filter((i) => i.category === 'rental')
    .reduce((sum, item) => sum + item.lineGstInr, 0);

  const gstTotalInr = gstFoodInr + gstBarInr + gstRentalInr;
  const grandTotalInr = subtotalInr + gstTotalInr;
  const balanceDueInr = grandTotalInr - amountPaid;

  // Per D-007: partial payments keep tab OPEN
  const status: 'OPEN' = 'OPEN';

  return {
    subtotalInr,
    gstFoodInr,
    gstBarInr,
    gstRentalInr,
    gstTotalInr,
    grandTotalInr,
    balanceDueInr,
    status,
  };
}

/**
 * Generates the Slice 1 bill display string.
 * Renders a single combined GST line per D-009.
 * Internal rate-wise totals are stored separately (not shown on printed bill).
 */
export function formatSlice1BillGSTLine(
  gstTotalInr: number,
  billLayout: string = "singleGSTLine"
): string {
  // Single GST line (default per D-009)
  return `GST: ₹${gstTotalInr.toFixed(2)}`;
}
