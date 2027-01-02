import { describe, expect, it } from 'vitest';
import { jakartaTime, verdict } from '../src/gage';
import { HOLIDAY_LISTS, HOLIDAYS } from '../src/holidays';

describe('holidays', () => {
  it.each(HOLIDAY_LISTS)('$year: unique ISO dates of that year, with Independence Day', (list) => {
    for (const d of list.dates)
      expect(d).toMatch(new RegExp(`^${String(list.year)}-\\d{2}-\\d{2}$`));
    expect(new Set(list.dates).size).toBe(list.dates.length);
    expect(list.dates.length).toBeGreaterThan(10);
    expect(HOLIDAYS.has(`${String(list.year)}-08-17`)).toBe(true);
  });

  it('turns gage off on a weekday holiday in 2027', () => {
    // Tuesday 08:00 WIB: Isra Mikraj, then the same hour a week later.
    expect(verdict('even', new Date('2027-01-05T08:00:00+07:00'), HOLIDAYS)).toBe('off');
    expect(verdict('even', new Date('2027-01-12T08:00:00+07:00'), HOLIDAYS)).not.toBe('off');
  });

  // Fails on purpose when a list is missing: without it the app reports gage on public holidays.
  // The SKB for the next year is usually out by September or October.
  it('covers this year, and next year from December', () => {
    const soon = new Date();
    soon.setDate(soon.getDate() + 31);
    const years = HOLIDAY_LISTS.map((list) => list.year);
    expect(years).toContain(jakartaTime(new Date()).year);
    expect(years).toContain(jakartaTime(soon).year);
  });
});
