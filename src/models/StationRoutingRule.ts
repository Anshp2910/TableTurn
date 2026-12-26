/**
 * StationRoutingRule model — Slice 1
 * Configurable routing rules (e.g., Morjim pizza → Kitchen per D-005).
 * Stored as configuration, not hardcoded in business logic.
 */
export interface StationRoutingRule {
  id: string;
  locationId: string;
  sourceCategoryOrStation: string; // e.g., "pizza"
  targetStationId: string;         // e.g., "Kitchen" station id
  isActive: boolean;
}

export interface StationRoutingRuleStore {
  byId: Map<string, StationRoutingRule>;
  byLocationAndSource: Map<string, StationRoutingRule>; // "locationId:source" -> rule
}

export function createStationRoutingRuleStore(): StationRoutingRuleStore {
  return {
    byId: new Map(),
    byLocationAndSource: new Map(),
  };
}

export function addRoutingRule(
  store: StationRoutingRuleStore,
  rule: StationRoutingRule
): void {
  store.byId.set(rule.id, rule);
  if (rule.isActive) {
    store.byLocationAndSource.set(
      `${rule.locationId}:${rule.sourceCategoryOrStation.toLowerCase()}`,
      rule
    );
  }
}

export function resolveTargetStationId(
  store: StationRoutingRuleStore,
  locationId: string,
  sourceCategoryOrStation: string
): string | undefined {
  const rule = store.byLocationAndSource.get(
    `${locationId}:${sourceCategoryOrStation.toLowerCase()}`
  );
  return rule ? rule.targetStationId : undefined;
}
