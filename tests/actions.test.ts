import { it, expect, vi } from 'vitest';
import { readSettings } from '../src/main/validation';
import { Dictation } from '../src/main/dictation';
import { DEFAULT_SETTINGS } from '../src/shared/types';
import { profileSettings } from '../src/shared/profiles';
import { desktopEntry } from '../src/main/startup';
vi.mock('electron', () => ({ app: {} }));
const profile = {
  ...profileSettings(DEFAULT_SETTINGS),
  id: 'editor',
  program: 'Code',
  skipHistory: true,
  name: 'Editor',
  pasteMethod: 'shift-v',
  restoreDelay: 700,
  autoPaste: false,
  cleanupTier: 'off',
  instructions: 'Keep this short.',
};
const settings = readSettings({ profiles: [profile] });
it('applies one-shot mode overrides after resolving the active app without changing the profile', async () => {
  for (const key of ['rawHotkey', 'translateHotkey', 'promptHotkey'] as const) {
    const job = new Dictation(
      'a',
      'hotkey',
      settings,
      false,
      async () => ({ program: 'Code.exe', token: '42' }),
      key,
    );
    await job.ready;
    expect(job.settings).toMatchObject({
      saveHistory: false,
      pasteMethod: 'shift-v',
      restoreDelay: 700,
      autoPaste: false,
      instructions: profile.instructions,
    });
    if (key === 'rawHotkey')
      expect(job.settings).toMatchObject({ cleanupTier: 'off', mode: 'same-language', terms: [] });
    if (key === 'translateHotkey')
      expect(job.settings).toMatchObject({ tone: 'natural', mode: 'tr-to-en' });
    if (key === 'promptHotkey')
      expect(job.settings).toMatchObject({
        tone: 'prompt',
        structure: true,
        cleanupTier: 'rules-only',
      });
    expect(settings.profiles[0]).toEqual(profile);
  }
});
it('rejects conflicts between new and existing shortcuts and invalid delays', () => {
  expect(() => readSettings({ rawHotkey: 'Alt+Ctrl+M' })).toThrow();
  expect(() => readSettings({ promptHotkey: 'Ctrl+F7', recoverHotkey: 'Ctrl+F7' })).toThrow();
  expect(() => readSettings({ restoreDelay: 0 })).toThrow();
  expect(() => readSettings({ pasteMethod: 'exec' })).toThrow();
  expect(
    readSettings({ promptHotkey: 'Ctrl+F7', recoverHotkey: 'Ctrl+F7' }, DEFAULT_SETTINGS, false)
      .recoverHotkey,
  ).toBe('');
});
it('quotes AppImage paths and disallows extra desktop entry lines', () => {
  expect(desktopEntry('/home/user/100% App.AppImage')).toContain(
    'Exec="/home/user/100%% App.AppImage"',
  );
  expect(() => desktopEntry('/app\nExec=other')).toThrow();
  expect(() => desktopEntry('relative')).toThrow();
});
