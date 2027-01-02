# Jalanin

A mobile-first, offline-capable map for driving in Jakarta: the 25 "ganjil-genap"
(odd-even) roads, plus MRT, LRT, KRL and Transjakarta lines and stations. Shows whether
each gage road is restricted right now, follows your GPS with heading-up rotation, and
warns you 30 m before entering a gage road during active hours. Runs entirely in the
browser -- no backend, no accounts, no tracking.

## Layers

| Layer                          | Source                                   | Rebuild        |
| ------------------------------ | ---------------------------------------- | -------------- |
| Gage (odd-even)                | OSM road geometry + curated 25-road list | `make gage`    |
| MRT / LRT / KRL / Transjakarta | OSM `route_master` relations             | `make transit` |

Every layer file records the date its contents were captured; the about sheet lists them
and flags anything older than 180 days, and a quarterly workflow opens a review issue.

Built with MapLibre GL JS on a self-hosted PMTiles basemap (Protomaps), so the whole
map works offline once installed as a PWA.

## Dev setup

```sh
make basemap   # downloads jakarta.pmtiles + basemap-assets into public/ (gitignored)
npm ci
npm run dev
```

Other scripts: `npm run build`, `npm run preview`, `npm run lint`, `npm run typecheck`,
`npm test`.

## Updating the data

Data is not fetched at runtime -- it is versioned in the repo and rebuilt on demand:

- **Roads** (`data/sources/gage.json`, `data/gage.geojson`): if the official 25-road list
  changes, edit `data/sources/gage.json` then run `make gage` (`scripts/fetch-osm.ts` +
  `scripts/build-gage.ts`) to regenerate `data/gage.geojson`.
- **Hours** (`src/gage.ts`, `HOURS`): edit directly if the gage time windows change.
- **Holidays** (`src/data/holidays-<year>.json`): add next year's holiday list before
  January 1 and wire it into `src/holidays.ts`.
- **Transit** (`data/sources/transit.json`, `data/layers/*.geojson`): run `make transit`
  to refetch route masters from OSM and rebuild the four layer files.

Rebuild scripts stamp `data_as_of` themselves. After any data change run `npm test`
(the layer tests assert size caps and feature counts) and re-deploy.

## Deploy

`maps.nizmitz.com` runs on Cloudflare Workers (free plan):

- Static bundle (`dist/`) served as Worker static assets, headers from `public/_headers`.
- `jakarta.pmtiles` (over the 25 MiB static-asset limit) lives in R2 bucket `jalanin-basemap`;
  `worker/index.ts` serves it with Range support. `/healthz` is answered by the Worker too.

Push to `main` runs `.github/workflows/deploy.yml`: tests, build, upload the basemap from the
`basemap-latest` release to R2, `wrangler deploy`. The monthly `pmtiles` workflow dispatches it
after refreshing the basemap. It runs in the `production` environment (deployable from `main` only), which holds secret
`CLOUDFLARE_API_TOKEN` (Workers Scripts, Workers R2 Storage, Workers Routes: Edit; Zone DNS:
Edit on `nizmitz.com`) and variable `CLOUDFLARE_ACCOUNT_ID`.

Manual deploy: `npx wrangler login && npm run deploy`. Local Worker preview:

```sh
npx wrangler r2 object put jalanin-basemap/jakarta.pmtiles --file public/jakarta.pmtiles --local
npm run preview:cf
```

`*.workers.dev` is disabled (some Indonesian ISPs block it); the custom domain is the only URL.
