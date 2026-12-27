import type { Feature, FeatureCollection, GeoJsonProperties, Point } from 'geojson';
import type { ExpressionSpecification } from 'maplibre-gl';
import mrtRaw from '../../data/layers/mrt.geojson?raw';
import lrtRaw from '../../data/layers/lrt.geojson?raw';
import krlRaw from '../../data/layers/krl.geojson?raw';
import transjakartaRaw from '../../data/layers/transjakarta.geojson?raw';
import parkrideRaw from '../../data/layers/parkride.geojson?raw';
import faresRaw from '../../data/curated/fares.json';
import { escapeHtml } from '../html';
import { t } from '../i18n';
import type { Lang, StringKey } from '../i18n';
import type { Theme } from '../theme';
import type { ParkRideProps, TransitLineProps, TransitStationProps } from '../types';
import type { LayerDef, LayerStyleSpec, LegendEntry } from './types';

// One-way dependency: this module reads the park & ride *data* (for the "nearby parking" line
// in a station popup) and the fares curated file (for the fare hint), but never imports
// src/layers/parkride.ts's LayerDef — that would create a cycle if parkride.ts ever needed
// transit data back.
interface FareRange {
  min: number;
  max: number;
  // Distance-based with no published cap here: show "from Rp…" rather than a flat price.
  from?: boolean;
  note?: string;
}
interface FaresData {
  as_of: string;
  source: string[];
  operators: {
    mrt: FareRange;
    lrtJakarta: FareRange;
    lrtJabodebek: FareRange;
    krl: FareRange;
    transjakarta: FareRange;
  };
}
const FARES = faresRaw as FaresData;

export interface ParkRidePoint {
  name: string;
  station: string;
  lon: number;
  lat: number;
}

const PARK_RIDE_POINTS: ParkRidePoint[] = (
  JSON.parse(parkrideRaw) as FeatureCollection<Point, ParkRideProps>
).features.map((f) => ({
  name: f.properties.name,
  station: f.properties.station,
  lon: f.geometry.coordinates[0] ?? 0,
  lat: f.geometry.coordinates[1] ?? 0,
}));

const NEARBY_PARKING_M = 600;
const NEARBY_PARKING_LIMIT = 3;

// Same flat-earth approximation used by scripts/build-transit.ts and scripts/build-parkride.ts;
// accurate enough at Jakarta's latitude for a few hundred metres.
function metresBetween(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const dLat = (lat2 - lat1) * 111_320;
  const dLon = (lon2 - lon1) * 111_320 * Math.cos((lat1 * Math.PI) / 180);
  return Math.hypot(dLat, dLon);
}

// Up to NEARBY_PARKING_LIMIT park & ride points within NEARBY_PARKING_M metres of a station,
// nearest first. `points` defaults to the real parkride.geojson data; tests pass a synthetic
// fixture instead.
export function nearbyParking(
  lon: number,
  lat: number,
  points: readonly ParkRidePoint[] = PARK_RIDE_POINTS,
): { name: string; distanceM: number }[] {
  return points
    .map((p) => ({ name: p.name, distanceM: metresBetween(lon, lat, p.lon, p.lat) }))
    .filter((p) => p.distanceM <= NEARBY_PARKING_M)
    .sort((a, b) => a.distanceM - b.distanceM)
    .slice(0, NEARBY_PARKING_LIMIT);
}

function formatFareRange(range: FareRange, lang: Lang): string {
  const fmt = (n: number) => `Rp${n.toLocaleString('id-ID')}`;
  if (range.from) return `${t('fareFrom', lang)} ${fmt(range.min)}`;
  return range.min === range.max ? fmt(range.min) : `${fmt(range.min)}–${fmt(range.max)}`;
}

// Maps a station's `network` tag (as OSM spells it, e.g. "LRT Jakarta", "KAI Commuter") to the
// matching fares.json operator, or undefined when it doesn't match a known operator (a foreign
// network tag, or an empty string).
export function fareHint(network: string, lang: Lang): string | undefined {
  const n = network.toLowerCase();
  let range: FareRange | undefined;
  if (n.includes('jabodebek')) range = FARES.operators.lrtJabodebek;
  else if (n.includes('lrt')) range = FARES.operators.lrtJakarta;
  else if (n.includes('mrt')) range = FARES.operators.mrt;
  else if (n.includes('kai commuter') || n.includes('krl')) range = FARES.operators.krl;
  else if (n.includes('transjakarta')) range = FARES.operators.transjakarta;
  if (!range) return undefined;
  return formatFareRange(range, lang);
}

type TransitId = 'mrt' | 'lrt' | 'krl' | 'transjakarta';

const DEFAULT_ON: Record<TransitId, boolean> = {
  mrt: true,
  lrt: true,
  krl: true,
  transjakarta: false,
};

// Line/station colours come from the data; only the casing and station fill follow the theme.
const CASING: Record<Theme, string> = { light: '#ffffff', dark: '#000000' };
const STATION_FILL: Record<Theme, string> = { light: '#ffffff', dark: '#141414' };
const HALO: Record<Theme, string> = { light: '#ffffff', dark: '#1e1d1a' };

function isLine(f: Feature): f is Feature<Feature['geometry'], TransitLineProps> {
  return f.geometry.type === 'MultiLineString' || f.geometry.type === 'LineString';
}

function lineFeatures(data: FeatureCollection): Feature<Feature['geometry'], TransitLineProps>[] {
  return data.features.filter(isLine);
}

function isStationProps(p: GeoJsonProperties): p is TransitStationProps {
  return p !== null && Array.isArray((p as { lines?: unknown }).lines);
}

export function transitDef(
  id: TransitId,
  labelKey: StringKey,
  data: FeatureCollection,
  parkRidePoints: readonly ParkRidePoint[] = PARK_RIDE_POINTS,
): LayerDef {
  const lines = lineFeatures(data);

  // Precomputed once per network at module load (not per popup open): each station feature
  // carries its own coordinates, which `popup()` below never receives (LayerDef.popup only gets
  // `properties`), so the nearby-parking lookup has to happen here, keyed by station name, while
  // geometry is still in scope.
  const parkingByStation = new Map<string, { name: string; distanceM: number }[]>();
  for (const f of data.features) {
    if (f.geometry.type !== 'Point' || !isStationProps(f.properties)) continue;
    const [lon, lat] = f.geometry.coordinates;
    if (lon === undefined || lat === undefined) continue;
    parkingByStation.set(f.properties.name, nearbyParking(lon, lat, parkRidePoints));
  }

  const first = lines[0];
  const defaultColour = first ? first.properties.colour : '#6B7A8F';
  const colourByRef = new Map(lines.map((f) => [f.properties.ref, f.properties.colour]));

  const legend: LegendEntry[] =
    id === 'transjakarta'
      ? [{ colour: defaultColour, label: 'Koridor 1–14' }]
      : lines.map((f) => ({
          colour: f.properties.colour,
          label: `${f.properties.ref} ${f.properties.name}`,
        }));

  function layers(theme: Theme): LayerStyleSpec[] {
    const lineFilter: ExpressionSpecification = [
      'match',
      ['geometry-type'],
      ['LineString', 'MultiLineString'],
      true,
      false,
    ];
    const pointFilter: ExpressionSpecification = ['==', ['geometry-type'], 'Point'];
    const specs: LayerStyleSpec[] = [
      {
        id: `${id}-casing`,
        type: 'line',
        filter: lineFilter,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': CASING[theme],
          'line-opacity': 0.6,
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3, 15, 8],
        },
      },
      {
        id: `${id}-line`,
        type: 'line',
        filter: lineFilter,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'colour'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.5, 15, 5],
        },
      },
      {
        id: `${id}-station`,
        type: 'circle',
        filter: pointFilter,
        paint: {
          'circle-color': STATION_FILL[theme],
          'circle-stroke-color': ['coalesce', ['get', 'colour'], defaultColour],
          'circle-stroke-width': 2,
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 3, 15, 6],
        },
      },
      {
        id: `${id}-label`,
        type: 'symbol',
        filter: pointFilter,
        minzoom: 13,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Medium'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 13, 11, 16, 13],
          'text-offset': [0, 1.1],
          'text-anchor': 'top',
          'text-optional': true,
        },
        paint: {
          'text-color': theme === 'dark' ? '#F2EFE8' : '#141414',
          'text-halo-color': HALO[theme],
          'text-halo-width': 1.5,
        },
      },
    ];
    return specs;
  }

  function popup(props: GeoJsonProperties, lang: Lang): string {
    if (isStationProps(props)) {
      const chips = props.lines
        .map((ref) => {
          const colour = colourByRef.get(ref) ?? defaultColour;
          return `<span class="chip" style="background:${escapeHtml(colour)}">${escapeHtml(ref)}</span>`;
        })
        .join('');
      const parts = [
        `<b>${escapeHtml(props.name)}</b><br>${chips}<br><small>${escapeHtml(props.network)}</small>`,
      ];

      const nearby = parkingByStation.get(props.name) ?? [];
      if (nearby.length > 0) {
        const items = nearby
          .map((p) => `<li>${escapeHtml(p.name)} · ${String(Math.round(p.distanceM))} m</li>`)
          .join('');
        parts.push(`<br><small>${escapeHtml(t('nearbyParking', lang))}</small><ul>${items}</ul>`);
      }

      const fare = fareHint(props.network, lang);
      if (fare) {
        parts.push(
          `${nearby.length > 0 ? '' : '<br>'}<small>${escapeHtml(t('fareHint', lang))}: ${escapeHtml(fare)}</small>`,
        );
      }

      return parts.join('');
    }
    const p = props as Partial<TransitLineProps> | null;
    const ref = p?.ref ?? '';
    const name = p?.name ?? '';
    const network = p?.network ?? '';
    return `<b>${escapeHtml(ref)}</b> · ${escapeHtml(name)}<br><small>${escapeHtml(network)}</small>`;
  }

  // Search index (Task A9): a line's `sub` is its own `ref` (e.g. "9C"), not the network, so
  // search.ts can match a typed ref exactly even when it isn't a prefix of the line's name.
  function searchable(feature: Feature): { name: string; sub?: string } | null {
    if (isLine(feature)) return { name: feature.properties.name, sub: feature.properties.ref };
    if (feature.geometry.type === 'Point' && isStationProps(feature.properties)) {
      return { name: feature.properties.name, sub: feature.properties.network };
    }
    return null;
  }

  return {
    id,
    group: 'transit',
    labelKey,
    defaultOn: DEFAULT_ON[id],
    data,
    layers,
    aboveLabels: (layerId) => layerId === `${id}-label`,
    popup,
    legend,
    searchable,
  };
}

function parse(raw: string): FeatureCollection {
  return JSON.parse(raw) as FeatureCollection;
}

export const MRT = transitDef('mrt', 'layerMrt', parse(mrtRaw));
export const LRT = transitDef('lrt', 'layerLrt', parse(lrtRaw));
export const KRL = transitDef('krl', 'layerKrl', parse(krlRaw));
export const TRANSJAKARTA = transitDef('transjakarta', 'layerTransjakarta', parse(transjakartaRaw));
export const TRANSIT_IDS: readonly TransitId[] = ['mrt', 'lrt', 'krl', 'transjakarta'];
