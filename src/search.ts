// Client-side search over layer data only (Task A9) — never a geocoder, and labelled as such in
// the UI. The index is built once, lazily, on first call to buildIndex(): roads come from
// GAGE_ROADS directly (gage predates the generic layer system and has no LayerDef data of its
// own — see src/layers/registry.ts's GAGE_PSEUDO comment), everything else comes from whichever
// LayerDef in LAYERS declares a `searchable()` (currently transit lines/stations and park &
// ride points). A LayerDef with a lazy `data` thunk is skipped: buildIndex() is synchronous and
// can't await one, and every real layer today ships its data as a plain FeatureCollection.
import { LAYERS } from './layers/registry';
import { normalise } from './normalise';
import { GAGE_ROADS } from './roads';
import type { Geometry } from 'geojson';
import type { LayerDef } from './layers/types';

export interface SearchItem {
  id: string;
  layerId: string;
  name: string;
  sub?: string;
  kind: 'road' | 'line' | 'station' | 'parking';
  lon: number;
  lat: number;
  bbox?: [number, number, number, number];
  colour?: string;
}

// Flattens every coordinate of a Line/MultiLineString into [lon, lat] pairs; anything else
// (Point, Polygon, ...) has no line to flatten.
function lineCoords(geometry: Geometry): [number, number][] {
  if (geometry.type === 'LineString') return geometry.coordinates as [number, number][];
  if (geometry.type === 'MultiLineString') {
    return (geometry.coordinates as [number, number][][]).flat();
  }
  return [];
}

function bboxAndCentroid(coords: readonly [number, number][]): {
  bbox: [number, number, number, number];
  lon: number;
  lat: number;
} {
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  let sumLon = 0;
  let sumLat = 0;
  for (const [lon, lat] of coords) {
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    sumLon += lon;
    sumLat += lat;
  }
  const n = coords.length;
  return { bbox: [minLon, minLat, maxLon, maxLat], lon: sumLon / n, lat: sumLat / n };
}

function colourOf(properties: unknown): string | undefined {
  const colour = (properties as { colour?: unknown } | null)?.colour;
  return typeof colour === 'string' ? colour : undefined;
}

function roadItems(): SearchItem[] {
  const items: SearchItem[] = [];
  for (const f of GAGE_ROADS.features) {
    const coords = lineCoords(f.geometry);
    if (coords.length === 0) continue;
    const { bbox, lon, lat } = bboxAndCentroid(coords);
    items.push({
      id: `gage:${f.properties.id}`,
      layerId: 'gage',
      name: f.properties.name,
      ...(f.properties.note ? { sub: f.properties.note } : {}),
      kind: 'road',
      lon,
      lat,
      bbox,
    });
  }
  return items;
}

function layerItems(def: LayerDef): SearchItem[] {
  if (typeof def.data === 'function' || !def.searchable) return [];
  const items: SearchItem[] = [];
  let i = 0;
  for (const feature of def.data.features) {
    const found = def.searchable(feature);
    if (!found) continue;
    i += 1;
    const colour = colourOf(feature.properties);
    if (feature.geometry.type === 'Point') {
      const [lon, lat] = feature.geometry.coordinates as [number, number];
      items.push({
        id: `${def.id}:${String(i)}`,
        layerId: def.id,
        name: found.name,
        ...(found.sub ? { sub: found.sub } : {}),
        kind: def.id === 'parkride' ? 'parking' : 'station',
        lon,
        lat,
        ...(colour ? { colour } : {}),
      });
      continue;
    }
    const coords = lineCoords(feature.geometry);
    if (coords.length === 0) continue;
    const { bbox, lon, lat } = bboxAndCentroid(coords);
    items.push({
      id: `${def.id}:${String(i)}`,
      layerId: def.id,
      name: found.name,
      ...(found.sub ? { sub: found.sub } : {}),
      kind: 'line',
      lon,
      lat,
      bbox,
      ...(colour ? { colour } : {}),
    });
  }
  return items;
}

let indexMemo: SearchItem[] | null = null;

export function buildIndex(): SearchItem[] {
  indexMemo ??= [...roadItems(), ...LAYERS.flatMap(layerItems)];
  return indexMemo;
}

// Test-only: forces the next buildIndex() call to rebuild instead of reusing the memo.
export function resetIndexForTests(): void {
  indexMemo = null;
}

interface RankedEntry {
  item: SearchItem;
  norm: string;
  // A line's own `ref` (e.g. "9C"), normalised, so a query that exactly matches the corridor
  // code ranks as an exact hit even though it isn't a prefix of the line's name.
  refNorm?: string;
}

// Keyed by the index array's identity: normalising every item's name is the expensive part, so
// it happens once per index and is reused across every keystroke's query (Review Focus 5 — the
// index is "built once", queries stay cheap).
const rankedCache = new WeakMap<SearchItem[], RankedEntry[]>();

function rankedFor(index: SearchItem[]): RankedEntry[] {
  const cached = rankedCache.get(index);
  if (cached) return cached;
  const entries: RankedEntry[] = index.map((item) => ({
    item,
    norm: normalise(item.name),
    ...(item.kind === 'line' && item.sub ? { refNorm: normalise(item.sub) } : {}),
  }));
  rankedCache.set(index, entries);
  return entries;
}

const MIN_QUERY_LENGTH = 2;

export function search(index: SearchItem[], query: string, limit = 8): SearchItem[] {
  const q = normalise(query);
  if (q.length < MIN_QUERY_LENGTH) return [];
  const ranked = rankedFor(index);
  const matches: { item: SearchItem; tier: 0 | 1 | 2 }[] = [];
  for (const entry of ranked) {
    let tier: 0 | 1 | 2;
    if (entry.norm === q || entry.refNorm === q) tier = 0;
    else if (entry.norm.startsWith(q)) tier = 1;
    else if (entry.norm.includes(q)) tier = 2;
    else continue;
    matches.push({ item: entry.item, tier });
  }
  matches.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    return a.item.name < b.item.name ? -1 : a.item.name > b.item.name ? 1 : 0;
  });
  return matches.slice(0, limit).map((m) => m.item);
}
