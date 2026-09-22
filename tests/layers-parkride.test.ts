import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { FeatureCollection, Point } from 'geojson';
import type { ParkRideProps } from '../src/types';

type ParkRideFc = FeatureCollection<Point, ParkRideProps> & {
  properties: { data_as_of: string; source: string[] };
};

function load(): ParkRideFc {
  return JSON.parse(readFileSync('data/layers/parkride.geojson', 'utf8')) as ParkRideFc;
}

const MAX_BYTES = 150_000;
const MAX_OSM = 400;

describe('parkride.geojson', () => {
  const fc = load();
  const official = fc.features.filter((f) => f.properties.kind === 'official');
  const osm = fc.features.filter((f) => f.properties.kind === 'osm');

  it(`is at most ${String(MAX_BYTES)} bytes`, () => {
    expect(statSync('data/layers/parkride.geojson').size).toBeLessThanOrEqual(MAX_BYTES);
  });

  it('has a data_as_of date and at least one source URL', () => {
    expect(fc.properties.data_as_of).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(fc.properties.source.length).toBeGreaterThan(0);
  });

  it('has at least 5 official entries', () => {
    expect(official.length).toBeGreaterThanOrEqual(5);
  });

  it('every official entry has a source URL', () => {
    for (const f of official) {
      expect(f.properties.source, JSON.stringify(f.properties)).toBeTruthy();
    }
  });

  it('has at most 400 OSM entries', () => {
    expect(osm.length).toBeLessThanOrEqual(MAX_OSM);
  });

  it('every feature has a non-empty name, station, and data_as_of', () => {
    for (const f of fc.features) {
      expect(f.properties.name.length).toBeGreaterThan(0);
      expect(f.properties.station.length).toBeGreaterThan(0);
      expect(f.properties.data_as_of).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('every kind is official or osm', () => {
    for (const f of fc.features) {
      expect(['official', 'osm']).toContain(f.properties.kind);
    }
  });
});
