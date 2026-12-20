import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { clipboard } from 'electron';
import { KEY_CODES } from '../shared/hotkeys';
import type { AppSettings } from '../shared/types';
import { detectDisplayServer } from './permissions';

const execFileAsync = promisify(execFile);

export interface UiohookAdapter {
  active: boolean;
  hasConflictingModifiersHeld?: () => boolean;
  keyTap: (key: number, modifiers?: number[]) => void;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForModifierRelease(adapter: UiohookAdapter, maxWaitMs = 280): Promise<void> {
  if (!adapter.hasConflictingModifiersHeld) {
    await delay(50);
    return;
  }
  const deadline = Date.now() + maxWaitMs;
  while (adapter.hasConflictingModifiersHeld() && Date.now() < deadline) {
    await delay(25);
  }
  await delay(35);
}

async function runFallbackPaste(
  displayServer: 'x11' | 'wayland' | 'native',
  safeToPaste: () => Promise<boolean>,
  method: AppSettings['pasteMethod'],
): Promise<{ pasted: boolean; method: string }> {
  const insert = method === 'insert';
  const shifted = method === 'shift-v';
  if (process.platform === 'darwin') {
    if (insert) return { pasted: false, method: 'clipboard-only' };
    try {
      await execFileAsync(
        'osascript',
        [
          '-e',
          shifted
            ? 'tell application "System Events" to keystroke "v" using {command down, shift down}'
            : 'tell application "System Events" to keystroke "v" using command down',
        ],
        { timeout: 2500 },
      );
      return { pasted: true, method: 'osascript' };
    } catch {
      return { pasted: false, method: 'clipboard-only' };
    }
  }

  if (process.platform === 'win32') {
    try {
      await execFileAsync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-WindowStyle',
          'Hidden',
          '-Command',
          "$wshell = New-Object -ComObject wscript.shell; $wshell.SendKeys('" +
            (insert ? '+{INSERT}' : shifted ? '^+v' : '^v') +
            "')",
        ],
        { timeout: 3000 },
      );
      return { pasted: true, method: 'powershell-sendkeys' };
    } catch {
      return { pasted: false, method: 'clipboard-only' };
    }
  }

  // Linux: prefer Wayland tools when on Wayland, else X11 xdotool
  if (displayServer === 'wayland') {
    try {
      await execFileAsync(
        'wtype',
        insert
          ? ['-M', 'shift', '-k', 'Insert', '-m', 'shift']
          : shifted
            ? ['-M', 'ctrl', '-M', 'shift', '-k', 'v', '-m', 'shift', '-m', 'ctrl']
            : ['-M', 'ctrl', '-k', 'v', '-m', 'ctrl'],
        { timeout: 2000 },
      );
      return { pasted: true, method: 'wtype' };
    } catch {
      if (!(await safeToPaste())) return { pasted: false, method: 'studio-scratchpad' };
    }
    try {
      await execFileAsync(
        'ydotool',
        insert
          ? ['key', '42:1', '110:1', '110:0', '42:0']
          : shifted
            ? ['key', '29:1', '42:1', '47:1', '47:0', '42:0', '29:0']
            : ['key', '29:1', '47:1', '47:0', '29:0'],
        { timeout: 2000 },
      );
      return { pasted: true, method: 'ydotool' };
    } catch {
      if (!(await safeToPaste())) return { pasted: false, method: 'studio-scratchpad' };
    }
  }

  try {
    await execFileAsync(
      'xdotool',
      ['key', '--clearmodifiers', insert ? 'shift+Insert' : shifted ? 'ctrl+shift+v' : 'ctrl+v'],
      { timeout: 2000 },
    );
    return { pasted: true, method: 'xdotool' };
  } catch {
    return { pasted: false, method: 'clipboard-only' };
  }
}

export async function deliverText(
  text: string,
  settings: AppSettings,
  uiohookAdapter: UiohookAdapter,
  active = () => true,
  focused: () => Promise<boolean> = async () => true,
): Promise<{ pasted: boolean; method: string }> {
  const fallback = { pasted: false, method: 'studio-scratchpad' };
  if (!active() || !(await focused()) || !active()) return fallback;
  const previousClipboard =
    settings.restoreClipboard && settings.autoPaste ? await clipboard.readText() : '';
  if (!active()) return fallback;
  await clipboard.writeText(text);
  const safeToPaste = async () =>
    active() && (await focused()) && (await clipboard.readText()) === text && active();

  if (!settings.autoPaste) {
    return { pasted: false, method: 'clipboard-only' };
  }

  // Wait until any physically held Alt/Shift modifiers from the global hotkey (e.g. Ctrl+Alt) release
  // so Ctrl+V is never accidentally delivered as Ctrl+Alt+V.
  await waitForModifierRelease(uiohookAdapter);

  if (!(await safeToPaste())) return fallback;
  if (uiohookAdapter.hasConflictingModifiersHeld?.()) {
    return { pasted: false, method: 'clipboard-only' };
  }
  const tap = () => {
    const modifier = process.platform === 'darwin' ? KEY_CODES.Meta : KEY_CODES.Ctrl;
    if (settings.pasteMethod === 'insert')
      uiohookAdapter.keyTap(KEY_CODES.Insert, [KEY_CODES.Shift]);
    else
      uiohookAdapter.keyTap(
        KEY_CODES.V,
        settings.pasteMethod === 'shift-v' ? [modifier, KEY_CODES.Shift] : [modifier],
      );
  };
  const displayServer = detectDisplayServer();
  let result: { pasted: boolean; method: string } = { pasted: false, method: 'clipboard-only' };

  // On Wayland, prefer native Wayland input injectors before XTest-based uIOhook
  if (process.platform === 'linux' && displayServer === 'wayland') {
    result = await runFallbackPaste('wayland', safeToPaste, settings.pasteMethod);
    if (!result.pasted && uiohookAdapter.active && (await safeToPaste())) {
      try {
        tap();
        result = { pasted: true, method: 'uiohook-xwayland' };
      } catch {
        result = { pasted: false, method: 'clipboard-only' };
      }
    }
  } else if (uiohookAdapter.active) {
    try {
      tap();
      result = { pasted: true, method: 'uiohook' };
    } catch {
      if (!(await safeToPaste())) return fallback;
      result = await runFallbackPaste(displayServer, safeToPaste, settings.pasteMethod);
    }
  } else {
    result = await runFallbackPaste(displayServer, safeToPaste, settings.pasteMethod);
  }

  if (settings.restoreClipboard && result.pasted) {
    await delay(settings.restoreDelay);
    if ((await clipboard.readText()) === text) await clipboard.writeText(previousClipboard);
  }

  return result;
}
