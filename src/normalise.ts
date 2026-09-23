// Same normalisation rules as scripts/lib.ts `normaliseName` (lowercase, strip diacritics,
// collapse "jl."/"jl" into "jalan"), reimplemented here because scripts/ isn't bundled into the
// app. Keep both in sync if the rules ever change.
export function normalise(s: string): string {
  const stripped = s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  // "jl." is a token on its own even when jammed against the next word (e.g. "Jl.Sudirman"), so
  // consume any following whitespace too and always re-insert exactly one space; the final
  // collapse below cleans up runs.
  const withJalan = stripped.replace(/\bjl\.?\s*/g, 'jalan ');
  return withJalan.replace(/\s+/g, ' ').trim();
}
