import { readFileSync, writeFileSync } from 'node:fs';
import type { Feature, FeatureCollection, Geometry, Point } from 'geojson';
import type { ParkRideProps, TransitStationProps } from '../src/types.ts';
import { normaliseName, roundCoords } from './lib.ts';

const RAW_PATH = 'data/raw/parkride/parking.json';
const CURATED_PATH = 'data/curated/parkride.json';
const STATION_FILES = ['mrt', 'lrt', 'krl'] as const;
const OUT_PATH = 'data/layers/parkride.geojson';
const MAX_BYTES = 150_000;

// Same haversine-ish flat-earth approximation as scripts/build-transit.ts's metresBetween,
// accurate enough at Jakarta's latitude for the ~150-600 m thresholds this module uses.
export function metresBetween(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const dLat = (lat2 - lat1) * 111_320;
  const dLon = (lon2 - lon1) * 111_320 * Math.cos((lat1 * Math.PI) / 180);
  return Math.hypot(dLat, dLon);
}

export interface StationPoint {
  name: string;
  lon: number;
  lat: number;
}

// The nearest station within `maxM`, or null when none is close enough. Ties keep whichever
// station was found first in `stations`.
export function nearestStation(
  lon: number,
  lat: number,
  stations: readonly StationPoint[],
  maxM: number,
): StationPoint | null {
  let best: StationPoint | null = null;
  let bestDist = Infinity;
  for (const s of stations) {
    const d = metresBetween(lon, lat, s.lon, s.lat);
    if (d <= maxM && d < bestDist) {
      best = s;
      bestDist = d;
    }
  }
  return best;
}

export interface CuratedPoint {
  id: string;
  name: string;
  lat: number;
  lon: number;
}

// True when an OSM parking node is the same real-world facility as one already in the curated
// list — either the same normalised name, or within `maxM` of a curated point's coordinates.
export function isDuplicateOfCurated(
  name: string,
  lon: number,
  lat: number,
  curated: readonly CuratedPoint[],
  maxM: number,
): boolean {
  const normalised = normaliseName(name);
  return curated.some(
    (c) => normaliseName(c.name) === normalised || metresBetween(lon, lat, c.lon, c.lat) <= maxM,
  );
}

interface RawNode {
  type: 'node';
  id: number;
  lat: number;
  lon: number;
  tags?: Record<string, string>;
}

interface RawResponse {
  elements: RawNode[];
}

interface CuratedItem {
  id: string;
  name: string;
  lat: number;
  lon: number;
  station: string;
  capacity: { mobil: number; motor: number } | null;
  tarif: string | null;
}

interface CuratedFile {
  source: string[];
  as_of: string;
  items: CuratedItem[];
}

const NEAR_STATION_M = 300;
const DUPLICATE_OF_CURATED_M = 150;

function loadStations(): StationPoint[] {
  const points: StationPoint[] = [];
  for (const id of STATION_FILES) {
    // Each transit layer file mixes route lines with station points, hence Geometry here and
    // the Point check below.
    const fc = JSON.parse(readFileSync(`data/layers/${id}.geojson`, 'utf8')) as FeatureCollection<
      Geometry,
      TransitStationProps
    >;
    for (const f of fc.features) {
      if (f.geometry.type !== 'Point') continue;
      const [lon, lat] = f.geometry.coordinates;
      if (lon === undefined || lat === undefined) continue;
      points.push({ name: f.properties.name, lon, lat });
    }
  }
  return points;
}

function officialFeatures(curated: CuratedFile): Feature<Point, ParkRideProps>[] {
  const source = curated.source[0] ?? '';
  return curated.items.map((item) => ({
    type: 'Feature',
    properties: {
      name: item.name,
      kind: 'official',
      station: item.station,
      capacity: item.capacity,
      tarif: item.tarif,
      source,
      data_as_of: curated.as_of,
    },
    geometry: { type: 'Point', coordinates: [item.lon, item.lat] },
  }));
}

function osmFeatures(
  raw: RawResponse,
  stations: readonly StationPoint[],
  curated: readonly CuratedPoint[],
  dataAsOf: string,
): Feature<Point, ParkRideProps>[] {
  const out: Feature<Point, ParkRideProps>[] = [];
  for (const node of raw.elements) {
    const name = node.tags?.name?.trim();
    if (!name) continue;
    const station = nearestStation(node.lon, node.lat, stations, NEAR_STATION_M);
    if (!station) continue;
    if (isDuplicateOfCurated(name, node.lon, node.lat, curated, DUPLICATE_OF_CURATED_M)) continue;
    out.push({
      type: 'Feature',
      properties: {
        name,
        kind: 'osm',
        station: station.name,
        data_as_of: dataAsOf,
      },
      geometry: { type: 'Point', coordinates: [node.lon, node.lat] },
    });
  }
  return out;
}

function main(): void {
  const curated = JSON.parse(readFileSync(CURATED_PATH, 'utf8')) as CuratedFile;
  const raw = JSON.parse(readFileSync(RAW_PATH, 'utf8')) as RawResponse;
  const stations = loadStations();

  const official = officialFeatures(curated);
  const osm = osmFeatures(raw, stations, curated.items, curated.as_of);

  const fc: FeatureCollection<Point, ParkRideProps> & {
    properties: { data_as_of: string; source: string[] };
  } = {
    type: 'FeatureCollection',
    features: [...official, ...osm],
    properties: {
      data_as_of: curated.as_of,
      source: [...curated.source, 'https://www.openstreetmap.org/copyright'],
    },
  };

  const rounded = roundCoords(fc, 5);
  const json = JSON.stringify(rounded);
  writeFileSync(OUT_PATH, json + '\n');
  console.log(
    `parkride: official=${String(official.length)} osm=${String(osm.length)} bytes=${String(Buffer.byteLength(json, 'utf8'))}`,
  );
  if (Buffer.byteLength(json, 'utf8') > MAX_BYTES) {
    throw new Error(`parkride.geojson exceeds ${String(MAX_BYTES)} bytes`);
  }
}

// Guarded so this module can be imported for its pure helpers (tests) without running the build
// (which reads/writes the data directory) as a side effect.
if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  main();
}
