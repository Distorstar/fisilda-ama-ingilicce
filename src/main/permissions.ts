import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { systemPreferences } from 'electron';
import type { SystemCapabilities } from '../shared/types';

const execFileAsync = promisify(execFile);

async function commandExists(cmd: string): Promise<boolean> {
  try {
    await execFileAsync('which', [cmd], { timeout: 1500 });
    return true;
  } catch {
    return false;
  }
}

export function detectDisplayServer(): 'x11' | 'wayland' | 'native' {
  if (process.platform !== 'linux') {
    return 'native';
  }
  const sessionType = (process.env.XDG_SESSION_TYPE ?? '').toLowerCase();
  if (sessionType === 'wayland' || Boolean(process.env.WAYLAND_DISPLAY)) {
    return 'wayland';
  }
  return 'x11';
}

export async function getSystemCapabilities(options: {
  uiohookActive: boolean;
  uiohookError?: string;
  hotkeyBackend: 'uiohook' | 'globalShortcut' | 'unavailable';
  hotkeyWarning?: string;
  modeSwitchHotkeyRegistered: boolean;
  modelsCacheDir: string;
  bundledModelsDir: string;
}): Promise<SystemCapabilities> {
  const platform = process.platform;
  const displayServer = detectDisplayServer();

  let micAccessStatus = 'granted';
  let accessibilityTrusted = true;

  if (platform === 'darwin') {
    try {
      micAccessStatus = systemPreferences.getMediaAccessStatus('microphone');
    } catch {
      micAccessStatus = 'unknown';
    }
    try {
      accessibilityTrusted = systemPreferences.isTrustedAccessibilityClient(false);
    } catch {
      accessibilityTrusted = false;
    }
  }

  let pasteToolAvailable = true;
  let pasteToolName = platform === 'darwin' ? 'System Events (Cmd+V)' : 'SendKeys / uIOhook (Ctrl+V)';

  if (platform === 'linux') {
    if (displayServer === 'wayland') {
      if (await commandExists('wtype')) {
        pasteToolAvailable = true;
        pasteToolName = 'wtype (Wayland)';
      } else if (await commandExists('ydotool')) {
        pasteToolAvailable = true;
        pasteToolName = 'ydotool (Wayland)';
      } else if (options.uiohookActive) {
        pasteToolAvailable = true;
        pasteToolName = 'uIOhook / XWayland';
      } else {
        pasteToolAvailable = false;
        pasteToolName = 'Wayland otomatik yapıştırma için wtype veya ydotool kurun';
      }
    } else {
      if (options.uiohookActive) {
        pasteToolAvailable = true;
        pasteToolName = 'uIOhook (X11)';
      } else if (await commandExists('xdotool')) {
        pasteToolAvailable = true;
        pasteToolName = 'xdotool (X11)';
      } else {
        pasteToolAvailable = false;
        pasteToolName = 'X11 otomatik yapıştırma için xdotool kurun';
      }
    }
  }

  return {
    platform,
    displayServer,
    uiohookActive: options.uiohookActive,
    uiohookError: options.uiohookError,
    hotkeyBackend: options.hotkeyBackend,
    hotkeyWarning: options.hotkeyWarning,
    modeSwitchHotkeyRegistered: options.modeSwitchHotkeyRegistered,
    pasteToolAvailable,
    pasteToolName,
    micAccessStatus,
    accessibilityTrusted,
    modelsCacheDir: options.modelsCacheDir,
    bundledModelsDir: options.bundledModelsDir,
  };
}

export async function requestOsPermission(kind: 'microphone' | 'accessibility'): Promise<void> {
  if (process.platform !== 'darwin') {
    return;
  }

  if (kind === 'microphone') {
    try {
      await systemPreferences.askForMediaAccess('microphone');
    } catch {
      // ignore if unsupported
    }
    return;
  }

  if (kind === 'accessibility') {
    try {
      systemPreferences.isTrustedAccessibilityClient(true);
    } catch {
      // ignore if unsupported
    }
  }
}
