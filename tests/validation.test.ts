import { describe, expect, it } from 'vitest';
import { readSettings, checkPreview, knownModel, validHistory } from '../src/main/validation';
import { DEFAULT_SETTINGS } from '../src/shared/types';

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
