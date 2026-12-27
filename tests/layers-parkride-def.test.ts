import { describe, expect, it } from 'vitest';
import { PARKRIDE } from '../src/layers/parkride';
import type { ParkRideProps } from '../src/types';

describe('PARKRIDE layer def', () => {
  it('has id parkride, group transit, defaultOn false', () => {
    expect(PARKRIDE.id).toBe('parkride');
    expect(PARKRIDE.group).toBe('transit');
    expect(PARKRIDE.defaultOn).toBe(false);
    expect(PARKRIDE.labelKey).toBe('layerParkRide');
  });

  it('prefixes every style layer id with parkride-', () => {
    for (const spec of PARKRIDE.layers('light')) {
      expect(spec.id.startsWith('parkride-')).toBe(true);
    }
  });

  it('colours official amber and osm grey via a match expression on kind', () => {
    const circle = PARKRIDE.layers('light').find((s) => s.id === 'parkride-circle');
    const colourExpr = (circle as { paint?: Record<string, unknown> }).paint?.['circle-color'];
    expect(colourExpr).toEqual(['match', ['get', 'kind'], 'official', '#E0951C', '#6B7A8F']);
  });

  it('legend has an official and an OSM entry', () => {
    expect(PARKRIDE.legend).toEqual([
      { colour: '#E0951C', labelKey: 'official' },
      { colour: '#6B7A8F', labelKey: 'osmSource' },
    ]);
  });

  describe('popup', () => {
    const base: ParkRideProps = {
      name: '<Evil> Park & Ride',
      kind: 'official',
      station: 'Terminal <Evil>',
      capacity: { mobil: 100, motor: 200 },
      tarif: 'Rp5.000',
      source: 'https://example.com',
      data_as_of: '2026-09-22',
    };

    it('escapes the name and station', () => {
      const html = PARKRIDE.popup?.(base, 'id');
      expect(html).not.toContain('<Evil>');
      expect(html).toContain('&lt;Evil&gt; Park &amp; Ride');
      expect(html).toContain('Terminal &lt;Evil&gt;');
    });

    it('includes capacity and tarif when present', () => {
      const html = PARKRIDE.popup?.(base, 'id') ?? '';
      expect(html).toContain('100');
      expect(html).toContain('200');
      expect(html).toContain('Rp5.000');
    });

    it('omits capacity/tarif when absent, and includes a source link when present', () => {
      const html = PARKRIDE.popup?.({ ...base, capacity: null, tarif: null }, 'id') ?? '';
      expect(html).not.toContain('undefined');
      expect(html).toContain('href="https://example.com"');
      expect(html).toContain('target="_blank"');
      expect(html).toContain('rel="noopener"');
    });
  });
});
