import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KEY_CODES, toElectronAccelerator } from '../src/shared/hotkeys';
import { DEFAULT_SETTINGS, QUICK_KEYS, type AppSettings } from '../src/shared/types';
import { HotkeyManager } from '../src/main/hotkeyManager';

const shortcuts = vi.hoisted(() => ({
  callbacks: new Map<string, () => void>(),
  refuse: new Set<string>(),
  registered: [] as string[],
}));

vi.mock('electron', () => ({
  app: { isReady: () => true },
  globalShortcut: {
    register: (accelerator: string, callback: () => void) => {
      shortcuts.registered.push(accelerator);
      if (/Arrow|Semicolon|Equal|Comma|Minus|Period|Slash|Backquote|Bracket|Quote/.test(accelerator)) {
        throw new Error('conversion failure');
      }
      if (shortcuts.refuse.has(accelerator)) return false;
      shortcuts.callbacks.set(accelerator, callback);
      return true;
    },
    unregisterAll: () => {
      shortcuts.callbacks.clear();
    },
  },
}));

interface KeyEvent {
  keycode: number;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

interface ManagerInternals {
  uiohookActive: boolean;
  handleUiohookKeyDown(e: KeyEvent): void;
  handleUiohookKeyUp(e: KeyEvent): void;
  handlePointer(): void;
}

const key = (keycode: number, mods: Partial<KeyEvent> = {}): KeyEvent => ({
  keycode,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods,
});

function createManager(overrides: Partial<AppSettings> = {}, uiohook = true) {
  const manager = new HotkeyManager({ ...DEFAULT_SETTINGS, ...overrides });
  const internals = manager as unknown as ManagerInternals;
  internals.uiohookActive = uiohook;
  manager.applySettings({ ...DEFAULT_SETTINGS, ...overrides });
  const events: string[] = [];
  manager.on('action', (action: { type: string; locked?: boolean }) => {
    events.push(action.type === 'start' ? `action:start:${action.locked}` : `action:${action.type}`);
  });
  manager.on('quick', (action: string) => events.push(`quick:${action}`));
  manager.on('toggle-mode', () => events.push('toggle-mode'));
  return { manager, internals, events };
}

function fire(accelerator: string): void {
  const callback = shortcuts.callbacks.get(accelerator);
  if (!callback) throw new Error(`${accelerator} is not registered`);
  callback();
}

const chordDown = (internals: ManagerInternals) => {
  internals.handleUiohookKeyDown(key(KEY_CODES.Ctrl, { ctrlKey: true }));
  internals.handleUiohookKeyDown(key(KEY_CODES.Alt, { ctrlKey: true, altKey: true }));
};

const chordUp = (internals: ManagerInternals) => {
  internals.handleUiohookKeyUp(key(KEY_CODES.Alt, { ctrlKey: true }));
  internals.handleUiohookKeyUp(key(KEY_CODES.Ctrl));
};

describe('HotkeyManager', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(100_000);
    shortcuts.callbacks.clear();
    shortcuts.refuse.clear();
    shortcuts.registered = [];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('key auto-repeat', () => {
    it('emits a held one-time shortcut once and again after key-up', () => {
      const { internals, events } = createManager({ promptHotkey: 'Ctrl+F7' });
      fire('Ctrl+F7');
      vi.advanceTimersByTime(658);
      fire('Ctrl+F7');
      for (let i = 0; i < 10; i += 1) {
        vi.advanceTimersByTime(40);
        fire('Ctrl+F7');
      }
      expect(events).toEqual(['quick:promptHotkey']);

      internals.handleUiohookKeyUp(key(KEY_CODES.F7, { ctrlKey: true }));
      vi.advanceTimersByTime(300);
      fire('Ctrl+F7');
      expect(events).toEqual(['quick:promptHotkey', 'quick:promptHotkey']);
    });

    it('does not stop a toggle take when the dictation shortcut repeats', () => {
      const { events } = createManager({ hotkey: 'Ctrl+Shift+Space', triggerMode: 'toggle' });
      fire('Ctrl+Shift+Space');
      vi.advanceTimersByTime(658);
      fire('Ctrl+Shift+Space');
      expect(events).toEqual(['action:start:true']);
    });

    it('toggles the mode once for a held mode-switch shortcut', () => {
      const { events } = createManager();
      for (let i = 0; i < 25; i += 1) {
        fire('Ctrl+Alt+M');
        vi.advanceTimersByTime(i === 0 ? 658 : 40);
      }
      expect(events).toEqual(['toggle-mode']);
    });

    it('ignores repeats in the uIOhook mode-switch fallback', () => {
      shortcuts.refuse.add('Ctrl+Alt+M');
      const { manager, internals, events } = createManager();
      expect(manager.getDiagnostics().modeSwitchHotkeyRegistered).toBe(false);
      const m = key(KEY_CODES.M, { ctrlKey: true, altKey: true });
      for (let i = 0; i < 5; i += 1) {
        internals.handleUiohookKeyDown(m);
        vi.advanceTimersByTime(i === 0 ? 658 : 40);
      }
      expect(events.filter((e) => e === 'toggle-mode')).toHaveLength(1);
      internals.handleUiohookKeyUp(m);
      vi.advanceTimersByTime(300);
      internals.handleUiohookKeyDown(m);
      expect(events.filter((e) => e === 'toggle-mode')).toHaveLength(2);
    });

    it('passes uIOhook repeats of the dictation key to the state machine', () => {
      const { manager, internals, events } = createManager({
        hotkey: 'Ctrl+Shift+Space',
        triggerMode: 'hybrid',
      });
      const space = key(KEY_CODES.Space, { ctrlKey: true, shiftKey: true });
      internals.handleUiohookKeyDown(space);
      vi.advanceTimersByTime(60);
      internals.handleUiohookKeyUp(space);
      vi.advanceTimersByTime(400);
      internals.handleUiohookKeyDown(space);
      manager.setBusy(true);
      vi.advanceTimersByTime(300);
      manager.setBusy(false);
      manager.forceIdle();
      vi.advanceTimersByTime(358);
      for (let i = 0; i < 10; i += 1) {
        internals.handleUiohookKeyDown(space);
        vi.advanceTimersByTime(40);
      }
      expect(events).toEqual(['action:start:false', 'action:lock', 'action:stop']);
    });

    it.each([
      ['setCaptureMode', (manager: HotkeyManager) => {
        manager.setCaptureMode(true);
        manager.setCaptureMode(false);
      }],
      ['applySettings', (manager: HotkeyManager) => {
        manager.applySettings({ ...DEFAULT_SETTINGS, hotkey: 'Ctrl+Shift+Space', triggerMode: 'hybrid' });
      }],
    ])('forgets a held key after %s', (_name, reset) => {
      const { manager, internals, events } = createManager({
        hotkey: 'Ctrl+Shift+Space',
        triggerMode: 'hybrid',
      });
      const space = key(KEY_CODES.Space, { ctrlKey: true, shiftKey: true });
      manager.setBusy(true);
      internals.handleUiohookKeyDown(space);
      manager.setBusy(false);
      reset(manager);
      vi.advanceTimersByTime(200);
      internals.handleUiohookKeyDown(space);
      expect(events).toEqual(['action:start:false']);
    });
  });

  describe('pointer activity', () => {
    it('drops a chord that is clicked before recording starts', () => {
      const { internals, events } = createManager();
      chordDown(internals);
      vi.advanceTimersByTime(50);
      internals.handlePointer();
      vi.advanceTimersByTime(150);
      chordUp(internals);
      vi.advanceTimersByTime(500);
      expect(events).toEqual([]);
    });

    it('cancels a started chord on a click and ignores the release', () => {
      const { internals, events } = createManager();
      chordDown(internals);
      vi.advanceTimersByTime(150);
      internals.handlePointer();
      vi.advanceTimersByTime(100);
      chordUp(internals);
      expect(events).toEqual(['action:start:false', 'action:cancel']);
    });
  });

  describe('one-time shortcuts that extend the dictation chord', () => {
    it('cancels the chord take before starting the prompt take', () => {
      const { internals, events } = createManager({ promptHotkey: 'Ctrl+Alt+P' });
      chordDown(internals);
      vi.advanceTimersByTime(150);
      fire('Ctrl+Alt+P');
      expect(events).toEqual(['action:start:false', 'action:cancel', 'quick:promptHotkey']);
    });

    it('never starts the chord take when the key comes quickly', () => {
      const { internals, events } = createManager({ promptHotkey: 'Ctrl+Alt+P' });
      chordDown(internals);
      vi.advanceTimersByTime(50);
      fire('Ctrl+Alt+P');
      vi.advanceTimersByTime(200);
      expect(events).toEqual(['quick:promptHotkey']);
    });

    it('keeps a locked take running for an unrelated shortcut', () => {
      const { manager, events } = createManager({ promptHotkey: 'Ctrl+F7' });
      manager.setExternalLocked(true);
      fire('Ctrl+F7');
      expect(events).toEqual(['quick:promptHotkey']);
    });

    it('still cancels the chord take for the mode switch', () => {
      const { internals, events } = createManager();
      chordDown(internals);
      vi.advanceTimersByTime(150);
      fire('Ctrl+Alt+M');
      expect(events).toEqual(['action:start:false', 'action:cancel', 'toggle-mode']);
    });
  });

  describe('solo Right Ctrl', () => {
    const rightCtrl = key(KEY_CODES.CtrlRight, { ctrlKey: true });
    const rightCtrlUp = key(KEY_CODES.CtrlRight);

    it('listens through uIOhook and registers no global shortcut for dictation', () => {
      const { manager } = createManager({ hotkey: 'CtrlRight' });
      expect(manager.getDiagnostics().hotkeyBackend).toBe('uiohook');
      expect(manager.getDiagnostics().hotkeyWarning).toBeUndefined();
      const others = [
        DEFAULT_SETTINGS.modeSwitchHotkey,
        ...QUICK_KEYS.map((k) => DEFAULT_SETTINGS[k]),
      ]
        .filter(Boolean)
        .map((a) => toElectronAccelerator(a));
      expect(shortcuts.registered.length).toBeGreaterThan(0);
      expect(shortcuts.registered.every((a) => others.includes(a))).toBe(true);
    });

    it('reports the missing hook instead of falling back to a global shortcut', () => {
      const { manager } = createManager({ hotkey: 'CtrlRight' }, false);
      expect(manager.getDiagnostics().hotkeyBackend).toBe('unavailable');
      expect(manager.getDiagnostics().hotkeyWarning).toContain('Sağ Ctrl');
    });

    it('never opens the microphone for Right Ctrl + C typed quickly', () => {
      const { internals, events } = createManager({ hotkey: 'CtrlRight' });
      internals.handleUiohookKeyDown(rightCtrl);
      vi.advanceTimersByTime(50);
      internals.handleUiohookKeyDown(key(KEY_CODES.C, { ctrlKey: true }));
      vi.advanceTimersByTime(40);
      internals.handleUiohookKeyUp(key(KEY_CODES.C, { ctrlKey: true }));
      vi.advanceTimersByTime(30);
      internals.handleUiohookKeyUp(rightCtrlUp);
      vi.advanceTimersByTime(500);
      expect(events).toEqual([]);
    });

    it('starts after the settle delay and stops on release in hold mode', () => {
      const { internals, events } = createManager({ hotkey: 'CtrlRight', triggerMode: 'hold' });
      internals.handleUiohookKeyDown(rightCtrl);
      vi.advanceTimersByTime(150);
      internals.handleUiohookKeyUp(rightCtrlUp);
      expect(events).toEqual(['action:start:false', 'action:stop']);
    });

    it('works on the first press after the mode switch was used with Left Ctrl', () => {
      const { internals, events } = createManager({ hotkey: 'CtrlRight', triggerMode: 'hold' });
      internals.handleUiohookKeyDown(key(KEY_CODES.Ctrl, { ctrlKey: true }));
      internals.handleUiohookKeyDown(key(KEY_CODES.Alt, { ctrlKey: true, altKey: true }));
      internals.handleUiohookKeyDown(key(KEY_CODES.M, { ctrlKey: true, altKey: true }));
      fire('Ctrl+Alt+M');
      internals.handleUiohookKeyUp(key(KEY_CODES.M, { ctrlKey: true, altKey: true }));
      internals.handleUiohookKeyUp(key(KEY_CODES.Alt, { ctrlKey: true }));
      internals.handleUiohookKeyUp(key(KEY_CODES.Ctrl));
      vi.advanceTimersByTime(300);
      internals.handleUiohookKeyDown(rightCtrl);
      vi.advanceTimersByTime(150);
      internals.handleUiohookKeyUp(rightCtrlUp);
      expect(events).toEqual(['toggle-mode', 'action:start:false', 'action:stop']);
    });

    it('does not start from a key held through processing', () => {
      const { manager, internals, events } = createManager({
        hotkey: 'CtrlRight',
        triggerMode: 'hold',
      });
      manager.setBusy(true);
      internals.handleUiohookKeyDown(rightCtrl);
      vi.advanceTimersByTime(500);
      manager.setBusy(false);
      manager.forceIdle();
      for (let i = 0; i < 10; i += 1) {
        internals.handleUiohookKeyDown(rightCtrl);
        vi.advanceTimersByTime(30);
      }
      internals.handleUiohookKeyUp(rightCtrlUp);
      vi.advanceTimersByTime(300);
      expect(events).toEqual([]);
    });
  });

  it('registers arrow and punctuation shortcuts under Electron names', () => {
    const { manager } = createManager({
      promptHotkey: 'Ctrl+Alt+ArrowUp',
      modeSwitchHotkey: 'Ctrl+Alt+Comma',
    });
    expect(shortcuts.registered).toContain('Ctrl+Alt+Up');
    expect(shortcuts.registered).toContain('Ctrl+Alt+,');
    expect(manager.unavailableShortcuts).toEqual([]);
    expect(manager.getDiagnostics().modeSwitchHotkeyRegistered).toBe(true);
  });
});
