import './style.css';
import * as maplibregl from 'maplibre-gl';
import { registerSW } from 'virtual:pwa-register';
import { shouldShowNorth } from './compass';
import { dayKind, isGageActive, jakartaTime, verdict } from './gage';
import { HOLIDAYS } from './holidays';
import { addGageLayers, roadState, setGageState } from './gage-layer';
import { addUserLayers, bearingForFollow, startCompass, startWatch, updateUser } from './geo';
import { escapeHtml } from './html';
import { t } from './i18n';
import { createLayerManager } from './layers/manager';
import { TRANSIT_IDS } from './layers/transit';
import { mountLayerPanel } from './layers/panel';
import { getLayerDef, LAYERS } from './layers/registry';
import { addAttribution, applyTheme, createMap } from './map';
import { basemapCached, offlineSupported, prefetchBasemap, storageEstimate } from './offline';
import { createProximity } from './proximity';
import { buildIssueUrl } from './report';
import { GAGE_ROADS } from './roads';
import { buildIndex, search as searchIndex } from './search';
import { mountSearchSheet } from './search-sheet';
import { parseHash, serializeHash } from './share';
import {
  getLang,
  getLayers,
  getParity,
  getTheme,
  setLang,
  setLayer,
  setParity,
  setTheme,
  subscribe,
} from './store';
import { mountUi } from './ui';
import { mountAbout } from './about';
import { motionDuration } from './motion';
import { mountExemptionsSheet } from './exemptions-sheet';
import { APP_VERSION } from './version';
import { acquireWakeLock } from './wake';
import type { Fix } from './geo';
import type { MapLike } from './layers/types';
import type { SearchItem } from './search';
import type { Theme } from './theme';
import type { DayKind, Parity } from './gage';
import type { ReleaseWakeLock } from './wake';

const STATUS_POLL_MS = 30_000;
const OFFLINE_TOAST_MS = 3000;
// Never offer the ~80 MB basemap download if it would leave less than this much free.
const MIN_FREE_STORAGE_BYTES = 200 * 1024 * 1024;
// Task A8: how long to wait after the map stops moving before writing the new view into the URL
// hash — avoids rewriting history on every intermediate frame of a pan/zoom gesture.
const HASH_WRITE_DEBOUNCE_MS = 500;
const NORTH_EASE_MS = 400;
// Task A9: how a chosen search result frames the map — a corridor/road gets its whole extent
// fitted with room to breathe, a point (station, park & ride) gets centred at a fixed zoom.
const SEARCH_FIT_PADDING = 60;
const SEARCH_FIT_MAX_ZOOM = 16;
const SEARCH_POINT_ZOOM = 15;

const app = document.getElementById('app');
if (!app) throw new Error('missing #app element');

const mapEl = document.createElement('div');
mapEl.className = 'map';
mapEl.id = 'map'; // skip-link target (see index.html)
mapEl.tabIndex = -1; // focusable by the skip link without entering the tab order
const uiEl = document.createElement('div');
app.append(mapEl, uiEl);

let theme: Theme = getTheme();
let parity: Parity = getParity();
let lang = getLang();

document.documentElement.dataset.theme = theme;

const map = createMap(mapEl, theme);
addAttribution(map);

// Created before anything that might call its methods (style.load can fire as early as the next
// microtask once the map is constructed): applyGageVisibility() below calls ui.showAlert(), and
// nothing must be able to reach that call while `ui` is still in its temporal dead zone.
const ui = mountUi(uiEl, {
  initial: { parity, theme, lang },
  onParity(p) {
    parity = p;
    setParity(p);
    const { state, verdict: v, active, day } = currentState();
    setGageState(map, state);
    ui.setStatus(v, active, day);
    ui.setParity(p);
  },
  onFollow() {
    if (followOn) stopFollow();
    else startFollow();
  },
  onTheme() {
    theme = theme === 'dark' ? 'light' : 'dark';
    setTheme(theme);
    document.documentElement.dataset.theme = theme;
    applyTheme(map, theme);
    ui.setTheme(theme);
  },
  onAbout() {
    about.open();
  },
  onLang() {
    lang = lang === 'id' ? 'en' : 'id';
    setLang(lang);
    ui.setLang(lang);
    layerPanel.setLang(lang);
    about.setLang(lang);
    exemptionsSheet.setLang(lang);
    searchSheet.setLang(lang);
    const { verdict: v, active, day } = currentState();
    ui.setStatus(v, active, day);
  },
  onShare() {
    void shareCurrentUrl();
  },
  onNorth() {
    map.easeTo({ bearing: 0, pitch: 0, duration: motionDuration(NORTH_EASE_MS) });
  },
  onExemptions() {
    exemptionsSheet.open();
  },
});

const aboutEl = document.createElement('div');
app.append(aboutEl);
const about = mountAbout(aboutEl, {
  lang,
  version: APP_VERSION,
  onClose() {
    ui.layersButton.focus();
  },
  onExemptions() {
    exemptionsSheet.open();
  },
});

const exemptionsEl = document.createElement('div');
app.append(exemptionsEl);
const exemptionsSheet = mountExemptionsSheet(exemptionsEl, {
  lang,
  // The sheet restores focus to whichever control opened it; nothing to do here.
  onClose() {},
});

// The manager only ever sees maplibregl.Map through this narrow, hand-picked interface (see
// src/layers/types.ts) — cast once here rather than have every call site cast individually.
const layerManager = createLayerManager(map as unknown as MapLike, () => theme);

// Task A8: every id the layer store/panel know about, gage included — used both to validate an
// incoming share-URL hash and to decide which ids setLayer() must touch (on *and* off) so a
// shared link's layer set fully replaces whatever was already in localStorage.
const ALL_LAYER_IDS = LAYERS.map((def) => def.id);

// Applies a share-URL hash (Task A8): a view jump and/or a full layer-set replacement. Used both
// on first load and for a manually-edited/back-navigated hash (see the hashchange listener
// below). Never throws — parseHash() already guarantees that for malformed input.
function applyHash(hash: string): void {
  const parsed = parseHash(hash, ALL_LAYER_IDS);
  if (!parsed) return;
  if (parsed.view) {
    map.jumpTo({ center: [parsed.view.lon, parsed.view.lat], zoom: parsed.view.zoom });
  }
  if (parsed.layers) {
    const wanted = new Set(parsed.layers);
    for (const id of ALL_LAYER_IDS) setLayer(id, wanted.has(id));
  }
}

applyHash(location.hash);

// Gage predates the generic layer system (src/gage-layer.ts), so its on/off state is tracked
// here rather than going through the manager; proximity alerts must stay off while it's hidden.
let gageVisible = getLayers().has('gage');

function nonGageLayers(): Set<string> {
  const enabled = new Set(getLayers());
  enabled.delete('gage');
  return enabled;
}

function applyGageVisibility(on: boolean): void {
  const wasOn = gageVisible;
  gageVisible = on;
  const visibility = on ? 'visible' : 'none';
  if (map.getLayer('gage-casing')) map.setLayoutProperty('gage-casing', 'visibility', visibility);
  if (map.getLayer('gage-line')) map.setLayoutProperty('gage-line', 'visibility', visibility);
  if (!on && wasOn) {
    // Turning gage off mid-approach must not let it silently fire "entered" again the moment
    // it's re-enabled without the user having actually left and re-entered the road.
    proximity.reset();
    ui.showAlert(null);
  }
}

function currentState(): {
  state: ReturnType<typeof roadState>;
  verdict: ReturnType<typeof verdict>;
  active: boolean;
  day: DayKind;
} {
  const now = new Date();
  const v = verdict(parity, now, HOLIDAYS);
  const active = isGageActive(now, HOLIDAYS);
  const day = dayKind(jakartaTime(now), HOLIDAYS);
  return { state: roadState(v, active), verdict: v, active, day };
}

let lastFix: Fix | null = null;
let lastBearing: number | null = null;

// 'style.load' fires for the initial style and after every applyTheme().
map.on('style.load', () => {
  addGageLayers(map, currentState().state, theme);
  addUserLayers(map);
  // Layers are re-created empty by the addSource above; repaint the last known fix so the
  // user's dot/heading/accuracy circle don't vanish across a theme change.
  if (lastFix) updateUser(map, lastFix, lastBearing);
  applyGageVisibility(gageVisible);
  // onStyleLoad() re-adds only whatever was enabled before this reset (a toggled-off layer must
  // not come back just because the theme changed); apply() then folds in anything the user
  // enabled since the manager was created (e.g. on the very first load).
  void layerManager
    .onStyleLoad()
    .then(() => layerManager.apply(nonGageLayers()))
    .then(syncBasemapStations);
});

let followOn = false;
let followSession = 0;
let stopWatch: (() => void) | null = null;
let stopCompass: (() => void) | null = null;
let releaseWakeLock: ReleaseWakeLock | null = null;
let prevFix: Fix | null = null;
let compassHeading: number | null = null;
const proximity = createProximity();

function onGpsError(e: GeolocationPositionError): void {
  // TIMEOUT and POSITION_UNAVAILABLE are transient (tunnel, cold fix, momentary signal loss) —
  // the watch keeps running and will report a good fix again on its own. Only a denied
  // permission is fatal: the watch will never produce a fix, so stop and tell the user.
  if (e.code === e.PERMISSION_DENIED) {
    ui.showAlert(t('gpsDenied', lang));
    stopFollow();
  }
}

function onFix(f: Fix): void {
  // GPS heading/movement wins; the iOS compass fallback only fills in while stationary.
  const bearing = bearingForFollow(f, prevFix) ?? compassHeading;
  prevFix = f;
  lastFix = f;
  lastBearing = bearing;
  updateUser(map, f, bearing);

  if (followOn) {
    map.easeTo({
      center: [f.lon, f.lat],
      bearing: bearing ?? map.getBearing(),
      pitch: 45,
      zoom: Math.max(map.getZoom(), 15),
      duration: motionDuration(500),
    });
  }

  // Proximity alerts are gage-only and must stay silent while the layer itself is hidden.
  if (!gageVisible) return;

  const blocked = currentState().state === 'blocked';
  const { entered, inside } = proximity.update(f, blocked, GAGE_ROADS);
  if (entered) {
    ui.showAlert(t('alertEnter', lang).replace('{road}', entered.name));
    // lib.dom types navigator.vibrate as always present; not every browser implements it
    // (notably desktop Safari/Firefox), so feature-detect for real.
    if (typeof navigator.vibrate === 'function') navigator.vibrate([200, 100, 200]);
  } else if (inside === null) {
    ui.showAlert(null);
  }
}

function stopFollow(): void {
  followOn = false;
  followSession++; // invalidates any acquireWakeLock() promise still in flight from this session
  ui.setFollow(false);
  stopWatch?.();
  stopWatch = null;
  stopCompass?.();
  stopCompass = null;
  compassHeading = null;
  prevFix = null;
  releaseWakeLock?.();
  releaseWakeLock = null;
}

// Called synchronously from the follow button's click handler so the iOS compass permission
// prompt (which requires a user gesture) fires when startCompass calls requestPermission().
function startFollow(): void {
  followOn = true;
  followSession++;
  const session = followSession;
  ui.setFollow(true);
  stopWatch = startWatch(onFix, onGpsError);
  stopCompass = startCompass((heading) => {
    compassHeading = heading;
  });
  void acquireWakeLock().then((release) => {
    // If follow was stopped (or restarted) before the lock finished acquiring, this session is
    // stale: release the lock immediately instead of leaking it into the new session's state.
    if (session !== followSession) {
      release();
      return;
    }
    releaseWakeLock = release;
  });
}

// Drag cancels follow mode, but only while it's active (a plain map drag shouldn't be affected).
map.on('dragstart', () => {
  if (followOn) stopFollow();
});

// North/compass FAB (Task A8): visible only once the map is rotated or tilted away from its
// default north-up, flat view; its icon rotates to keep pointing at true north.
function updateCompass(): void {
  const bearing = map.getBearing();
  ui.setCompass(bearing, shouldShowNorth(bearing, map.getPitch()));
}
map.on('rotate', updateCompass);
map.on('pitchend', updateCompass);
map.on('moveend', updateCompass);
updateCompass();

// Share URL hash (Task A8): keeps `location.hash` in sync with the current view + layer set via
// `history.replaceState` (never pushState, so it never pollutes back/forward), debounced on
// 'moveend' so a pan/zoom gesture doesn't rewrite history on every frame.
function currentHash(): string {
  const center = map.getCenter();
  return serializeHash({ zoom: map.getZoom(), lat: center.lat, lon: center.lng }, [...getLayers()]);
}

function writeHash(): void {
  const hash = currentHash();
  if (hash === location.hash) return;
  history.replaceState(null, '', location.pathname + location.search + hash);
}

let hashWriteTimer: ReturnType<typeof setTimeout> | null = null;
map.on('moveend', () => {
  if (hashWriteTimer !== null) clearTimeout(hashWriteTimer);
  hashWriteTimer = setTimeout(writeHash, HASH_WRITE_DEBOUNCE_MS);
});

// replaceState() does not fire hashchange, so every event here is real navigation (manual edit,
// back/forward) and is applied. A pending debounced write is cancelled first: the user's
// navigation wins over a stale camera position.
window.addEventListener('hashchange', () => {
  if (hashWriteTimer !== null) {
    clearTimeout(hashWriteTimer);
    hashWriteTimer = null;
  }
  applyHash(location.hash);
});

function buildShareUrl(): string {
  const hash = currentHash();
  return `${location.origin}${location.pathname}${hash}`;
}

async function shareCurrentUrl(): Promise<void> {
  const url = buildShareUrl();
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ url });
      return;
    } catch (err) {
      // User closed the share sheet: leave their clipboard alone.
      if (err instanceof DOMException && err.name === 'AbortError') return;
      // The platform rejected it — fall through to clipboard.
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    ui.showToast(t('shareCopied', lang));
    return;
  } catch {
    // No clipboard access (e.g. insecure context, permission denied) — last resort: show the
    // link itself so the user can select/copy it manually. Never throw out of here.
  }
  ui.showToast(url);
}

// `getLayers()` returns the store's own Set instance, mutated in place by setLayer() — the panel
// always reads current state from it, so there's nothing extra to push on toggle besides the
// store write itself.
const layerPanel = mountLayerPanel(uiEl, {
  lang,
  enabled: getLayers(),
  defs: LAYERS,
  onToggle(id, on) {
    setLayer(id, on);
  },
  onClose() {
    // Nothing else to do: closing just hides the sheet and returns focus.
  },
});

ui.layersButton.addEventListener('click', () => {
  ui.closeMore();
  layerPanel.open();
});

// Search (Task A9): layer data only, never a geocoder — the sheet's own copy says so. Choosing a
// result enables its layer if it was off, frames the map on it, then opens that feature's own
// popup the same way tapping it on the map would.
function reportLinkHtml(
  layerId: string,
  name: string | undefined,
  lon: number,
  lat: number,
): string {
  const url = buildIssueUrl({
    layer: layerId,
    ...(name ? { name } : {}),
    lat: Number(lat.toFixed(5)),
    lon: Number(lon.toFixed(5)),
    version: APP_VERSION,
  });
  return `<br><a class="report" href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(t('reportData', lang))}</a>`;
}

function chooseSearchResult(item: SearchItem): void {
  setLayer(item.layerId, true);

  if (item.bbox) {
    map.fitBounds(item.bbox, {
      padding: SEARCH_FIT_PADDING,
      maxZoom: SEARCH_FIT_MAX_ZOOM,
      duration: motionDuration(600),
    });
  } else {
    map.easeTo({
      center: [item.lon, item.lat],
      zoom: SEARCH_POINT_ZOOM,
      duration: motionDuration(600),
    });
  }

  const def = getLayerDef(item.layerId);
  if (!def?.popup) return;
  const popup = def.popup;
  // fitBounds/easeTo above haven't necessarily finished (or even started) painting the tile the
  // feature lives on yet; 'idle' fires once the map has settled and rendered, so the feature is
  // actually there to query.
  map.once('idle', () => {
    const point = map.project([item.lon, item.lat]);
    const candidateLayers = map
      .getStyle()
      .layers.filter((l) => l.id.startsWith(`${item.layerId}-`))
      .map((l) => l.id);
    if (candidateLayers.length === 0) return;
    const feature = map.queryRenderedFeatures(point, { layers: candidateLayers })[0];
    if (!feature) return;
    const name = typeof feature.properties.name === 'string' ? feature.properties.name : undefined;
    new maplibregl.Popup()
      .setLngLat([item.lon, item.lat])
      .setHTML(
        popup(feature.properties, lang) + reportLinkHtml(item.layerId, name, item.lon, item.lat),
      )
      .addTo(map);
  });
}

const searchEl = document.createElement('div');
app.append(searchEl);
const searchSheet = mountSearchSheet(searchEl, {
  lang,
  search(query) {
    return searchIndex(buildIndex(), query);
  },
  onChoose(item) {
    chooseSearchResult(item);
  },
  onClose() {},
});

ui.searchButton.addEventListener('click', () => {
  ui.closeMore();
  searchSheet.open();
});

// Keeps the map in sync with layer toggles made through the panel (or any other future writer of
// the store), independent of where the write happened.
// Our transit layers replace the basemap's own station POIs while any of them is on.
function syncBasemapStations(): void {
  const on = TRANSIT_IDS.some((id) => getLayers().has(id));
  layerManager.hideBasemapStations(on);
}

subscribe(() => {
  applyGageVisibility(getLayers().has('gage'));
  void layerManager.apply(nonGageLayers()).then(syncBasemapStations);
  // Covers every store write, not just layer toggles, but writeHash() is a cheap no-op unless
  // the serialized hash actually differs from what's already in the URL.
  writeHash();
});

{
  const { verdict: v, active, day } = currentState();
  ui.setStatus(v, active, day);
}

setInterval(() => {
  const { state, verdict: v, active, day } = currentState();
  setGageState(map, state);
  ui.setStatus(v, active, day);
}, STATUS_POLL_MS);

registerSW({
  onOfflineReady() {
    // Only claim the map is offline-ready if the basemap has actually been prefetched — the
    // precached shell alone (index.html/js/css/icons) is a much weaker guarantee.
    void basemapCached().then((cached) => {
      ui.showToast(cached ? t('offlineReady', lang) : t('shellReady', lang));
    });
  },
});

function makeDownloadButton(onClick: () => void): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'offline-banner__btn';
  btn.textContent = t('downloadMap', lang);
  btn.addEventListener('click', () => {
    // Double-click guard: disable immediately so a second click can't start a second
    // concurrent prefetch before the first re-render removes this button from the banner.
    btn.disabled = true;
    onClick();
  });
  return btn;
}

function renderDownloadPrompt(banner: HTMLElement): void {
  banner.replaceChildren(makeDownloadButton(() => void runDownload(banner)));
}

async function runDownload(banner: HTMLElement): Promise<void> {
  const progress = document.createElement('span');
  progress.textContent = t('downloading', lang);
  banner.replaceChildren(progress);
  try {
    await prefetchBasemap((pct) => {
      progress.textContent = `${t('downloading', lang)} ${String(pct)}%`;
    });
    progress.textContent = t('mapReady', lang);
    setTimeout(() => {
      banner.hidden = true;
      banner.replaceChildren();
    }, OFFLINE_TOAST_MS);
  } catch {
    // Keep the failure text visible alongside the retry button, rather than a fresh render
    // that wipes it: the user should see *why* there's a button again.
    progress.textContent = t('downloadFailed', lang);
    banner.append(makeDownloadButton(() => void runDownload(banner)));
  }
}

// First-launch offline banner: offered once (until the basemap is cached), and only when there
// is enough free storage headroom for it — see Review Focus item 5 / Task 11.
void (async function setupOfflineBanner(): Promise<void> {
  const banner = ui.offlineBanner;
  try {
    if (!offlineSupported()) return;
    if (await basemapCached()) return;

    const { usage, quota } = await storageEstimate();
    if (quota > 0 && quota - usage < MIN_FREE_STORAGE_BYTES) {
      banner.textContent = t('storageLow', lang);
      banner.hidden = false;
      return;
    }

    renderDownloadPrompt(banner);
    banner.hidden = false;
  } catch {
    banner.textContent = t('downloadFailed', lang);
    banner.hidden = false;
  }
})();
