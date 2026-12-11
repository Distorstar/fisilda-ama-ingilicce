import { describe, expect, it } from 'vitest';
import {
  formatAcceleratorForDisplay,
  HotkeyStateMachine,
  KEY_CODES,
  parseAccelerator,
} from '../src/shared/hotkeys';

describe('accelerator parsing & display formatting', () => {
  it('resolves CommandOrControl per platform', () => {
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
  });
});

describe('HotkeyStateMachine', () => {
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

    // Quick release (<260ms) locks hands-free
    expect(sm.handleKeyUp({ ...baseModifiers, keycode: KEY_CODES.Space, timestampMs: 1120 })).toEqual({
      type: 'lock',
    });
    expect(sm.getState()).toBe('locked');

    // Second tap stops
    expect(sm.handleKeyDown({ ...baseModifiers, keycode: KEY_CODES.Space, timestampMs: 2500 })).toEqual({
      type: 'stop',
    });
    expect(sm.getState()).toBe('idle');
  });

  it('handles hybrid mode: long hold (>= 260ms) stops on release', () => {
    const sm = new HotkeyStateMachine('CommandOrControl+Shift+Space', 'hybrid', 'linux', 260);

    expect(sm.handleKeyDown({ ...baseModifiers, keycode: KEY_CODES.Space, timestampMs: 1000 })).toEqual({
      type: 'start',
      locked: false,
    });

    // OS key repeat ignored while holding
    expect(sm.handleKeyDown({ ...baseModifiers, keycode: KEY_CODES.Space, timestampMs: 1200 })).toBeNull();

    // Release after 900ms stops immediately
    expect(sm.handleKeyUp({ ...baseModifiers, keycode: KEY_CODES.Shift, timestampMs: 1900 })).toEqual({
      type: 'stop',
    });
    expect(sm.getState()).toBe('idle');
  });

  it('cancels recording when Escape is pressed', () => {
    const sm = new HotkeyStateMachine('CommandOrControl+Shift+Space', 'hybrid', 'linux', 260);
    sm.handleKeyDown({ ...baseModifiers, keycode: KEY_CODES.Space, timestampMs: 1000 });
    expect(
      sm.handleKeyDown({
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
        metaKey: false,
        keycode: KEY_CODES.Escape,
        timestampMs: 1100,
      }),
    ).toEqual({ type: 'cancel' });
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
