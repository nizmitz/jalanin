// Single byte range per RFC 9110 14.1.2. Returns null for anything this endpoint ignores
// (malformed or multi-range: serve the whole file), 'unsatisfiable' for a range past the end.
export function parseRange(
  header: string,
  size: number,
): { offset: number; length: number } | 'unsatisfiable' | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (m === null) return null;
  const [, startStr = '', endStr = ''] = m;
  if (startStr === '' && endStr === '') return null;

  if (startStr === '') {
    // Suffix range: last N bytes.
    const suffix = Number(endStr);
    if (suffix === 0 || size === 0) return 'unsatisfiable';
    const length = Math.min(suffix, size);
    return { offset: size - length, length };
  }

  const start = Number(startStr);
  if (start >= size) return 'unsatisfiable';
  const end = endStr === '' ? size - 1 : Math.min(Number(endStr), size - 1);
  if (end < start) return null;
  return { offset: start, length: end - start + 1 };
}
