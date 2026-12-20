import { describe, it, expect } from 'vitest';
import {
  deterministicSmartCleanup as clean,
  validateCleanedOutput,
} from '../src/main/cleanup/smartCleanup';
const tr = { targetLanguage: 'turkish' } as const;
const en = { targetLanguage: 'english' } as const;
describe('Spoken corrections', () => {
  it.each([
    ['Bana 3 pardon 5 farklı öneri ver.', 'Bana 5 farklı öneri ver.'],
    ["Toplantıyı salı değil çarşamba günü saat 3'e al.", "Toplantıyı çarşamba günü saat 3'e al."],
    ['Bu raporu üç değil beş maddede özetle.', 'Bu raporu beş maddede özetle.'],
    ['Toplantıyı 12 Mayıs değil 14 Mayıs olarak ayarla.', 'Toplantıyı 14 Mayıs olarak ayarla.'],
    ['Yirmi üç değil otuz beş kayıt göster.', 'Otuz beş kayıt göster.'],
    ['İki pardon dört kayıt göster.', 'Dört kayıt göster.'],
    ['Rengi kırmızı değil mavi yap.', 'Rengi mavi yap.'],
    [
      'Testleri yaz. Hepsini kaldır. Son cümleyi sil, testleri çalıştır.',
      'Testleri yaz. Testleri çalıştır.',
    ],
    ['ııı iki yüz, pardon üç yüz satır yaz', 'Üç yüz satır yaz.'],
    ['Saat ikide hayır üçte görüşelim', 'Saat üçte görüşelim.'],
    ['Bu doğru değil, kodu silme.', 'Bu doğru değil, kodu silme.'],
    ['tek tek açıkla ve 2 2 yaz', 'Tek tek açıkla ve 2 2 yaz.'],
  ])('%s', (a, b) => expect(clean(a, tr)).toBe(b));
  it.each([
    ['Give me 3, sorry 5 different suggestions.', 'Give me 5 different suggestions.'],
    ['Use 2, I mean 3, make that 4 examples', 'Use 4 examples.'],
    ['Run tests. Delete the output. Scratch that, keep it.', 'Run tests. Keep it.'],
    ['Do you know the answer?', 'Do you know the answer?'],
    ['There are no errors.', 'There are no errors.'],
  ])('%s', (a, b) => expect(clean(a, en)).toBe(b));
  it('preserves correction cues and spoken alternatives when disabled', () => {
    expect(clean('Use three, I mean, five.', { ...en, selfCorrections: false })).toBe(
      'Use three, I mean, five.',
    );
  });
  it('allows disabling correction resolution', () =>
    expect(clean('3 pardon 5 örnek ver', { ...tr, selfCorrections: false })).toBe(
      '3 pardon 5 örnek ver.',
    ));
});
describe('Style and fidelity', () => {
  it.each([
    ['prompt', 'Review the API.'],
    ['formal', 'Please review the API.'],
    ['casual', 'Can you review the API?'],
    ['natural', 'Could you please review the API?'],
  ] as const)('%s', (tone, want) =>
    expect(clean('Could you please review the api?', { ...en, tone })).toBe(want),
  );
  it('preserves questions and constraints', () =>
    expect(clean('Can you tell if this works? Do not delete it.', { ...en, tone: 'prompt' })).toBe(
      'Can you tell if this works? Do not delete it.',
    ));
  it('uses Turkish imperatives', () =>
    expect(clean('Lütfen bu kodu inceleyin.', { ...tr, tone: 'prompt' })).toBe('Bu kodu incele.'));
  it('keeps protected text', () => {
    const draft = 'Review `api api` in api.ts with --dry-run at https://abc.io/api';
    expect(clean(draft, en)).toBe(draft + '.');
    expect(validateCleanedOutput(draft.replace('--dry-run', '--force'), draft)).toBe(draft);
    expect(validateCleanedOutput('Delete this file.', 'Do not delete this file.')).toBe(
      'Do not delete this file.',
    );
  });
});
