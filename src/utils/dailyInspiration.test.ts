import { describe, expect, it, vi } from 'vitest';
import {
  DAILY_INSPIRATIONS,
  getDailyInspiration,
  getDailyInspirationDateKey,
  getDailyInspirationIndex,
} from './dailyInspiration';
import { getDailyMotivationalQuote } from './financial';
import { resolveDailyInspiration } from '../context/LanguageContext';
import { storageService } from '../services/storage';

vi.mock('../services/storage', () => ({
  storageService: {
    getPreference: vi.fn((_key: string, defaultValue: unknown) => defaultValue),
    setPreference: vi.fn(),
  },
}));

describe('Daily Inspiration', () => {
  it('has a complete bilingual entry for every catalog item', () => {
    expect(DAILY_INSPIRATIONS.length).toBeGreaterThan(0);
    for (const entry of DAILY_INSPIRATIONS) {
      expect(entry.english.trim().length).toBeGreaterThan(0);
      expect(entry.tamil.trim().length).toBeGreaterThan(0);
      expect(entry.authorEnglish.trim().length).toBeGreaterThan(0);
      expect(entry.authorTamil.trim().length).toBeGreaterThan(0);
    }
    const uniqueQuotes = new Set(DAILY_INSPIRATIONS.map((entry) => entry.english));
    expect(uniqueQuotes.size).toBe(DAILY_INSPIRATIONS.length);
  });

  it('produces the exact same canonical object for the same calendar date', () => {
    const morning = new Date(2026, 3, 10, 8, 15, 0);
    const night = new Date(2026, 3, 10, 23, 45, 0);
    expect(getDailyInspirationDateKey(morning)).toBe('2026-04-10');
    expect(getDailyInspiration(morning)).toEqual(getDailyInspiration(night));
    expect(getDailyMotivationalQuote(morning)).toEqual(getDailyMotivationalQuote(night));
  });

  it('keeps English, Tamil, and author selection on one shared object', () => {
    for (let offset = 0; offset < DAILY_INSPIRATIONS.length; offset += 1) {
      const date = new Date(2026, 0, 1 + offset, 12, 0, 0);
      const inspiration = getDailyInspiration(date);
      const index = getDailyInspirationIndex(inspiration.dateKey);
      const canonical = DAILY_INSPIRATIONS[index];
      expect(inspiration.index).toBe(index);
      expect(inspiration.english).toBe(canonical.english);
      expect(inspiration.tamil).toBe(canonical.tamil);
      expect(inspiration.authorEnglish).toBe(canonical.authorEnglish);
      expect(inspiration.authorTamil).toBe(canonical.authorTamil);

      const englishQuote = getDailyMotivationalQuote(date);
      expect(englishQuote.quote).toBe(inspiration.english);
      expect(englishQuote.author).toBe(inspiration.authorEnglish);
    }
  });

  it('changes deterministically across calendar dates', () => {
    const day1 = getDailyInspiration(new Date(2026, 4, 1, 12));
    const day2 = getDailyInspiration(new Date(2026, 4, 2, 12));
    expect(day2.dateKey).not.toBe(day1.dateKey);
    expect(day2.index).toBe((day1.index + 1) % DAILY_INSPIRATIONS.length);
  });

  it('ignores a stale cached preference and stores the canonical selection', () => {
    const date = new Date(2026, 6, 21, 10, 0, 0);
    const expected = getDailyInspiration(date);
    const getPreference = vi.mocked(storageService.getPreference);
    const setPreference = vi.mocked(storageService.setPreference);
    getPreference.mockReturnValueOnce({ dateKey: '1999-01-01', index: 4 });
    setPreference.mockClear();

    const resolved = resolveDailyInspiration(date);
    expect(resolved).toEqual(expected);
    expect(setPreference).toHaveBeenCalledWith('daily_inspiration_selection', {
      dateKey: expected.dateKey,
      index: expected.index,
    });
  });

  it('does not rewrite preferences when the cached selection matches today', () => {
    const date = new Date(2026, 6, 21, 10, 0, 0);
    const expected = getDailyInspiration(date);
    const getPreference = vi.mocked(storageService.getPreference);
    const setPreference = vi.mocked(storageService.setPreference);
    getPreference.mockReturnValueOnce({ dateKey: expected.dateKey, index: expected.index });
    setPreference.mockClear();

    expect(resolveDailyInspiration(date)).toEqual(expected);
    expect(setPreference).not.toHaveBeenCalled();
  });
});
