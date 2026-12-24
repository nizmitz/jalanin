// Cloudflare Worker in front of the static bundle (served by the ASSETS binding from dist/).
// It only runs for the paths listed in wrangler.jsonc `assets.run_worker_first`:
//   /healthz          -- liveness probe
//   /jakarta.pmtiles  -- the ~80 MB basemap, too big for static assets (25 MiB per-file cap),
//                        so it lives in R2 and is served here with Range support for PMTiles.
// Everything else (and the security/cache headers for it) comes from dist/ and public/_headers.

interface Env {
  ASSETS: Fetcher;
  BASEMAP: R2Bucket;
}

import { parseRange } from './range';

const BASEMAP_KEY = 'jakarta.pmtiles';

// Keep in sync with public/_headers (`/*` block).
const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(self), camera=(), microphone=()',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; worker-src 'self' blob:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; frame-ancestors 'none'",
};

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/healthz') return text(200, 'ok\n');
    if (pathname === '/jakarta.pmtiles') return serveBasemap(request, env);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

function text(status: number, body: string, extra: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8', ...extra },
  });
}

function basemapHeaders(object: R2Object): Headers {
  const headers = new Headers(SECURITY_HEADERS);
  headers.set('Content-Type', 'application/octet-stream');
  headers.set('Cache-Control', 'public, max-age=2592000');
  headers.set('Accept-Ranges', 'bytes');
  headers.set('ETag', object.httpEtag);
  headers.set('Last-Modified', object.uploaded.toUTCString());
  return headers;
}

async function serveBasemap(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return text(405, 'method not allowed\n', { Allow: 'GET, HEAD' });
  }

  if (request.method === 'HEAD') {
    const head = await env.BASEMAP.head(BASEMAP_KEY);
    if (head === null) return text(404, 'not found\n');
    const headers = basemapHeaders(head);
    headers.set('Content-Length', String(head.size));
    return new Response(null, { status: 200, headers });
  }

  // R2's own Range-header parsing doesn't report the resolved offsets back (object.range came
  // back unusable in testing), so parse the header here against the object's real size.
  const rangeHeader = request.headers.get('Range');
  let range: { offset: number; length: number } | null = null;
  if (rangeHeader !== null) {
    const head = await env.BASEMAP.head(BASEMAP_KEY);
    if (head === null) return text(404, 'not found\n');
    const parsed = parseRange(rangeHeader, head.size);
    if (parsed === 'unsatisfiable') {
      return text(416, 'range not satisfiable\n', {
        'Content-Range': `bytes */${String(head.size)}`,
      });
    }
    range = parsed;
  }

  const object = await env.BASEMAP.get(BASEMAP_KEY, {
    onlyIf: request.headers,
    ...(range !== null ? { range } : {}),
  });
  if (object === null) return text(404, 'not found\n');

  const headers = basemapHeaders(object);

  // Precondition failed (If-None-Match / If-Modified-Since matched, or If-Match failed):
  // R2 returns metadata without a body.
  if (!('body' in object)) {
    const notModified =
      request.headers.has('If-None-Match') || request.headers.has('If-Modified-Since');
    return new Response(null, { status: notModified ? 304 : 412, headers });
  }

  if (range !== null) {
    headers.set('Content-Length', String(range.length));
    headers.set(
      'Content-Range',
      `bytes ${String(range.offset)}-${String(range.offset + range.length - 1)}/${String(object.size)}`,
    );
    return new Response(object.body, { status: 206, headers });
  }
  headers.set('Content-Length', String(object.size));
  return new Response(object.body, { status: 200, headers });
}
