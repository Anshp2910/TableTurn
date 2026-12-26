/**
 * Station model — Slice 1
 * Canonical stations with variant collapsing.
 * Per D-004: KIT/Kitchen → Kitchen, TAN/Tandoor → Tandoor, PIZ/Pizza → Pizza.
 */
export interface Station {
  id: string;
  code: string;        // e.g., "KIT", "TAN", "PIZ", "BAR"
  name: string;        // e.g., "Kitchen", "Tandoor", "Pizza", "Bar"
  aliases: string[];   // e.g., ["KIT", "Kitchen"] for Kitchen
}

export interface StationStore {
  byId: Map<string, Station>;
  byCode: Map<string, string>;   // code -> id
  byAlias: Map<string, string>;  // alias (uppercase) -> id
}

export function createStationStore(): StationStore {
  return {
    byId: new Map(),
    byCode: new Map(),
    byAlias: new Map(),
  };
}

export function addStation(store: StationStore, station: Station): void {
  store.byId.set(station.id, station);
  store.byCode.set(station.code, station.id);
  for (const alias of station.aliases) {
    store.byAlias.set(alias.toUpperCase(), station.id);
  }
}

export function resolveStationId(
  store: StationStore,
  code?: string
): string | undefined {
  if (!code) return undefined;
  const upper = code.trim().toUpperCase();
  if (store.byCode.has(upper)) return store.byCode.get(upper);
  if (store.byAlias.has(upper)) return store.byAlias.get(upper);
  return undefined;
}

export function getStationName(store: StationStore, id: string): string {
  const st = store.byId.get(id);
  return st ? st.name : id;
}
