/**
 * MenuItem model — Slice 1 (extended)
 * Represents a normalized menu item from the import.
 * Fields derived from the Excel/CSV menu import.
 * Per D-003: "MRP" or blank prices → normal_price_inr = null, import_status = FLAGGED.
 * Per D-002: happy_hour_price_inr computed for bar items marked HH.
 */
export interface MenuItem {
  id: string;
  locationId: string;                  // FK → locations.id
  stationId: string;                   // FK → stations.id (routed station)
  name: string;
  category: 'food' | 'bar' | 'rental';
  gstRate: number;                     // 5 or 18
  normalPriceInr: number | null;       // null when FLAGGED (MRP/blank)
  happyHourPriceInr: number | null;    // HH price for bar items, null otherwise
  importStatus: 'IMPORTED' | 'FLAGGED';
  flagReason?: string | undefined;
  isPriceFlagged: boolean;             // true when price is MRP/blank, defaults to false
  // Raw input preserved for audit/report
  rawCode: string;
  rawName: string;
  rawStation: string;
  rawLocation?: string | undefined;
  rawPrice?: string | number | undefined;
  hhMarked: boolean;
  explicitHHPrice?: number | undefined;
  rowNumber: number;
}

export interface MenuItemStore {
  byId: Map<string, MenuItem>;
  byLocation: Map<string, MenuItem[]>; // locationId -> items
  all: MenuItem[];                     // preserves import order
}

export function createMenuItemStore(): MenuItemStore {
  return {
    byId: new Map(),
    byLocation: new Map(),
    all: [],
  };
}

export function addMenuItem(store: MenuItemStore, item: MenuItem): void {
  store.byId.set(item.id, item);
  store.all.push(item);
  const locItems = store.byLocation.get(item.locationId) || [];
  locItems.push(item);
  store.byLocation.set(item.locationId, locItems);
}
