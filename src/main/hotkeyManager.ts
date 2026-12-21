import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { app, globalShortcut } from 'electron';
import {
  extendsModifierChord,
  formatAcceleratorForDisplay,
  getModifierForKeycode,
  HotkeyStateMachine,
  isModifierOnlyAccelerator,
  KEY_CODES,
  parseAccelerator,
  RepeatGate,
  toElectronAccelerator,
  type HotkeyAction,
} from '../shared/hotkeys';
import { QUICK_KEYS, type QuickKey, type AppSettings } from '../shared/types';
import type { UiohookAdapter } from './pasteInjector';

const require = createRequire(import.meta.url);

const MODIFIER_CHORD_SETTLE_MS = 110;

interface UiohookKeyEvent {
  keycode: number;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

interface UiohookInstance {
  on(event: 'keydown', listener: (e: UiohookKeyEvent) => void): void;
  on(event: 'keyup', listener: (e: UiohookKeyEvent) => void): void;
  on(event: 'mousedown' | 'wheel', listener: () => void): void;
  start(): void;
  stop(): void;
  keyTap(key: number, modifiers?: number[]): void;
}

export interface HotkeyDiagnostics {
  uiohookActive: boolean;
  uiohookError?: string;
  hotkeyBackend: 'uiohook' | 'globalShortcut' | 'unavailable';
  hotkeyWarning?: string;
  modeSwitchHotkeyRegistered: boolean;
}

export class HotkeyManager extends EventEmitter {
  private uiohook: UiohookInstance | null = null;
  private uiohookActive = false;
  private uiohookError: string | undefined;
  private capturing = false;
  private busy = false;
  private readonly stateMachine: HotkeyStateMachine;
  private currentSettings: AppSettings;

  private hotkeyBackend: 'uiohook' | 'globalShortcut' | 'unavailable' = 'unavailable';
  unavailableShortcuts: QuickKey[] = [];
  private hotkeyWarning: string | undefined;
  private modeSwitchHotkeyRegistered = false;
  private useGlobalDictationShortcut = false;

  private pendingModifierStartTimer: ReturnType<typeof setTimeout> | null = null;
  private altPhysicallyDown = false;
  private shiftPhysicallyDown = false;
  private gates = new Map<string, { keyCode: number | null; gate: RepeatGate }>();
  private keyGates = new Map<number, RepeatGate>();

  constructor(initialSettings: AppSettings) {
    super();
    this.currentSettings = initialSettings;
    this.stateMachine = new HotkeyStateMachine(
      initialSettings.hotkey,
      initialSettings.triggerMode,
      process.platform,
    );
  }

  public init(disabled = false): void {
    if (disabled) {
      this.uiohookActive = false;
      this.uiohookError = 'Disabled in headless smoke-test mode';
      this.hotkeyBackend = 'unavailable';
      return;
    }

    try {
      const mod = require('uiohook-napi') as { uIOhook?: UiohookInstance };
      if (!mod?.uIOhook) {
        throw new Error('uIOhook export missing');
      }

      const hook = mod.uIOhook;
      hook.on('keydown', (e) => this.handleUiohookKeyDown(e));
      hook.on('keyup', (e) => this.handleUiohookKeyUp(e));
      hook.on('mousedown', () => this.handlePointer());
      hook.on('wheel', () => this.handlePointer());
      hook.start();

      this.uiohook = hook;
      this.uiohookActive = true;
      this.uiohookError = undefined;
    } catch (error) {
      this.uiohook = null;
      this.uiohookActive = false;
      this.uiohookError = error instanceof Error ? error.message : String(error);
    }

    this.applySettings(this.currentSettings);
  }

  public isUiohookActive(): boolean {
    return this.uiohookActive;
  }

  public getUiohookError(): string | undefined {
    return this.uiohookError;
  }

  public getDiagnostics(): HotkeyDiagnostics {
    return {
      uiohookActive: this.uiohookActive,
      uiohookError: this.uiohookError,
      hotkeyBackend: this.hotkeyBackend,
      hotkeyWarning: this.hotkeyWarning,
      modeSwitchHotkeyRegistered: this.modeSwitchHotkeyRegistered,
    };
  }

  public getUiohookAdapter(): UiohookAdapter {
    return {
      active: this.uiohookActive && Boolean(this.uiohook),
      hasConflictingModifiersHeld: () => this.altPhysicallyDown || this.shiftPhysicallyDown,
      keyTap: (key, modifiers) => {
        if (!this.uiohook) {
          throw new Error('uIOhook not active');
        }
        this.uiohook.keyTap(key, modifiers);
      },
    };
  }

  private clearPendingModifierStart(): boolean {
    if (this.pendingModifierStartTimer !== null) {
      clearTimeout(this.pendingModifierStartTimer);
      this.pendingModifierStartTimer = null;
      return true;
    }
    return false;
  }

  private resetGates(): void {
    for (const { gate } of this.gates.values()) gate.reset();
    this.keyGates.clear();
  }

  private gateFor(keycode: number): RepeatGate {
    let gate = this.keyGates.get(keycode);
    if (!gate) {
      gate = new RepeatGate();
      this.keyGates.set(keycode, gate);
    }
    return gate;
  }

  private createGate(name: string, accelerator: string): RepeatGate {
    const gate = new RepeatGate();
    const keyCode = parseAccelerator(accelerator, process.platform)?.keyCode ?? null;
    this.gates.set(name, { keyCode, gate });
    return gate;
  }

  public setCaptureMode(capturing: boolean): void {
    this.capturing = capturing;
    this.resetGates();
    this.clearPendingModifierStart();
    this.stateMachine.forceIdle();
    if (capturing) {
      this.unregisterAllGlobalShortcuts();
    } else {
      this.registerGlobalShortcuts();
    }
  }

  public setBusy(busy: boolean): void {
    this.busy = busy;
    if (busy) {
      this.clearPendingModifierStart();
      this.stateMachine.forceIdle();
    }
  }

  public setExternalLocked(locked: boolean): void {
    this.clearPendingModifierStart();
    this.stateMachine.setExternalLocked(locked);
  }

  public forceIdle(): void {
    this.clearPendingModifierStart();
    this.stateMachine.forceIdle();
  }

  public applySettings(settings: AppSettings): void {
    this.currentSettings = settings;
    const prevState = this.stateMachine.getState();
    this.resetGates();
    this.clearPendingModifierStart();
    this.stateMachine.configure(settings.hotkey, settings.triggerMode, process.platform);
    if (prevState === 'locked') {
      this.stateMachine.setExternalLocked(true);
    }
    if (!this.capturing && app.isReady()) {
      this.registerGlobalShortcuts();
    }
  }

  public dispose(): void {
    this.resetGates();
    this.clearPendingModifierStart();
    this.unregisterAllGlobalShortcuts();
    if (this.uiohook && this.uiohookActive) {
      try {
        this.uiohook.stop();
      } catch {
        // ignore stop failure on exit
      }
      this.uiohookActive = false;
    }
  }

  private unregisterAllGlobalShortcuts(): void {
    if (!app.isReady()) return;
    try {
      globalShortcut.unregisterAll();
    } catch {
      // ignore
    }
  }

  // If a modifier-only chord (like Ctrl+Alt) was pending or holding when the user pressed the
  // extra key of Ctrl+Alt+M or Ctrl+Alt+P, abort the pending/holding dictation start cleanly.
  private abortChordStart(): void {
    const hadPending = this.clearPendingModifierStart();
    const state = this.stateMachine.getState();
    this.stateMachine.suppressCurrentChord();
    if (!hadPending && state === 'holding') {
      this.emit('action', { type: 'cancel' } satisfies HotkeyAction);
    }
  }

  private handleModeSwitchTrigger(): void {
    if (this.capturing) return;
    this.abortChordStart();
    this.emit('toggle-mode');
  }

  private registerGlobalShortcuts(): void {
    if (!app.isReady()) return;
    this.unregisterAllGlobalShortcuts();

    this.modeSwitchHotkeyRegistered = false;
    this.hotkeyWarning = undefined;
    this.useGlobalDictationShortcut = false;
    this.gates.clear();

    // 1. Register Mode Quick-Switch Hotkey
    const modeSwitchHotkey = this.currentSettings.modeSwitchHotkey;
    const modeSwitchAccelerator = modeSwitchHotkey
      ? toElectronAccelerator(modeSwitchHotkey, process.platform)
      : null;
    if (modeSwitchAccelerator) {
      const gate = this.createGate('mode', modeSwitchHotkey);
      try {
        this.modeSwitchHotkeyRegistered = globalShortcut.register(modeSwitchAccelerator, () => {
          if (!gate.press(Date.now())) return;
          this.handleModeSwitchTrigger();
        });
      } catch {
        this.modeSwitchHotkeyRegistered = false;
      }
    }

    this.unavailableShortcuts = [];
    for (const action of QUICK_KEYS) {
      const accelerator = this.currentSettings[action];
      if (!accelerator) continue;
      const electronAccelerator = toElectronAccelerator(accelerator, process.platform);
      const gate = this.createGate(action, accelerator);
      try {
        if (
          electronAccelerator &&
          globalShortcut.register(electronAccelerator, () => {
            if (!gate.press(Date.now())) return;
            if (this.capturing || this.busy) return;
            if (extendsModifierChord(accelerator, this.currentSettings.hotkey, process.platform)) {
              this.abortChordStart();
            } else {
              this.clearPendingModifierStart();
            }
            this.emit('quick', action);
          })
        )
          continue;
      } catch {
        /* report unavailable combinations to the user */
      }
      this.unavailableShortcuts.push(action);
    }
    // 2. Determine Dictation Hotkey backend
    const hotkey = this.currentSettings.hotkey;
    const parsed = parseAccelerator(hotkey, process.platform);
    if (!parsed) {
      this.hotkeyBackend = 'unavailable';
      this.hotkeyWarning = 'Geçersiz dikte kısayolu biçimi.';
      return;
    }

    const modifierOnly = isModifierOnlyAccelerator(hotkey, process.platform);

    if (modifierOnly) {
      if (this.uiohookActive) {
        this.hotkeyBackend = 'uiohook';
        this.useGlobalDictationShortcut = false;
      } else {
        this.hotkeyBackend = 'unavailable';
        const display = formatAcceleratorForDisplay(hotkey, process.platform);
        this.hotkeyWarning = `${display} yalnızca değiştirici tuşlardan oluşuyor ve düşük seviyeli uIOhook kancası gerektiriyor. Wayland üzerinde Ctrl + Alt + Space gibi bir tuş kombinasyonu seçin.`;
      }
      return;
    }

    // Standard modifier + key shortcut:
    // Use Electron globalShortcut when triggerMode is 'toggle' OR when uIOhook is unavailable
    const preferGlobal = this.currentSettings.triggerMode === 'toggle' || !this.uiohookActive;
    const electronHotkey = toElectronAccelerator(hotkey, process.platform);
    if (preferGlobal && electronHotkey) {
      const gate = this.createGate('dictation', hotkey);
      try {
        const ok = globalShortcut.register(electronHotkey, () => {
          if (!gate.press(Date.now())) return;
          if (this.capturing || this.busy) return;
          if (this.stateMachine.getState() === 'idle') {
            this.stateMachine.setExternalLocked(true);
            this.emit('action', { type: 'start', locked: true } satisfies HotkeyAction);
          } else {
            this.stateMachine.forceIdle();
            this.emit('action', { type: 'stop' } satisfies HotkeyAction);
          }
        });
        if (ok) {
          this.useGlobalDictationShortcut = true;
          this.hotkeyBackend = 'globalShortcut';
          return;
        }
      } catch {
        // Fall back to uIOhook below if available
      }
    }

    if (this.uiohookActive) {
      this.useGlobalDictationShortcut = false;
      this.hotkeyBackend = 'uiohook';
    } else {
      this.hotkeyBackend = 'unavailable';
      this.hotkeyWarning =
        'Genel kısayol kaydedilemedi (başka bir uygulama veya işletim sistemi tarafından kullanılıyor olabilir).';
    }
  }

  private matchesModeSwitchInUiohook(e: UiohookKeyEvent): boolean {
    if (this.modeSwitchHotkeyRegistered || !this.currentSettings.modeSwitchHotkey) {
      return false;
    }
    const parsed = parseAccelerator(this.currentSettings.modeSwitchHotkey, process.platform);
    if (!parsed || parsed.isModifierOnly || parsed.keyCode !== e.keycode) {
      return false;
    }
    return (
      parsed.modifiers.has('ctrl') === e.ctrlKey &&
      parsed.modifiers.has('alt') === e.altKey &&
      parsed.modifiers.has('shift') === e.shiftKey &&
      parsed.modifiers.has('meta') === e.metaKey
    );
  }

  private dispatchStateMachineAction(action: HotkeyAction): void {
    // For modifier-only chords (like Ctrl+Alt), buffer initial unlocked 'start' briefly so
    // multi-key shortcuts like Ctrl+Alt+T or Ctrl+Alt+M never flash the HUD or open the mic.
    if (this.stateMachine.isModifierOnly()) {
      if (action.type === 'start' && !action.locked) {
        this.clearPendingModifierStart();
        this.pendingModifierStartTimer = setTimeout(() => {
          this.pendingModifierStartTimer = null;
          if (!this.capturing && !this.busy && this.stateMachine.getState() === 'holding') {
            this.emit('action', { type: 'start', locked: false } satisfies HotkeyAction);
          }
        }, MODIFIER_CHORD_SETTLE_MS);
        return;
      }

      if (action.type === 'lock') {
        const wasPending = this.clearPendingModifierStart();
        if (wasPending) {
          // User completed a quick-tap (< 110ms) before the hold timer elapsed: start immediately locked!
          this.emit('action', { type: 'start', locked: true } satisfies HotkeyAction);
          return;
        }
        this.emit('action', action);
        return;
      }

      if (action.type === 'cancel' || action.type === 'stop') {
        const wasPending = this.clearPendingModifierStart();
        if (wasPending) {
          // Chord was tainted (e.g. Ctrl+Alt+T) or released in < 110ms before recording ever began
          return;
        }
        this.emit('action', action);
        return;
      }
    }

    this.emit('action', action);
  }

  private handlePointer(): void {
    if (this.capturing || this.useGlobalDictationShortcut) return;
    const action = this.stateMachine.handlePointerActivity();
    if (action) this.dispatchStateMachineAction(action);
  }

  private handleUiohookKeyDown(e: UiohookKeyEvent): void {
    const now = Date.now();
    const repeat = !this.gateFor(e.keycode).press(now);
    const mod = getModifierForKeycode(e.keycode);
    if (mod === 'alt') this.altPhysicallyDown = true;
    else if (mod === 'shift') this.shiftPhysicallyDown = true;
    else {
      this.altPhysicallyDown = e.altKey;
      this.shiftPhysicallyDown = e.shiftKey;
    }

    if (this.capturing) return;

    if (this.busy && e.keycode === KEY_CODES.Escape) {
      this.emit('action', { type: 'cancel' } satisfies HotkeyAction);
      return;
    }

    // Fallback uIOhook mode-switch if globalShortcut couldn't grab modeSwitchHotkey
    if (this.matchesModeSwitchInUiohook(e)) {
      if (!repeat) this.handleModeSwitchTrigger();
      return;
    }

    // Always allow Escape to cancel active dictation even when globalShortcut handles toggle start/stop
    if (this.useGlobalDictationShortcut) {
      if (e.keycode === KEY_CODES.Escape && this.stateMachine.getState() !== 'idle') {
        this.stateMachine.forceIdle();
        this.emit('action', { type: 'cancel' } satisfies HotkeyAction);
      }
      return;
    }

    if (this.busy && this.stateMachine.getState() === 'idle') {
      return;
    }

    const action = this.stateMachine.handleKeyDown({
      keycode: e.keycode,
      ctrlKey: e.ctrlKey,
      altKey: e.altKey,
      shiftKey: e.shiftKey,
      metaKey: e.metaKey,
      timestampMs: now,
      repeat,
    });

    if (action) {
      this.dispatchStateMachineAction(action);
    }
  }

  private handleUiohookKeyUp(e: UiohookKeyEvent): void {
    this.keyGates.get(e.keycode)?.release();
    for (const { keyCode, gate } of this.gates.values()) {
      if (keyCode === e.keycode) gate.release();
    }

    const mod = getModifierForKeycode(e.keycode);
    if (mod === 'alt') this.altPhysicallyDown = false;
    else if (mod === 'shift') this.shiftPhysicallyDown = false;
    else {
      this.altPhysicallyDown = e.altKey;
      this.shiftPhysicallyDown = e.shiftKey;
    }

    if (this.capturing || this.useGlobalDictationShortcut) {
      return;
    }

    const action = this.stateMachine.handleKeyUp({
      keycode: e.keycode,
      ctrlKey: e.ctrlKey,
      altKey: e.altKey,
      shiftKey: e.shiftKey,
      metaKey: e.metaKey,
      timestampMs: Date.now(),
    });

    if (action) {
      this.dispatchStateMachineAction(action);
    }
  }
}
