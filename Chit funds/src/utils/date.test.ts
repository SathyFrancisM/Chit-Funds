import { describe, expect, it } from 'vitest';
import { formatDisplayDate, formatDisplayDateTime } from './date';

describe('display date formatting', () => {
  it('formats stored ISO dates as DD/MM/YYYY without changing the stored value', () => {
    expect(formatDisplayDate('2026-12-07')).toBe('07/12/2026');
    expect(formatDisplayDate('2027-01-15')).toBe('15/01/2027');
    expect(formatDisplayDate('2027-02-25')).toBe('25/02/2027');
  });

  it('formats timestamps with a 24-hour time while preserving the local date', () => {
    expect(formatDisplayDateTime('2026-12-07T10:05:00')).toBe('07/12/2026 10:05');
  });

  it('keeps empty and invalid values safe to display', () => {
    expect(formatDisplayDate('')).toBe('');
    expect(formatDisplayDate('not-a-date')).toBe('not-a-date');
  });
});
