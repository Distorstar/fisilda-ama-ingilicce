import { describe, expect, it } from 'vitest';
import { tabShortcutIndex } from '../src/shared/tabs';

const key = (
  code: string,
  mods: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'altGraph', boolean>> = {},
) => ({
  code,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

describe('Sekme kısayolları', () => {
  it('macOS’ta Cmd veya Ctrl ile sekme değiştirir', () => {
    expect(tabShortcutIndex(key('Digit1', { metaKey: true }), 'darwin')).toBe(0);
    expect(tabShortcutIndex(key('Digit5', { ctrlKey: true }), 'darwin')).toBe(4);
  });
  it('macOS’ta Option + rakamı klavyeye bırakır', () => {
    expect(tabShortcutIndex(key('Digit3', { altKey: true }), 'darwin')).toBeNull();
    expect(tabShortcutIndex(key('Digit3', { metaKey: true, altKey: true }), 'darwin')).toBeNull();
  });
  it('diğer sistemlerde bugünkü davranışı korur', () => {
    expect(tabShortcutIndex(key('Digit2', { ctrlKey: true }), 'linux')).toBe(1);
    expect(tabShortcutIndex(key('Digit2', { altKey: true }), 'linux')).toBe(1);
    expect(tabShortcutIndex(key('Digit3', { ctrlKey: true, altKey: true }), 'win32')).toBeNull();
    expect(tabShortcutIndex(key('Digit3', { altGraph: true, altKey: true }), 'linux')).toBeNull();
  });
  it('Shift ile ve başka tuşlarda çalışmaz', () => {
    for (const platform of ['darwin', 'linux', 'win32'] as const) {
      expect(
        tabShortcutIndex(key('Digit1', { metaKey: true, shiftKey: true }), platform),
      ).toBeNull();
      expect(
        tabShortcutIndex(key('Digit1', { ctrlKey: true, shiftKey: true }), platform),
      ).toBeNull();
    }
    for (const code of ['Digit8', 'Digit0', 'Numpad1', 'KeyA'])
      expect(tabShortcutIndex(key(code, { ctrlKey: true, metaKey: true }), 'linux')).toBeNull();
    expect(tabShortcutIndex(key('Digit1'), 'linux')).toBeNull();
  });
});
