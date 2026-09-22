import { describe, expect, it } from 'vitest';
import {
  isDuplicateOfCurated,
  metresBetween,
  nearestStation,
  type CuratedPoint,
  type StationPoint,
} from '../scripts/build-parkride.ts';

describe('metresBetween', () => {
  it('is ~0 for the same point', () => {
    expect(metresBetween(106.8, -6.2, 106.8, -6.2)).toBeCloseTo(0, 3);
  });
  it('is roughly 111 km per degree of latitude', () => {
    expect(metresBetween(106.8, -6.2, 106.8, -6.21)).toBeCloseTo(1113, -1);
  });
});

describe('nearestStation', () => {
  const stations: StationPoint[] = [
    { name: 'A', lon: 106.8, lat: -6.2 },
    { name: 'B', lon: 106.81, lat: -6.21 },
  ];
  it('returns the closest station within range', () => {
    expect(nearestStation(106.8001, -6.2001, stations, 300)?.name).toBe('A');
  });
  it('returns null when nothing is within range', () => {
    expect(nearestStation(107.5, -6.5, stations, 300)).toBeNull();
  });
});

describe('isDuplicateOfCurated', () => {
  const curated: CuratedPoint[] = [
    { id: 'kalideres', name: 'Park & Ride Kalideres', lat: -6.15452, lon: 106.70585 },
  ];
  it('matches on normalised name regardless of case/diacritics', () => {
    expect(isDuplicateOfCurated('park & ride kalideres', 106.9, -6.9, curated, 150)).toBe(true);
  });
  it('matches when within the distance threshold even with a different name', () => {
    expect(isDuplicateOfCurated('Parkir Umum', 106.70586, -6.15453, curated, 150)).toBe(true);
  });
  it('does not match a different name far away', () => {
    expect(isDuplicateOfCurated('Parkir Mall XYZ', 106.9, -6.9, curated, 150)).toBe(false);
  });
});
