/**
 * Happy Hour Service — Slice 1
 * Order-time Happy Hour evaluation per D-002 and D-010.
 * Eligibility is decided strictly by each item's ordered_at timestamp,
 * never by bill-print or tab-close time.
 * HH start/end window is configurable (not hardcoded).
 */

import { HappyHourConfigStore, isWithinHappyHourWindow } from "../models/HappyHourConfig";
import { MenuItem } from "../models/MenuItem";

/**
 * Determines the pricing tier and unit price for a tab item at order time.
 * Per D-002:
 * - Bar items marked HH: if ordered_at is within HH window → HAPPY_HOUR price
 *   (70% of normal rounded to nearest ₹10, or explicit HH price)
 *   if ordered_at is at/after cutoff → NORMAL price
 * - Food items: always NORMAL regardless of ordered_at
 * - Bar items not marked HH: always NORMAL
 *
 * The unit_price_inr is locked at ordered_at and never repriced later.
 */
export interface OrderTimePricingResult {
  pricingTier: 'HAPPY_HOUR' | 'NORMAL';
  unitPriceInr: number;
  reason: string;
}

export function calculateOrderTimePricing(
  menuItem: MenuItem,
  orderedAt: Date,
  hhConfigStore: HappyHourConfigStore
): OrderTimePricingResult {
  const category = menuItem.category;
  const hhMarked = menuItem.hhMarked;
  const normalPrice = menuItem.normalPriceInr ?? 0;
  const explicitHHPrice = menuItem.explicitHHPrice;

  // Food items: always NORMAL, HH ignored per D-002
  if (category === 'food') {
    return {
      pricingTier: 'NORMAL',
      unitPriceInr: normalPrice,
      reason: 'Food items are excluded from Happy Hour (D-002)',
    };
  }

  // Bar items not marked HH: NORMAL
  if (category === 'bar' && !hhMarked) {
    return {
      pricingTier: 'NORMAL',
      unitPriceInr: normalPrice,
      reason: 'Bar item not marked Happy Hour',
    };
  }

  // Bar items marked HH: check ordered_at against HH window (D-010)
  if (category === 'bar' && hhMarked) {
    const config = hhConfigStore.byLocation.get(menuItem.locationId);
    const inWindow = isWithinHappyHourWindow(config, orderedAt);

    if (inWindow) {
      // Happy Hour price locked at ordered_at
      const hhPrice =
        explicitHHPrice !== undefined
          ? explicitHHPrice
          : Math.round((normalPrice * 0.7) / 10) * 10;
      return {
        pricingTier: 'HAPPY_HOUR',
        unitPriceInr: hhPrice,
        reason: 'Bar item ordered within Happy Hour window',
      };
    } else {
      // At or after cutoff: NORMAL price
      return {
        pricingTier: 'NORMAL',
        unitPriceInr: normalPrice,
        reason: 'Bar item ordered at or after Happy Hour cutoff',
      };
    }
  }

  // Rental items: NORMAL (no HH)
  return {
    pricingTier: 'NORMAL',
    unitPriceInr: normalPrice,
    reason: 'Rental items are not eligible for Happy Hour',
  };
}
