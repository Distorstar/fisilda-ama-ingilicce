import { describe, expect, it } from 'vitest';
import { applyTerms, appendTake, modeLabel } from '../src/shared/text';
import { DEFAULT_SETTINGS } from '../src/shared/types';

describe('İstem hazırlama', () => {
  it('arayüz dili çeviriyi değiştirmez', () => {
    expect(DEFAULT_SETTINGS.mode).toBe('tr-to-en');
    expect(modeLabel(DEFAULT_SETTINGS)).toBe('Türkçe → İngilizce');
    expect(modeLabel({ ...DEFAULT_SETTINGS, uiLanguage: 'en' })).toBe('Turkish → English');
  });
  it('uzun ifadeyi önce işler, kısmi ve zincirleme değişiklik yapmaz', () => {
    expect(
      applyTerms('SUPER base. super, supersede, C++.', [
        { heard: 'super', written: 'great' },
        { heard: 'super base', written: 'Supabase' },
        { heard: 'great', written: 'error' },
        { heard: 'C++', written: '$&' },
      ]),
    ).toBe('Supabase. great, supersede, $&.');
  });
  it('yeni kaydı seçilen ayraçla ekler', () => {
    expect(appendTake('A', 'B', false)).toBe('A B');
    expect(appendTake('A', 'B', true)).toBe('A\n\nB');
    expect(appendTake('', 'B', true)).toBe('B');
  });
});
