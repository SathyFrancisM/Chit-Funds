import { describe, expect, it } from 'vitest';
import { translateMonthName, translateText } from './LanguageContext';

describe('translateText', () => {
  it('translates known phrases in both language directions', () => {
    expect(translateText('Dashboard', 'ta')).toBe('முகப்பு பலகை');
    expect(translateText('முகப்பு பலகை', 'en')).toBe('Dashboard');
    expect(translateText('டாஷ்போர்டு', 'en')).toBe('Dashboard');
  });

  it('translates dynamic labels in both language directions', () => {
    expect(translateText('Members (3/5)', 'ta')).toBe('உறுப்பினர்கள் (3/5)');
    expect(translateText('உறுப்பினர்கள் (3/5)', 'en')).toBe('Members (3/5)');
    expect(translateText('வணக்கம், Ravi', 'en')).toBe('Welcome back, Ravi');
    expect(translateMonthName('மார்ச்', 'en')).toBe('March');
  });

  it('preserves surrounding whitespace and unknown text', () => {
    expect(translateText('  Cash  ', 'ta')).toBe('  ரொக்கம்  ');
    expect(translateText('Unlisted phrase', 'ta')).toBe('Unlisted phrase');
  });
});
