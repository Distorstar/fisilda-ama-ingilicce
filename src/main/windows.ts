import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { BrowserWindow, app, nativeTheme, screen, type NativeImage } from 'electron';

export function rendererUrl(hud: boolean): string {
  const dev = !app.isPackaged && process.env.ELECTRON_RENDERER_URL;
  const file = hud ? 'hud.html' : 'index.html';
  return dev
    ? new URL(file, dev).href
    : pathToFileURL(path.join(__dirname, '../renderer', file)).href;
}

function loadRenderer(win: BrowserWindow, hud: boolean) {
  const contents = win.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (event) => event.preventDefault());
  contents.on('will-frame-navigate', (event) => event.preventDefault());
  contents.on('will-attach-webview', (event) => event.preventDefault());
  void win.loadURL(rendererUrl(hud));
}

const HUD_WIDTH = 420;
const HUD_HEIGHT = 92;
// Between dictations the window shrinks to the bar, so it never covers what is behind it.
const BAR_WIDTH = 72;
const BAR_HEIGHT = 34;

export function createMainWindow(icon?: NativeImage): BrowserWindow {
  const win = new BrowserWindow({
    width: 1080,
    height: 740,
    minWidth: 780,
    minHeight: 580,
    show: false,
    // Matches --desk in tokens.css so the window does not flash before the first paint.
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#171613' : '#f4f2e9',
    title: 'Sözyaz',
    icon,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      spellcheck: false,
    },
  });

  if (process.platform !== 'darwin') {
    win.setMenuBarVisibility(false);
    win.removeMenu();
  }

  loadRenderer(win, false);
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
      sandbox: true,
      webviewTag: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });

  try {
    hud.setAlwaysOnTop(true, 'floating');
    hud.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } catch {
    // ignore on platforms/WMs where unsupported
  }

  loadRenderer(hud, true);
  return hud;
}

export const positionAndShowHud = (hud: BrowserWindow) => place(hud, HUD_WIDTH, HUD_HEIGHT, 22);
export const dockHud = (hud: BrowserWindow) => place(hud, BAR_WIDTH, BAR_HEIGHT, 2);

function place(hud: BrowserWindow, w: number, h: number, gap: number): void {
  if (hud.isDestroyed()) return;

  try {
    const cursor = screen.getCursorScreenPoint();
    const display = screen.getDisplayNearestPoint(cursor);
    const { x, y, width, height } = display.workArea;
    hud.setBounds({
      x: Math.round(x + (width - w) / 2),
      y: Math.round(y + height - h - gap),
      width: w,
      height: h,
    });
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
