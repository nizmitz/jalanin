import { afterEach, describe, expect, it, vi } from 'vitest';
import { motionDuration, prefersReducedMotion } from '../src/motion';

function mockReduceMotion(matches: boolean): void {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({ matches, media: query })),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('prefersReducedMotion', () => {
  it('follows the media query', () => {
    mockReduceMotion(true);
    expect(prefersReducedMotion()).toBe(true);
    mockReduceMotion(false);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('is false when matchMedia is unavailable', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe('motionDuration', () => {
  it('zeroes the duration only when reduced motion is requested', () => {
    mockReduceMotion(true);
    expect(motionDuration(500)).toBe(0);
    mockReduceMotion(false);
    expect(motionDuration(500)).toBe(500);
  });
});
