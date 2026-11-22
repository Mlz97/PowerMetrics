import { describe, expect, it } from 'vitest';
import { pickLanguage } from './language';

describe('pickLanguage', () => {
  it('uses the saved language first', () => {
    expect(pickLanguage('en', 'es-ES')).toBe('en');
    expect(pickLanguage('es', 'en-US')).toBe('es');
  });

  it('falls back to the browser language when nothing valid is saved', () => {
    expect(pickLanguage(null, 'es-AR')).toBe('es');
    expect(pickLanguage('fr', 'es')).toBe('es');
    expect(pickLanguage(null, 'en-GB')).toBe('en');
  });

  it('defaults to English for other or unknown browser languages', () => {
    expect(pickLanguage(null, 'de-DE')).toBe('en');
    expect(pickLanguage(null, undefined)).toBe('en');
  });
});
