import { TRACKING_TEXT, fillText } from './tracking.i18n';

describe('Ad tracking text', () => {
  it('has the same keys in English and Arabic, with no empty strings', () => {
    expect(Object.keys(TRACKING_TEXT.ar).sort()).toEqual(Object.keys(TRACKING_TEXT.en).sort());
    for (const language of ['en', 'ar'] as const) {
      for (const [key, value] of Object.entries(TRACKING_TEXT[language])) {
        expect(value.trim().length, `${language}.${key}`).toBeGreaterThan(0);
      }
    }
  });

  it('keeps the same placeholders in both languages', () => {
    const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    for (const key of Object.keys(TRACKING_TEXT.en) as (keyof typeof TRACKING_TEXT.en)[]) {
      expect(placeholders(TRACKING_TEXT.ar[key]), key).toEqual(placeholders(TRACKING_TEXT.en[key]));
    }
  });

  it('fills placeholders', () => {
    expect(fillText('{on} of {total} on', { on: 1, total: 4 })).toBe('1 of 4 on');
  });
});
