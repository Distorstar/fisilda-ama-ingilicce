import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/shared/types';
import {
  acceleratorsConflict,
  formatAcceleratorForDisplay,
  HotkeyStateMachine,
  isElectronGlobalShortcutCompatible,
  KEY_CODES,
  parseAccelerator,
} from '../src/shared/hotkeys';

describe('accelerator parsing & display formatting', () => {
  it('defaults to Ctrl+Alt for dictation and Ctrl+Alt+M for mode switch', () => {
    expect(DEFAULT_SETTINGS.hotkey).toBe('Ctrl+Alt');
    expect(DEFAULT_SETTINGS.modeSwitchHotkey).toBe('Ctrl+Alt+M');
  });

  it('parses modifier-only chords like Ctrl+Alt while rejecting single modifiers', () => {
    const parsed = parseAccelerator('Ctrl+Alt', 'linux');
    expect(parsed).not.toBeNull();
    expect(parsed?.isModifierOnly).toBe(true);
    expect(parsed?.keyCode).toBeNull();
    expect(parsed?.modifiers.has('ctrl')).toBe(true);
    expect(parsed?.modifiers.has('alt')).toBe(true);

    expect(parseAccelerator('Ctrl', 'linux')).toBeNull();
    expect(isElectronGlobalShortcutCompatible('Ctrl+Alt', 'linux')).toBe(false);
    expect(isElectronGlobalShortcutCompatible('Ctrl+Alt+M', 'linux')).toBe(true);

    expect(formatAcceleratorForDisplay('Ctrl+Alt', 'linux')).toBe('Ctrl + Alt');
    expect(formatAcceleratorForDisplay('Ctrl+Alt', 'darwin')).toBe('⌃ ⌥');
  });

  it('resolves CommandOrControl per platform and detects shortcut conflicts', () => {
    const win = parseAccelerator('CommandOrControl+Shift+Space', 'win32');
    expect(win?.modifiers.has('ctrl')).toBe(true);
    expect(win?.modifiers.has('shift')).toBe(true);
    expect(win?.keyCode).toBe(KEY_CODES.Space);

    const mac = parseAccelerator('CommandOrControl+Shift+Space', 'darwin');
    expect(mac?.modifiers.has('meta')).toBe(true);
    expect(mac?.modifiers.has('shift')).toBe(true);
    expect(mac?.keyCode).toBe(KEY_CODES.Space);

    expect(formatAcceleratorForDisplay('CommandOrControl+Shift+Space', 'darwin')).toBe('⌘ ⇧ Space');
    expect(formatAcceleratorForDisplay('CommandOrControl+Shift+Space', 'linux')).toBe(
      'Ctrl + Shift + Space',
    );

    expect(acceleratorsConflict('Ctrl+Alt', 'Control+Option', 'linux')).toBe(true);
    expect(acceleratorsConflict('Ctrl+Alt', 'Ctrl+Alt+M', 'linux')).toBe(false);
  });
});

describe('HotkeyStateMachine — Ctrl+Alt modifier-only default', () => {
  it('handles hybrid quick-tap to lock and second pure Ctrl+Alt tap to stop', () => {
    const sm = new HotkeyStateMachine('Ctrl+Alt', 'hybrid', 'linux', 260);

    // Press Ctrl first (altKey still false)
    expect(
      sm.handleKeyDown({
        keycode: KEY_CODES.Ctrl,
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
        metaKey: false,
        timestampMs: 1000,
      }),
    ).toBeNull();

    // Press Alt while Ctrl is held (even if libuiohook reports altKey: false pre-event!)
    expect(
      sm.handleKeyDown({
        keycode: KEY_CODES.Alt,
        ctrlKey: true,
        altKey: false,
        shiftKey: false,
        metaKey: false,
        timestampMs: 1030,
      }),
    ).toEqual({ type: 'start', locked: false });
    expect(sm.getState()).toBe('holding');

    // Release Alt after 90ms (<260ms) -> locks hands-free
    expect(
      sm.handleKeyUp({
        keycode: KEY_CODES.Alt,
        ctrlKey: true,
        altKey: false,
        shiftKey: false,
        metaKey: false,
        timestampMs: 1120,
      }),
    ).toEqual({ type: 'lock' });
    expect(sm.getState()).toBe('locked');

    // Release Ctrl -> remains locked
    expect(
      sm.handleKeyUp({
        keycode: KEY_CODES.Ctrl,
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
        metaKey: false,
        timestampMs: 1140,
      }),
    ).toBeNull();
    expect(sm.getState()).toBe('locked');

    // Second pure Ctrl+Alt tap stops locked dictation on release
    expect(
      sm.handleKeyDown({
        keycode: KEY_CODES.Alt,
        ctrlKey: true,
        altKey: true,
        shiftKey: false,
        metaKey: false,
        timestampMs: 2500,
      }),
    ).toBeNull();
    expect(
      sm.handleKeyUp({
        keycode: KEY_CODES.Alt,
        ctrlKey: true,
        altKey: false,
        shiftKey: false,
        metaKey: false,
        timestampMs: 2580,
      }),
    ).toEqual({ type: 'stop' });
    expect(sm.getState()).toBe('idle');
  });

  it('handles hybrid long hold (>= 260ms) push-to-talk and stops on release', () => {
    const sm = new HotkeyStateMachine('Ctrl+Alt', 'hybrid', 'linux', 260);

    expect(
      sm.handleKeyDown({
        keycode: KEY_CODES.Alt,
        ctrlKey: true,
        altKey: true,
        shiftKey: false,
        metaKey: false,
        timestampMs: 1000,
      }),
    ).toEqual({ type: 'start', locked: false });

    // OS key auto-repeat on Alt while holding is ignored
    expect(
      sm.handleKeyDown({
        keycode: KEY_CODES.Alt,
        ctrlKey: true,
        altKey: true,
        shiftKey: false,
        metaKey: false,
        timestampMs: 1300,
      }),
    ).toBeNull();

    // Release after 1200ms stops dictation
    expect(
      sm.handleKeyUp({
        keycode: KEY_CODES.Ctrl,
        ctrlKey: false,
        altKey: true,
        shiftKey: false,
        metaKey: false,
        timestampMs: 2200,
      }),
    ).toEqual({ type: 'stop' });
    expect(sm.getState()).toBe('idle');
  });

  it('cancels immediately if another key is pressed during Ctrl+Alt (e.g. Ctrl+Alt+T or Ctrl+Alt+M)', () => {
    const sm = new HotkeyStateMachine('Ctrl+Alt', 'hybrid', 'linux', 260);

    expect(
      sm.handleKeyDown({
        keycode: KEY_CODES.Alt,
        ctrlKey: true,
        altKey: true,
        shiftKey: false,
        metaKey: false,
        timestampMs: 1000,
      }),
    ).toEqual({ type: 'start', locked: false });

    // Pressing T for Ctrl+Alt+T cancels dictation
    expect(
      sm.handleKeyDown({
        keycode: KEY_CODES.T,
        ctrlKey: true,
        altKey: true,
        shiftKey: false,
        metaKey: false,
        timestampMs: 1050,
      }),
    ).toEqual({ type: 'cancel' });
    expect(sm.getState()).toBe('idle');

    // Modifier key-repeat while still holding Ctrl+Alt stays suppressed until release
    expect(
      sm.handleKeyDown({
        keycode: KEY_CODES.Alt,
        ctrlKey: true,
        altKey: true,
        shiftKey: false,
        metaKey: false,
        timestampMs: 1200,
      }),
    ).toBeNull();

    // Release Alt clears suppression so next Ctrl+Alt works normally
    expect(
      sm.handleKeyUp({
        keycode: KEY_CODES.Alt,
        ctrlKey: true,
        altKey: false,
        shiftKey: false,
        metaKey: false,
        timestampMs: 1250,
      }),
    ).toBeNull();
  });

  it('never suppresses Ctrl+Alt after typing capital letters (Shift+T) or Ctrl+C', () => {
    const sm = new HotkeyStateMachine('Ctrl+Alt', 'hybrid', 'linux', 260);

    // User types capital T (Shift + T)
    sm.handleKeyDown({
      keycode: KEY_CODES.Shift,
      ctrlKey: false,
      altKey: false,
      shiftKey: true,
      metaKey: false,
      timestampMs: 500,
    });
    sm.handleKeyDown({
      keycode: KEY_CODES.T,
      ctrlKey: false,
      altKey: false,
      shiftKey: true,
      metaKey: false,
      timestampMs: 530,
    });
    sm.handleKeyUp({
      keycode: KEY_CODES.T,
      ctrlKey: false,
      altKey: false,
      shiftKey: true,
      metaKey: false,
      timestampMs: 560,
    });
    sm.handleKeyUp({
      keycode: KEY_CODES.Shift,
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      metaKey: false,
      timestampMs: 590,
    });

    // Next Ctrl+Alt press must work on the very first attempt
    expect(
      sm.handleKeyDown({
        keycode: KEY_CODES.Alt,
        ctrlKey: true,
        altKey: true,
        shiftKey: false,
        metaKey: false,
        timestampMs: 800,
      }),
    ).toEqual({ type: 'start', locked: false });
  });

  it('ignores Windows synthetic AltGr (LCtrl + AltRight within <=10ms) on Turkish Q keyboards', () => {
    const sm = new HotkeyStateMachine('Ctrl+Alt', 'hybrid', 'win32', 260);

    // Windows synthesizes LCtrl immediately before AltRight when physical AltGr is pressed
    expect(
      sm.handleKeyDown({
        keycode: KEY_CODES.Ctrl,
        ctrlKey: true,
        altKey: false,
        shiftKey: false,
        metaKey: false,
        timestampMs: 1000,
      }),
    ).toBeNull();
    expect(
      sm.handleKeyDown({
        keycode: KEY_CODES.AltRight,
        ctrlKey: true,
        altKey: true,
        shiftKey: false,
        metaKey: false,
        timestampMs: 1002,
      }),
    ).toBeNull();
    expect(sm.getState()).toBe('idle');

    // Release AltGr
    sm.handleKeyUp({
      keycode: KEY_CODES.AltRight,
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      metaKey: false,
      timestampMs: 1100,
    });

    // Real Left Ctrl + Left Alt triggers normally on win32 even at 1ms delta
    sm.handleKeyDown({
      keycode: KEY_CODES.Ctrl,
      ctrlKey: true,
      altKey: false,
      shiftKey: false,
      metaKey: false,
      timestampMs: 2000,
    });
    expect(
      sm.handleKeyDown({
        keycode: KEY_CODES.Alt,
        ctrlKey: true,
        altKey: true,
        shiftKey: false,
        metaKey: false,
        timestampMs: 2001,
      }),
    ).toEqual({ type: 'start', locked: false });
  });

  it('supports Escape and Ctrl+Alt stop when dictation was started externally from Studio or Tray', () => {
    const sm = new HotkeyStateMachine('Ctrl+Alt', 'hybrid', 'linux', 260);
    sm.setExternalLocked(true);
    expect(sm.getState()).toBe('locked');

    expect(
      sm.handleKeyDown({
        keycode: KEY_CODES.Escape,
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
        metaKey: false,
        timestampMs: 1500,
      }),
    ).toEqual({ type: 'cancel' });
    expect(sm.getState()).toBe('idle');
  });
});

describe('HotkeyStateMachine — modifier + key combinations', () => {
  const baseModifiers = {
    ctrlKey: true,
    altKey: false,
    shiftKey: true,
    metaKey: false,
  };

  it('handles hybrid mode: quick tap locks hands-free, second tap stops', () => {
    const sm = new HotkeyStateMachine('CommandOrControl+Shift+Space', 'hybrid', 'linux', 260);

    expect(sm.handleKeyDown({ ...baseModifiers, keycode: KEY_CODES.Space, timestampMs: 1000 })).toEqual({
      type: 'start',
      locked: false,
    });
    expect(sm.getState()).toBe('holding');

    expect(sm.handleKeyUp({ ...baseModifiers, keycode: KEY_CODES.Space, timestampMs: 1120 })).toEqual({
      type: 'lock',
    });
    expect(sm.getState()).toBe('locked');

    expect(sm.handleKeyDown({ ...baseModifiers, keycode: KEY_CODES.Space, timestampMs: 2500 })).toEqual({
      type: 'stop',
    });
    expect(sm.getState()).toBe('idle');
  });

  it('handles toggle and hold modes deterministically', () => {
    const holdSm = new HotkeyStateMachine('CommandOrControl+Shift+Space', 'hold', 'linux');
    expect(holdSm.handleKeyDown({ ...baseModifiers, keycode: KEY_CODES.Space, timestampMs: 100 })).toEqual({
      type: 'start',
      locked: false,
    });
    expect(holdSm.handleKeyUp({ ...baseModifiers, keycode: KEY_CODES.Space, timestampMs: 150 })).toEqual({
      type: 'stop',
    });

    const toggleSm = new HotkeyStateMachine('CommandOrControl+Shift+Space', 'toggle', 'linux');
    expect(toggleSm.handleKeyDown({ ...baseModifiers, keycode: KEY_CODES.Space, timestampMs: 100 })).toEqual({
      type: 'start',
      locked: true,
    });
    expect(toggleSm.handleKeyUp({ ...baseModifiers, keycode: KEY_CODES.Space, timestampMs: 150 })).toBeNull();
    expect(toggleSm.handleKeyDown({ ...baseModifiers, keycode: KEY_CODES.Space, timestampMs: 500 })).toEqual({
      type: 'stop',
    });
  });
});
