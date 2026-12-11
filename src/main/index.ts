import crypto from 'node:crypto';
import path from 'node:path';
import { app, BrowserWindow, clipboard, ipcMain, session } from 'electron';
import type { HotkeyAction } from '../shared/hotkeys';
import type {
  AppSettings,
  AudioSubmitPayload,
  DictationCompletedEvent,
  DictationMode,
  DictationSource,
  HistoryEntry,
  HudPayload,
  ModelId,
} from '../shared/types';
import { HotkeyManager } from './hotkeyManager';
import { MlService } from './ml/mlService';
import { deliverText } from './pasteInjector';
import { getSystemCapabilities, requestOsPermission } from './permissions';
import { AppStore } from './store';
import { AppTray, createAppIconImage } from './tray';
import { createHudWindow, createMainWindow, hideHud, positionAndShowHud } from './windows';

const IS_SMOKE_TEST = process.argv.includes('--smoke-test');

let mainWindow: BrowserWindow | null = null;
let hudWindow: BrowserWindow | null = null;
let isQuitting = false;

let store: AppStore;
let mlService: MlService;
let hotkeyManager: HotkeyManager;
let appTray: AppTray;

let currentSource: DictationSource = 'hotkey';
let isRecording = false;
let isLocked = false;
let isProcessing = false;
let hideHudTimer: ReturnType<typeof setTimeout> | null = null;

function clearHudTimer(): void {
  if (hideHudTimer) {
    clearTimeout(hideHudTimer);
    hideHudTimer = null;
  }
}

function sendToMain(channel: string, data: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, data);
  }
}

function sendToHud(channel: string, data?: unknown): void {
  if (hudWindow && !hudWindow.isDestroyed()) {
    hudWindow.webContents.send(channel, data);
  }
}

function emitHudState(patch: Partial<HudPayload> & Pick<HudPayload, 'phase'>): void {
  const settings = store.getSettings();
  const payload: HudPayload = {
    mode: settings.mode,
    sameLanguageSource: settings.sameLanguageSource,
    locked: isLocked,
    source: currentSource,
    ...patch,
  };
  sendToHud('hud:state', payload);
  sendToMain('hud:state', payload);
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createMainWindow(createAppIconImage(false));
    wireMainWindowEvents(mainWindow);
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function wireMainWindowEvents(win: BrowserWindow): void {
  win.on('ready-to-show', () => {
    if (!IS_SMOKE_TEST) {
      win.show();
    }
  });

  win.on('close', (event) => {
    if (!isQuitting && !IS_SMOKE_TEST) {
      event.preventDefault();
      win.hide();
    }
  });
}

function startRecording(source: DictationSource, locked: boolean): void {
  if (isRecording || isProcessing) return;
  clearHudTimer();

  const settings = store.getSettings();
  currentSource = source;
  isRecording = true;
  isLocked = locked;

  if (hudWindow && !hudWindow.isDestroyed()) {
    positionAndShowHud(hudWindow);
  }

  emitHudState({ phase: 'listening', locked, source });
  sendToHud('hud:start-recording', { source, deviceId: settings.microphoneDeviceId });
  appTray.refresh(settings, true);
}

function stopRecording(source?: DictationSource): void {
  if (!isRecording) return;
  const activeSource = source ?? currentSource;
  isRecording = false;
  isLocked = false;
  isProcessing = true;

  emitHudState({ phase: 'processing', source: activeSource, message: 'Transcribing offline…' });
  sendToHud('hud:stop-recording', { source: activeSource });
  appTray.refresh(store.getSettings(), false);
}

function cancelRecording(): void {
  clearHudTimer();
  isRecording = false;
  isLocked = false;
  isProcessing = false;
  hotkeyManager.forceIdle();
  sendToHud('hud:cancel-recording');
  emitHudState({ phase: 'idle' });
  if (hudWindow) hideHud(hudWindow);
  appTray.refresh(store.getSettings(), false);
}

function scheduleHudHide(delayMs: number): void {
  clearHudTimer();
  hideHudTimer = setTimeout(() => {
    emitHudState({ phase: 'idle' });
    if (hudWindow) hideHud(hudWindow);
  }, delayMs);
}

function handleHotkeyAction(action: HotkeyAction): void {
  if (action.type === 'start') {
    startRecording('hotkey', action.locked);
    return;
  }
  if (action.type === 'lock') {
    if (isRecording) {
      isLocked = true;
      emitHudState({ phase: 'listening', locked: true, source: currentSource });
    }
    return;
  }
  if (action.type === 'stop') {
    stopRecording();
    return;
  }
  if (action.type === 'cancel') {
    cancelRecording();
  }
}

async function applyModeChange(nextMode: DictationMode): Promise<void> {
  const updated = await store.updateSettings({ mode: nextMode });
  hotkeyManager.applySettings(updated);
  appTray.refresh(updated, isRecording);
  sendToMain('settings:changed', updated);
  if (isRecording) {
    emitHudState({ phase: 'listening' });
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle('settings:get', () => store.getSettings());

  ipcMain.handle('settings:update', async (_, patch: Partial<AppSettings>) => {
    const updated = await store.updateSettings(patch);
    hotkeyManager.applySettings(updated);
    appTray.refresh(updated, isRecording);
    sendToMain('settings:changed', updated);
    return updated;
  });

  ipcMain.handle('models:list', () => mlService.listModels(store.getSettings()));

  ipcMain.handle('models:download', async (_, modelId: ModelId) => {
    await mlService.downloadModel(modelId);
    return mlService.listModels(store.getSettings());
  });

  ipcMain.handle('models:delete', async (_, modelId: ModelId) => {
    await mlService.deleteModel(modelId);
    return mlService.listModels(store.getSettings());
  });

  ipcMain.handle('history:get', () => store.getHistory());

  ipcMain.handle('history:delete', async (_, id: string) => {
    const entries = await store.deleteHistoryItem(id);
    sendToMain('history:changed', entries);
    return entries;
  });

  ipcMain.handle('history:clear', async () => {
    const entries = await store.clearHistory();
    sendToMain('history:changed', entries);
    return entries;
  });

  ipcMain.handle('system:capabilities', () =>
    getSystemCapabilities({
      uiohookActive: hotkeyManager.isUiohookActive(),
      uiohookError: hotkeyManager.getUiohookError(),
      modelsCacheDir: mlService.getCacheDir(),
      bundledModelsDir: mlService.getBundledModelsDir(),
    }),
  );

  ipcMain.handle('system:request-permission', async (_, kind: 'microphone' | 'accessibility') => {
    await requestOsPermission(kind);
    return getSystemCapabilities({
      uiohookActive: hotkeyManager.isUiohookActive(),
      uiohookError: hotkeyManager.getUiohookError(),
      modelsCacheDir: mlService.getCacheDir(),
      bundledModelsDir: mlService.getBundledModelsDir(),
    });
  });

  ipcMain.handle('hotkeys:capture-mode', (_, capturing: boolean) => {
    hotkeyManager.setCaptureMode(capturing);
  });

  ipcMain.handle('clipboard:write', async (_, text: string) => {
    await clipboard.writeText(text);
  });

  ipcMain.handle('dictation:start-studio', () => {
    startRecording('studio-test', true);
  });

  ipcMain.handle('dictation:stop-studio', () => {
    hotkeyManager.forceIdle();
    stopRecording('studio-test');
  });

  ipcMain.handle('dictation:cancel', () => {
    cancelRecording();
  });

  ipcMain.handle(
    'cleanup:test',
    async (_, payload: { text: string; mode: DictationMode; useLlm: boolean }) => {
      const settings = store.getSettings();
      return mlService.testSmartCleanup(
        payload.text,
        payload.mode,
        payload.useLlm,
        settings.cleanupLlmModel,
      );
    },
  );

  ipcMain.handle('hud:report-error', (_, payload: { message: string; source: DictationSource }) => {
    isRecording = false;
    isLocked = false;
    isProcessing = false;
    hotkeyManager.forceIdle();
    appTray.refresh(store.getSettings(), false);
    emitHudState({ phase: 'error', source: payload.source, message: payload.message });
    scheduleHudHide(2600);
  });

  ipcMain.handle('dictation:submit-audio', async (_, payload: AudioSubmitPayload) => {
    const settings = store.getSettings();
    try {
      const rawSamples = payload.samples as unknown;
      let pcm: Float32Array;
      if (rawSamples instanceof Float32Array) {
        pcm = rawSamples;
      } else if (ArrayBuffer.isView(rawSamples)) {
        pcm = new Float32Array(
          rawSamples.buffer,
          rawSamples.byteOffset,
          Math.floor(rawSamples.byteLength / 4),
        );
      } else if (rawSamples instanceof ArrayBuffer) {
        pcm = new Float32Array(rawSamples);
      } else {
        pcm = new Float32Array(0);
      }

      const result = await mlService.transcribeAndClean(pcm, settings);
      isProcessing = false;
      hotkeyManager.forceIdle();

      if (result.empty || !result.finalText.trim()) {
        emitHudState({
          phase: 'empty',
          source: payload.source,
          message: 'No speech detected',
        });
        sendToMain('dictation:result', {
          finalText: '',
          rawWhisperText: result.rawWhisperText,
          stage1Text: result.stage1Text,
          usedLlm: false,
          durationMs: result.durationMs,
          pasted: false,
          pasteMethod: 'none',
          source: payload.source,
          emptyReason: 'No clear speech detected',
        } satisfies DictationCompletedEvent);
        scheduleHudHide(1500);
        return;
      }

      let pasteOutcome = { pasted: false, method: 'studio-scratchpad' };
      if (payload.source === 'hotkey') {
        pasteOutcome = await deliverText(
          result.finalText,
          settings,
          hotkeyManager.getUiohookAdapter(),
        );
      } else {
        await clipboard.writeText(result.finalText);
      }

      let savedEntry: HistoryEntry | undefined;
      if (settings.saveHistory) {
        const entry: HistoryEntry = {
          id: crypto.randomUUID(),
          createdAt: new Date().toISOString(),
          mode: settings.mode,
          spokenLanguage: settings.mode === 'tr-to-en' ? 'turkish' : settings.sameLanguageSource,
          rawWhisperText: result.rawWhisperText,
          stage1Text: result.stage1Text,
          finalText: result.finalText,
          usedLlm: result.usedLlm,
          whisperModel: settings.whisperModel,
          cleanupLlmModel: result.usedLlm ? settings.cleanupLlmModel : undefined,
          durationMs: result.durationMs,
          audioDurationMs: payload.audioDurationMs,
          pasted: pasteOutcome.pasted,
          pasteMethod: pasteOutcome.method,
          source: payload.source,
        };
        const updatedHistory = await store.addHistoryEntry(entry);
        savedEntry = entry;
        sendToMain('history:changed', updatedHistory);
      }

      const wordCount = result.finalText.split(/\s+/).filter(Boolean).length;
      const doneMessage =
        payload.source === 'studio-test'
          ? `Inserted · ${wordCount} words`
          : pasteOutcome.pasted
            ? `Pasted · ${wordCount} words`
            : `Copied · ${wordCount} words`;

      emitHudState({
        phase: 'done',
        source: payload.source,
        message: doneMessage,
        wordCount,
        usedLlm: result.usedLlm,
        durationMs: result.durationMs,
      });

      sendToMain('dictation:result', {
        entry: savedEntry,
        finalText: result.finalText,
        rawWhisperText: result.rawWhisperText,
        stage1Text: result.stage1Text,
        usedLlm: result.usedLlm,
        durationMs: result.durationMs,
        pasted: pasteOutcome.pasted,
        pasteMethod: pasteOutcome.method,
        source: payload.source,
      } satisfies DictationCompletedEvent);

      scheduleHudHide(1600);
    } catch (error) {
      isProcessing = false;
      hotkeyManager.forceIdle();
      const message = error instanceof Error ? error.message : String(error);
      emitHudState({
        phase: 'error',
        source: payload.source,
        message,
      });
      scheduleHudHide(3000);
    }
  });
}

function configureMediaPermissions(): void {
  session.defaultSession.setPermissionCheckHandler((_, permission) => {
    if (permission === 'media') {
      return true;
    }
    return false;
  });

  session.defaultSession.setPermissionRequestHandler((_, permission, callback) => {
    if (permission === 'media') {
      callback(true);
      return;
    }
    callback(false);
  });
}

async function runSmokeTest(): Promise<void> {
  const timeout = setTimeout(() => {
    console.error('FISILDA_SMOKE_TEST_TIMEOUT');
    app.exit(1);
  }, 20000);

  try {
    const loadMain = new Promise<void>((resolve) => {
      if (!mainWindow) return resolve();
      if (!mainWindow.webContents.isLoading()) return resolve();
      mainWindow.webContents.once('did-finish-load', () => resolve());
    });
    const loadHud = new Promise<void>((resolve) => {
      if (!hudWindow) return resolve();
      if (!hudWindow.webContents.isLoading()) return resolve();
      hudWindow.webContents.once('did-finish-load', () => resolve());
    });

    await Promise.all([loadMain, loadHud, mlService.ping()]);
    const models = await mlService.listModels(store.getSettings());
    const activeWhisper = models.find((m) => m.id === store.getSettings().whisperModel);
    if (activeWhisper?.downloaded && activeWhisper.bundled) {
      process.stdout.write('FISILDA_BUNDLED_MODEL_READY\n');
    }
    clearTimeout(timeout);
    process.stdout.write('FISILDA_SMOKE_TEST_OK\n');
    await mlService.terminate();
    app.exit(0);
  } catch (err) {
    clearTimeout(timeout);
    console.error('FISILDA_SMOKE_TEST_FAILED:', err);
    app.exit(1);
  }
}

async function bootstrap(): Promise<void> {
  if (!IS_SMOKE_TEST) {
    const gotLock = app.requestSingleInstanceLock();
    if (!gotLock) {
      app.quit();
      return;
    }

    app.on('second-instance', () => {
      showMainWindow();
    });
  }

  await app.whenReady();

  configureMediaPermissions();

  const userDataDir = app.getPath('userData');
  const modelsCacheDir = path.join(userDataDir, 'models');
  const bundledModelsDir = app.isPackaged
    ? path.join(process.resourcesPath, 'bundled-models')
    : path.resolve(__dirname, '../../bundled-models');

  store = new AppStore(userDataDir);
  await store.load();

  mlService = new MlService(modelsCacheDir, bundledModelsDir);
  mlService.on('download-progress', (event) => {
    sendToMain('models:progress', event);
  });

  const initialSettings = store.getSettings();
  hotkeyManager = new HotkeyManager(initialSettings);
  hotkeyManager.on('action', (action: HotkeyAction) => handleHotkeyAction(action));
  hotkeyManager.on('toggle-mode', () => {
    const current = store.getSettings().mode;
    void applyModeChange(current === 'tr-to-en' ? 'same-language' : 'tr-to-en');
  });

  appTray = new AppTray({
    onShowStudio: () => showMainWindow(),
    onToggleMode: (mode) => void applyModeChange(mode),
    onToggleDictation: () => {
      if (isRecording) {
        hotkeyManager.forceIdle();
        stopRecording();
      } else {
        startRecording('hotkey', true);
      }
    },
    onQuit: () => {
      isQuitting = true;
      app.quit();
    },
  });

  registerIpcHandlers();

  mainWindow = createMainWindow(createAppIconImage(false));
  wireMainWindowEvents(mainWindow);
  hudWindow = createHudWindow();

  if (!IS_SMOKE_TEST) {
    appTray.init(initialSettings);
    hotkeyManager.init(false);
  } else {
    hotkeyManager.init(true);
    await runSmokeTest();
  }
}

app.on('before-quit', () => {
  isQuitting = true;
  hotkeyManager?.dispose();
  appTray?.destroy();
  void mlService?.terminate();
});

app.on('window-all-closed', () => {
  if (IS_SMOKE_TEST) {
    app.quit();
  }
  // Keep running in tray on desktop platforms
});

app.on('activate', () => {
  if (!IS_SMOKE_TEST) {
    showMainWindow();
  }
});

void bootstrap();
