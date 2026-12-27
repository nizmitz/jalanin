// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createPartialResponse } from 'workbox-range-requests';

// Runs under Node's native fetch classes: jsdom's Response does not read the bodies of the Blobs
// workbox slices, so the 206 body would come back as "[object Blob]". Workbox only needs `self`.
vi.hoisted(() => {
  (globalThis as { self?: unknown }).self ??= globalThis;
});

// Pins Review Focus item 5: once a full 200 response for /jakarta.pmtiles is sitting in the
// basemap-v1 cache, workbox's RangeRequestsPlugin (via this same createPartialResponse helper)
// must turn a Range: request into a 206 slice — this is the actual mechanism src/sw.ts relies on.
describe('createPartialResponse', () => {
  it('slices a full 200 response into a 206 for the requested byte range', async () => {
    const bytes = Uint8Array.from({ length: 64 }, (_, i) => i);
    const full = new Response(bytes, {
      status: 200,
      headers: { 'Content-Type': 'application/octet-stream', 'Accept-Ranges': 'bytes' },
    });
    const request = new Request('https://example.test/jakarta.pmtiles', {
      headers: { Range: 'bytes=8-15' },
    });

    const partial = await createPartialResponse(request, full);

    expect(partial.status).toBe(206);
    expect(partial.headers.get('Content-Range')).toBe('bytes 8-15/64');
    const body = new Uint8Array(await partial.arrayBuffer());
    expect(body).toEqual(bytes.slice(8, 16));
  });
});
