import type { TriggerMode } from './types';

export type ModifierName = 'ctrl' | 'alt' | 'shift' | 'meta';

export interface ParsedAccelerator {
  raw: string;
  modifiers: Set<ModifierName>;
  keyName: string;
  keyCode: number;
}

/**
 * Portable keycode table matching uiohook-napi's UiohookKey constants so
 * src/shared/hotkeys.ts remains pure and testable without loading native addons.
 */
export const KEY_CODES = {
  Backspace: 14,
  Tab: 15,
  Enter: 28,
  CapsLock: 58,
  Escape: 1,
  Space: 57,
  PageUp: 3657,
  PageDown: 3665,
  End: 3663,
  Home: 3655,
  ArrowLeft: 57419,
  ArrowUp: 57416,
  ArrowRight: 57421,
  ArrowDown: 57424,
  Insert: 3666,
  Delete: 3667,
  '0': 11,
  '1': 2,
  '2': 3,
  '3': 4,
  '4': 5,
  '5': 6,
  '6': 7,
  '7': 8,
  '8': 9,
  '9': 10,
  A: 30,
  B: 48,
  C: 46,
  D: 32,
  E: 18,
  F: 33,
  G: 34,
  H: 35,
  I: 23,
  J: 36,
  K: 37,
  L: 38,
  M: 50,
  N: 49,
  O: 24,
  P: 25,
  Q: 16,
  R: 19,
  S: 31,
  T: 20,
  U: 22,
  V: 47,
  W: 17,
  X: 45,
  Y: 21,
  Z: 44,
  F1: 59,
  F2: 60,
  F3: 61,
  F4: 62,
  F5: 63,
  F6: 64,
  F7: 65,
  F8: 66,
  F9: 67,
  F10: 68,
  F11: 87,
  F12: 88,
  Semicolon: 39,
  Equal: 13,
  Comma: 51,
  Minus: 12,
  Period: 52,
  Slash: 53,
  Backquote: 41,
  BracketLeft: 26,
  Backslash: 43,
  BracketRight: 27,
  Quote: 40,
  Ctrl: 29,
  CtrlRight: 3613,
  Alt: 56,
  AltRight: 3640,
  Shift: 42,
  ShiftRight: 54,
  Meta: 3675,
  MetaRight: 3676,
} as const;

const KEY_ALIASES: Record<string, keyof typeof KEY_CODES> = {
  SPACE: 'Space',
  SPACEBAR: 'Space',
  RETURN: 'Enter',
  ENTER: 'Enter',
  TAB: 'Tab',
  ESC: 'Escape',
  ESCAPE: 'Escape',
  BACKSPACE: 'Backspace',
  DELETE: 'Delete',
  DEL: 'Delete',
  INSERT: 'Insert',
  HOME: 'Home',
  END: 'End',
  PAGEUP: 'PageUp',
  PAGEDOWN: 'PageDown',
  UP: 'ArrowUp',
  ARROWUP: 'ArrowUp',
  DOWN: 'ArrowDown',
  ARROWDOWN: 'ArrowDown',
  LEFT: 'ArrowLeft',
  ARROWLEFT: 'ArrowLeft',
  RIGHT: 'ArrowRight',
  ARROWRIGHT: 'ArrowRight',
  ';': 'Semicolon',
  SEMICOLON: 'Semicolon',
  '=': 'Equal',
  EQUAL: 'Equal',
  ',': 'Comma',
  COMMA: 'Comma',
  '-': 'Minus',
  MINUS: 'Minus',
  '.': 'Period',
  PERIOD: 'Period',
  '/': 'Slash',
  SLASH: 'Slash',
  '`': 'Backquote',
  BACKQUOTE: 'Backquote',
  '[': 'BracketLeft',
  BRACKETLEFT: 'BracketLeft',
  '\\': 'Backslash',
  BACKSLASH: 'Backslash',
  ']': 'BracketRight',
  BRACKETRIGHT: 'BracketRight',
  "'": 'Quote',
  QUOTE: 'Quote',
};

function normalizeKeyToken(token: string): keyof typeof KEY_CODES | null {
  const upper = token.trim().toUpperCase();
  if (upper in KEY_CODES) {
    return upper as keyof typeof KEY_CODES;
  }
  if (upper in KEY_ALIASES) {
    return KEY_ALIASES[upper];
  }
  // Handle F1..F12
  if (/^F([1-9]|1[0-2])$/.test(upper)) {
    return upper as keyof typeof KEY_CODES;
  }
  return null;
}

export function parseAccelerator(
  accelerator: string,
  platform: NodeJS.Platform = 'linux',
): ParsedAccelerator | null {
  const parts = accelerator
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 0) return null;

  const modifiers = new Set<ModifierName>();
  let mainKey: keyof typeof KEY_CODES | null = null;

  for (const part of parts) {
    const lower = part.toLowerCase();
    if (lower === 'commandorcontrol' || lower === 'cmdorctrl') {
      modifiers.add(platform === 'darwin' ? 'meta' : 'ctrl');
    } else if (lower === 'ctrl' || lower === 'control') {
      modifiers.add('ctrl');
    } else if (lower === 'alt' || lower === 'option') {
      modifiers.add('alt');
    } else if (lower === 'shift') {
      modifiers.add('shift');
    } else if (lower === 'meta' || lower === 'super' || lower === 'cmd' || lower === 'command') {
      modifiers.add('meta');
    } else {
      const normalized = normalizeKeyToken(part);
      if (!normalized) return null;
      mainKey = normalized;
    }
  }

  if (!mainKey) return null;

  return {
    raw: accelerator,
    modifiers,
    keyName: mainKey,
    keyCode: KEY_CODES[mainKey],
  };
}

export function formatAcceleratorForDisplay(
  accelerator: string,
  platform: NodeJS.Platform = 'linux',
): string {
  return accelerator
    .split('+')
    .map((part) => {
      const lower = part.trim().toLowerCase();
      if (lower === 'commandorcontrol' || lower === 'cmdorctrl') {
        return platform === 'darwin' ? '⌘' : 'Ctrl';
      }
      if (lower === 'ctrl' || lower === 'control') {
        return platform === 'darwin' ? '⌃' : 'Ctrl';
      }
      if (lower === 'alt' || lower === 'option') {
        return platform === 'darwin' ? '⌥' : 'Alt';
      }
      if (lower === 'shift') {
        return platform === 'darwin' ? '⇧' : 'Shift';
      }
      if (lower === 'meta' || lower === 'super' || lower === 'cmd' || lower === 'command') {
        return platform === 'darwin' ? '⌘' : platform === 'win32' ? 'Win' : 'Super';
      }
      return part.trim();
    })
    .join(platform === 'darwin' ? ' ' : ' + ');
}

export interface KeyEventInput {
  keycode: number;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
  timestampMs: number;
}

export type HotkeyAction =
  | { type: 'start'; locked: boolean }
  | { type: 'lock' }
  | { type: 'stop' }
  | { type: 'cancel' };

export type HotkeyState = 'idle' | 'holding' | 'locked';

export class HotkeyStateMachine {
  private state: HotkeyState = 'idle';
  private pressedAtMs = 0;
  private readonly hybridTapThresholdMs: number;
  private triggerMode: TriggerMode;
  private target: ParsedAccelerator | null;

  constructor(
    accelerator: string,
    triggerMode: TriggerMode,
    platform: NodeJS.Platform = 'linux',
    hybridTapThresholdMs = 260,
  ) {
    this.target = parseAccelerator(accelerator, platform);
    this.triggerMode = triggerMode;
    this.hybridTapThresholdMs = hybridTapThresholdMs;
  }

  public configure(
    accelerator: string,
    triggerMode: TriggerMode,
    platform: NodeJS.Platform = 'linux',
  ): void {
    this.target = parseAccelerator(accelerator, platform);
    this.triggerMode = triggerMode;
    this.state = 'idle';
  }

  public getState(): HotkeyState {
    return this.state;
  }

  public forceIdle(): void {
    this.state = 'idle';
  }

  private matchesAccelerator(event: KeyEventInput): boolean {
    if (!this.target) return false;
    if (event.keycode !== this.target.keyCode) return false;

    const req = this.target.modifiers;
    return (
      req.has('ctrl') === event.ctrlKey &&
      req.has('alt') === event.altKey &&
      req.has('shift') === event.shiftKey &&
      req.has('meta') === event.metaKey
    );
  }

  public handleKeyDown(event: KeyEventInput): HotkeyAction | null {
    if (event.keycode === KEY_CODES.Escape && this.state !== 'idle') {
      this.state = 'idle';
      return { type: 'cancel' };
    }

    if (!this.matchesAccelerator(event)) {
      return null;
    }

    // Ignore OS key auto-repeat while already holding
    if (this.state === 'holding') {
      return null;
    }

    if (this.triggerMode === 'toggle') {
      if (this.state === 'idle') {
        this.state = 'locked';
        this.pressedAtMs = event.timestampMs;
        return { type: 'start', locked: true };
      }
      this.state = 'idle';
      return { type: 'stop' };
    }

    if (this.triggerMode === 'hold') {
      if (this.state === 'idle') {
        this.state = 'holding';
        this.pressedAtMs = event.timestampMs;
        return { type: 'start', locked: false };
      }
      return null;
    }

    // Hybrid mode: tap (< threshold) locks hands-free; holding >= threshold stops on release
    if (this.state === 'idle') {
      this.state = 'holding';
      this.pressedAtMs = event.timestampMs;
      return { type: 'start', locked: false };
    }

    if (this.state === 'locked') {
      this.state = 'idle';
      return { type: 'stop' };
    }

    return null;
  }

  public handleKeyUp(event: KeyEventInput): HotkeyAction | null {
    if (!this.target || this.state !== 'holding') {
      return null;
    }

    const releasedMainKey = event.keycode === this.target.keyCode;
    const releasedModifier =
      (this.target.modifiers.has('ctrl') &&
        (event.keycode === KEY_CODES.Ctrl || event.keycode === KEY_CODES.CtrlRight)) ||
      (this.target.modifiers.has('alt') &&
        (event.keycode === KEY_CODES.Alt || event.keycode === KEY_CODES.AltRight)) ||
      (this.target.modifiers.has('shift') &&
        (event.keycode === KEY_CODES.Shift || event.keycode === KEY_CODES.ShiftRight)) ||
      (this.target.modifiers.has('meta') &&
        (event.keycode === KEY_CODES.Meta || event.keycode === KEY_CODES.MetaRight));

    if (!releasedMainKey && !releasedModifier) {
      return null;
    }

    if (this.triggerMode === 'hold') {
      this.state = 'idle';
      return { type: 'stop' };
    }

    // Hybrid mode
    const heldMs = event.timestampMs - this.pressedAtMs;
    if (heldMs < this.hybridTapThresholdMs) {
      this.state = 'locked';
      return { type: 'lock' };
    }

    this.state = 'idle';
    return { type: 'stop' };
  }
}
