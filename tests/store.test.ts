import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppStore } from '../src/main/store';
import { profileSettings } from '../src/shared/profiles';
import { DEFAULT_SETTINGS } from '../src/shared/types';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fisilda-store-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  vi.restoreAllMocks();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('AppStore persistence, v1 -> v2 Ctrl+Alt migration, and resetSettings', () => {
  it('initializes fresh installs with Ctrl+Alt and Ctrl+Alt+M defaults', async () => {
    const dir = await makeTempDir();
    const store = new AppStore(dir);
    await store.load();

    expect(store.getSettings().hotkey).toBe('Ctrl+Alt');
    expect(store.getSettings().modeSwitchHotkey).toBe('Ctrl+Alt+M');
  });

  it('migrates untouched v1 default hotkeys to Ctrl+Alt while preserving user-customized hotkeys', async () => {
    const dir1 = await makeTempDir();
    await fs.writeFile(
      path.join(dir1, 'settings.json'),
      JSON.stringify({
        ...DEFAULT_SETTINGS,
        hotkey: 'CommandOrControl+Shift+Space',
        modeSwitchHotkey: 'CommandOrControl+Shift+M',
        autoPaste: false,
      }),
      'utf-8',
    );
    const migratedStore = new AppStore(dir1);
    await migratedStore.load();
    expect(migratedStore.getSettings().hotkey).toBe('Ctrl+Alt');
    expect(migratedStore.getSettings().modeSwitchHotkey).toBe('Ctrl+Alt+M');
    expect(migratedStore.getSettings().autoPaste).toBe(false);

    // Custom shortcut chosen by user in v1 should NOT be overwritten
    const dir2 = await makeTempDir();
    await fs.writeFile(
      path.join(dir2, 'settings.json'),
      JSON.stringify({
        ...DEFAULT_SETTINGS,
        hotkey: 'Alt+Space',
        modeSwitchHotkey: 'Ctrl+Shift+L',
      }),
      'utf-8',
    );
    const customStore = new AppStore(dir2);
    await customStore.load();
    expect(customStore.getSettings().hotkey).toBe('Alt+Space');
    expect(customStore.getSettings().modeSwitchHotkey).toBe('Ctrl+Shift+L');
  });

  it('serializes concurrent updates safely and supports resetSettings', async () => {
    const dir = await makeTempDir();
    const store = new AppStore(dir);
    await store.load();

    await Promise.all([
      store.updateSettings({ autoPaste: false }),
      store.updateSettings({ restoreClipboard: true }),
      store.updateSettings({ hotkey: 'Ctrl+Shift' }),
    ]);

    expect(store.getSettings().autoPaste).toBe(false);
    expect(store.getSettings().restoreClipboard).toBe(true);
    expect(store.getSettings().hotkey).toBe('Ctrl+Shift');

    const reset = await store.resetSettings();
    expect(reset.hotkey).toBe('Ctrl+Alt');
    expect(reset.autoPaste).toBe(true);
    expect(reset.restoreClipboard).toBe(false);
  });
});

it('keeps v2 language mode, privacy preferences and custom shortcuts on upgrade', async () => {
  const dir = await makeTempDir();
  await fs.writeFile(
    path.join(dir, 'settings.json'),
    JSON.stringify({
      _schemaVersion: 2,
      hotkey: 'Ctrl+Shift+H',
      mode: 'same-language',
      sameLanguageSource: 'english',
      autoPaste: false,
      saveHistory: false,
    }),
  );
  const store = new AppStore(dir);
  await store.load();
  expect(store.getSettings()).toMatchObject({
    hotkey: 'Ctrl+Shift+H',
    mode: 'same-language',
    sameLanguageSource: 'english',
    autoPaste: false,
    saveHistory: false,
    uiLanguage: 'tr',
    terms: [],
  });
  await store.updateSettings({
    uiLanguage: 'en',
    terms: [{ heard: 'super base', written: 'Supabase' }],
  });
  const reloaded = new AppStore(dir);
  await reloaded.load();
  expect(reloaded.getSettings()).toEqual(store.getSettings());
  if (process.platform !== 'win32') {
    const stat = await fs.stat(path.join(dir, 'settings.json'));
    expect(stat.mode & 0o077).toBe(0);
  }
});

it('does not retain failed writes and still accepts later changes', async () => {
  const dir = await makeTempDir();
  const store = new AppStore(dir);
  await store.load();
  const file = path.join(dir, 'settings.json');
  await fs.rename(file, file + '.bak');
  await fs.mkdir(file);
  await expect(store.updateSettings({ saveHistory: false })).rejects.toThrow();
  expect(store.getSettings().saveHistory).toBe(DEFAULT_SETTINGS.saveHistory);
  await fs.rmdir(file);
  await store.updateSettings({ autoPaste: false });
  expect(store.getSettings().autoPaste).toBe(false);
});

describe('Settings recovery', () => {
  it.each([
    ['truncated JSON', '{"saveHistory": false, "autoPa'],
    ['an empty file', ''],
    ['null', 'null'],
    ['trailing-comma JSON', '{"saveHistory": false,}'],
  ])('backs up %s and keeps history off', async (_name, bytes) => {
    const dir = await makeTempDir();
    const file = path.join(dir, 'settings.json');
    await fs.writeFile(file, bytes);
    const store = new AppStore(dir);
    await store.load();
    expect(await fs.readFile(file + '.corrupt', 'utf-8')).toBe(bytes);
    expect(store.getSettings().saveHistory).toBe(false);
    expect(store.issue).toBe('corrupt');
    expect(JSON.parse(await fs.readFile(file, 'utf-8')).saveHistory).toBe(false);
  });

  it('retries a transient read error without touching the file', async () => {
    const dir = await makeTempDir();
    const file = path.join(dir, 'settings.json');
    const terms = [{ heard: 'super base', written: 'Supabase' }];
    const bytes = JSON.stringify({
      _schemaVersion: 2,
      saveHistory: false,
      autoPaste: false,
      terms,
    });
    await fs.writeFile(file, bytes);
    vi.spyOn(fs, 'readFile').mockRejectedValueOnce(
      Object.assign(new Error('busy'), { code: 'EBUSY' }),
    );
    const store = new AppStore(dir);
    await store.load();
    expect(await fs.readFile(file, 'utf-8')).toBe(bytes);
    expect(store.getSettings()).toMatchObject({ saveHistory: false, autoPaste: false, terms });
    expect(store.issue).toBeUndefined();
  });

  it('starts with history off when the settings file cannot be read', async () => {
    const dir = await makeTempDir();
    const file = path.join(dir, 'settings.json');
    await fs.mkdir(file);
    const store = new AppStore(dir);
    await expect(store.load()).resolves.toBeUndefined();
    expect(store.issue).toBe('unreadable');
    expect(store.getSettings().saveHistory).toBe(false);
    expect((await fs.stat(file)).isDirectory()).toBe(true);
    await store.updateSettings({ autoPaste: false });
    expect(store.getSettings()).toMatchObject({ saveHistory: false, autoPaste: false });
    expect((await fs.stat(file)).isDirectory()).toBe(true);
    expect(await fs.readdir(dir)).toEqual(['settings.json']);
  });

  it('keeps history off on the next launch when the recovery write fails', async () => {
    const dir = await makeTempDir();
    const file = path.join(dir, 'settings.json');
    const bytes = '{"saveHistory": false, "autoPa';
    await fs.writeFile(file, bytes);
    vi.spyOn(fs, 'open').mockRejectedValueOnce(
      Object.assign(new Error('no space'), { code: 'ENOSPC' }),
    );
    const store = new AppStore(dir);
    await store.load();
    expect(store.issue).toBe('corrupt');
    expect((await fs.readdir(dir)).sort()).toEqual(['settings.json', 'settings.json.corrupt']);
    expect(await fs.readFile(file, 'utf-8')).toBe(bytes);
    vi.restoreAllMocks();

    const next = new AppStore(dir);
    await next.load();
    expect(next.getSettings().saveHistory).toBe(false);
    expect(next.issue).toBe('corrupt');
    expect(JSON.parse(await fs.readFile(file, 'utf-8')).saveHistory).toBe(false);
  });

  it('keeps the stored settings for the next launch when settings change after a read error', async () => {
    const dir = await makeTempDir();
    const file = path.join(dir, 'settings.json');
    const ai = {
      ...profileSettings(DEFAULT_SETTINGS),
      id: 'ai',
      name: 'AI',
      program: 'ChatGPT',
      skipHistory: true,
    };
    const terms = [{ heard: 'super base', written: 'Supabase' }];
    const bytes = JSON.stringify({
      _schemaVersion: 2,
      saveHistory: false,
      profiles: [ai],
      profileId: 'ai',
      terms,
    });
    await fs.writeFile(file, bytes);
    const busy = Object.assign(new Error('busy'), { code: 'EBUSY' });
    vi.spyOn(fs, 'readFile')
      .mockRejectedValueOnce(busy)
      .mockRejectedValueOnce(busy)
      .mockRejectedValueOnce(busy)
      .mockRejectedValueOnce(busy);
    const store = new AppStore(dir);
    await store.load();
    expect(store.issue).toBe('unreadable');
    expect(store.getSettings()).toMatchObject({ saveHistory: false, profiles: [], terms: [] });

    const open = vi.spyOn(fs, 'open');
    const term = { heard: 'tayp skript', written: 'TypeScript' };
    await store.updateSettings({ uiLanguage: 'en' });
    await store.updateSettings({ terms: [term] });
    await store.updateSettings({ saveHistory: true });
    expect(store.getSettings()).toMatchObject({
      uiLanguage: 'en',
      saveHistory: true,
      terms: [term],
    });
    expect(open).not.toHaveBeenCalled();
    expect(await fs.readdir(dir)).toEqual(['settings.json']);
    expect(await fs.readFile(file, 'utf-8')).toBe(bytes);
    vi.restoreAllMocks();

    const next = new AppStore(dir);
    await next.load();
    expect(next.issue).toBeUndefined();
    expect(next.getSettings()).toMatchObject({
      uiLanguage: 'tr',
      saveHistory: false,
      profiles: [ai],
      profileId: 'ai',
      terms,
    });
  });

  it('starts a new settings file when defaults are restored after a read error', async () => {
    const dir = await makeTempDir();
    const file = path.join(dir, 'settings.json');
    await fs.mkdir(file);
    const store = new AppStore(dir);
    await store.load();
    expect(store.issue).toBe('unreadable');
    await store.updateSettings({ uiLanguage: 'en' });
    await expect(store.resetSettings()).resolves.toEqual(DEFAULT_SETTINGS);
    expect(store.issue).toBeUndefined();
    expect((await fs.stat(file + '.corrupt')).isDirectory()).toBe(true);
    await store.updateSettings({ autoPaste: false });
    expect(JSON.parse(await fs.readFile(file, 'utf-8'))).toMatchObject({
      uiLanguage: 'tr',
      saveHistory: true,
      autoPaste: false,
    });

    const next = new AppStore(dir);
    await next.load();
    expect(next.issue).toBeUndefined();
    expect(next.getSettings()).toEqual({ ...DEFAULT_SETTINGS, autoPaste: false });

    await fs.rm(file);
    const fresh = new AppStore(dir);
    await fresh.load();
    expect(fresh.issue).toBeUndefined();
    expect(fresh.getSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('stays in memory when the new settings file cannot be written after a read error', async () => {
    const dir = await makeTempDir();
    const file = path.join(dir, 'settings.json');
    await fs.mkdir(file);
    const store = new AppStore(dir);
    await store.load();
    vi.spyOn(fs, 'open').mockRejectedValueOnce(
      Object.assign(new Error('no space'), { code: 'ENOSPC' }),
    );
    await expect(store.resetSettings()).rejects.toThrow();
    expect(store.issue).toBe('unreadable');
    await store.updateSettings({ autoPaste: false });
    expect(store.getSettings().autoPaste).toBe(false);
    expect((await fs.readdir(dir)).sort()).toEqual([
      'settings.json.corrupt',
      'settings.json.recovering',
    ]);
    vi.restoreAllMocks();

    const next = new AppStore(dir);
    await next.load();
    expect(next.issue).toBe('corrupt');
    expect(next.getSettings()).toMatchObject({ saveHistory: false, autoPaste: true });
    expect((await fs.readdir(dir)).sort()).toEqual(['settings.json', 'settings.json.corrupt']);
  });

  it('uses plain defaults on a fresh install', async () => {
    const dir = await makeTempDir();
    const store = new AppStore(dir);
    await store.load();
    expect(store.getSettings().saveHistory).toBe(true);
    expect(store.issue).toBeUndefined();
    await expect(fs.access(path.join(dir, 'settings.json.corrupt'))).rejects.toThrow();
  });

  it('salvages valid profiles and backs up the original file', async () => {
    const dir = await makeTempDir();
    const file = path.join(dir, 'settings.json');
    const ai = {
      ...profileSettings(DEFAULT_SETTINGS),
      id: 'ai',
      name: 'AI',
      program: 'ChatGPT',
      skipHistory: true,
    };
    const mail = { ...ai, id: 'mail', name: 'Mail', program: 'Mail' };
    const bytes = JSON.stringify({
      _schemaVersion: 2,
      profileId: 'mail',
      profiles: [
        ai,
        { ...mail, color: 'blue' },
        { ...ai, id: 'bad', name: 5, program: 'Bad' },
        { ...ai, name: 'Copy', program: 'Copy' },
      ],
    });
    await fs.writeFile(file, bytes);
    const store = new AppStore(dir);
    await store.load();
    expect(store.getSettings().profiles).toEqual([ai, mail]);
    expect(store.getSettings().profileId).toBe('mail');
    expect(store.issue).toBe('partial');
    expect(await fs.readFile(file + '.corrupt', 'utf-8')).toBe(bytes);

    const reloaded = new AppStore(dir);
    await reloaded.load();
    await reloaded.updateSettings({ autoPaste: false });
    const updated = new AppStore(dir);
    await updated.load();
    expect(updated.getSettings()).toMatchObject({ profileId: 'mail', profiles: [ai, mail] });
    expect(updated.issue).toBeUndefined();
    expect(await fs.readFile(file + '.corrupt', 'utf-8')).toBe(bytes);
  });

  it('saves a repaired current file once so later launches are clean', async () => {
    const dir = await makeTempDir();
    const file = path.join(dir, 'settings.json');
    const bytes = JSON.stringify({
      _schemaVersion: 2,
      saveHistory: false,
      profiles: [{ id: 'x', name: 5 }],
    });
    await fs.writeFile(file, bytes);
    const first = new AppStore(dir);
    await first.load();
    expect(first.issue).toBe('partial');
    expect(await fs.readFile(file + '.corrupt', 'utf-8')).toBe(bytes);

    const copy = vi.spyOn(fs, 'copyFile');
    for (let launch = 2; launch <= 3; launch++) {
      const store = new AppStore(dir);
      await store.load();
      expect(store.issue).toBeUndefined();
      expect(store.getSettings()).toEqual(first.getSettings());
    }
    expect(copy).not.toHaveBeenCalled();
    expect(await fs.readFile(file + '.corrupt', 'utf-8')).toBe(bytes);
    expect(JSON.parse(await fs.readFile(file, 'utf-8'))).toMatchObject({
      _schemaVersion: 2,
      saveHistory: false,
      profiles: [],
    });
  });

  it('leaves a file from a newer version as it is', async () => {
    const dir = await makeTempDir();
    const file = path.join(dir, 'settings.json');
    const bytes = JSON.stringify({ _schemaVersion: 3, tone: 'pirate', autoPaste: false });
    await fs.writeFile(file, bytes);
    const store = new AppStore(dir);
    await store.load();
    expect(store.issue).toBe('partial');
    expect(store.getSettings()).toMatchObject({ tone: DEFAULT_SETTINGS.tone, autoPaste: false });
    expect(await fs.readFile(file, 'utf-8')).toBe(bytes);
  });

  it.each([
    ['a damaged file', '{"saveHistory": false, "autoPa'],
    ['a partly invalid file', JSON.stringify({ _schemaVersion: 2, profiles: [5] })],
  ])('starts fresh when settings.json is deleted after recovering %s', async (_name, bytes) => {
    const dir = await makeTempDir();
    const file = path.join(dir, 'settings.json');
    await fs.writeFile(file, bytes);
    const store = new AppStore(dir);
    await store.load();
    expect(store.issue).toBeDefined();
    await fs.rm(file);

    const next = new AppStore(dir);
    await next.load();
    expect(next.issue).toBeUndefined();
    expect(next.getSettings()).toEqual(DEFAULT_SETTINGS);
    expect(await fs.readFile(file + '.corrupt', 'utf-8')).toBe(bytes);
  });

  it('keeps valid glossary terms next to an over-long one', async () => {
    const dir = await makeTempDir();
    const term = { heard: 'super base', written: 'Supabase' };
    await fs.writeFile(
      path.join(dir, 'settings.json'),
      JSON.stringify({ _schemaVersion: 2, terms: [term, { heard: 'x'.repeat(81), written: 'X' }] }),
    );
    const store = new AppStore(dir);
    await store.load();
    expect(store.getSettings().terms).toEqual([term]);
  });

  it('removes leftover temporary files on load and after clearing history', async () => {
    const dir = await makeTempDir();
    await fs.writeFile(path.join(dir, 'history.json.tmp-4242-1700000000000-7'), '[{"secret":1}]');
    await fs.writeFile(path.join(dir, 'settings.json.tmp-1-2-3'), '{}');
    const store = new AppStore(dir);
    await store.load();
    expect((await fs.readdir(dir)).sort()).toEqual(['settings.json']);
    await fs.writeFile(path.join(dir, 'history.json.tmp-4242-1700000000001-8'), '[{"secret":2}]');
    await store.clearHistory();
    expect((await fs.readdir(dir)).sort()).toEqual(['history.json', 'settings.json']);
    expect(await fs.readFile(path.join(dir, 'history.json'), 'utf-8')).toBe('[]');
  });
});
