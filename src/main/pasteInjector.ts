import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ClipboardItem, clipboard } from 'electron';
import { KEY_CODES } from '../shared/hotkeys';
import type { AppSettings } from '../shared/types';
import { detectDisplayServer } from './permissions';

const execFileAsync = promisify(execFile);

type ClipboardSnapshot = { items: Array<Record<string, Blob | string>>; text: string };

const RESTORABLE = /^(text\/plain|text\/html|text\/rtf|text\/uri-list|image\/[a-z0-9.+-]+)$/;
const MAX_SNAPSHOT_BYTES = 32 * 1024 * 1024;

export interface UiohookAdapter {
  active: boolean;
  hasConflictingModifiersHeld?: () => boolean;
  keyTap: (key: number, modifiers?: number[]) => void;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Held in memory only for the restore delay; never logged or written to disk.
async function snapshotClipboard(): Promise<ClipboardSnapshot> {
  const text = await clipboard.readText();
  if (typeof clipboard.read !== 'function') return { items: [], text };
  try {
    const items: ClipboardSnapshot['items'] = [];
    let size = 0;
    for (const item of await clipboard.read()) {
      const record: Record<string, Blob | string> = {};
      for (const type of item.types) {
        if (!RESTORABLE.test(type)) continue;
        const value = await item.getType(type);
        if (!('size' in value)) continue;
        size += value.size;
        if (size > MAX_SNAPSHOT_BYTES) return { items: [], text };
        record[type] = value;
      }
      if (Object.keys(record).length) items.push(record);
    }
    return { items, text };
  } catch {
    return { items: [], text };
  }
}

async function restoreClipboard(snapshot: ClipboardSnapshot): Promise<void> {
  if (snapshot.items.length) {
    try {
      await clipboard.write(snapshot.items.map((record) => new ClipboardItem(record)));
    } catch {
      await clipboard.writeText(snapshot.text);
    }
  } else if (snapshot.text) await clipboard.writeText(snapshot.text);
  else clipboard.clear();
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
  const previous =
    settings.restoreClipboard && settings.autoPaste ? await snapshotClipboard() : null;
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

  if (previous && result.pasted) {
    await delay(settings.restoreDelay);
    if ((await clipboard.readText()) === text) await restoreClipboard(previous);
  }

  return result;
}

/** Presses Enter, or copies the selection, in the application that has the focus. */
async function tapKey(
  adapter: UiohookAdapter,
  key: 'enter' | 'copy',
  terminal = false,
): Promise<void> {
  const server = detectDisplayServer();
  const enter = key === 'enter';
  // Ctrl+C stops the running program in a terminal; terminals copy with Shift added.
  const shifted = !enter && terminal && process.platform !== 'darwin';
  if (adapter.active && server !== 'wayland') {
    const modifier = process.platform === 'darwin' ? KEY_CODES.Meta : KEY_CODES.Ctrl;
    adapter.keyTap(
      enter ? KEY_CODES.Enter : KEY_CODES.C,
      enter ? [] : shifted ? [modifier, KEY_CODES.Shift] : [modifier],
    );
    return;
  }
  const run = (file: string, args: string[]) => execFileAsync(file, args, { timeout: 2500 });
  if (process.platform === 'darwin') {
    await run('osascript', [
      '-e',
      'tell application "System Events" to ' +
        (enter ? 'key code 36' : 'keystroke "c" using command down'),
    ]);
  } else if (process.platform === 'win32') {
    const keys = enter ? '{ENTER}' : shifted ? '^+c' : '^c';
    await run('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-WindowStyle',
      'Hidden',
      '-Command',
      `$wshell = New-Object -ComObject wscript.shell; $wshell.SendKeys('${keys}')`,
    ]);
  } else if (server === 'wayland') {
    try {
      await run(
        'wtype',
        enter
          ? ['-k', 'Return']
          : shifted
            ? ['-M', 'ctrl', '-M', 'shift', '-k', 'c', '-m', 'shift', '-m', 'ctrl']
            : ['-M', 'ctrl', '-k', 'c', '-m', 'ctrl'],
      );
    } catch {
      await run('ydotool', [
        'key',
        ...(enter
          ? ['28:1', '28:0']
          : shifted
            ? ['29:1', '42:1', '46:1', '46:0', '42:0', '29:0']
            : ['29:1', '46:1', '46:0', '29:0']),
      ]);
    }
  } else {
    await run('xdotool', [
      'key',
      '--clearmodifiers',
      enter ? 'Return' : shifted ? 'ctrl+shift+c' : 'ctrl+c',
    ]);
  }
}

export async function sendEnter(adapter: UiohookAdapter): Promise<void> {
  // The pasted text has to arrive first.
  await delay(120);
  await tapKey(adapter, 'enter');
}

/** The text selected in the focused application, read through the clipboard and put back. */
export async function copySelection(
  adapter: UiohookAdapter,
  pasteMethod: AppSettings['pasteMethod'],
): Promise<string> {
  const previous = await snapshotClipboard();
  const untouched = `sozyaz-${Date.now()}`;
  await clipboard.writeText(untouched);
  let text = untouched;
  try {
    await waitForModifierRelease(adapter);
    await tapKey(adapter, 'copy', pasteMethod !== 'default');
    for (let i = 0; i < 15 && text === untouched; i++) {
      await delay(40);
      text = await clipboard.readText();
    }
  } catch {
    // Without a way to press keys there is no selection to read.
  } finally {
    await restoreClipboard(previous);
  }
  return text === untouched ? '' : text;
}
