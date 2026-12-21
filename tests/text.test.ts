import { describe, expect, it } from 'vitest';
import { applyTerms, appendTake, modeLabel, termKey } from '../src/shared/text';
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
  it('süslü parantez ve diğer noktalama işaretleriyle çökmez', () => {
    expect(applyTerms('bir süslü { aç', [{ heard: 'süslü {', written: '{' }])).toBe('bir { aç');
    for (let code = 33; code < 127; code++) {
      const c = String.fromCharCode(code);
      if (/[\p{L}\p{N}]/u.test(c)) continue;
      for (const heard of [c, 'a' + c, c + 'a', 'a' + c + 'b']) {
        const terms = [{ heard, written: 'X' }];
        expect(() => applyTerms('x ' + heard + ' y', terms)).not.toThrow();
        expect(applyTerms('x ' + heard + ' y', terms)).toBe('x X y');
      }
    }
  });
  it('İ/i ve I/ı harflerini eşleştirir', () => {
    expect(applyTerms('İş akışı kur.', [{ heard: 'iş akışı', written: 'workflow' }])).toBe(
      'workflow kur.',
    );
    expect(applyTerms('Isı haritası çiz.', [{ heard: 'ısı haritası', written: 'heatmap' }])).toBe(
      'heatmap çiz.',
    );
    expect(
      applyTerms('İNSTA GRAM için yaz.', [{ heard: 'insta gram', written: 'Instagram' }]),
    ).toBe('Instagram için yaz.');
    const ilker = [{ heard: 'İlker', written: 'Ilker' }];
    expect(applyTerms('İLKER geldi', ilker)).toBe('Ilker geldi');
    expect(applyTerms('ilker geldi', ilker)).toBe('Ilker geldi');
    const api = [{ heard: 'api', written: 'API!' }];
    expect(applyTerms('API Api', api)).toBe('API! API!');
    const plain = [{ heard: 'ilker', written: 'X' }];
    expect(applyTerms('bilker ilkeri', plain)).toBe('bilker ilkeri');
    expect(termKey('İş Akışı')).toBe(termKey('iş akışı'));
    expect(
      applyTerms('sinir ve sınır', [
        { heard: 'sınır', written: 'limit' },
        { heard: 'sinir', written: 'nerve' },
      ]),
    ).toBe('nerve ve limit');
  });
  it('yeni kaydı seçilen ayraçla ekler', () => {
    expect(appendTake('A', 'B', false)).toBe('A B');
    expect(appendTake('A', 'B', true)).toBe('A\n\nB');
    expect(appendTake('', 'B', true)).toBe('B');
  });
});
