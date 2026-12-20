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
): Promise<{ pasted: boolean; method: string }> {
  if (process.platform === 'darwin') {
    try {
      await execFileAsync(
        'osascript',
        ['-e', 'tell application "System Events" to keystroke "v" using command down'],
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
          "$wshell = New-Object -ComObject wscript.shell; $wshell.SendKeys('^v')",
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
      await execFileAsync('wtype', ['-M', 'ctrl', '-k', 'v', '-m', 'ctrl'], { timeout: 2000 });
      return { pasted: true, method: 'wtype' };
    } catch {
      if (!(await safeToPaste())) return { pasted: false, method: 'studio-scratchpad' };
    }
    try {
      await execFileAsync('ydotool', ['key', '29:1', '47:1', '47:0', '29:0'], { timeout: 2000 });
      return { pasted: true, method: 'ydotool' };
    } catch {
      if (!(await safeToPaste())) return { pasted: false, method: 'studio-scratchpad' };
    }
  }

  try {
    await execFileAsync('xdotool', ['key', '--clearmodifiers', 'ctrl+v'], { timeout: 2000 });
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
  const previousClipboard = settings.restoreClipboard ? await clipboard.readText() : '';
  const fallback = { pasted: false, method: 'studio-scratchpad' };
  if (!active() || !(await focused()) || !active()) return fallback;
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
  const displayServer = detectDisplayServer();
  let result: { pasted: boolean; method: string } = { pasted: false, method: 'clipboard-only' };

  // On Wayland, prefer native Wayland input injectors before XTest-based uIOhook
  if (process.platform === 'linux' && displayServer === 'wayland') {
    result = await runFallbackPaste('wayland', safeToPaste);
    if (!result.pasted && uiohookAdapter.active && (await safeToPaste())) {
      try {
        uiohookAdapter.keyTap(KEY_CODES.V, [KEY_CODES.Ctrl]);
        result = { pasted: true, method: 'uiohook-xwayland' };
      } catch {
        result = { pasted: false, method: 'clipboard-only' };
      }
    }
  } else if (uiohookAdapter.active) {
    try {
      const modifier = process.platform === 'darwin' ? KEY_CODES.Meta : KEY_CODES.Ctrl;
      uiohookAdapter.keyTap(KEY_CODES.V, [modifier]);
      result = { pasted: true, method: 'uiohook' };
    } catch {
      if (!(await safeToPaste())) return fallback;
      result = await runFallbackPaste(displayServer, safeToPaste);
    }
  } else {
    result = await runFallbackPaste(displayServer, safeToPaste);
  }

  if (settings.restoreClipboard && result.pasted) {
    await delay(350);
    if ((await clipboard.readText()) === text) await clipboard.writeText(previousClipboard);
  }

  return result;
}
