import type { Feature, FeatureCollection, GeoJsonProperties } from 'geojson';
import type { ExpressionSpecification } from 'maplibre-gl';
import parkrideRaw from '../../data/layers/parkride.geojson?raw';
import { escapeHtml } from '../html';
import { t } from '../i18n';
import type { Lang } from '../i18n';
import type { ParkRideProps } from '../types';
import type { LayerDef, LayerStyleSpec } from './types';

// Official Dishub DKI park & ride vs. an OSM-sourced parking lot near a station — same colours
// as the legend below. Amber signals "official/curated", grey signals "community-mapped".
const OFFICIAL_COLOUR = '#E0951C';
const OSM_COLOUR = '#6B7A8F';

const KIND_COLOUR_EXPR: ExpressionSpecification = [
  'match',
  ['get', 'kind'],
  'official',
  OFFICIAL_COLOUR,
  OSM_COLOUR,
];

// A circle + a "P" glyph rather than a generated canvas sprite (map.addImage): no runtime image
// generation to test or race against style.load, and the two-layer approach is exercised the
// same way the rest of this codebase tests style layers (see transitDef).
function layers(): LayerStyleSpec[] {
  return [
    {
      id: 'parkride-circle',
      type: 'circle',
      paint: {
        'circle-color': KIND_COLOUR_EXPR,
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 7, 16, 11],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 1.5,
      },
    },
    {
      id: 'parkride-p',
      type: 'symbol',
      layout: {
        'text-field': 'P',
        'text-font': ['Noto Sans Medium'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 12, 9, 16, 13],
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: {
        'text-color': '#ffffff',
      },
    },
    {
      id: 'parkride-label',
      type: 'symbol',
      minzoom: 14,
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Medium'],
        'text-size': 11,
        'text-offset': [0, 1.1],
        'text-anchor': 'top',
        'text-optional': true,
      },
      paint: {
        'text-color': '#141414',
        'text-halo-color': 'rgba(255,255,255,0.85)',
        'text-halo-width': 1.2,
      },
    },
  ];
}

function isParkRideProps(p: GeoJsonProperties): p is ParkRideProps {
  return p !== null && typeof (p as { kind?: unknown }).kind === 'string';
}

function popup(props: GeoJsonProperties, lang: Lang): string {
  if (!isParkRideProps(props)) return '';
  const parts = [
    `<b>${escapeHtml(props.name)}</b>`,
    `<br><small>${escapeHtml(props.station)}</small>`,
  ];
  if (props.capacity) {
    parts.push(
      `<br>${escapeHtml(t('capacity', lang))}: ${String(props.capacity.mobil)} ${escapeHtml(
        lang === 'id' ? 'mobil' : 'cars',
      )}, ${String(props.capacity.motor)} ${escapeHtml(lang === 'id' ? 'motor' : 'motorcycles')}`,
    );
  }
  if (props.tarif) {
    parts.push(`<br>${escapeHtml(t('tarif', lang))}: ${escapeHtml(props.tarif)}`);
  }
  if (props.source) {
    parts.push(
      `<br><a href="${escapeHtml(props.source)}" target="_blank" rel="noopener">${escapeHtml(
        t('sourceLink', lang),
      )}</a>`,
    );
  }
  return parts.join('');
}

function parse(raw: string): FeatureCollection {
  return JSON.parse(raw) as FeatureCollection;
}

// Search index (Task A9): `sub` is the station it serves, so a result reads e.g. "Parkir Blok M
// · Blok M".
function searchable(feature: Feature): { name: string; sub?: string } | null {
  if (!isParkRideProps(feature.properties)) return null;
  return { name: feature.properties.name, sub: feature.properties.station };
}

export const PARKRIDE: LayerDef = {
  id: 'parkride',
  group: 'transit',
  labelKey: 'layerParkRide',
  defaultOn: false,
  data: parse(parkrideRaw),
  layers,
  popup,
  searchable,
  legend: [
    { colour: OFFICIAL_COLOUR, labelKey: 'official' },
    { colour: OSM_COLOUR, labelKey: 'osmSource' },
  ],
};
