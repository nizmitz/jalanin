// URL hash for sharing the current view + layer set (Task A8, Review Focus 4): format
// `#map=<zoom>/<lat>/<lon>&layers=a,b`. main.ts applies a parsed hash on load and keeps the hash
// in sync on 'moveend'/layer changes via history.replaceState. Every input here — a hand-typed
// URL, an old link, a bookmark — is untrusted, so nothing below may throw: a malformed segment is
// dropped and parsing continues, never raising.

export interface HashView {
  zoom: number;
  lat: number;
  lon: number;
}

export interface ParsedHash {
  view?: HashView;
  layers?: string[];
}

const ZOOM_MIN = 0;
const ZOOM_MAX = 24;
const MAP_SEGMENT_RE = /^map=(-?[\d.]+)\/(-?[\d.]+)\/(-?[\d.]+)$/;

function round(n: number, dp: number): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

function parseMapSegment(segment: string): HashView | null {
  const m = MAP_SEGMENT_RE.exec(segment);
  if (!m) return null;
  const zoom = Number(m[1]);
  const lat = Number(m[2]);
  const lon = Number(m[3]);
  if (!Number.isFinite(zoom) || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (zoom < ZOOM_MIN || zoom > ZOOM_MAX) return null;
  if (lat < -90 || lat > 90) return null;
  if (lon < -180 || lon > 180) return null;
  return { zoom: round(zoom, 2), lat: round(lat, 5), lon: round(lon, 5) };
}

function safeDecode(component: string): string | null {
  try {
    return decodeURIComponent(component);
  } catch {
    return null;
  }
}

// `layers=` (empty) means "everything off" and round-trips as such; a non-empty segment that
// yields no usable id is treated as corrupt and dropped, so a mangled URL can't silently wipe
// the recipient's layers.
function parseLayersSegment(segment: string, knownLayers?: readonly string[]): string[] | null {
  const raw = segment.slice('layers='.length);
  if (raw.length === 0) return [];
  const ids = raw
    .split(',')
    .map((s) => safeDecode(s))
    .filter((s): s is string => s !== null && s.length > 0);
  const allowed = knownLayers ? new Set(knownLayers) : null;
  const usable = allowed ? ids.filter((id) => allowed.has(id)) : ids;
  return usable.length > 0 ? usable : null;
}

// Never throws: any segment it can't make sense of is simply dropped rather than surfacing an
// error, since this reads directly from `location.hash` — user-editable, bookmarkable input.
export function parseHash(hash: string, knownLayers?: readonly string[]): ParsedHash | null {
  if (typeof hash !== 'string') return null;
  const trimmed = hash.startsWith('#') ? hash.slice(1) : hash;
  if (trimmed.length === 0) return null;

  const result: ParsedHash = {};
  for (const segment of trimmed.split('&')) {
    if (segment.startsWith('map=')) {
      const view = parseMapSegment(segment);
      if (view) result.view = view;
    } else if (segment.startsWith('layers=')) {
      const layers = parseLayersSegment(segment, knownLayers);
      if (layers) result.layers = layers;
    }
  }
  if (result.view === undefined && result.layers === undefined) return null;
  return result;
}

export function serializeHash(
  view: HashView | null | undefined,
  layers: readonly string[] | null | undefined,
): string {
  const segments: string[] = [];
  if (
    view &&
    Number.isFinite(view.zoom) &&
    Number.isFinite(view.lat) &&
    Number.isFinite(view.lon)
  ) {
    const zoom = round(view.zoom, 2).toFixed(2);
    const lat = round(view.lat, 5).toFixed(5);
    const lon = round(view.lon, 5).toFixed(5);
    segments.push(`map=${zoom}/${lat}/${lon}`);
  }
  if (layers) {
    // An empty list is meaningful: it says "no layers on", not "unspecified".
    segments.push(`layers=${layers.map(encodeURIComponent).join(',')}`);
  }
  return segments.length > 0 ? `#${segments.join('&')}` : '';
}
