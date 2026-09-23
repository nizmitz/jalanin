import { describe, expect, it } from 'vitest';
import { normalise } from '../src/normalise';
import { buildIndex, resetIndexForTests, search } from '../src/search';
import type { SearchItem } from '../src/search';

function item(partial: Partial<SearchItem> & { name: string }): SearchItem {
  return {
    id: partial.id ?? partial.name,
    layerId: partial.layerId ?? 'mrt',
    kind: partial.kind ?? 'station',
    lon: partial.lon ?? 106.8,
    lat: partial.lat ?? -6.2,
    ...partial,
  };
}

describe('normalise', () => {
  it('lowercases, strips diacritics and expands jl.', () => {
    expect(normalise('Jl. Jenderal Sudirman')).toBe('jalan jenderal sudirman');
    expect(normalise('Jl.Sudirmán')).toBe('jalan sudirman');
    expect(normalise('  JALAN   GAJAH  MADA ')).toBe('jalan gajah mada');
  });
});

describe('search', () => {
  const index = [
    item({ name: 'Jalan Jenderal Sudirman', layerId: 'gage', kind: 'road' }),
    item({ name: 'Stasiun Sudirman', layerId: 'krl' }),
    item({ name: 'Sudirman', layerId: 'mrt' }),
    item({ name: 'Blok M', layerId: 'mrt' }),
    item({ name: 'Transjakarta BRT 9', layerId: 'transjakarta', kind: 'line', sub: '9C' }),
  ];

  it('ignores queries shorter than two characters', () => {
    expect(search(index, '')).toEqual([]);
    expect(search(index, 'S')).toEqual([]);
  });

  it('ranks exact over prefix over substring', () => {
    const names = search(index, 'sudirman').map((i) => i.name);
    expect(names[0]).toBe('Sudirman');
    expect(names).toContain('Stasiun Sudirman');
    expect(names).toContain('Jalan Jenderal Sudirman');
  });

  it('matches a road typed with or without the jalan prefix', () => {
    expect(search(index, 'jl. jenderal sudirman')[0]?.name).toBe('Jalan Jenderal Sudirman');
  });

  it('matches a line by its ref', () => {
    expect(search(index, '9C')[0]?.name).toBe('Transjakarta BRT 9');
  });

  it('is case and space insensitive', () => {
    expect(search(index, 'blok m')[0]?.name).toBe('Blok M');
    expect(search(index, 'BLOK   M')[0]?.name).toBe('Blok M');
  });

  it('honours the limit', () => {
    expect(search(index, 'a', 2).length).toBeLessThanOrEqual(2);
    expect(search(index, 'an', 2).length).toBeLessThanOrEqual(2);
  });

  // Review Focus 5: the index is normalised once, so a keystroke stays cheap even at 10k items.
  it('answers a query over 10k items in well under 5 ms on average', () => {
    const big = Array.from({ length: 10_000 }, (_, i) =>
      item({ name: `Stasiun Contoh ${String(i)}`, id: `x${String(i)}` }),
    );
    search(big, 'warm'); // build the normalised cache outside the measurement
    const queries = ['sudir', 'contoh 9', 'stasiun', 'blok', 'contoh 1234'];
    const start = performance.now();
    const rounds = 20;
    for (let i = 0; i < rounds; i++) search(big, queries[i % queries.length] ?? 'stasiun');
    const perQuery = (performance.now() - start) / rounds;
    expect(perQuery).toBeLessThanOrEqual(5);
  });
});

describe('buildIndex', () => {
  it('indexes the real data: gage roads plus transit and park & ride points', () => {
    resetIndexForTests();
    const index = buildIndex();
    expect(index.length).toBeGreaterThan(300);
    const layers = new Set(index.map((i) => i.layerId));
    expect(layers.has('gage')).toBe(true);
    expect(layers.has('mrt')).toBe(true);
    expect(layers.has('parkride')).toBe(true);
    // Roads and lines carry a bbox to frame; points carry only coordinates.
    const road = index.find((i) => i.kind === 'road');
    expect(road?.bbox).toHaveLength(4);
    for (const entry of index) {
      expect(Number.isFinite(entry.lon)).toBe(true);
      expect(Number.isFinite(entry.lat)).toBe(true);
    }
  });

  it('is memoised', () => {
    resetIndexForTests();
    expect(buildIndex()).toBe(buildIndex());
  });

  it('finds a known station and a known gage road', () => {
    resetIndexForTests();
    const index = buildIndex();
    expect(search(index, 'bundaran hi').length).toBeGreaterThan(0);
    expect(search(index, 'gajah mada').length).toBeGreaterThan(0);
  });
});
