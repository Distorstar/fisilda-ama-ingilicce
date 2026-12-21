import { it, expect, describe, vi } from 'vitest';
import { Dictation } from '../src/main/dictation';
import { readSettings } from '../src/main/validation';
import {
  effectiveSettings,
  profileSettings,
  selectProfile,
  removeProfile,
  writingPatch,
} from '../src/shared/profiles';
import { DEFAULT_SETTINGS, type AppProfile } from '../src/shared/types';

const ai: AppProfile = {
  ...profileSettings(DEFAULT_SETTINGS),
  name: 'AI',
  program: 'ChatGPT',
  id: 'ai',
  tone: 'prompt',
  skipHistory: true,
  translation: 'source',
};
const email: AppProfile = {
  ...ai,
  name: 'E-posta',
  id: 'mail',
  program: 'com.apple.mail',
  tone: 'formal',
  mode: 'same-language',
  skipHistory: false,
  autoPaste: false,
};
const settings = readSettings({ profiles: [ai, email] });
const windowA = { program: 'ChatGPT.exe', token: '10/12' };
describe('Per-application settings', () => {
  it('matches exact program names, including Windows casing and macOS bundle IDs', () => {
    expect(selectProfile(settings, 'chatgpt.EXE')).toEqual(ai);
    expect(selectProfile(settings, 'com.apple.Mail')).toEqual(email);
    expect(selectProfile(settings, 'ChatGPT Helper')).toBeUndefined();
    expect(selectProfile(settings)).toBeUndefined();
  });
  it('keeps program metadata out of the effective settings', () => {
    const active = effectiveSettings(settings, ai);
    expect(active.tone).toBe('prompt');
    expect(active.saveHistory).toBe(false);
    expect(active.translation).toBe('source');
    expect(active).not.toHaveProperty('program');
    expect(settings.tone).toBe('natural');
    expect(effectiveSettings({ ...settings, saveHistory: false }, email).saveHistory).toBe(false);
  });
  it('pins, edits and unpins profiles without changing defaults', () => {
    const pinned = readSettings({ profileId: 'ai' }, settings);
    expect(selectProfile(pinned, 'com.apple.mail')).toBe(ai);
    const modified = readSettings(writingPatch(pinned, { tone: 'casual' }), pinned);
    expect(effectiveSettings(modified).tone).toBe('casual');
    expect(modified.tone).toBe('natural');
    const deleted = readSettings(removeProfile(modified, 'ai'), modified);
    expect(deleted.profileId).toBe('auto');
    expect(deleted.profiles).toEqual([email]);
    expect(selectProfile({ ...settings, profileId: 'default' }, 'ChatGPT')).toBeUndefined();
  });
  it('frames prompts per profile without changing the global frame', () => {
    const cursor = { ...ai, promptSuffix: 'Do not change unrelated files.' };
    const framed = readSettings({
      promptSuffix: 'Please answer in Turkish.',
      profiles: [cursor, email],
    });
    expect(effectiveSettings(framed, cursor).promptSuffix).toBe('Do not change unrelated files.');
    expect(effectiveSettings(framed, email).promptSuffix).toBe('');
    expect(effectiveSettings(framed).promptSuffix).toBe('Please answer in Turkish.');
    expect(framed.promptSuffix).toBe('Please answer in Turkish.');
    const pinned = readSettings({ profileId: 'ai' }, framed);
    const edited = readSettings(
      writingPatch(pinned, { promptPrefix: 'You are a reviewer.', promptSuffix: '' }),
      pinned,
    );
    expect(effectiveSettings(edited)).toMatchObject({
      promptPrefix: 'You are a reviewer.',
      promptSuffix: '',
    });
    expect(edited.profiles[0]).toMatchObject({
      promptPrefix: 'You are a reviewer.',
      promptSuffix: '',
    });
    expect(edited).toMatchObject({ promptPrefix: '', promptSuffix: 'Please answer in Turkish.' });
  });
  it('keeps model selection global when editing a pinned cleanup tier', () => {
    const pinned = readSettings({ profileId: 'ai' }, settings);
    const next = readSettings(
      writingPatch(pinned, {
        cleanupLlmModel: 'onnx-community/Qwen2.5-1.5B-Instruct',
        cleanupTier: 'rules-and-llm',
      }),
      pinned,
    );
    expect(next.cleanupLlmModel).toContain('1.5B');
    expect(next.cleanupTier).toBe('rules-only');
    expect(effectiveSettings(next).cleanupTier).toBe('rules-and-llm');
  });
  it('ignores malformed stored profiles without losing other preferences', () => {
    expect(
      readSettings(
        { profiles: [null], profileId: 'gone', uiLanguage: 'en' },
        DEFAULT_SETTINGS,
        false,
      ),
    ).toMatchObject({ profiles: [], profileId: 'auto', uiLanguage: 'en' });
  });
  it('rejects duplicate identities and untrusted profile properties', () => {
    for (const value of [
      { id: 'ai' },
      { name: 'ai' },
      { program: 'ChatGPT.exe' },
      { program: '../path' },
      { name: '\n' },
      { translation: 'foo' },
      { tone: 'x' },
      { hotkey: 'A' },
      { id: 'auto' },
      { profiles: [] },
      { skipHistory: 1 },
    ]) {
      expect(() => readSettings({ profiles: [ai, { ...email, ...value }] })).toThrow();
    }
    expect(() => readSettings({ profileId: 'missing' }, settings)).toThrow();
  });
});
describe('Recording target', () => {
  it('holds the captured program constant and rejects another window of the same app', async () => {
    const job = new Dictation('a', 'hotkey', settings, false, async () => windowA);
    await job.ready;
    expect(job.profileName).toBe('AI');
    expect(job.settings.tone).toBe('prompt');
    expect(await job.stillFocused(async () => windowA)).toBe(true);
    expect(await job.stillFocused(async () => ({ ...windowA, token: '11/12' }))).toBe(false);
    expect(await job.stillFocused(async () => null)).toBe(false);
    expect(await job.stillFocused(async () => ({ ...windowA, program: 'Other' }))).toBe(false);
  });
  it('does not paste or save when automatic matching fails', async () => {
    const job = new Dictation('b', 'hotkey', settings, false, async () => {
      throw Error('No desktop');
    });
    await job.ready;
    expect(job.settings.saveHistory).toBe(false);
    expect(await job.stillFocused(async () => windowA)).toBe(false);
  });
  it('allows manual selection without OS support', async () => {
    const job = new Dictation(
      'c',
      'hotkey',
      { ...settings, profileId: 'mail' },
      false,
      async () => null,
    );
    await job.ready;
    expect(job.settings.autoPaste).toBe(false);
    expect(job.settings.mode).toBe('same-language');
    expect(await job.stillFocused(async () => null)).toBe(true);
  });
  it('does not query the foreground application in Studio', async () => {
    const detect = vi.fn(async () => windowA);
    const job = new Dictation('d', 'studio-test', settings, true, detect);
    await job.ready;
    expect(detect).not.toHaveBeenCalled();
    expect(job.settings.tone).toBe('natural');
    expect(await job.stillFocused(detect)).toBe(false);
  });
});
