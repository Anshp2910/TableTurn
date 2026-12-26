/**
 * Tab model — Slice 1
 * Represents a complete tab/bill with partial payment support (D-007).
 * Internal GST stored rate-wise (gstFoodInr, gstBarInr, gstRentalInr);
 * printed bill shows single combined GST line per D-009.
 * Per D-008: currency fixed to INR, no foreign currency.
 */
export interface Tab {
  id: string;
  locationId: string;
  tableOrBedRef: string;
  status: 'OPEN' | 'CLOSED';
  currency: 'INR';
  subtotalInr: number;
  gstFoodInr: number;     // internal 5% breakdown
  gstBarInr: number;      // internal 18% breakdown
  gstRentalInr: number;   // internal 18% breakdown
  gstTotalInr: number;    // single combined line on printed bill
  grandTotalInr: number;
  amountPaidInr: number;  // default 0.00
  balanceDueInr: number;  // grandTotalInr - amountPaidInr
  createdAt: Date;
  updatedAt: Date;
}

export interface TabStore {
  byId: Map<string, Tab>;
  byLocation: Map<string, Tab[]>; // locationId -> tabs
}

export function createTabStore(): TabStore {
  return {
    byId: new Map(),
    byLocation: new Map(),
  };
}

export function addTab(store: TabStore, tab: Tab): void {
  store.byId.set(tab.id, tab);
  const locTabs = store.byLocation.get(tab.locationId) || [];
  locTabs.push(tab);
  store.byLocation.set(tab.locationId, locTabs);
}
