import { describe, expect, it } from 'vitest';
import { shouldShowNorth } from '../src/compass';

describe('shouldShowNorth', () => {
  it('is false when bearing and pitch are both 0', () => {
    expect(shouldShowNorth(0, 0)).toBe(false);
  });

  it('is true when bearing is non-zero', () => {
    expect(shouldShowNorth(45, 0)).toBe(true);
    expect(shouldShowNorth(-10, 0)).toBe(true);
  });

  it('is true when pitch is non-zero', () => {
    expect(shouldShowNorth(0, 30)).toBe(true);
  });

  it('is true when both are non-zero', () => {
    expect(shouldShowNorth(45, 30)).toBe(true);
  });
});
