import { describe, expect, it } from 'vitest';
import { readSettings, checkPreview, knownModel, validHistory } from '../src/main/validation';
import { profileSettings } from '../src/shared/profiles';
import { DEFAULT_SETTINGS, type AppProfile } from '../src/shared/types';

describe('Girdi denetimi', () => {
  it.each([
    { hotkey: 'A' },
    { hotkey: 'Ctrl+Alt+M' },
    { modeSwitchHotkey: 'Alt+Shift' },
    { mode: 'translate' },
    { whisperModel: DEFAULT_SETTINGS.cleanupLlmModel },
    { autoPaste: 1 },
    { unknown: true },
    { microphoneDeviceId: 'x'.repeat(513) },
    null,
  ])('desteklenmeyen ayarı reddeder %j', (patch) => {
    expect(() => readSettings(patch)).toThrow();
  });

  it('yeniden çeviriyi yalnızca Türkçeden İngilizceye kabul eder', () => {
    const preview = { mode: 'tr-to-en', text: 'test', useLlm: false, translateSource: true };
    expect(() => checkPreview(preview)).not.toThrow();
    expect(() => checkPreview({ ...preview, mode: 'same-language' })).toThrow();
    expect(() => checkPreview({ ...preview, translateSource: 'yes' })).toThrow();
  });

  it('bozuk kayıtlar geçerli tercihleri sıfırlamaz', () => {
    expect(
      readSettings({ saveHistory: false, whisperModel: 'unknown' }, DEFAULT_SETTINGS, false),
    ).toEqual({ ...DEFAULT_SETTINGS, saveHistory: false });
    expect(validHistory(null)).toBe(false);
    expect(validHistory({ finalText: 'x' })).toBe(false);
  });

  it('yalnızca katalogdaki modelleri ve sınırlı metinleri kabul eder', () => {
    expect(knownModel(DEFAULT_SETTINGS.whisperModel)).toBe(true);
    expect(knownModel('unknown')).toBe(false);
    const preview = { mode: 'tr-to-en', text: 'test', useLlm: false };
    expect(() => checkPreview(preview)).not.toThrow();
    expect(() => checkPreview({ ...preview, text: 'a'.repeat(4001) })).toThrow();
  });
});

describe('Kayıtlı profil ve sözlük kurtarma', () => {
  const profile: AppProfile = {
    ...profileSettings(DEFAULT_SETTINGS),
    id: 'ai',
    name: 'AI',
    program: 'ChatGPT',
    skipHistory: false,
  };
  const stored = (input: object) => {
    const out: { repaired?: boolean } = {};
    return { settings: readSettings(input, DEFAULT_SETTINGS, false, out), out };
  };

  it('fills every missing profile field from the defaults without reporting a repair', () => {
    for (const key of Object.keys(profileSettings(DEFAULT_SETTINGS))) {
      const old: Record<string, unknown> = { ...profile };
      delete old[key];
      const { settings, out } = stored({ profiles: [old], profileId: 'ai' });
      expect(settings.profiles).toHaveLength(1);
      expect(settings.profiles[0][key as keyof AppProfile]).toEqual(
        DEFAULT_SETTINGS[key as keyof AppProfile & keyof typeof DEFAULT_SETTINGS],
      );
      expect(settings.profileId).toBe('ai');
      expect(out.repaired).toBeUndefined();
      expect(() => readSettings({ profiles: [old] })).toThrow();
    }
  });

  it('keeps privacy closed and repairs bad values without losing the profile', () => {
    const { skipHistory: _skip, ...noSkip } = profile;
    const missing = stored({ profiles: [noSkip] });
    expect(missing.settings.profiles[0].skipHistory).toBe(true);
    expect(() => readSettings({ profiles: [noSkip] })).toThrow();

    const badTone = { ...profile, tone: 'shouting' };
    const repaired = stored({ profiles: [badTone] });
    expect(repaired.settings.profiles).toEqual([{ ...profile, tone: DEFAULT_SETTINGS.tone }]);
    expect(repaired.out.repaired).toBe(true);
    expect(() => readSettings({ profiles: [badTone] })).toThrow();
  });

  it('turns history off when the stored history preference is invalid', () => {
    const { settings, out } = stored({ saveHistory: 'false', uiLanguage: 'de' });
    expect(settings).toEqual({ ...DEFAULT_SETTINGS, saveHistory: false });
    expect(out.repaired).toBe(true);
    expect(() => readSettings({ saveHistory: 'false' })).toThrow();
  });

  it('drops a second profile bound to the same program', () => {
    const twin = { ...profile, id: 'twin', name: 'Twin', program: 'chatgpt.exe' };
    const { settings, out } = stored({ profiles: [profile, twin] });
    expect(settings.profiles).toEqual([profile]);
    expect(out.repaired).toBe(true);
    expect(() => readSettings({ profiles: [profile, twin] })).toThrow();
  });

  it('keeps valid snippets next to a malformed one', () => {
    const out: { repaired?: boolean } = {};
    const good = { trigger: 'imzam', text: 'Sevgiler' };
    const read = readSettings(
      { snippets: [good, { trigger: '...', text: 'x' }, { trigger: 'boş', text: ' ' }] },
      DEFAULT_SETTINGS,
      false,
      out,
    );
    expect(read.snippets).toEqual([good]);
    expect(out.repaired).toBe(true);
    expect(() => readSettings({ snippets: [{ ...good, extra: 1 }] })).toThrow();
    expect(() => readSettings({ theme: 'sepia' })).toThrow();
  });
  it('keeps valid glossary entries next to a malformed one', () => {
    const terms = [
      { heard: 'super base', written: 'Supabase' },
      { heard: 'x'.repeat(81), written: 'X' },
      null,
      { heard: 'next js', written: 'Next.js' },
    ];
    const { settings, out } = stored({ terms });
    expect(settings.terms).toEqual([terms[0], terms[3]]);
    expect(out.repaired).toBe(true);
    expect(() => readSettings({ terms })).toThrow();
  });
});
