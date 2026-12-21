import { textFor } from './text';
import type { TriggerMode, UiLanguage } from './types';

export type ModifierName = 'ctrl' | 'alt' | 'shift' | 'meta';

export interface ParsedAccelerator {
  raw: string;
  modifiers: Set<ModifierName>;
  keyName: string | null;
  keyCode: number | null;
  isModifierOnly: boolean;
  soloKey?: true;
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

const MODIFIER_KEY_NAMES = new Set([
  'Ctrl',
  'CtrlRight',
  'Alt',
  'AltRight',
  'Shift',
  'ShiftRight',
  'Meta',
  'MetaRight',
]);

const SOLO_KEYS = {
  CTRLRIGHT: ['CtrlRight', 'ctrl'],
  ALTRIGHT: ['AltRight', 'alt'],
  METARIGHT: ['MetaRight', 'meta'],
} as const satisfies Record<string, readonly [keyof typeof KEY_CODES, ModifierName]>;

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

const DISPLAY_KEY_NAMES: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Backquote: '`',
  Semicolon: ';',
  Equal: '=',
  Comma: ',',
  Minus: '-',
  Period: '.',
  Slash: '/',
  BracketLeft: '[',
  Backslash: '\\',
  BracketRight: ']',
  Quote: "'",
  PageUp: 'PgUp',
  PageDown: 'PgDn',
};

const ELECTRON_KEY_NAMES: Partial<Record<keyof typeof KEY_CODES, string>> = {
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Semicolon: ';',
  Equal: '=',
  Comma: ',',
  Minus: '-',
  Period: '.',
  Slash: '/',
  Backquote: '`',
  BracketLeft: '[',
  Backslash: '\\',
  BracketRight: ']',
  Quote: "'",
};

export function getModifierForKeycode(keycode: number): ModifierName | null {
  if (keycode === KEY_CODES.Ctrl || keycode === KEY_CODES.CtrlRight) return 'ctrl';
  if (keycode === KEY_CODES.Alt || keycode === KEY_CODES.AltRight) return 'alt';
  if (keycode === KEY_CODES.Shift || keycode === KEY_CODES.ShiftRight) return 'shift';
  if (keycode === KEY_CODES.Meta || keycode === KEY_CODES.MetaRight) return 'meta';
  return null;
}

export function isModifierKeycode(keycode: number): boolean {
  return getModifierForKeycode(keycode) !== null;
}

function normalizeKeyToken(token: string): keyof typeof KEY_CODES | null {
  const trimmed = token.trim();
  const upper = trimmed.toUpperCase();

  if (upper in KEY_ALIASES) {
    return KEY_ALIASES[upper];
  }

  // Case-insensitive match against KEY_CODES except pure modifier entries
  for (const key of Object.keys(KEY_CODES) as Array<keyof typeof KEY_CODES>) {
    if (MODIFIER_KEY_NAMES.has(key)) continue;
    if (key.toUpperCase() === upper) {
      return key;
    }
  }

  return null;
}

export function parseAccelerator(
  accelerator: string,
  platform: NodeJS.Platform = 'linux',
): ParsedAccelerator | null {
  if (!accelerator || typeof accelerator !== 'string') return null;

  const parts = accelerator
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 0) return null;

  const soloName = parts.length === 1 ? parts[0].toUpperCase() : '';
  if (soloName in SOLO_KEYS) {
    const [keyName, modifier] = SOLO_KEYS[soloName as keyof typeof SOLO_KEYS];
    return {
      raw: accelerator,
      modifiers: new Set<ModifierName>([modifier]),
      keyName,
      keyCode: KEY_CODES[keyName],
      isModifierOnly: true,
      soloKey: true,
    };
  }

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
    } else if (lower === 'meta' || lower === 'super' || lower === 'cmd' || lower === 'command' || lower === 'win') {
      modifiers.add('meta');
    } else {
      if (mainKey !== null) {
        // Reject multiple non-modifier keys in a single accelerator
        return null;
      }
      const normalized = normalizeKeyToken(part);
      if (!normalized) return null;
      mainKey = normalized;
    }
  }

  if (!mainKey) {
    // Allow modifier-only chords with at least 2 distinct modifiers (e.g. Ctrl+Alt, Ctrl+Shift)
    if (modifiers.size < 2) {
      return null;
    }
    return {
      raw: accelerator,
      modifiers,
      keyName: null,
      keyCode: null,
      isModifierOnly: true,
    };
  }

  return {
    raw: accelerator,
    modifiers,
    keyName: mainKey,
    keyCode: KEY_CODES[mainKey],
    isModifierOnly: false,
  };
}

export function isModifierOnlyAccelerator(
  accelerator: string,
  platform: NodeJS.Platform = 'linux',
): boolean {
  return Boolean(parseAccelerator(accelerator, platform)?.isModifierOnly);
}

export function toElectronAccelerator(
  accelerator: string,
  platform: NodeJS.Platform = 'linux',
): string | null {
  const parsed = parseAccelerator(accelerator, platform);
  if (!parsed || parsed.isModifierOnly || !parsed.keyName) return null;
  const parts: string[] = [];
  if (parsed.modifiers.has('ctrl')) parts.push('Ctrl');
  if (parsed.modifiers.has('alt')) parts.push('Alt');
  if (parsed.modifiers.has('shift')) parts.push('Shift');
  if (parsed.modifiers.has('meta')) parts.push('Super');
  const keyName = parsed.keyName as keyof typeof KEY_CODES;
  parts.push(ELECTRON_KEY_NAMES[keyName] ?? keyName);
  return parts.join('+');
}

export function isElectronGlobalShortcutCompatible(
  accelerator: string,
  platform: NodeJS.Platform = 'linux',
): boolean {
  return toElectronAccelerator(accelerator, platform) !== null;
}

export function extendsModifierChord(
  accelerator: string,
  chord: string,
  platform: NodeJS.Platform = 'linux',
): boolean {
  const parsedChord = parseAccelerator(chord, platform);
  const parsed = parseAccelerator(accelerator, platform);
  if (!parsedChord?.isModifierOnly || !parsed || parsed.isModifierOnly) return false;
  for (const mod of parsedChord.modifiers) {
    if (!parsed.modifiers.has(mod)) return false;
  }
  return true;
}

export function acceleratorsConflict(
  a: string,
  b: string,
  platform: NodeJS.Platform = 'linux',
): boolean {
  const pa = parseAccelerator(a, platform);
  const pb = parseAccelerator(b, platform);
  if (!pa || !pb) return false;
  if (pa.isModifierOnly !== pb.isModifierOnly) return false;
  if (pa.keyCode !== pb.keyCode) return false;
  if (pa.modifiers.size !== pb.modifiers.size) return false;
  for (const mod of pa.modifiers) {
    if (!pb.modifiers.has(mod)) return false;
  }
  return true;
}

export function formatAcceleratorForDisplay(
  accelerator: string,
  platform: NodeJS.Platform = 'linux',
  language: UiLanguage = 'tr',
): string {
  if (!accelerator) return 'Yok';
  const right = textFor(language)('Sağ', 'Right');
  return accelerator
    .split('+')
    .map((part) => {
      const trimmed = part.trim();
      const lower = trimmed.toLowerCase();
      if (lower === 'ctrlright') return `${right} ${platform === 'darwin' ? '⌃' : 'Ctrl'}`;
      if (lower === 'altright') return `${right} ⌥`;
      if (lower === 'metaright') return `${right} ⌘`;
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
      if (lower === 'meta' || lower === 'super' || lower === 'cmd' || lower === 'command' || lower === 'win') {
        return platform === 'darwin' ? '⌘' : platform === 'win32' ? 'Win' : 'Super';
      }
      return DISPLAY_KEY_NAMES[trimmed] ?? trimmed;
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
  repeat?: boolean;
}

// quietMs is longer than any OS initial key-repeat delay, so a missed key-up heals on its own.
export class RepeatGate {
  private lastAt = Number.NEGATIVE_INFINITY;
  private released = true;

  constructor(
    private readonly quietMs = 1100,
    private readonly minGapMs = 80,
  ) {}

  public press(nowMs: number): boolean {
    const fresh =
      nowMs - this.lastAt > this.quietMs || (this.released && nowMs - this.lastAt > this.minGapMs);
    this.lastAt = nowMs;
    this.released = false;
    return fresh;
  }

  public release(): void {
    this.released = true;
  }

  public reset(): void {
    this.lastAt = Number.NEGATIVE_INFINITY;
    this.released = true;
  }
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
  private platform: NodeJS.Platform;
  private target: ParsedAccelerator | null;

  // Modifier-only chord state guards
  private suppressedUntilModifiersClear = false;
  private pendingModifierToggleStart = false;
  private pendingModifierLockedStop = false;
  private lastWinLeftCtrlDownAtMs = -1000;
  private leftCtrlWasAlreadyHeld = false;
  private soloDown = false;
  private soloDownAtMs = 0;

  constructor(
    accelerator: string,
    triggerMode: TriggerMode,
    platform: NodeJS.Platform = 'linux',
    hybridTapThresholdMs = 260,
  ) {
    this.platform = platform;
    this.target = parseAccelerator(accelerator, platform);
    this.triggerMode = triggerMode;
    this.hybridTapThresholdMs = hybridTapThresholdMs;
  }

  public configure(
    accelerator: string,
    triggerMode: TriggerMode,
    platform: NodeJS.Platform = 'linux',
  ): void {
    this.platform = platform;
    this.target = parseAccelerator(accelerator, platform);
    this.triggerMode = triggerMode;
    this.soloDown = false;
    this.forceIdle();
  }

  public getState(): HotkeyState {
    return this.state;
  }

  public isModifierOnly(): boolean {
    return Boolean(this.target?.isModifierOnly);
  }

  public forceIdle(): void {
    this.state = 'idle';
    this.pendingModifierToggleStart = false;
    this.pendingModifierLockedStop = false;
    this.suppressedUntilModifiersClear = false;
  }

  public suppressCurrentChord(): void {
    if (this.state === 'holding') {
      this.state = 'idle';
    }
    this.pendingModifierToggleStart = false;
    this.pendingModifierLockedStop = false;
    if (this.target?.isModifierOnly && (!this.target.soloKey || this.soloDown)) {
      this.suppressedUntilModifiersClear = true;
    }
  }

  public handlePointerActivity(): HotkeyAction | null {
    if (!this.target?.isModifierOnly) return null;
    const holding = this.state === 'holding';
    if (!holding && !this.pendingModifierToggleStart && !this.pendingModifierLockedStop) return null;
    this.pendingModifierToggleStart = false;
    this.pendingModifierLockedStop = false;
    this.suppressedUntilModifiersClear = true;
    if (!holding) return null;
    this.state = 'idle';
    return { type: 'cancel' };
  }

  /**
   * Synchronizes state when dictation is started externally (e.g. from Studio button or System Tray)
   * so Escape and the global hotkey can stop or cancel seamlessly.
   */
  public setExternalLocked(locked: boolean): void {
    this.pendingModifierToggleStart = false;
    this.pendingModifierLockedStop = false;
    this.suppressedUntilModifiersClear = false;
    this.state = locked ? 'locked' : 'idle';
  }

  private getEffectiveModifiersOnDown(event: KeyEventInput): Record<ModifierName, boolean> {
    const keyMod = getModifierForKeycode(event.keycode);
    return {
      ctrl: event.ctrlKey || keyMod === 'ctrl',
      alt: event.altKey || keyMod === 'alt',
      shift: event.shiftKey || keyMod === 'shift',
      meta: event.metaKey || keyMod === 'meta',
    };
  }

  private allRequiredModifiersHeld(mods: Record<ModifierName, boolean>): boolean {
    if (!this.target) return false;
    for (const req of this.target.modifiers) {
      if (!mods[req]) return false;
    }
    return true;
  }

  private modifiersMatchTarget(mods: Record<ModifierName, boolean>): boolean {
    if (!this.target) return false;
    const req = this.target.modifiers;
    return (
      req.has('ctrl') === mods.ctrl &&
      req.has('alt') === mods.alt &&
      req.has('shift') === mods.shift &&
      req.has('meta') === mods.meta
    );
  }

  private matchesStandardAccelerator(event: KeyEventInput): boolean {
    if (!this.target || this.target.isModifierOnly) return false;
    if (event.keycode !== this.target.keyCode) return false;

    const req = this.target.modifiers;
    return (
      req.has('ctrl') === event.ctrlKey &&
      req.has('alt') === event.altKey &&
      req.has('shift') === event.shiftKey &&
      req.has('meta') === event.metaKey
    );
  }

  private isWindowsSyntheticAltGr(event: KeyEventInput): boolean {
    if (this.platform !== 'win32') return false;
    if (
      event.keycode === KEY_CODES.AltRight &&
      !this.leftCtrlWasAlreadyHeld &&
      event.timestampMs - this.lastWinLeftCtrlDownAtMs >= 0 &&
      event.timestampMs - this.lastWinLeftCtrlDownAtMs <= 10
    ) {
      return true;
    }
    return false;
  }

  private handleModifierOnlyKeyDown(event: KeyEventInput): HotkeyAction | null {
    if (!this.target) return null;

    if (event.keycode === KEY_CODES.Ctrl) {
      this.leftCtrlWasAlreadyHeld = event.ctrlKey && this.state !== 'idle';
      this.lastWinLeftCtrlDownAtMs = event.timestampMs;
    }

    const effectiveMods = this.getEffectiveModifiersOnDown(event);
    const allReqHeld = this.allRequiredModifiersHeld(effectiveMods);

    if (event.keycode === KEY_CODES.Escape && this.state !== 'idle') {
      this.forceIdle();
      if (allReqHeld) {
        this.suppressedUntilModifiersClear = true;
      }
      return { type: 'cancel' };
    }

    const keyMod = getModifierForKeycode(event.keycode);
    const isRequiredModifierKey = keyMod !== null && this.target.modifiers.has(keyMod);
    const exactChordMatch = this.modifiersMatchTarget(effectiveMods);

    // If any non-required key (e.g. 'T' in Ctrl+Alt+T, 'M' in Ctrl+Alt+M, or extra Shift) is pressed:
    if (!isRequiredModifierKey) {
      this.pendingModifierToggleStart = false;
      this.pendingModifierLockedStop = false;

      if (this.state === 'holding') {
        this.state = 'idle';
        if (allReqHeld) {
          this.suppressedUntilModifiersClear = true;
        }
        return { type: 'cancel' };
      }

      if (allReqHeld) {
        this.suppressedUntilModifiersClear = true;
      }
      return null;
    }

    // Windows AltGr guard (Turkish Q / European keyboards synthesize LCtrl + RAlt on single AltGr press)
    if (this.isWindowsSyntheticAltGr(event)) {
      if (allReqHeld) {
        this.suppressedUntilModifiersClear = true;
      }
      this.pendingModifierToggleStart = false;
      this.pendingModifierLockedStop = false;
      return null;
    }

    if (this.suppressedUntilModifiersClear) {
      return null;
    }

    if (!exactChordMatch) {
      return null;
    }

    if (this.state === 'holding') {
      // Ignore OS key auto-repeat while holding the modifier chord
      return null;
    }

    if (this.state === 'locked') {
      // Defer stopping until pure modifier release so Ctrl+Alt+M / Ctrl+Alt+<Key> won't stop locked dictation
      this.pendingModifierLockedStop = true;
      return null;
    }

    if (event.repeat) {
      return null;
    }

    // state === 'idle'
    if (this.triggerMode === 'toggle') {
      this.pendingModifierToggleStart = true;
      this.pressedAtMs = event.timestampMs;
      return null;
    }

    // 'hold' or 'hybrid'
    this.state = 'holding';
    this.pressedAtMs = event.timestampMs;
    return { type: 'start', locked: false };
  }

  private handleModifierOnlyKeyUp(event: KeyEventInput): HotkeyAction | null {
    if (!this.target) return null;

    const keyMod = getModifierForKeycode(event.keycode);
    const releasedRequiredModifier = keyMod !== null && this.target.modifiers.has(keyMod);

    if (!releasedRequiredModifier) {
      return null;
    }

    return this.releaseModifierOnlyTarget(event);
  }

  private releaseModifierOnlyTarget(event: KeyEventInput): HotkeyAction | null {
    if (this.suppressedUntilModifiersClear) {
      this.suppressedUntilModifiersClear = false;
      this.pendingModifierToggleStart = false;
      this.pendingModifierLockedStop = false;
      return null;
    }

    if (this.pendingModifierLockedStop && this.state === 'locked') {
      this.pendingModifierLockedStop = false;
      this.state = 'idle';
      return { type: 'stop' };
    }

    if (this.pendingModifierToggleStart && this.state === 'idle') {
      this.pendingModifierToggleStart = false;
      this.state = 'locked';
      return { type: 'start', locked: true };
    }

    if (this.state !== 'holding') {
      return null;
    }

    if (this.triggerMode === 'hold') {
      this.state = 'idle';
      return { type: 'stop' };
    }

    // Hybrid mode: quick tap locks hands-free; long hold stops on release
    const heldMs = event.timestampMs - this.pressedAtMs;
    if (heldMs < this.hybridTapThresholdMs) {
      this.state = 'locked';
      return { type: 'lock' };
    }

    this.state = 'idle';
    return { type: 'stop' };
  }

  private handleSoloKeyDown(event: KeyEventInput, target: ParsedAccelerator): HotkeyAction | null {
    if (event.keycode === KEY_CODES.Escape && this.state !== 'idle') {
      this.forceIdle();
      if (this.soloDown) this.suppressedUntilModifiersClear = true;
      return { type: 'cancel' };
    }

    if (event.keycode !== target.keyCode) {
      this.pendingModifierToggleStart = false;
      this.pendingModifierLockedStop = false;
      if (this.soloDown) this.suppressedUntilModifiersClear = true;
      if (this.state !== 'holding') return null;
      this.state = 'idle';
      return { type: 'cancel' };
    }

    // Measured from the latest key-down, so a long auto-repeat stream never looks like a new press
    // and a missed key-up heals after a quiet second, as in RepeatGate.
    const repeat = event.repeat || (this.soloDown && event.timestampMs - this.soloDownAtMs <= 1100);
    this.soloDown = true;
    this.soloDownAtMs = event.timestampMs;
    if (repeat) return null;

    const held = {
      ctrl: event.ctrlKey,
      alt: event.altKey,
      shift: event.shiftKey,
      meta: event.metaKey,
    };
    this.suppressedUntilModifiersClear = (Object.keys(held) as ModifierName[]).some(
      (mod) => held[mod] && !target.modifiers.has(mod),
    );
    if (this.suppressedUntilModifiersClear) return null;

    if (this.state === 'locked') {
      this.pendingModifierLockedStop = true;
      return null;
    }
    if (this.triggerMode === 'toggle') {
      this.pendingModifierToggleStart = true;
      return null;
    }
    this.state = 'holding';
    this.pressedAtMs = event.timestampMs;
    return { type: 'start', locked: false };
  }

  private handleSoloKeyUp(event: KeyEventInput, target: ParsedAccelerator): HotkeyAction | null {
    if (event.keycode !== target.keyCode) return null;
    this.soloDown = false;
    return this.releaseModifierOnlyTarget(event);
  }

  public handleKeyDown(event: KeyEventInput): HotkeyAction | null {
    if (!this.target) return null;

    if (this.target.soloKey) return this.handleSoloKeyDown(event, this.target);

    if (this.target.isModifierOnly) {
      return this.handleModifierOnlyKeyDown(event);
    }

    if (event.keycode === KEY_CODES.Escape && this.state !== 'idle') {
      this.state = 'idle';
      return { type: 'cancel' };
    }

    if (!this.matchesStandardAccelerator(event)) {
      return null;
    }

    if (event.repeat) {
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
    if (!this.target) return null;

    if (this.target.soloKey) return this.handleSoloKeyUp(event, this.target);

    if (this.target.isModifierOnly) {
      return this.handleModifierOnlyKeyUp(event);
    }

    if (this.state !== 'holding') {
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
