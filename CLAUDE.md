# Jalanin

Mobile-first static PWA (Vite + TS, MapLibre GL JS + PMTiles) for driving in Jakarta:
the 25 ganjil-genap roads plus MRT/LRT/KRL/Transjakarta layers. No backend; deployed as
a static bundle on Cloudflare Workers (static assets + R2 for the basemap).

Layers are declared in `src/layers/registry.ts` (`LayerDef`) and added to the map by
`src/layers/manager.ts`, which survives style reloads and injects each layer's source.
Data files live in `data/layers/`, rebuilt from `data/sources/*.json` recipes.

## Commands

- `npm ci` -- install
- `make basemap` -- fetch PMTiles + basemap assets into `public/` (gitignored, CI-only otherwise)
- `npm run dev` / `npm run build` / `npm run preview`
- `npm run lint` / `npm run typecheck` / `npm test`
- `pre-commit run --all-files` before every commit

## Data as of

Rules and geometry are manually curated, not scraped live:

- `src/gage.ts` `HOURS` -- gage hour windows (WIB); edit here if Pergub changes them.
- `src/data/holidays-<year>.json` -- yearly holiday list; add a new year's file and wire it up
  in `src/holidays.ts` before Jan 1.
- `data/sources/gage.json` / `data/gage.geojson` -- the 25 road geometries; regenerate via
  `make gage` (`scripts/fetch-osm.ts` + `scripts/build-gage.ts`) if a road list changes.
- `data/sources/transit.json` / `data/layers/*.geojson` -- MRT/LRT/KRL/Transjakarta;
  regenerate via `make transit`. Keep every layer file under 350 KB (tests enforce it).
- `npx tsx scripts/list-data-as-of.ts` prints each data file's capture date.

## Deploy

`maps.nizmitz.com` is a Cloudflare Worker (`wrangler.jsonc`, `worker/index.ts`). Static files come
from `dist/` with headers from `public/_headers`; `/jakarta.pmtiles` (over the 25 MiB asset limit)
is served from R2 bucket `jalanin-basemap` with Range support. Keep the CSP in `public/_headers`
and `worker/index.ts` in sync. Push to `main` deploys via `.github/workflows/deploy.yml`; manual:
`npm run deploy`. Local: `npm run preview:cf` (needs the basemap in local R2, see README).
