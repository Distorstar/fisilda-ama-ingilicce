import { describe, expect, it } from 'vitest';
import { reviewTranslation, translateSource, translationChunks } from '../src/main/ml/translation';
import { TRANSLATOR } from '../src/shared/types';
import { knownModel, readSettings } from '../src/main/validation';
describe('Turkish-first translation', () => {
  it('separates model roles and validates the setting', () => {
    expect(knownModel(TRANSLATOR)).toBe(true);
    expect(knownModel(TRANSLATOR, 'whisper')).toBe(false);
    expect(knownModel(TRANSLATOR, 'llm')).toBe(false);
    expect(() => readSettings({ translation: 'remote' })).toThrow();
    expect(readSettings({}).translation).toBe('direct');
  });
  it('keeps the whole passage without oversized inputs', () => {
    const text = 'Bu metni kısalt ve yeniden yaz. '.repeat(72).trim();
    const parts = translationChunks(text);
    expect(parts.every((x) => x.length <= 360)).toBe(true);
    expect(parts.join(' ')).toBe(text);
    expect(() => translationChunks('a'.repeat(5000))).toThrow();
  });
  it('recognizes speech equivalents of times and numbers', () => {
    expect(reviewTranslation("Çarşamba saat 3'e al.", 'Move it to Wednesday at 3:00.')).toBe(false);
    expect(reviewTranslation('Bir plan hazırla.', 'Prepare a plan.')).toBe(false);
    expect(reviewTranslation('5 öneri ver.', 'Give me five suggestions.')).toBe(false);
  });
  it('holds suspicious translations for review', () => {
    expect(reviewTranslation("Çarşamba saat 3'e al.", 'Move it to Wednesday.')).toBe(true);
    expect(reviewTranslation('Üç örnek ver.', 'Give me five examples.')).toBe(true);
    expect(reviewTranslation('Asla silme.', 'Delete it.')).toBe(true);
    expect(reviewTranslation('Testi --dry-run ile başlat.', 'Run the test.')).toBe(true);
  });
  it('uses list items only in the context of a summary', async () => {
    const stub = async () => 'Summarize this report in five articles.';
    expect(await translateSource('Bu raporu 5 maddede özetle.', stub)).toBe(
      'Summarize this report in five bullet points.',
    );
    expect(await translateSource('Beş makale yaz.', stub)).toBe(await stub());
    await expect(translateSource('Merhaba', async () => '')).rejects.toThrow();
  });
});
