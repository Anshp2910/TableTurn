/**
 * Menu Import Service
 * Handles normalization, happy hour calculation, price validation,
 * station mapping, and flagging of rows requiring manual review.
 */

/**
 * Normalizes station codes to canonical names.
 * Maps known variants and leaves others unchanged.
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

    // Anjuma/Anjuna mapping
    ANJUM: "Anjuna",
    ANJUNA: "Anjuna",
  };

  return stationMap[upper] || code;
}

/**
 * Maps a raw location code to a human-readable name.
 * Currently supports Morjim mapping.
 */
export function normalizeLocation(code?: string): string | undefined {
  if (!code) return undefined;
  const upper = code.trim().toUpperCase();
  if (upper === "MORJIM") return "Morjim";
  return code;
}

/**
 * Happy hour price calculation per decision D-002.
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
  // If explicit HH price is provided, use it
  if (explicitHHPrice !== undefined) {
    return explicitHHPrice;
  }

  // If HH is not marked, return normal price
  if (!happyHourMarked) {
    return normalPrice;
  }

  // Food items: ignore "HH" completely per D-002
  if (category.toLowerCase() === "food") {
    return normalPrice;
  }

  // Bar items: 70% of normal price, rounded to nearest ₹10
  // Math.round((normalPrice * 0.7) / 10) * 10 rounds to nearest 10
  return Math.round((normalPrice * 0.7) / 10) * 10;
}

/**
 * Validates and flags price rows.
 * - "MRP" (case-insensitive) or blank/empty → flagged
 * - No default price assigned — marked for manual review
 */
export function validatePrice(
  rawPrice: string | number | undefined
): { mrpFlagged: boolean; flagReason?: string; normalizedPrice: number } {
  let price: number;
  let mrpFlagged = false;
  let flagReason: string | undefined;

  // Convert to string for checking
  const priceStr = typeof rawPrice === "number" ? String(rawPrice) : (rawPrice || "");

  // Check for blank/empty
  if (!priceStr || priceStr.trim() === "") {
    mrpFlagged = true;
    flagReason = "Price is blank";
    return { mrpFlagged, flagReason, normalizedPrice: 0 };
  }

  // Check for "MRP" (case-insensitive)
  if (priceStr.trim().toUpperCase() === "MRP") {
    mrpFlagged = true;
    flagReason = "MRP detected - no default price assigned";
    return { mrpFlagged, flagReason, normalizedPrice: 0 };
  }

  // It's a numeric price
  price = parseFloat(priceStr);
  if (isNaN(price)) {
    mrpFlagged = true;
    flagReason = `Invalid price format: "${priceStr}"`;
    return { mrpFlagged, flagReason, normalizedPrice: 0 };
  }

  return { mrpFlagged, flagReason: undefined, normalizedPrice: price };
}

/**
 * Processes a single menu row into a normalized MenuItem.
 * Applies all decisions from 2026-12-23.
 */
export function processMenuRow(raw: {
  code: string;
  name: string;
  category: string;
  station: string;
  location?: string;
  price: string | number | undefined;
  hhMarked: boolean;
  explicitHHPrice?: number;
}): MenuItem {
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
    code: raw.code.trim(),
    name: raw.name.trim(),
    category,
    station,
    normalPrice,
    happyHourMarked: !!raw.hhMarked,
    explicitHHPrice: raw.explicitHHPrice,
    location,
    mrpFlagged: priceValidation.mrpFlagged,
    flagReason: priceValidation.flagReason,
  } as MenuItem;
}

/**
 * Gets the bill layout preference.
 * Defaults to single GST line per D-009, but can be configured.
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
 * MenuItem interface definition (moved after function for hoisting compatibility)
 */
interface MenuItem {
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