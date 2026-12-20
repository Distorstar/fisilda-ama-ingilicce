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
  ])('%s', (a, b) => expect(spokenEdits(a)).toBe(b));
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
