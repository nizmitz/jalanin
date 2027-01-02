import y2026 from './data/holidays-2026.json';
import y2027 from './data/holidays-2027.json';

// Newest first: the About sheet links the first source. Each list holds the national holidays and the cuti bersama days from the SKB.
export const HOLIDAY_LISTS = [y2027, y2026];
export const HOLIDAYS: ReadonlySet<string> = new Set(HOLIDAY_LISTS.flatMap((list) => list.dates));
// Exposed for the About sheet's data-sources table (src/data-sources.ts).
export const HOLIDAYS_SOURCES: string[] = HOLIDAY_LISTS.map((list) => list.source);
// When the newest list was last checked against the SKB, not the year it covers.
export const HOLIDAYS_AS_OF: string = y2027.as_of;
