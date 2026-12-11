import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { app, globalShortcut } from 'electron';
import {
  HotkeyStateMachine,
  KEY_CODES,
  parseAccelerator,
  type HotkeyAction,
} from '../shared/hotkeys';
import type { AppSettings } from '../shared/types';
import type { UiohookAdapter } from './pasteInjector';

const require = createRequire(import.meta.url);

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
  start(): void;
  stop(): void;
  keyTap(key: number, modifiers?: number[]): void;
}

export class HotkeyManager extends EventEmitter {
  private uiohook: UiohookInstance | null = null;
  private uiohookActive = false;
  private uiohookError: string | undefined;
  private capturing = false;
  private readonly stateMachine: HotkeyStateMachine;
  private currentSettings: AppSettings;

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

  public getUiohookAdapter(): UiohookAdapter {
    return {
      active: this.uiohookActive && Boolean(this.uiohook),
      keyTap: (key, modifiers) => {
        if (!this.uiohook) {
          throw new Error('uIOhook not active');
        }
        this.uiohook.keyTap(key, modifiers);
      },
    };
  }

  public setCaptureMode(capturing: boolean): void {
    this.capturing = capturing;
    this.stateMachine.forceIdle();
    if (capturing) {
      this.unregisterAllGlobalShortcuts();
    } else {
      this.registerGlobalShortcuts();
    }
  }

  public forceIdle(): void {
    this.stateMachine.forceIdle();
  }

  public applySettings(settings: AppSettings): void {
    this.currentSettings = settings;
    this.stateMachine.configure(settings.hotkey, settings.triggerMode, process.platform);
    if (!this.capturing && app.isReady()) {
      this.registerGlobalShortcuts();
    }
  }

  public dispose(): void {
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

  private registerGlobalShortcuts(): void {
    if (!app.isReady()) return;
    this.unregisterAllGlobalShortcuts();

    // Always register mode quick-switch hotkey via Electron globalShortcut when valid
    if (this.currentSettings.modeSwitchHotkey) {
      try {
        globalShortcut.register(this.currentSettings.modeSwitchHotkey, () => {
          if (!this.capturing) {
            this.emit('toggle-mode');
          }
        });
      } catch {
        // ignore invalid accelerator
      }
    }

    // Use Electron globalShortcut for dictation when triggerMode is 'toggle' OR when uIOhook is unavailable
    const useGlobalDictationShortcut =
      this.currentSettings.triggerMode === 'toggle' || !this.uiohookActive;

    if (useGlobalDictationShortcut && this.currentSettings.hotkey) {
      try {
        globalShortcut.register(this.currentSettings.hotkey, () => {
          if (this.capturing) return;
          if (this.stateMachine.getState() === 'idle') {
            this.stateMachine.handleKeyDown({
              keycode: parseAccelerator(this.currentSettings.hotkey, process.platform)?.keyCode ?? KEY_CODES.Space,
              ctrlKey: Boolean(parseAccelerator(this.currentSettings.hotkey, process.platform)?.modifiers.has('ctrl')),
              altKey: Boolean(parseAccelerator(this.currentSettings.hotkey, process.platform)?.modifiers.has('alt')),
              shiftKey: Boolean(parseAccelerator(this.currentSettings.hotkey, process.platform)?.modifiers.has('shift')),
              metaKey: Boolean(parseAccelerator(this.currentSettings.hotkey, process.platform)?.modifiers.has('meta')),
              timestampMs: Date.now(),
            });
            this.emit('action', { type: 'start', locked: true } satisfies HotkeyAction);
          } else {
            this.stateMachine.forceIdle();
            this.emit('action', { type: 'stop' } satisfies HotkeyAction);
          }
        });
      } catch {
        // ignore invalid accelerator
      }
    }
  }

  private handleUiohookKeyDown(e: UiohookKeyEvent): void {
    if (this.capturing) return;

    // If globalShortcut handles toggle mode, only let uIOhook handle Escape cancel
    if (this.currentSettings.triggerMode === 'toggle') {
      if (e.keycode === KEY_CODES.Escape && this.stateMachine.getState() !== 'idle') {
        this.stateMachine.forceIdle();
        this.emit('action', { type: 'cancel' } satisfies HotkeyAction);
      }
      return;
    }

    const action = this.stateMachine.handleKeyDown({
      keycode: e.keycode,
      ctrlKey: e.ctrlKey,
      altKey: e.altKey,
      shiftKey: e.shiftKey,
      metaKey: e.metaKey,
      timestampMs: Date.now(),
    });

    if (action) {
      this.emit('action', action);
    }
  }

  private handleUiohookKeyUp(e: UiohookKeyEvent): void {
    if (this.capturing || this.currentSettings.triggerMode === 'toggle') {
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
      this.emit('action', action);
    }
  }
}
