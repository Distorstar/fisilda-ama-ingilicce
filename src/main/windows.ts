import path from 'node:path';
import { BrowserWindow, screen, shell, type NativeImage } from 'electron';

const HUD_WIDTH = 420;
const HUD_HEIGHT = 92;

export function createMainWindow(icon?: NativeImage): BrowserWindow {
  const win = new BrowserWindow({
    width: 1080,
    height: 740,
    minWidth: 780,
    minHeight: 580,
    show: false,
    backgroundColor: '#131312',
    title: 'Fısılda — Çevrimdışı Türkçe → İngilizce Sesli Dikte',
    icon,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.platform !== 'darwin') {
    win.setMenuBarVisibility(false);
    win.removeMenu();
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  return win;
}

export function createHudWindow(): BrowserWindow {
  const hud = new BrowserWindow({
    width: HUD_WIDTH,
    height: HUD_HEIGHT,
    frame: false,
    transparent: true,
    focusable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    hasShadow: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  try {
    hud.setAlwaysOnTop(true, 'floating');
    hud.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } catch {
    // ignore on platforms/WMs where unsupported
  }

  if (process.env.ELECTRON_RENDERER_URL) {
    const base = process.env.ELECTRON_RENDERER_URL.replace(/\/$/, '');
    void hud.loadURL(`${base}/hud.html`);
  } else {
    void hud.loadFile(path.join(__dirname, '../renderer/hud.html'));
  }

  return hud;
}

export function positionAndShowHud(hud: BrowserWindow): void {
  if (hud.isDestroyed()) return;

  try {
    const cursor = screen.getCursorScreenPoint();
    const display = screen.getDisplayNearestPoint(cursor);
    const { x, y, width, height } = display.workArea;
    const posX = Math.round(x + (width - HUD_WIDTH) / 2);
    const posY = Math.round(y + height - HUD_HEIGHT - 22);
    hud.setPosition(posX, posY, false);
  } catch {
    // ignore screen positioning error in virtual displays
  }

  if (!hud.isVisible()) {
    hud.showInactive();
  }
}

export function hideHud(hud: BrowserWindow): void {
  if (!hud.isDestroyed() && hud.isVisible()) {
    hud.hide();
  }
}
