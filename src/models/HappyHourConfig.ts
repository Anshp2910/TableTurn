/**
 * HappyHourConfig model — Slice 1
 * Configurable Happy Hour window (D-010).
 * Start/end times are stored as configuration, not hardcoded.
 */
export interface HappyHourConfig {
  id: string;
  locationId: string;
  startTime: string; // "HH:MM" 24-hour
  endTime: string;   // "HH:MM" 24-hour
  isActive: boolean;
}

export interface HappyHourConfigStore {
  byId: Map<string, HappyHourConfig>;
  byLocation: Map<string, HappyHourConfig>; // locationId -> config
}

export function createHappyHourConfigStore(): HappyHourConfigStore {
  return {
    byId: new Map(),
    byLocation: new Map(),
  };
}

export function setHappyHourConfig(
  store: HappyHourConfigStore,
  config: HappyHourConfig
): void {
  store.byId.set(config.id, config);
  store.byLocation.set(config.locationId, config);
}

export function getHappyHourConfig(
  store: HappyHourConfigStore,
  locationId: string
): HappyHourConfig | undefined {
  return store.byLocation.get(locationId);
}

export function isWithinHappyHourWindow(
  config: HappyHourConfig | undefined,
  orderedAt: Date
): boolean {
  if (!config || !config.isActive) return false;

  const orderedMinutes = timeToMinutes(orderedAt);
  const startMinutes = timeToMinutesFromString(config.startTime);
  const endMinutes = timeToMinutesFromString(config.endTime);

  // Handle overnight windows (e.g., start 22:00, end 02:00)
  if (startMinutes <= endMinutes) {
    return orderedMinutes >= startMinutes && orderedMinutes < endMinutes;
  }
  return orderedMinutes >= startMinutes || orderedMinutes < endMinutes;
}

function timeToMinutes(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

function timeToMinutesFromString(timeStr: string): number {
  const [hoursRaw, minutesRaw] = timeStr.split(":");
  const hours = Number(hoursRaw ?? 0);
  const minutes = Number(minutesRaw ?? 0);
  return hours * 60 + minutes;
}
