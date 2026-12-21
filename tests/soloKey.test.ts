import { afterEach, describe, expect, it } from 'vitest';
import { readSettings } from '../src/main/validation';
import { DEFAULT_SETTINGS } from '../src/shared/types';

describe('single-key dictation shortcut settings', () => {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
  const on = (value: NodeJS.Platform) => Object.defineProperty(process, 'platform', { value });
  afterEach(() => {
    Object.defineProperty(process, 'platform', platform);
  });

  it.each(['linux', 'win32', 'darwin'] as const)('accepts Right Ctrl for dictation on %s', (os) => {
    on(os);
    expect(readSettings({ hotkey: 'CtrlRight' }).hotkey).toBe('CtrlRight');
  });

  it.each([
    { modeSwitchHotkey: 'CtrlRight' },
    { rawHotkey: 'CtrlRight' },
    { translateHotkey: 'CtrlRight' },
    { hotkey: 'CtrlRight+A' },
    { hotkey: 'Shift+CtrlRight' },
    { hotkey: 'ShiftRight' },
  ])('rejects %j', (patch) => {
    on('linux');
    expect(() => readSettings(patch)).toThrow();
  });

  it.each(['linux', 'win32'] as const)('keeps Right Alt and Right Command to macOS (%s)', (os) => {
    on(os);
    expect(() => readSettings({ hotkey: 'AltRight' })).toThrow();
    expect(() => readSettings({ hotkey: 'MetaRight' })).toThrow();
  });

  it('accepts Right Option and Right Command on macOS', () => {
    on('darwin');
    expect(readSettings({ hotkey: 'AltRight' }).hotkey).toBe('AltRight');
    expect(readSettings({ hotkey: 'MetaRight' }).hotkey).toBe('MetaRight');
  });

  it('falls back to the default shortcut for a macOS-only key stored on Linux', () => {
    on('linux');
    const out: { repaired?: boolean } = {};
    const stored = { hotkey: 'AltRight', sounds: false };
    const settings = readSettings(stored, DEFAULT_SETTINGS, false, out);
    expect(settings).toEqual({ ...DEFAULT_SETTINGS, sounds: false });
    expect(settings.hotkey).toBe('Ctrl+Alt');
    expect(out.repaired).toBe(true);
  });

  it('keeps existing chords valid', () => {
    on('linux');
    expect(readSettings({ hotkey: 'Ctrl+Shift', modeSwitchHotkey: 'Ctrl+Alt+M' }).hotkey).toBe(
      'Ctrl+Shift',
    );
  });
});
