// Pure visibility rule for the north/compass FAB (Task A8): shown only while the map is rotated
// or tilted away from its default north-up, flat orientation. Kept separate from main.ts so it's
// testable without a real maplibregl.Map.
export function shouldShowNorth(bearing: number, pitch: number): boolean {
  return bearing !== 0 || pitch !== 0;
}
