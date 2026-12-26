/**
 * Location model — Slice 1
 * Canonical locations with alias mapping (e.g., "ANJUM" → "Anjuna").
 * Per D-004: "ANJUM" maps to "Anjuna".
 */
export interface Location {
  id: string;
  code: string;        // e.g., "ANJ", "MOR"
  name: string;        // e.g., "Anjuna", "Morjim"
  aliases: string[];   // e.g., ["ANJUM"] for Anjuna
}

export interface LocationStore {
  byId: Map<string, Location>;
  byCode: Map<string, string>;   // code -> id
  byAlias: Map<string, string>;  // alias (uppercase) -> id
}

export function createLocationStore(): LocationStore {
  return {
    byId: new Map(),
    byCode: new Map(),
    byAlias: new Map(),
  };
}

export function addLocation(
  store: LocationStore,
  location: Location
): void {
  store.byId.set(location.id, location);
  store.byCode.set(location.code.toUpperCase(), location.id);
  for (const alias of location.aliases) {
    store.byAlias.set(alias.toUpperCase(), location.id);
  }
}

export function resolveLocationId(
  store: LocationStore,
  code?: string
): string | undefined {
  if (!code) return undefined;
  const upper = code.trim().toUpperCase();
  // Direct code match
  if (store.byCode.has(upper)) return store.byCode.get(upper);
  // Alias match (e.g., "ANJUM" → Anjuna)
  if (store.byAlias.has(upper)) return store.byAlias.get(upper);
  // Canonical name match (e.g., "Morjim" → loc-morjim)
  for (const loc of store.byId.values()) {
    if (loc.name.toUpperCase() === upper) return loc.id;
  }
  return undefined;
}

export function getLocationName(store: LocationStore, id: string): string {
  const loc = store.byId.get(id);
  return loc ? loc.name : id;
}
