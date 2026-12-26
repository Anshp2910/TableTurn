/**
 * TabItem model — Slice 1
 * Represents a line item on a tab with order-time Happy Hour pricing.
 * Per D-002: pricing_tier and unit_price_inr are locked at ordered_at timestamp,
 * never repriced at bill-print or tab-close time.
 */
export interface TabItem {
  id: string;
  tabId: string;
  menuItemId: string;
  routedStationId: string;
  quantity: number;
  orderedAt: Date;                     // required — exact order time
  pricingTier: 'HAPPY_HOUR' | 'NORMAL'; // locked at ordered_at
  unitPriceInr: number;                // locked at ordered_at
  appliedGstRate: number;              // 5 or 18
  lineTotalInr: number;                // unitPriceInr * quantity + GST
  lineGstInr: number;                  // GST amount for this line
}

export interface TabItemStore {
  byId: Map<string, TabItem>;
  byTab: Map<string, TabItem[]>;       // tabId -> items
}

export function createTabItemStore(): TabItemStore {
  return {
    byId: new Map(),
    byTab: new Map(),
  };
}

export function addTabItem(store: TabItemStore, item: TabItem): void {
  store.byId.set(item.id, item);
  const tabItems = store.byTab.get(item.tabId) || [];
  tabItems.push(item);
  store.byTab.set(item.tabId, tabItems);
}
