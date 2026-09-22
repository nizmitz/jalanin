import { describe, expect, it } from 'vitest';
import { EXEMPTIONS } from '../src/exemptions';

describe('EXEMPTIONS', () => {
  it('has at least 8 items', () => {
    expect(EXEMPTIONS.items.length).toBeGreaterThanOrEqual(8);
  });

  it('has an ISO as_of date', () => {
    expect(EXEMPTIONS.as_of).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Number.isNaN(new Date(EXEMPTIONS.as_of).getTime())).toBe(false);
  });

  it('has at least one source URL', () => {
    expect(EXEMPTIONS.source.length).toBeGreaterThanOrEqual(1);
    for (const url of EXEMPTIONS.source) {
      expect(url).toMatch(/^https?:\/\//);
    }
  });

  it('every item has a unique id, both-language labels, and both-language notes', () => {
    const ids = new Set<string>();
    for (const item of EXEMPTIONS.items) {
      expect(item.id.length).toBeGreaterThan(0);
      expect(ids.has(item.id)).toBe(false);
      ids.add(item.id);
      expect(item.id_label.length).toBeGreaterThan(0);
      expect(item.en_label.length).toBeGreaterThan(0);
      expect(item.note_id.length).toBeGreaterThan(0);
      expect(item.note_en.length).toBeGreaterThan(0);
    }
  });

  it('covers the required exemption categories', () => {
    const required = [
      'ev',
      'public-transport',
      'fire',
      'ambulance',
      'fuel-tanker',
      'cash-transport',
      'state-leaders',
      'official-plates',
      'disability',
      'police-discretion',
    ];
    const ids = EXEMPTIONS.items.map((i) => i.id);
    for (const id of required) {
      expect(ids).toContain(id);
    }
  });
});
