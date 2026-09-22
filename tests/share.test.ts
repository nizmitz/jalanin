import { describe, expect, it } from 'vitest';
import { parseHash, serializeHash } from '../src/share';

describe('serializeHash', () => {
  it('formats a view + layers into #map=z/lat/lon&layers=a,b', () => {
    const hash = serializeHash({ zoom: 12, lat: -6.2088, lon: 106.8272 }, ['gage', 'mrt']);
    expect(hash).toBe('#map=12.00/-6.20880/106.82720&layers=gage,mrt');
  });

  it('rounds zoom to 2dp and lat/lon to 5dp', () => {
    const hash = serializeHash({ zoom: 13.4567, lat: -6.123456, lon: 106.987654 }, undefined);
    expect(hash).toBe('#map=13.46/-6.12346/106.98765');
  });

  it('omits the layers segment only when layers is undefined', () => {
    expect(serializeHash({ zoom: 10, lat: 0, lon: 0 }, undefined)).toBe(
      '#map=10.00/0.00000/0.00000',
    );
  });

  it('keeps an explicitly empty layer set, so "everything off" round-trips', () => {
    const hash = serializeHash({ zoom: 10, lat: 0, lon: 0 }, []);
    expect(hash).toBe('#map=10.00/0.00000/0.00000&layers=');
    expect(parseHash(hash)?.layers).toEqual([]);
  });

  it('drops a layers segment whose ids are all unusable', () => {
    expect(parseHash('#layers=%E0%A4%A')).toBeNull();
    expect(parseHash('#layers=nope', ['gage'])).toBeNull();
  });

  it('omits the map segment when view is missing', () => {
    expect(serializeHash(undefined, ['gage'])).toBe('#layers=gage');
  });

  it('returns an empty string when there is nothing to serialize', () => {
    expect(serializeHash(undefined, undefined)).toBe('');
  });
});

describe('parseHash', () => {
  it('parses a well-formed hash', () => {
    const parsed = parseHash('#map=12.00/-6.20880/106.82720&layers=gage,mrt');
    expect(parsed).toEqual({
      view: { zoom: 12, lat: -6.2088, lon: 106.8272 },
      layers: ['gage', 'mrt'],
    });
  });

  it('works without the leading #', () => {
    const parsed = parseHash('map=10/0/0');
    expect(parsed).toEqual({ view: { zoom: 10, lat: 0, lon: 0 } });
  });

  it('round-trips through serializeHash', () => {
    const view = { zoom: 14.5, lat: -6.175, lon: 106.8275 };
    const layers = ['gage', 'mrt', 'krl'];
    const hash = serializeHash(view, layers);
    expect(parseHash(hash)).toEqual({ view, layers });
  });

  it('returns null for an empty or "#" hash', () => {
    expect(parseHash('')).toBeNull();
    expect(parseHash('#')).toBeNull();
  });

  it('never throws on malformed / fuzzed input', () => {
    const chars = '#=/&., abcXYZ0129-%ü我😀\\"\'<>{}[]';
    for (let i = 0; i < 20; i++) {
      let s = '';
      const len = Math.floor(Math.random() * 40);
      for (let j = 0; j < len; j++) {
        s += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      expect(() => parseHash(s)).not.toThrow();
    }
  });

  it('drops an out-of-range lat/lon from the view', () => {
    expect(parseHash('#map=12/91/106')).toBeNull();
    expect(parseHash('#map=12/-6/181')).toBeNull();
    expect(parseHash('#map=12/-91/200&layers=gage')).toEqual({ layers: ['gage'] });
  });

  it('drops a negative or absurd zoom', () => {
    expect(parseHash('#map=-1/-6/106')).toBeNull();
    expect(parseHash('#map=99/-6/106')).toBeNull();
  });

  it('ignores an unparseable map segment but keeps a valid layers segment', () => {
    expect(parseHash('#map=notanumber&layers=gage,mrt')).toEqual({ layers: ['gage', 'mrt'] });
  });

  it('drops unknown layer ids when given an allowlist', () => {
    const parsed = parseHash('#layers=gage,mrt,bogus,also-bogus', ['gage', 'mrt', 'krl']);
    expect(parsed).toEqual({ layers: ['gage', 'mrt'] });
  });

  it('keeps unknown layer ids when no allowlist is given', () => {
    expect(parseHash('#layers=gage,bogus')).toEqual({ layers: ['gage', 'bogus'] });
  });

  it('does not throw on malformed percent-encoding in the layers segment', () => {
    expect(() => parseHash('#layers=%E0%A4%A')).not.toThrow();
  });

  it('handles an empty layers value as an empty list', () => {
    expect(parseHash('#layers=')).toEqual({ layers: [] });
  });
});
