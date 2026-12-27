import { describe, expect, it } from 'vitest';
import { parseRange } from '../worker/range';

describe('parseRange', () => {
  const size = 1000;

  it('parses a closed range', () => {
    expect(parseRange('bytes=0-15', size)).toEqual({ offset: 0, length: 16 });
  });

  it('parses an open-ended range', () => {
    expect(parseRange('bytes=990-', size)).toEqual({ offset: 990, length: 10 });
  });

  it('clamps an end past the file to the last byte', () => {
    expect(parseRange('bytes=900-5000', size)).toEqual({ offset: 900, length: 100 });
  });

  it('parses a suffix range', () => {
    expect(parseRange('bytes=-10', size)).toEqual({ offset: 990, length: 10 });
  });

  it('clamps a suffix longer than the file', () => {
    expect(parseRange('bytes=-5000', size)).toEqual({ offset: 0, length: 1000 });
  });

  it('rejects a start past the end', () => {
    expect(parseRange('bytes=1000-', size)).toBe('unsatisfiable');
  });

  it('rejects a zero-length suffix', () => {
    expect(parseRange('bytes=-0', size)).toBe('unsatisfiable');
  });

  it('ignores malformed and multi-range headers', () => {
    expect(parseRange('bytes=5-1', size)).toBeNull();
    expect(parseRange('bytes=-', size)).toBeNull();
    expect(parseRange('items=0-1', size)).toBeNull();
    expect(parseRange('bytes=0-1,5-6', size)).toBeNull();
  });
});
