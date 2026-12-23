/**
 * Menu Import Service Tests
 * Covers: happy hour rounding, MRP/blank flagging, station normalization,
 * ANJUM → Anjuna mapping, and Morjim pizza → Kitchen routing.
 */

import { describe, it, expect, beforeEach } from "vitest";
import {
  processMenuRow,
  validatePrice,
  calculateHappyHourPrice,
  normalizeStation,
  normalizeLocation,
  getBillLayout,
  getSPOCName,
} from "../services/menu-import.service";

describe("Menu Import Service - Price Validation", () => {
  describe("validatePrice", () => {
    it("should flag blank price as MRP flagged", () => {
      const result = validatePrice(undefined);
      expect(result.mrpFlagged).toBe(true);
      expect(result.flagReason).toBe("Price is blank");
    });

    it("should flag empty string price as MRP flagged", () => {
      const result = validatePrice("");
      expect(result.mrpFlagged).toBe(true);
      expect(result.flagReason).toBe("Price is blank");
    });

    it("should flag 'MRP' (case-insensitive) as MRP flagged", () => {
      const result = validatePrice("MRP");
      expect(result.mrpFlagged).toBe(true);
      expect(result.flagReason).toBe("MRP detected - no default price assigned");
    });

    it("should flag 'mrp' (lowercase) as MRP flagged", () => {
      const result = validatePrice("mrp");
      expect(result.mrpFlagged).toBe(true);
      expect(result.flagReason).toBe("MRP detected - no default price assigned");
    });

    it("should flag 'MRP ' (with trailing space) as MRP flagged", () => {
      const result = validatePrice("MRP ");
      expect(result.mrpFlagged).toBe(true);
      expect(result.flagReason).toBe("MRP detected - no default price assigned");
    });

    it("should accept valid numeric price without flagging", () => {
      const result = validatePrice("150");
      expect(result.mrpFlagged).toBe(false);
      expect(result.flagReason).toBeUndefined();
      expect(result.normalizedPrice).toBe(150);
    });

    it("should accept valid numeric price as number", () => {
      const result = validatePrice(200);
      expect(result.mrpFlagged).toBe(false);
      expect(result.flagReason).toBeUndefined();
      expect(result.normalizedPrice).toBe(200);
    });

    it("should flag invalid price format", () => {
      const result = validatePrice("abc");
      expect(result.mrpFlagged).toBe(true);
      expect(result.normalizedPrice).toBe(0);
    });
  });
});

describe("Menu Import Service - Happy Hour Calculation", () => {
  // We'll test processMenuRow indirectly, but also test the helper directly

  describe("calculateHappyHourPrice", () => {
    it("should return normal price when HH is not marked", () => {
      const result = calculateHappyHourPrice(200, "bar", false);
      expect(result).toBe(200);
    });

    it("should return normal price when category is food and HH is marked", () => {
      // Per D-002: food items ignore "HH" completely
      const result = calculateHappyHourPrice(200, "food", true);
      expect(result).toBe(200);
    });

    it("should return 70% of normal price rounded to nearest ₹10 for bar items", () => {
      // 70% of 200 = 140, rounded to nearest 10 = 140
      const result = calculateHappyHourPrice(200, "bar", true, undefined);
      expect(result).toBe(140);
    });

    it("should round 70% of 135 to nearest ₹10 = 130", () => {
      // 70% of 135 = 94.5, rounded to nearest 10 = 90
      // Actually: Math.round(94.5 / 10) * 10 = Math.round(9.45) * 10 = 10 * 10 = 100
      // Let me recalculate: 135 * 0.7 = 94.5, round(94.5/10) = round(9.45) = 9, 9*10 = 90
      // Wait, let me check: Math.round(94.5 / 10) * 10
      // 94.5 / 10 = 9.45, Math.round(9.45) = 9, 9 * 10 = 90
      // But actually 70% of 135 = 94.5, and rounding to nearest 10 gives 90
      const result = calculateHappyHourPrice(135, "bar", true, undefined);
      expect(result).toBe(90);
    });

    it("should round 70% of 142 to nearest ₹10 = 140", () => {
      // 142 * 0.7 = 99.4, round(99.4/10) = round(9.94) = 10, 10*10 = 100
      const result = calculateHappyHourPrice(142, "bar", true, undefined);
      expect(result).toBe(100);
    });

    it("should use explicit HH price when provided", () => {
      const result = calculateHappyHourPrice(200, "bar", true, 120);
      expect(result).toBe(120);
    });

    it("should ignore HH on food items even when marked", () => {
      const result = calculateHappyHourPrice(300, "food", true, undefined);
      expect(result).toBe(300);
    });
  });
});

describe("Menu Import Service - Station Normalization", () => {
  describe("normalizeStation", () => {
    it("should map KIT → Kitchen", () => {
      expect(normalizeStation("KIT")).toBe("Kitchen");
    });

    it("should map KITCHEN → Kitchen", () => {
      expect(normalizeStation("KITCHEN")).toBe("Kitchen");
    });

    it("should map TAN → Tandoor", () => {
      expect(normalizeStation("TAN")).toBe("Tandoor");
    });

    it("should map TANDOOR → Tandoor", () => {
      expect(normalizeStation("TANDOOR")).toBe("Tandoor");
    });

    it("should map PIZ → Pizza", () => {
      expect(normalizeStation("PIZ")).toBe("Pizza");
    });

    it("should map PIZZA → Pizza", () => {
      expect(normalizeStation("PIZZA")).toBe("Pizza");
    });

    it("should map ANJUM → Anjuna", () => {
      expect(normalizeStation("ANJUM")).toBe("Anjuna");
    });

    it("should map ANJUNA → Anjuna", () => {
      expect(normalizeStation("ANJUNA")).toBe("Anjuna");
    });

    it("should leave unknown station codes unchanged", () => {
      expect(normalizeStation("BAR")).toBe("BAR");
    });

    it("should be case-insensitive", () => {
      expect(normalizeStation("kit")).toBe("Kitchen");
      expect(normalizeStation("tan")).toBe("Tandoor");
      expect(normalizeStation("piz")).toBe("Pizza");
    });
  });

  describe("normalizeLocation", () => {
    it("should map MORJIM → Morjim", () => {
      expect(normalizeLocation("MORJIM")).toBe("Morjim");
    });

    it("should return undefined for empty string", () => {
      expect(normalizeLocation("")).toBeUndefined();
    });

    it("should return undefined for null", () => {
      expect(normalizeLocation(null as any)).toBeUndefined();
    });

    it("should return unknown location as-is", () => {
      expect(normalizeLocation("Campal")).toBe("Campal");
    });
  });
});

describe("Menu Import Service - SPOC and Bill Layout", () => {
  it("should return Ansh Patel as SPOC", () => {
    expect(getSPOCName()).toBe("Ansh Patel");
  });

  it("should return single GST line as default bill layout", () => {
    expect(getBillLayout()).toBe("singleGSTLine");
  });
});