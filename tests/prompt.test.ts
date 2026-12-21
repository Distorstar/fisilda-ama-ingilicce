import { protectTranslation } from '../src/main/cleanup/prompt';
import { expect, it, describe } from 'vitest';
import { vocabulary, spokenEdits, lostNames, structurePrompt } from '../src/main/cleanup/prompt';
import {
  buildCleanupChatMessages,
  deterministicSmartCleanup,
  validateCleanedOutput,
} from '../src/main/cleanup/smartCleanup';
import { reviewTranslation, translateSource } from '../src/main/ml/translation';
import { readSettings } from '../src/main/validation';
import { profileSettings } from '../src/shared/profiles';
import { DEFAULT_SETTINGS } from '../src/shared/types';
describe('Dictated editing', () => {
  it.each([
    ['Plan yap. Kodu sil. Son cümleyi sil.', 'Plan yap.'],
    ['Testleri yaz. Baştan başla. Sadece plan yap.', 'Sadece plan yap.'],
    ['One. Two. Delete the last sentence.', 'One.'],
    ['Old sentence. Start over. New thought.', 'New thought.'],
    ['Merhaba. Yeni paragraf. Raporu gönder.', 'Merhaba.\n\nRaporu gönder.'],
    ['Use "start over" in a sentence.', 'Use "start over" in a sentence.'],
    ['Bu proje için baştan başla.', 'Bu proje için baştan başla.'],
    ['Yeni paragraf komutunu açıkla.', 'Yeni paragraf komutunu açıkla.'],
    ['If it fails, start over.', 'If it fails, start over.'],
    ['Önce planı yaz. Hata olursa, baştan başla.', 'Önce planı yaz. Hata olursa, baştan başla.'],
    ['Metni düzelt, son cümleyi sil.', 'Metni düzelt, son cümleyi sil.'],
    ['Add a new paragraph about pricing.', 'Add a new paragraph about pricing.'],
    ['Bu metne yeni paragraf ekle.', 'Bu metne yeni paragraf ekle.'],
    ['Yeni paragraf ekle.', 'Yeni paragraf ekle.'],
    ['Plan yap. Kodu sil. Önceki cümleyi sil.', 'Plan yap.'],
    ['One. Two. Remove the last sentence.', 'One.'],
    ['Merhaba, yeni paragraf, nasılsın', 'Merhaba\n\nnasılsın'],
    ['Kodu incele. Tamam, baştan başla.', ''],
    ['Write the tests. Okay, start over.', ''],
    ['Tamam, baştan başla. Raporu yaz.', 'Raporu yaz.'],
    ['Sorry, start over. Write a summary.', 'Write a summary.'],
    ['Testleri yaz. Hayır, son cümleyi sil.', ''],
    ['Plan yap. Kodu incele. Yok yok, son cümleyi sil.', 'Plan yap.'],
    ['Plan yap. Kodu incele. Pardon, son cümleyi sil. Testleri yaz.', 'Plan yap. Testleri yaz.'],
    ['One. Two. No, delete the last sentence.', 'One.'],
    ['Kodu incele, tamam, baştan başla.', 'Kodu incele, tamam, baştan başla.'],
    ['Testler geçmezse, son cümleyi sil.', 'Testler geçmezse, son cümleyi sil.'],
    ['Kodu incele. Hayır hayır, baştan başla.', ''],
    ['Kodu incele. Tamam, tamam, baştan başla.', ''],
    ['Plan yap. Kodu incele. Pardon pardon, son cümleyi sil.', 'Plan yap.'],
    ['Kodu incele. Neyse, baştan başla.', ''],
    ['Kodu incele. Dur, baştan başla.', ''],
    ['Plan yap. Kodu incele. Bekle, son cümleyi sil.', 'Plan yap.'],
    ['Write the tests. Wait, start over.', ''],
    ['Write the tests. Actually, start over.', ''],
    ['Write the tests. No no, start over.', ''],
    ['One. Two. Anyway, delete the last sentence.', 'One.'],
    ['Write the tests. Otherwise, start over.', 'Write the tests. Otherwise, start over.'],
    ['Kodu incele, neyse, baştan başla.', 'Kodu incele, neyse, baştan başla.'],
    ['Kodu incele. Değilse, baştan başla.', 'Kodu incele. Değilse, baştan başla.'],
  ])('%s', (a, b) => expect(spokenEdits(a)).toBe(b));
  it('runs a command after a doubled interjection through cleanup', () =>
    expect(
      deterministicSmartCleanup('Kodu incele. Hayır hayır, baştan başla.', {
        targetLanguage: 'turkish',
      }),
    ).toBe(''));
  it('retains paragraph boundaries through cleanup and translation', async () => {
    const input = 'Kodu incele. Yeni paragraf. Özetle.';
    const source = deterministicSmartCleanup(input, { targetLanguage: 'turkish' });
    expect(
      await translateSource(source, async (s) =>
        s === 'Özetle.' ? 'Summarize.' : 'Review the code.',
      ),
    ).toBe('Review the code.\n\nSummarize.');
    expect(
      deterministicSmartCleanup(input, { targetLanguage: 'turkish', selfCorrections: false }),
    ).toBe(input);
  });
  it('recognizes names without changing identifiers, URLs or examples', () => {
    expect(vocabulary('supa beys ve postgre es kü el, next cey es, prisma')).toBe(
      'Supabase ve PostgreSQL, Next.js, Prisma',
    );
    expect(vocabulary('supabaze')).toBe('Supabase');
    expect(vocabulary('`supabaze` https://host/supabaze my_supabaze')).toBe(
      '`supabaze` https://host/supabaze my_supabaze',
    );
    expect(vocabulary('brommerx', [{ heard: 'brommer', written: 'Bromer' }])).toBe('Bromer');
    expect(
      vocabulary('brommerx', [
        { heard: 'brommer', written: 'A' },
        { heard: 'brommery', written: 'B' },
      ]),
    ).toBe('brommerx');
    expect(lostNames("Supabase'de test et.", 'Test it in Superbase.')).toBe(true);
  });
  it('keeps Turkish case suffixes on recognized names', () => {
    expect(vocabulary('typescripti öğren')).toBe("TypeScript'i öğren");
    expect(vocabulary('supabasede test et')).toBe("Supabase'de test et");
    expect(vocabulary('hello a} world', [{ heard: 'a}', written: 'b' }], false)).toBe(
      'hello b world',
    );
  });
  it('protects English acronyms but lets Turkish ones be translated', () => {
    expect(lostNames('ABD pazarını araştır.', 'Research the US market.')).toBe(false);
    expect(lostNames('API anahtarını gizle.', 'Hide the key.')).toBe(true);
    expect(lostNames('ÇOK önemli.', 'Very important.')).toBe(false);
  });
  it('leaves short prompts alone and separates constraints in longer prompts', () => {
    expect(structurePrompt('Fix it.', false)).toBe('Fix it.');
    expect(structurePrompt('Build an app. Test it. Only use local data.', false)).toBe(
      'Objective\nBuild an app.\n\nRequirements\n• Test it.\n\nConstraints\n• Only use local data.',
    );
  });
  it('catches changed meaning, lost steps and changed counts', () => {
    expect(reviewTranslation('Testleri çalıştır ve açıkla.', 'Run the tests.')).toBe(true);
    expect(reviewTranslation('Sınırı artır.', 'Decrease the limit.')).toBe(true);
    expect(reviewTranslation('En az 4 örnek ver.', 'Give at most four examples.')).toBe(true);
    expect(validateCleanedOutput('Write six tests.', 'Write five tests.')).toBe(
      'Write five tests.',
    );
  });
  it('migrates older saved profiles without loosening IPC validation', () => {
    const { structure, instructions, ...old } = profileSettings(DEFAULT_SETTINGS);
    const input = {
      profiles: [{ ...old, id: 'test', program: 'Test', skipHistory: true, name: 'Test' }],
    };
    expect(readSettings(input, DEFAULT_SETTINGS, false).profiles[0]).toMatchObject({
      skipHistory: true,
      structure: false,
      instructions: '',
    });
    expect(() => readSettings(input)).toThrow();
    expect(() => readSettings({ instructions: 'a'.repeat(1001) })).toThrow();
    expect(() => readSettings({ editor: 'remote' })).toThrow();
    expect(() => readSettings({ editorModel: 'gpt:cloud' })).toThrow();
    expect(
      buildCleanupChatMessages('Test.', 'same-language', {
        instructions: 'Use concise wording.',
      })[0].content,
    ).toContain('Use concise wording.');
  });
});

it('only restores a protected term if the model retained every slot and quantity', async () => {
  const source = 'Next.js ile 3 uygulama yaz.';
  const first = 'Write 3 apps with something new.';
  const retry = (output: string) =>
    protectTranslation(source, async (part) => (part === source ? first : output));
  expect(await retry('Use 785421 to write 3 apps.')).toBe('Use Next.js to write 3 apps.');
  expect(await retry('Use 785421 to write 6 apps.')).toBe(first);
  expect(await retry('Use 785421 and 785421 to write 3 apps.')).toBe(first);
  expect(await retry('Write 3 apps.')).toBe(first);
  expect(lostNames('Review the API.', 'Review the APOI.')).toBe(true);
  expect(await translateSource('Sadece JSON döndür.', async () => 'wrong')).toBe(
    'Return only JSON.',
  );
});
