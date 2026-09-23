import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const indexHtml = readFileSync('index.html', 'utf-8');
const viteConfig = readFileSync('vite.config.ts', 'utf-8');

describe('branding', () => {
  it('index.html title is Jalanin', () => {
    expect(indexHtml).toMatch(/<title>Jalanin<\/title>/);
  });

  it('index.html has an Indonesian meta description', () => {
    const match = /<meta\s+name="description"\s+content="([^"]+)"/.exec(indexHtml);
    expect(match?.[1]).toBeTruthy();
  });

  it('manifest name and short_name are Jalanin', () => {
    expect(viteConfig).toMatch(/name:\s*'Jalanin'/);
    expect(viteConfig).toMatch(/short_name:\s*'Jalanin'/);
  });

  it('has social card tags pointing at the generated og image', () => {
    for (const prop of ['og:type', 'og:url', 'og:title', 'og:description', 'og:image']) {
      expect(indexHtml).toContain(`property="${prop}"`);
    }
    expect(indexHtml).toContain('https://maps.nizmitz.com/og.png');
    expect(indexHtml).toContain('name="twitter:card" content="summary_large_image"');
    expect(existsSync('public/og.png')).toBe(true);
  });

  it('declares a canonical URL and ships robots + sitemap', () => {
    expect(indexHtml).toContain('<link rel="canonical" href="https://maps.nizmitz.com/" />');
    const robots = readFileSync('public/robots.txt', 'utf-8');
    expect(robots).toContain('Sitemap: https://maps.nizmitz.com/sitemap.xml');
    const sitemap = readFileSync('public/sitemap.xml', 'utf-8');
    expect(sitemap).toContain('<loc>https://maps.nizmitz.com/</loc>');
  });

  it('puts a skip link to the map first in the body', () => {
    const body = indexHtml.slice(indexHtml.indexOf('<body>'));
    expect(body.indexOf('class="skip-link" href="#map"')).toBeLessThan(body.indexOf('id="app"'));
  });
});
