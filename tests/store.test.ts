import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AppStore } from '../src/main/store';
import { DEFAULT_SETTINGS } from '../src/shared/types';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fisilda-store-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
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
