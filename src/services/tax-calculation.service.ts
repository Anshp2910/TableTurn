/**
 * Tax Calculation Service
 * Applies GST rates per decision D-006 and handles tab/bill calculations.
 */

/** GST rates per decision D-006: Food 5%, Bar 18%, Beach rentals 18% */
export const GST_RATES = {
  food: 5,
  bar: 18,
  rental: 18,
};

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
 * Calculates all tab items with GST applied.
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
 * Generates the bill display string.
 * Renders a single combined `GST` line per D-009,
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
    // Calculate breakdown amounts per rate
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