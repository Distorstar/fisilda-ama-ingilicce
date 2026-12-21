import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/shared/types';
import {
  acceleratorsConflict,
  extendsModifierChord,
  formatAcceleratorForDisplay,
  HotkeyStateMachine,
  isElectronGlobalShortcutCompatible,
  KEY_CODES,
  parseAccelerator,
  RepeatGate,
  toElectronAccelerator,
  type KeyEventInput,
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

describe('RepeatGate', () => {
  it('lets only the first press of an auto-repeat stream through', () => {
    const gate = new RepeatGate();
    expect(gate.press(0)).toBe(true);
    expect(gate.press(658)).toBe(false);
    let now = 658;
    for (let i = 0; i < 10; i += 1) {
      now += 40;
      expect(gate.press(now)).toBe(false);
    }
    gate.release();
    expect(gate.press(now + 300)).toBe(true);
  });

  it('heals without key-up after a quiet period and ignores a release inside the repeat stream', () => {
    const gate = new RepeatGate();
    const results: boolean[] = [];
    for (let now = 0; now <= 1600; now += now === 0 ? 658 : 40) {
      results.push(gate.press(now));
    }
    expect(results[0]).toBe(true);
    expect(results.slice(1).every((fresh) => !fresh)).toBe(true);
    const last = 658 + Math.floor((1600 - 658) / 40) * 40;
    expect(gate.press(last + 1200)).toBe(true);

    const other = new RepeatGate();
    other.press(0);
    other.press(658);
    other.release();
    expect(other.press(698)).toBe(false);
  });
});

describe('HotkeyStateMachine — key auto-repeat', () => {
  const combo = { ctrlKey: true, altKey: false, shiftKey: true, metaKey: false, keycode: KEY_CODES.Space };

  it('never stops a toggle take on repeated key-downs', () => {
    const sm = new HotkeyStateMachine('CommandOrControl+Shift+Space', 'toggle', 'linux');
    expect(sm.handleKeyDown({ ...combo, timestampMs: 0 })).toEqual({ type: 'start', locked: true });
    expect(sm.handleKeyDown({ ...combo, timestampMs: 658, repeat: true })).toBeNull();
    expect(sm.handleKeyDown({ ...combo, timestampMs: 698, repeat: true })).toBeNull();
    expect(sm.getState()).toBe('locked');
  });

  it('ignores repeats while a hybrid take is locked', () => {
    const sm = new HotkeyStateMachine('CommandOrControl+Shift+Space', 'hybrid', 'linux');
    sm.setExternalLocked(true);
    expect(sm.handleKeyDown({ ...combo, timestampMs: 700, repeat: true })).toBeNull();
    expect(sm.getState()).toBe('locked');
  });

  it('does not restart an idle modifier-only chord on a repeated modifier key-down', () => {
    const sm = new HotkeyStateMachine('Ctrl+Alt', 'hold', 'linux');
    const mods = { ctrlKey: true, altKey: false, shiftKey: false, metaKey: false };
    expect(sm.handleKeyDown({ ...mods, keycode: KEY_CODES.Ctrl, timestampMs: 0 })).toBeNull();
    expect(sm.handleKeyDown({ ...mods, keycode: KEY_CODES.Alt, timestampMs: 30 })).toEqual({
      type: 'start',
      locked: false,
    });
    sm.forceIdle();
    expect(
      sm.handleKeyDown({ ...mods, altKey: true, keycode: KEY_CODES.Alt, timestampMs: 688, repeat: true }),
    ).toBeNull();
    expect(sm.getState()).toBe('idle');
  });
});

describe('HotkeyStateMachine — pointer activity', () => {
  const key = (keycode: number, mods: Partial<KeyEventInput>, timestampMs: number): KeyEventInput => ({
    keycode,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    metaKey: false,
    timestampMs,
    ...mods,
  });

  it('cancels a hybrid Ctrl+Shift chord and stays quiet until the modifiers are released', () => {
    const sm = new HotkeyStateMachine('Ctrl+Shift', 'hybrid', 'linux');
    expect(sm.handleKeyDown(key(KEY_CODES.Ctrl, {}, 0))).toBeNull();
    expect(sm.handleKeyDown(key(KEY_CODES.Shift, { ctrlKey: true }, 30))).toEqual({
      type: 'start',
      locked: false,
    });
    expect(sm.handlePointerActivity()).toEqual({ type: 'cancel' });
    expect(sm.getState()).toBe('idle');
    expect(sm.handleKeyUp(key(KEY_CODES.Shift, { ctrlKey: true }, 200))).toBeNull();
    expect(sm.handleKeyUp(key(KEY_CODES.Ctrl, {}, 220))).toBeNull();
    expect(sm.getState()).toBe('idle');

    expect(sm.handleKeyDown(key(KEY_CODES.Ctrl, {}, 1000))).toBeNull();
    expect(sm.handleKeyDown(key(KEY_CODES.Shift, { ctrlKey: true }, 1030))).toEqual({
      type: 'start',
      locked: false,
    });
  });

  it('turns the later release of a cancelled hold chord into nothing', () => {
    const sm = new HotkeyStateMachine('Ctrl+Alt', 'hold', 'linux');
    sm.handleKeyDown(key(KEY_CODES.Ctrl, {}, 0));
    expect(sm.handleKeyDown(key(KEY_CODES.Alt, { ctrlKey: true }, 30))).toEqual({
      type: 'start',
      locked: false,
    });
    expect(sm.handlePointerActivity()).toEqual({ type: 'cancel' });
    expect(sm.getState()).toBe('idle');
    expect(sm.handleKeyUp(key(KEY_CODES.Alt, { ctrlKey: true }, 900))).toBeNull();
    expect(sm.handleKeyUp(key(KEY_CODES.Ctrl, {}, 920))).toBeNull();
  });

  it('keeps the chord suppressed after a click until a required modifier is released', () => {
    const sm = new HotkeyStateMachine('Ctrl+Alt', 'hold', 'linux');
    sm.handleKeyDown(key(KEY_CODES.Ctrl, {}, 0));
    expect(sm.handleKeyDown(key(KEY_CODES.Alt, { ctrlKey: true }, 30))).toEqual({
      type: 'start',
      locked: false,
    });
    expect(sm.handlePointerActivity()).toEqual({ type: 'cancel' });
    expect(sm.handleKeyDown(key(KEY_CODES.AltRight, { ctrlKey: true, altKey: true }, 200))).toBeNull();
    expect(sm.getState()).toBe('idle');
  });

  it('drops a pending toggle start', () => {
    const sm = new HotkeyStateMachine('Ctrl+Alt', 'toggle', 'linux');
    sm.handleKeyDown(key(KEY_CODES.Ctrl, {}, 0));
    expect(sm.handleKeyDown(key(KEY_CODES.Alt, { ctrlKey: true }, 30))).toBeNull();
    expect(sm.handlePointerActivity()).toBeNull();
    expect(sm.handleKeyUp(key(KEY_CODES.Alt, { ctrlKey: true }, 200))).toBeNull();
    expect(sm.handleKeyUp(key(KEY_CODES.Ctrl, {}, 220))).toBeNull();
    expect(sm.getState()).toBe('idle');
  });

  it('keeps a locked take running when the stop chord is mixed with a click', () => {
    const sm = new HotkeyStateMachine('Ctrl+Alt', 'hybrid', 'linux');
    sm.setExternalLocked(true);
    sm.handleKeyDown(key(KEY_CODES.Ctrl, {}, 0));
    expect(sm.handleKeyDown(key(KEY_CODES.Alt, { ctrlKey: true }, 30))).toBeNull();
    expect(sm.handlePointerActivity()).toBeNull();
    expect(sm.handleKeyUp(key(KEY_CODES.Alt, { ctrlKey: true }, 200))).toBeNull();
    expect(sm.handleKeyUp(key(KEY_CODES.Ctrl, {}, 220))).toBeNull();
    expect(sm.getState()).toBe('locked');

    sm.handleKeyDown(key(KEY_CODES.Ctrl, {}, 1000));
    expect(sm.handleKeyDown(key(KEY_CODES.Alt, { ctrlKey: true }, 1030))).toBeNull();
    expect(sm.handleKeyUp(key(KEY_CODES.Alt, { ctrlKey: true }, 1100))).toEqual({ type: 'stop' });
  });

  it('changes nothing when no chord is armed', () => {
    const sm = new HotkeyStateMachine('Ctrl+Alt', 'hybrid', 'linux');
    expect(sm.handlePointerActivity()).toBeNull();
    sm.handleKeyDown(key(KEY_CODES.Ctrl, {}, 0));
    expect(sm.handleKeyDown(key(KEY_CODES.Alt, { ctrlKey: true }, 30))).toEqual({
      type: 'start',
      locked: false,
    });
  });

  it('ignores pointer activity for a standard shortcut', () => {
    const sm = new HotkeyStateMachine('Ctrl+Shift+Space', 'hybrid', 'linux');
    expect(
      sm.handleKeyDown(key(KEY_CODES.Space, { ctrlKey: true, shiftKey: true }, 0)),
    ).toEqual({ type: 'start', locked: false });
    expect(sm.handlePointerActivity()).toBeNull();
    expect(sm.getState()).toBe('holding');
  });
});

describe('shortcut helpers', () => {
  it('detects one-time shortcuts that extend a modifier-only chord', () => {
    expect(extendsModifierChord('Ctrl+Alt+P', 'Ctrl+Alt')).toBe(true);
    expect(extendsModifierChord('Ctrl+F7', 'Ctrl+Alt')).toBe(false);
    expect(extendsModifierChord('Ctrl+Alt+Shift+P', 'Ctrl+Alt')).toBe(true);
    expect(extendsModifierChord('Ctrl+Alt+P', 'Ctrl+Alt+Space')).toBe(false);
    expect(extendsModifierChord('Ctrl+Alt', 'Ctrl+Alt')).toBe(false);
  });

  it('translates stored key names to the spelling Electron registers', () => {
    expect(toElectronAccelerator('Ctrl+Alt+ArrowUp')).toBe('Ctrl+Alt+Up');
    expect(toElectronAccelerator('Ctrl+Shift+Semicolon')).toBe('Ctrl+Shift+;');
    expect(toElectronAccelerator('Alt+Backquote')).toBe('Alt+`');
    expect(toElectronAccelerator('Ctrl+Alt+M')).toBe('Ctrl+Alt+M');
    expect(toElectronAccelerator('F5')).toBe('F5');
    expect(toElectronAccelerator('CommandOrControl+Shift+Space', 'linux')).toBe('Ctrl+Shift+Space');
    expect(toElectronAccelerator('CommandOrControl+Shift+Space', 'darwin')).toBe('Shift+Super+Space');
    expect(toElectronAccelerator('Ctrl+Alt')).toBeNull();
    expect(toElectronAccelerator('A+B')).toBeNull();
    expect(toElectronAccelerator('')).toBeNull();
    expect(isElectronGlobalShortcutCompatible('Ctrl+Alt+ArrowUp')).toBe(true);

    const allowed = new Set([
      ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
      ...Array.from({ length: 12 }, (_, i) => `F${i + 1}`),
      'Up', 'Down', 'Left', 'Right', 'Space', 'Tab', 'Enter', 'Escape', 'Backspace', 'Delete',
      'Insert', 'Home', 'End', 'PageUp', 'PageDown', 'CapsLock',
      ';', '=', ',', '-', '.', '/', '`', '[', '\\', ']', "'",
    ]);
    const modifierNames = ['Ctrl', 'CtrlRight', 'Alt', 'AltRight', 'Shift', 'ShiftRight', 'Meta', 'MetaRight'];
    for (const name of Object.keys(KEY_CODES)) {
      if (modifierNames.includes(name)) continue;
      const translated = toElectronAccelerator(`Ctrl+Alt+${name}`);
      expect(translated, name).not.toBeNull();
      const token = translated!.slice('Ctrl+Alt+'.length);
      expect(allowed.has(token), `${name} -> ${token}`).toBe(true);
    }
  });
});

describe('solo Right Ctrl', () => {
  const key = (
    keycode: number,
    timestampMs: number,
    mods: Partial<KeyEventInput> = {},
  ): KeyEventInput => ({
    keycode,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    metaKey: false,
    timestampMs,
    ...mods,
  });
  const down = (at: number, mods: Partial<KeyEventInput> = {}) =>
    key(KEY_CODES.CtrlRight, at, { ctrlKey: true, ...mods });
  const up = (at: number, mods: Partial<KeyEventInput> = {}) => key(KEY_CODES.CtrlRight, at, mods);

  it('starts on press and stops on release in hold mode', () => {
    const sm = new HotkeyStateMachine('CtrlRight', 'hold', 'linux');
    expect(sm.handleKeyDown(down(0))).toEqual({ type: 'start', locked: false });
    expect(sm.getState()).toBe('holding');
    expect(sm.handleKeyUp(up(900))).toEqual({ type: 'stop' });
    expect(sm.getState()).toBe('idle');
  });

  it('locks on a hybrid tap, stops on the next tap and stops a long hold on release', () => {
    const sm = new HotkeyStateMachine('CtrlRight', 'hybrid', 'linux', 260);
    expect(sm.handleKeyDown(down(0))).toEqual({ type: 'start', locked: false });
    expect(sm.handleKeyUp(up(120))).toEqual({ type: 'lock' });
    expect(sm.getState()).toBe('locked');
    expect(sm.handleKeyDown(down(2000))).toBeNull();
    expect(sm.handleKeyUp(up(2080))).toEqual({ type: 'stop' });
    expect(sm.getState()).toBe('idle');

    expect(sm.handleKeyDown(down(4000))).toEqual({ type: 'start', locked: false });
    expect(sm.handleKeyUp(up(4400))).toEqual({ type: 'stop' });
    expect(sm.getState()).toBe('idle');
  });

  it('starts a toggle take on release and stops it on the next release', () => {
    const sm = new HotkeyStateMachine('CtrlRight', 'toggle', 'linux');
    expect(sm.handleKeyDown(down(0))).toBeNull();
    expect(sm.handleKeyUp(up(80))).toEqual({ type: 'start', locked: true });
    expect(sm.getState()).toBe('locked');
    expect(sm.handleKeyDown(down(3000))).toBeNull();
    expect(sm.handleKeyUp(up(3080))).toEqual({ type: 'stop' });
    expect(sm.getState()).toBe('idle');
  });

  it('cancels for Right Ctrl + C and starts again on the next solo press', () => {
    const sm = new HotkeyStateMachine('CtrlRight', 'hybrid', 'linux');
    expect(sm.handleKeyDown(down(0))).toEqual({ type: 'start', locked: false });
    expect(sm.handleKeyDown(key(KEY_CODES.C, 40, { ctrlKey: true }))).toEqual({ type: 'cancel' });
    expect(sm.getState()).toBe('idle');
    expect(sm.handleKeyUp(key(KEY_CODES.C, 90, { ctrlKey: true }))).toBeNull();
    expect(sm.handleKeyDown(down(400))).toBeNull();
    expect(sm.handleKeyUp(up(500))).toBeNull();
    expect(sm.getState()).toBe('idle');
    expect(sm.handleKeyDown(down(1000))).toEqual({ type: 'start', locked: false });
  });

  it('keeps a locked take running for Right Ctrl + C', () => {
    const sm = new HotkeyStateMachine('CtrlRight', 'hybrid', 'linux');
    sm.setExternalLocked(true);
    expect(sm.handleKeyDown(down(0))).toBeNull();
    expect(sm.handleKeyDown(key(KEY_CODES.C, 40, { ctrlKey: true }))).toBeNull();
    expect(sm.handleKeyUp(up(120))).toBeNull();
    expect(sm.getState()).toBe('locked');
    expect(sm.handleKeyDown(down(1000))).toBeNull();
    expect(sm.handleKeyUp(up(1080))).toEqual({ type: 'stop' });
  });

  it.each(['hybrid', 'hold', 'toggle'] as const)(
    'ignores Left Ctrl on its own in %s mode',
    (mode) => {
      const sm = new HotkeyStateMachine('CtrlRight', mode, 'linux');
      expect(sm.handleKeyDown(key(KEY_CODES.Ctrl, 0, { ctrlKey: true }))).toBeNull();
      expect(sm.handleKeyDown(key(KEY_CODES.Ctrl, 700, { ctrlKey: true, repeat: true }))).toBeNull();
      expect(sm.handleKeyUp(key(KEY_CODES.Ctrl, 900))).toBeNull();
      expect(sm.getState()).toBe('idle');
    },
  );

  it('does not start while Shift is held and works again after release', () => {
    const sm = new HotkeyStateMachine('CtrlRight', 'hold', 'linux');
    expect(sm.handleKeyDown(key(KEY_CODES.Shift, 0, { shiftKey: true }))).toBeNull();
    expect(sm.handleKeyDown(down(50, { shiftKey: true }))).toBeNull();
    expect(sm.handleKeyUp(up(300, { shiftKey: true }))).toBeNull();
    expect(sm.handleKeyUp(key(KEY_CODES.Shift, 350))).toBeNull();
    expect(sm.getState()).toBe('idle');
    expect(sm.handleKeyDown(down(1000))).toEqual({ type: 'start', locked: false });
  });

  it('cancels when Shift joins a held solo key', () => {
    const sm = new HotkeyStateMachine('CtrlRight', 'hold', 'linux');
    expect(sm.handleKeyDown(down(0))).toEqual({ type: 'start', locked: false });
    expect(sm.handleKeyDown(key(KEY_CODES.Shift, 60, { ctrlKey: true, shiftKey: true }))).toEqual({
      type: 'cancel',
    });
    expect(sm.handleKeyUp(up(200, { shiftKey: true }))).toBeNull();
    expect(sm.getState()).toBe('idle');
  });

  it('ignores auto-repeat for as long as the key is held', () => {
    const sm = new HotkeyStateMachine('CtrlRight', 'hybrid', 'win32', 260);
    expect(sm.handleKeyDown(down(0))).toEqual({ type: 'start', locked: false });
    for (let at = 500; at <= 2000; at += 30) {
      expect(sm.handleKeyDown(down(at)), `repeat at ${at}`).toBeNull();
    }
    expect(sm.getState()).toBe('holding');
    expect(sm.handleKeyUp(up(2010))).toEqual({ type: 'stop' });
  });

  it('starts again after a missed key-up', () => {
    const sm = new HotkeyStateMachine('CtrlRight', 'hold', 'linux');
    expect(sm.handleKeyDown(down(0))).toEqual({ type: 'start', locked: false });
    expect(sm.handleKeyDown(down(500))).toBeNull();
    expect(sm.handleKeyDown(down(2000))).toEqual({ type: 'start', locked: false });
    expect(sm.handleKeyUp(up(2200))).toEqual({ type: 'stop' });
  });

  it('does not carry a cancelled press over a missed key-up', () => {
    const sm = new HotkeyStateMachine('CtrlRight', 'hold', 'linux');
    expect(sm.handleKeyDown(down(0))).toEqual({ type: 'start', locked: false });
    expect(sm.handleKeyDown(key(KEY_CODES.C, 40, { ctrlKey: true }))).toEqual({ type: 'cancel' });
    expect(sm.handleKeyDown(down(1600))).toEqual({ type: 'start', locked: false });
  });

  it('cancels with Escape while locked or held', () => {
    const sm = new HotkeyStateMachine('CtrlRight', 'hybrid', 'linux');
    expect(sm.handleKeyDown(down(0))).toEqual({ type: 'start', locked: false });
    expect(sm.handleKeyUp(up(100))).toEqual({ type: 'lock' });
    expect(sm.handleKeyDown(key(KEY_CODES.Escape, 900))).toEqual({ type: 'cancel' });
    expect(sm.getState()).toBe('idle');
    expect(sm.handleKeyDown(key(KEY_CODES.Escape, 1000))).toBeNull();

    expect(sm.handleKeyDown(down(2000))).toEqual({ type: 'start', locked: false });
    expect(sm.handleKeyDown(key(KEY_CODES.Escape, 2400, { ctrlKey: true }))).toEqual({
      type: 'cancel',
    });
    expect(sm.handleKeyUp(up(2500))).toBeNull();
    expect(sm.getState()).toBe('idle');
  });

  it('ignores a synthetic Windows AltGr', () => {
    const sm = new HotkeyStateMachine('CtrlRight', 'hybrid', 'win32');
    expect(sm.handleKeyDown(key(KEY_CODES.Ctrl, 1000, { ctrlKey: true }))).toBeNull();
    const altGr = key(KEY_CODES.AltRight, 1002, { ctrlKey: true, altKey: true });
    expect(sm.handleKeyDown(altGr)).toBeNull();
    expect(sm.handleKeyUp(key(KEY_CODES.AltRight, 1100, { ctrlKey: true }))).toBeNull();
    expect(sm.handleKeyUp(key(KEY_CODES.Ctrl, 1101))).toBeNull();
    expect(sm.getState()).toBe('idle');
    expect(sm.handleKeyDown(down(2000))).toEqual({ type: 'start', locked: false });
  });

  it('cancels on pointer activity and ignores the release', () => {
    const sm = new HotkeyStateMachine('CtrlRight', 'hold', 'linux');
    expect(sm.handleKeyDown(down(0))).toEqual({ type: 'start', locked: false });
    expect(sm.handlePointerActivity()).toEqual({ type: 'cancel' });
    expect(sm.handleKeyUp(up(300))).toBeNull();
    expect(sm.getState()).toBe('idle');
    expect(sm.handleKeyDown(down(1000))).toEqual({ type: 'start', locked: false });
  });

  it('suppresses an abandoned chord only while the solo key is down', () => {
    const sm = new HotkeyStateMachine('CtrlRight', 'hold', 'linux');
    sm.suppressCurrentChord();
    expect(sm.handleKeyDown(down(0))).toEqual({ type: 'start', locked: false });
    sm.suppressCurrentChord();
    expect(sm.getState()).toBe('idle');
    expect(sm.handleKeyUp(up(200))).toBeNull();
  });

  it('parses only the lone solo tokens', () => {
    const parsed = parseAccelerator('CtrlRight', 'linux');
    expect(parsed?.soloKey).toBe(true);
    expect(parsed?.isModifierOnly).toBe(true);
    expect(parsed?.keyCode).toBe(3613);
    expect(parsed?.keyName).toBe('CtrlRight');
    expect([...(parsed?.modifiers ?? [])]).toEqual(['ctrl']);
    expect(parseAccelerator('ctrlright')?.keyCode).toBe(KEY_CODES.CtrlRight);
    expect(parseAccelerator('AltRight', 'darwin')?.keyCode).toBe(3640);
    expect(parseAccelerator('MetaRight', 'darwin')?.keyCode).toBe(3676);
    expect(parseAccelerator('CtrlRight+A')).toBeNull();
    expect(parseAccelerator('Shift+CtrlRight')).toBeNull();
    expect(parseAccelerator('CtrlRight+AltRight')).toBeNull();
    expect(parseAccelerator('ShiftRight')).toBeNull();
    expect(parseAccelerator('Ctrl+Alt')?.soloKey).toBeUndefined();
    expect(acceleratorsConflict('CtrlRight', 'Ctrl+Alt')).toBe(false);
    expect(acceleratorsConflict('CtrlRight', 'ctrlright')).toBe(true);
    expect(toElectronAccelerator('CtrlRight')).toBeNull();
  });

  it('names the solo keys in the interface language', () => {
    expect(formatAcceleratorForDisplay('CtrlRight', 'win32', 'tr')).toBe('Sağ Ctrl');
    expect(formatAcceleratorForDisplay('CtrlRight', 'win32', 'en')).toBe('Right Ctrl');
    expect(formatAcceleratorForDisplay('CtrlRight', 'linux')).toBe('Sağ Ctrl');
    expect(formatAcceleratorForDisplay('CtrlRight', 'darwin', 'tr')).toBe('Sağ ⌃');
    expect(formatAcceleratorForDisplay('AltRight', 'darwin', 'en')).toBe('Right ⌥');
    expect(formatAcceleratorForDisplay('AltRight', 'darwin', 'tr')).toBe('Sağ ⌥');
    expect(formatAcceleratorForDisplay('MetaRight', 'darwin', 'en')).toBe('Right ⌘');
    expect(formatAcceleratorForDisplay('MetaRight', 'darwin', 'tr')).toBe('Sağ ⌘');
    expect(formatAcceleratorForDisplay('Ctrl+Alt', 'linux', 'en')).toBe('Ctrl + Alt');
    expect(formatAcceleratorForDisplay('CommandOrControl+Shift+Space', 'darwin', 'en')).toBe(
      '⌘ ⇧ Space',
    );
  });
});
