// Honours the OS "reduce motion" setting for map camera moves: MapLibre animates with its own
// easing, so CSS `prefers-reduced-motion` rules can't reach it — callers pass this duration.
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// 0 ms means MapLibre jumps straight to the target instead of easing.
export function motionDuration(ms: number): number {
  return prefersReducedMotion() ? 0 : ms;
}
