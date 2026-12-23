import { BillLayout } from "./BillLayout";

/**
 * Represents a single menu item from the import.
 * Fields derived from the Excel/CSV menu import.
 */
export interface MenuItem {
  code: string;           // e.g. "ANJUM", "KIT", "PIZ01"
  name: string;           // e.g. "Butter Naan", "Gin Tonic"
  category: 'food' | 'bar' | 'rental';  // Food, Bar, Beach rentals
  station: string;        // e.g. "Kitchen", "Tandoor", "Pizza"
  normalPrice: number;    // Price before any happy-hour adjustment
  happyHourMarked: boolean;  // Whether "HH" flag is present
  explicitHHPrice?: number;  // If a specific HH price was provided (override)
  location?: string;      // e.g. "Morjim", "Campal"
  mrpFlagged: boolean;    // True if price is "MRP" or blank
  flagReason?: string;    // Reason for flagging (e.g. "MRP detected", "Price is blank")
}

/**
 * Represents a processed/tracked tab/ bill entry.
 */
export interface TabItem {
  menuItemCode: string;
  name: string;
  category: 'food' | 'bar' | 'rental';
  station: string;
  quantity: number;
  normalPrice: number;       // Price after happy-hour calculation (if applicable)
  gstRate: number;           // 5, 18, or 18
  gstAmount: number;         // Tax amount for this item
  total: number;             // price + gst
}

/**
 * Represents a complete tab/bill with partial payment support.
 */
export interface Tab {
  id: string;
  items: TabItem[];
  amountPaid: number;        // Amount paid so far (partial payments allowed)
  balanceDue: number;        // Remaining balance
  status: 'open' | 'settled';
  clientSPOC: string;       // Single Point of Contact
  billLayout: BillLayout;   // Controls GST display format
}

/**
 * Controls how GST is displayed on the printed bill.
 */
export enum BillLayout {
  /** Single GST line showing total tax (default until client decides on breakdown) */
  SingleGSTLine = "singleGSTLine",
  /** Rate-wise breakdown showing 5% / 18% / 18% split */
  RateWiseBreakdown = "rateWiseBreakdown"
}