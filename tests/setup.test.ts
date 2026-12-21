import { describe, expect, it } from 'vitest';
import { setupIssues } from '../src/shared/setup';
import type { SystemCapabilities } from '../src/shared/types';

const caps: SystemCapabilities = {
  platform: 'win32',
  displayServer: 'native',
  uiohookActive: true,
  hotkeyBackend: 'uiohook',
  modeSwitchHotkeyRegistered: true,
  pasteToolAvailable: true,
  pasteToolName: 'SendInput',
  micAccessStatus: 'granted',
  accessibilityTrusted: true,
  modelsCacheDir: '',
  bundledModelsDir: '',
};
const on = { autoPaste: true };

describe('Kurulum durumu', () => {
  it('her şey hazırsa sorun göstermez', () => {
    expect(setupIssues(caps, on)).toEqual([]);
  });
  it('macOS izinlerini sırayla bildirir', () => {
    const mac = { ...caps, platform: 'darwin' as const };
    expect(setupIssues({ ...mac, accessibilityTrusted: false }, on)).toEqual(['accessibility']);
    expect(
      setupIssues({ ...mac, accessibilityTrusted: false, micAccessStatus: 'denied' }, on),
    ).toEqual(['microphone', 'accessibility']);
    expect(setupIssues({ ...mac, micAccessStatus: 'not-determined' }, on)).toEqual(['microphone']);
    expect(setupIssues({ ...mac, micAccessStatus: 'restricted' }, on)).toEqual(['microphone']);
    expect(setupIssues({ ...mac, micAccessStatus: 'unknown' }, on)).toEqual([]);
  });
  it('izinleri yalnızca macOS’ta denetler', () => {
    expect(
      setupIssues({ ...caps, micAccessStatus: 'denied', accessibilityTrusted: false }, on),
    ).toEqual([]);
  });
  it('yapıştırma aracı eksikse yalnızca otomatik yapıştırma açıkken uyarır', () => {
    const linux = {
      ...caps,
      platform: 'linux' as const,
      pasteToolAvailable: false,
    };
    expect(setupIssues(linux, on)).toEqual(['paste']);
    expect(setupIssues(linux, { autoPaste: false })).toEqual([]);
  });
  it('kısayol sorunlarını bildirir', () => {
    expect(setupIssues({ ...caps, hotkeyWarning: 'x' }, on)).toContain('hotkey');
    expect(setupIssues({ ...caps, unavailableShortcuts: ['rawHotkey'] }, on)).toContain(
      'quickKeys',
    );
    expect(setupIssues({ ...caps, unavailableShortcuts: [] }, on)).toEqual([]);
  });
  it('sabit sırayı korur', () => {
    expect(
      setupIssues(
        {
          ...caps,
          platform: 'darwin',
          micAccessStatus: 'not-determined',
          accessibilityTrusted: false,
          hotkeyWarning: 'x',
          pasteToolAvailable: false,
          unavailableShortcuts: ['rawHotkey'],
        },
        on,
      ),
    ).toEqual(['microphone', 'accessibility', 'hotkey', 'paste', 'quickKeys']);
  });
});
