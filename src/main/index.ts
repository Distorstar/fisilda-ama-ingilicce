import { loginItem } from './startup';
import { foregroundApp } from './foreground';
import { effectiveSettings, selectProfile, writingPatch } from '../shared/profiles';
import { framePrompt } from '../shared/frame';
import { existsSync, mkdirSync } from 'node:fs';
import { textFor, modeLabel } from '../shared/text';
import { audioSamples, clearedByCommand, Dictation, LastDictation } from './dictation';
import { boundedText, check, checkPreview, knownModel } from './validation';
import { getModelSpec, isTranslator, needsTranslator } from '../shared/models';
import crypto from 'node:crypto';
import path from 'node:path';
import { app, BrowserWindow, clipboard, ipcMain, nativeTheme, screen, session } from 'electron';
import type { HotkeyAction } from '../shared/hotkeys';
import {
  DEFAULT_SETTINGS,
  MAX_SECONDS,
  QUICK_KEYS,
  type QuickKey,
  type AppSettings,
  type AppTabId,
  type AudioSubmitPayload,
  type DictationCompletedEvent,
  type DictationMode,
  type DictationSource,
  type HistoryEntry,
  type HudPayload,
  type ModelId,
  type SpokenLanguage,
} from '../shared/types';
import { HotkeyManager } from './hotkeyManager';
import { MlService } from './ml/mlService';
import { copySelection, deliverText, sendEnter } from './pasteInjector';
import { pressEnter } from './cleanup/formatting';
import { wordCount } from '../shared/stats';
import { detectDisplayServer, getSystemCapabilities, requestOsPermission } from './permissions';
import { AppStore } from './store';
import { runUiChecks } from './smokeUi';
import {
  AppTray,
  configureNativeApplicationMenu,
  createAppIconImage,
  type TrayCallbacks,
} from './tray';
import {
  createHudWindow,
  createMainWindow,
  dockHud,
  hideHud,
  positionAndShowHud,
  rendererUrl,
} from './windows';

// On a fresh Linux account Electron may initially return its shared Chromium
// fallback. Pick a private profile before Chromium opens the session.
app.setName('Sözyaz');
if (!app.commandLine.hasSwitch('user-data-dir')) {
  const root = path.dirname(app.getPath('userData'));
  const profile = path.join(root, app.isPackaged ? 'Sözyaz' : 'Sözyaz Dev');
  const legacy = path.join(root, 'Fisilda');
  const upgrade =
    app.isPackaged && existsSync(legacy) && !existsSync(path.join(profile, 'settings.json'));
  const userData = upgrade ? legacy : profile;
  mkdirSync(userData, { recursive: true, mode: 0o700 });
  app.setPath('userData', userData);
}

const IS_SMOKE_TEST = process.argv.includes('--smoke-test');
const OPEN_TIMEOUT_MS = IS_SMOKE_TEST ? 3000 : 10000;
const SUBMIT_TIMEOUT_MS = IS_SMOKE_TEST ? 4000 : 15000;

let mainWindow: BrowserWindow | null = null;
let hudWindow: BrowserWindow | null = null;
let isQuitting = false;

let store: AppStore;
let mlService: MlService;
let hotkeyManager: HotkeyManager;
let appTray: AppTray;
let menuCallbacks: TrayCallbacks;

let currentSource: DictationSource = 'hotkey';
let recording: Dictation | null = null;
let recordingStarted = 0;
let limitTimer: ReturnType<typeof setTimeout> | undefined;
let isRecording = false;
let isLocked = false;
let isProcessing = false;
const last = new LastDictation();
let recovering = false;
let hideHudTimer: ReturnType<typeof setTimeout> | null = null;
let modelTask: 'download' | 'delete' | null = null;
// Set only by the smoke lifecycle check: its takes use the default microphone
// without standby, and 'takes' also skips the model pre-flight.
let probe: 'model' | 'takes' | null = null;
const smokeLog: (
  | { kind: 'hud'; payload: HudPayload }
  | { kind: 'result'; payload: DictationCompletedEvent }
  | { kind: 'sync' }
)[] = [];

function t(tr: string, en: string) {
  return textFor(store.getSettings().uiLanguage)(tr, en);
}

function clearHudTimer(): void {
  if (hideHudTimer) {
    clearTimeout(hideHudTimer);
    hideHudTimer = null;
  }
}

function sendToMain(channel: string, data: unknown): void {
  if (IS_SMOKE_TEST && channel === 'dictation:result')
    smokeLog.push({ kind: 'result', payload: data as DictationCompletedEvent });
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, data);
  }
}

function sendToHud(channel: string, data?: unknown): void {
  if (hudWindow && !hudWindow.isDestroyed()) {
    hudWindow.webContents.send(channel, data);
  }
}

// The bar needs a window that can be placed, which Wayland does not allow.
function restHud(bar = store.getSettings().bar && !IS_SMOKE_TEST) {
  if (!hudWindow) return;
  if (bar && !(process.platform === 'linux' && detectDisplayServer() === 'wayland'))
    dockHud(hudWindow);
  else hideHud(hudWindow);
}

function updateMicrophone(settings = store.getSettings()) {
  sendToHud(
    'hud:microphone',
    settings.warmMicrophone && !probe ? settings.microphoneDeviceId : undefined,
  );
}

function refreshTray(settings = store.getSettings()): void {
  if (!appTray) return;
  const phase = isRecording ? 'listening' : isProcessing ? 'processing' : 'idle';
  appTray.refresh({
    settings: recording?.settings ?? effectiveSettings(settings),
    phase,
    lastDictationText: last.text,
  });
}

function emitHudState(patch: Partial<HudPayload> & Pick<HudPayload, 'phase'>): void {
  const settings = recording?.settings ?? store.getSettings();
  const payload: HudPayload = {
    uiLanguage: store.getSettings().uiLanguage,
    startedAt: recordingStarted,
    profileName: recording?.profileName,
    mode: settings.mode,
    sameLanguageSource: settings.sameLanguageSource,
    locked: isLocked,
    source: currentSource,
    ...patch,
  };
  if (IS_SMOKE_TEST) smokeLog.push({ kind: 'hud', payload });
  sendToHud('hud:state', payload);
  sendToMain('hud:state', payload);
}

function showMainWindow(tab?: AppTabId): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createMainWindow(createAppIconImage(false));
    wireMainWindowEvents(mainWindow);
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
  if (tab) {
    if (mainWindow.webContents.isLoading()) {
      mainWindow.webContents.once('did-finish-load', () => {
        sendToMain('app:navigate-tab', tab);
      });
    } else {
      sendToMain('app:navigate-tab', tab);
    }
  }
}

function wireMainWindowEvents(win: BrowserWindow): void {
  win.on('ready-to-show', () => {
    if (!IS_SMOKE_TEST && !(store.getSettings().startHidden && appTray.available)) {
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

function startRecording(
  source: DictationSource,
  locked: boolean,
  syncExternalHotkeyState = false,
  quick?: QuickKey,
): void {
  if (isRecording || isProcessing || recovering) return;
  if (
    modelTask === 'delete' ||
    !hudWindow ||
    hudWindow.isDestroyed() ||
    hudWindow.webContents.isLoading()
  ) {
    refuseStart(t('Hazırlanıyor, tekrar deneyin.', 'Getting ready. Please try again.'));
    return;
  }
  clearHudTimer();

  const settings = store.getSettings();
  currentSource = source;
  recordingStarted = 0;
  recording = new Dictation(
    crypto.randomUUID(),
    source,
    settings,
    source === 'studio-test' || Boolean(mainWindow?.isFocused()),
    foregroundApp,
    quick,
  );
  const job = recording;
  // Do not delay microphone capture or miss key-up while identifying the active program.
  void job.ready.then(() => {
    if (recording === job && isRecording) {
      emitHudState({ phase: 'listening' });
      refreshTray();
    }
  });
  if (quick === 'commandHotkey')
    void mlService.editorReady(settings).then((ready) => {
      if (!ready)
        abortTake(
          job,
          t(
            'Komut modu için bir yapay zekâ düzenleyicisi gerekir. Modeller sekmesinden indirin.',
            'Command mode needs an AI editor. Download one in Models.',
          ),
        );
    });
  mlService.engine.setRecording(true);
  void mlService.prepareWhisper(settings.whisperModel).then(
    async (present) => {
      if (!present && probe !== 'takes')
        return abortTake(
          job,
          modelTask === 'download'
            ? t(
                'Model indiriliyor. Bitince dikte edebilirsiniz.',
                'A model is downloading. You can dictate when it finishes.',
              )
            : t(
                'Konuşma modeli yüklü değil. Modeller sekmesinden indirin.',
                'No speech model is installed. Download one in Models.',
              ),
        );
      await job.ready;
      if (recording !== job || probe) return;
      await mlService.translateAhead(job.settings);
    },
    () => {
      // A normal transcription will retry and report any persistent load error.
    },
  );
  job.expect(OPEN_TIMEOUT_MS, () => failRecording(job, 'mic'));
  limitTimer = setTimeout(() => stopRecording(), MAX_SECONDS * 1000);
  isRecording = true;
  isLocked = locked;

  if (syncExternalHotkeyState && locked) {
    hotkeyManager.setExternalLocked(true);
  }

  if (hudWindow && !hudWindow.isDestroyed()) {
    positionAndShowHud(hudWindow);
  }

  emitHudState({ phase: 'listening', locked, source });
  sendToHud('hud:start-recording', {
    id: recording.id,
    source,
    deviceId: probe ? 'default' : settings.microphoneDeviceId,
    incremental: settings.incremental,
    sounds: settings.sounds,
  });
  refreshTray(settings);
}

function stopRecording(source?: DictationSource): void {
  if (!isRecording || !recording || (source && source !== recording.source)) return;
  clearTimeout(limitTimer);
  const activeSource = recording.source;
  isRecording = false;
  isLocked = false;
  isProcessing = true;
  hotkeyManager.setBusy(true);

  emitHudState({
    phase: 'processing',
    source: activeSource,
    message: t('Yazıya çevriliyor…', 'Transcribing…'),
  });
  sendToHud('hud:stop-recording', { source: activeSource, id: recording.id });
  const job = recording;
  job.expect(SUBMIT_TIMEOUT_MS, () => failRecording(job, recordingStarted ? 'audio' : 'mic'));
  refreshTray();
}

function refuseStart(message: string): void {
  hotkeyManager.forceIdle();
  clearHudTimer();
  if (hudWindow && !hudWindow.isDestroyed() && !hudWindow.webContents.isLoading())
    positionAndShowHud(hudWindow);
  emitHudState({ phase: 'error', message });
  scheduleHudHide(2400);
}

function emptyResult(source: DictationSource, emptyReason: string): DictationCompletedEvent {
  return {
    finalText: '',
    rawWhisperText: '',
    stage1Text: '',
    usedLlm: false,
    durationMs: 0,
    pasted: false,
    pasteMethod: 'none',
    source,
    emptyReason,
  };
}

function abortTake(job: Dictation, message: string, hideMs = 3500): void {
  if (recording !== job) return;
  sendToHud('hud:cancel-recording');
  releaseRecording();
  refreshTray();
  emitHudState({ phase: 'error', source: job.source, message });
  sendToMain('dictation:result', emptyResult(job.source, message));
  scheduleHudHide(hideMs);
}

function failRecording(job: Dictation, kind: 'mic' | 'audio'): void {
  abortTake(
    job,
    kind === 'mic'
      ? t('Mikrofonu ve izinleri kontrol edin.', 'Check microphone and permissions.')
      : t('Ses kaydı işlenemedi.', 'Recording failed.'),
    2800,
  );
}

function releaseRecording(): void {
  clearTimeout(limitTimer);
  recording?.settle();
  recording?.stream.cancel();
  mlService.engine.setRecording(false);
  recording = null;
  isRecording = false;
  isLocked = false;
  isProcessing = false;
  hotkeyManager.setBusy(false);
  hotkeyManager.forceIdle();
}

function cancelRecording(): void {
  if (recording && (isProcessing || recording.stream.length >= 96000)) mlService.engine.cancel();
  clearHudTimer();
  releaseRecording();
  sendToHud('hud:cancel-recording');
  emitHudState({ phase: 'idle' });
  restHud();
  refreshTray();
}

function scheduleHudHide(delayMs: number): void {
  clearHudTimer();
  hideHudTimer = setTimeout(() => {
    emitHudState({ phase: 'idle' });
    restHud();
  }, delayMs);
}

function handleHotkeyAction(action: HotkeyAction): void {
  if (action.type === 'start') {
    startRecording('hotkey', action.locked, false);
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

/**
 * The first run on a graphics card compiles its programs, which can take longer than a whole
 * dictation. Get that over with before anyone is waiting.
 */
function warmGraphics(): void {
  const settings = effectiveSettings(store.getSettings());
  if (IS_SMOKE_TEST || !mlService.graphics || !getModelSpec(settings.whisperModel).gpu) return;
  if (isRecording || isProcessing) return;
  void mlService
    .prepareWhisper(settings.whisperModel)
    .then((ready) => (ready ? mlService.translateAhead(settings) : undefined))
    .catch(() => undefined);
}

function detectGraphics(): void {
  void mlService
    .findGraphics()
    .then(() => {
      sendToMain('system:changed', undefined);
      warmGraphics();
    })
    .catch(() => undefined);
}

async function applySettingsPatch(
  patch: Partial<AppSettings>,
  options: { showModeHudToast?: boolean; program?: string } = {},
): Promise<AppSettings> {
  const changingShortcut = Boolean(
    patch.hotkey ||
    patch.modeSwitchHotkey ||
    patch.triggerMode ||
    QUICK_KEYS.some((k) => Object.hasOwn(patch, k)),
  );
  if (isRecording || isProcessing) {
    if (options.showModeHudToast) return store.getSettings();
    check(!changingShortcut);
  }
  if (patch.acceleration !== undefined) check(modelTask === null && !isRecording && !isProcessing);
  const wasEnabled = store.getSettings().launchAtLogin;
  const updated = await store.updateSettings(patch);
  if (
    patch.launchAtLogin !== undefined &&
    wasEnabled !== updated.launchAtLogin &&
    store.issue !== 'unreadable'
  ) {
    try {
      await loginItem(updated.launchAtLogin);
    } catch (err) {
      await store.updateSettings({ launchAtLogin: wasEnabled });
      throw err;
    }
  }
  mlService.engine.configure(updated);
  if (patch.acceleration) detectGraphics();
  else if (patch.whisperModel || patch.translation) warmGraphics();
  if (patch.theme) nativeTheme.themeSource = updated.theme;
  if (patch.bar !== undefined && !isRecording && !isProcessing && !hideHudTimer) restHud();
  if (patch.warmMicrophone !== undefined || patch.microphoneDeviceId !== undefined)
    updateMicrophone(updated);
  if (patch.uiLanguage) configureNativeApplicationMenu(menuCallbacks, updated.uiLanguage);
  if (changingShortcut) hotkeyManager.applySettings(updated);
  refreshTray(updated);
  sendToMain('settings:changed', updated);

  if (isRecording) {
    emitHudState({ phase: 'listening' });
  } else if (options.showModeHudToast && !isProcessing && hudWindow && !hudWindow.isDestroyed()) {
    const active = effectiveSettings(updated, selectProfile(updated, options.program));
    const modeToast = modeLabel(active);
    positionAndShowHud(hudWindow);
    emitHudState({
      phase: 'done',
      mode: active.mode,
      sameLanguageSource: active.sameLanguageSource,
      message: modeToast,
    });
    scheduleHudHide(1250);
  }

  return updated;
}

async function buildCapabilitiesPayload() {
  const diag = hotkeyManager.getDiagnostics();
  return {
    speechBackend: mlService.engine.backend,
    graphics: mlService.graphics,
    packaged: app.isPackaged,
    unavailableShortcuts: hotkeyManager.unavailableShortcuts,
    settingsIssue: store.issue,
    ...(await getSystemCapabilities({
      ...diag,
      modelsCacheDir: mlService.getCacheDir(),
      bundledModelsDir: mlService.getBundledModelsDir(),
    })),
  };
}

function trustedPage(
  sender: Electron.WebContents | null,
  url: string | undefined,
  hud: boolean,
): boolean {
  const win = hud ? hudWindow : mainWindow;
  return (
    !!win &&
    !win.isDestroyed() &&
    !!sender &&
    !sender.isDestroyed() &&
    sender === win.webContents &&
    url === rendererUrl(hud) &&
    sender.getURL() === url
  );
}

function handle(channel: string, callback: Parameters<typeof ipcMain.handle>[1]) {
  ipcMain.handle(channel, (event, ...args) => {
    const hudOnly =
      channel === 'dictation:submit-audio' ||
      channel === 'hud:report-error' ||
      channel === 'hud:sync' ||
      channel === 'hud:ready' ||
      channel === 'dictation:start-bar' ||
      channel === 'hud:chunk' ||
      channel === 'hud:levels';
    const both = channel === 'dictation:stop' || channel === 'dictation:cancel';
    const frame = event.senderFrame;
    check(
      frame &&
        frame === event.sender.mainFrame &&
        (trustedPage(event.sender, frame.url, hudOnly) ||
          (both && trustedPage(event.sender, frame.url, true))),
    );
    return callback(event, ...args);
  });
}

async function changeModel<T>(
  id: ModelId,
  kind: 'download' | 'delete',
  task: () => Promise<T>,
): Promise<T> {
  check(knownModel(id) && modelTask === null && !isRecording && !isProcessing);
  modelTask = kind;
  try {
    return await task();
  } finally {
    modelTask = null;
  }
}

function registerIpcHandlers(): void {
  let detecting = false;
  handle('profiles:detect', async () => {
    check(!detecting);
    if (mainWindow?.isFocused()) return null;
    detecting = true;
    try {
      return (await foregroundApp())?.program ?? null;
    } finally {
      detecting = false;
    }
  });
  handle('settings:get', () => store.getSettings());

  handle('settings:update', async (_, patch: Partial<AppSettings>) => applySettingsPatch(patch));

  handle('settings:reset', async () => {
    check(modelTask === null && !isRecording && !isProcessing);
    if (store.getSettings().launchAtLogin || store.issue === 'unreadable') await loginItem(false);
    const updated = await store.resetSettings();
    mlService.engine.configure(updated);
    nativeTheme.themeSource = updated.theme;
    restHud();
    updateMicrophone(updated);
    configureNativeApplicationMenu(menuCallbacks, updated.uiLanguage);
    hotkeyManager.applySettings(updated);
    refreshTray(updated);
    sendToMain('settings:changed', updated);
    return updated;
  });

  handle('models:list', () => mlService.listModels(store.getSettings()));

  handle('models:download', (_, modelId: ModelId) =>
    changeModel(modelId, 'download', async () => {
      await mlService.downloadModel(modelId);
      return mlService.listModels(store.getSettings());
    }),
  );

  handle('models:delete', (_, modelId: ModelId) =>
    changeModel(modelId, 'delete', async () => {
      await mlService.deleteModel(modelId);
      const currentSettings = store.getSettings();
      const translatorLeft = (await mlService.listModels(currentSettings)).some(
        (m) => m.kind === 'translation' && m.downloaded,
      );
      const noTranslator = isTranslator(modelId) && !translatorLeft;
      if (noTranslator || modelId === currentSettings.cleanupLlmModel) {
        const fallback = (s: Pick<AppSettings, 'translation' | 'cleanupTier'>) =>
          noTranslator
            ? { translation: 'direct' as const }
            : currentSettings.editor === 'qwen' && s.cleanupTier === 'rules-and-llm'
              ? { cleanupTier: 'rules-only' as const }
              : {};
        // A speech model that only writes Turkish is of no use for English without a translator.
        const speech =
          noTranslator && needsTranslator(currentSettings.whisperModel)
            ? { whisperModel: DEFAULT_SETTINGS.whisperModel }
            : {};
        return mlService.listModels(
          await applySettingsPatch({
            ...speech,
            ...fallback(currentSettings),
            profiles: currentSettings.profiles.map((p) => ({ ...p, ...fallback(p) })),
          }),
        );
      }
      const modelsAfter = await mlService.listModels(currentSettings);
      // If the deleted model was the active Whisper model, automatically fall back to a downloaded Whisper model
      if (currentSettings.whisperModel === modelId) {
        const fallbackWhisper =
          modelsAfter.find((m) => m.kind === 'whisper' && m.downloaded) ??
          modelsAfter.find((m) => m.id === DEFAULT_SETTINGS.whisperModel);
        if (fallbackWhisper && fallbackWhisper.id !== currentSettings.whisperModel) {
          const nextSettings = await applySettingsPatch({
            whisperModel: fallbackWhisper.id as AppSettings['whisperModel'],
          });
          return mlService.listModels(nextSettings);
        }
      }

      return modelsAfter;
    }),
  );

  handle('history:get', () => store.getHistory());

  handle('history:delete', async (_, id: string) => {
    check(boundedText(id, 128));
    const entries = await store.deleteHistoryItem(id);
    last.deleted(id, entries);
    refreshTray();
    sendToMain('history:changed', entries);
    return entries;
  });

  handle('history:clear', async () => {
    const entries = await store.clearHistory();
    last.restore(entries);
    refreshTray();
    sendToMain('history:changed', entries);
    return entries;
  });

  handle('stats:get', () => store.getStats());

  handle('system:capabilities', () => buildCapabilitiesPayload());

  handle('system:request-permission', async (_, kind: 'microphone' | 'accessibility') => {
    check(kind === 'microphone' || kind === 'accessibility');
    await requestOsPermission(kind);
    return buildCapabilitiesPayload();
  });

  handle('hotkeys:capture-mode', (_, capturing: boolean) => {
    check(typeof capturing === 'boolean' && (!capturing || !isRecording));
    hotkeyManager.setCaptureMode(capturing);
  });

  handle('clipboard:write', async (_, text: string) => {
    check(boundedText(text, 1000000));
    await clipboard.writeText(text);
  });

  handle('dictation:start-bar', () => {
    startRecording('hotkey', true, true);
  });

  handle('dictation:start-studio', () => {
    startRecording('studio-test', true, true);
  });

  handle('dictation:stop-studio', () => {
    stopRecording('studio-test');
  });

  handle('dictation:stop', () => {
    hotkeyManager.forceIdle();
    stopRecording();
  });

  handle('dictation:cancel', () => {
    cancelRecording();
  });

  handle(
    'cleanup:test',
    async (
      _,
      payload: {
        text: string;
        mode: DictationMode;
        useLlm: boolean;
        spokenLanguage?: SpokenLanguage;
        translateSource?: boolean;
      },
    ) => {
      checkPreview(payload);
      const current = effectiveSettings(store.getSettings());
      const settings = payload.translateSource
        ? { ...current, translation: 'source' as const }
        : current;
      const preview = await mlService.testSmartCleanup(
        payload.text,
        payload.mode,
        payload.useLlm,
        settings.cleanupLlmModel,
        settings,
        payload.spokenLanguage ?? settings.sameLanguageSource,
      );
      check(!payload.translateSource || !preview.directFallback);
      return preview;
    },
  );

  handle('hud:levels', (_, payload: { id: string; levels: number[] }) => {
    if (!isRecording || !recording || payload?.id !== recording.id || !mainWindow?.isVisible())
      return;
    const levels = payload.levels;
    check(
      Array.isArray(levels) &&
        levels.length === 24 &&
        levels.every((n) => typeof n === 'number' && n >= 0 && n <= 1),
    );
    sendToMain('dictation:levels', levels);
  });

  handle(
    'hud:report-error',
    (_, payload: { message: string; source: DictationSource; id: string }) => {
      if (!recording?.matches(payload)) return;
      check(boundedText(payload.message, 512));
      failRecording(recording, payload.message === 'mic' ? 'mic' : 'audio');
    },
  );

  handle('hud:sync', () => {
    if (IS_SMOKE_TEST) smokeLog.push({ kind: 'sync' });
    updateMicrophone();
  });
  handle('hud:ready', (_, id: string) => {
    if (!isRecording || recording?.id !== id || recordingStarted) return;
    recording.settle();
    recordingStarted = Date.now();
    emitHudState({ phase: 'listening' });
  });

  handle('hud:chunk', async (_, id: string, block: Float32Array) => {
    const job = recording;
    if (!job || job.id !== id || !isRecording || !job.settings.incremental) return;
    check(block?.length === 16000);
    audioSamples(block);
    await job.ready;
    if (recording !== job || !isRecording) return;
    check(job.stream.length + block.length <= MAX_SECONDS * 16000);
    const s = job.settings;
    const source = mlService.writesTurkishFirst(s);
    job.stream.push(
      block,
      async (samples) => {
        const segment = await mlService.transcribeAndClean(samples, {
          ...s,
          mode: source ? 'same-language' : s.mode,
          sameLanguageSource: source ? 'turkish' : s.sameLanguageSource,
          cleanupTier: 'off',
          translation: 'direct',
        });
        return segment.rawWhisperText;
      },
      (text) => {
        if (source && isRecording && recording === job)
          void mlService.translateAhead(s, text).catch(() => undefined);
        if (isRecording && recording === job)
          sendToMain('hud:state', {
            phase: 'listening',
            startedAt: recordingStarted,
            partial: text.slice(-150),
            mode: s.mode,
            uiLanguage: s.uiLanguage,
            sameLanguageSource: s.sameLanguageSource,
            locked: isLocked,
            source: job.source,
          } satisfies HudPayload);
      },
    );
  });

  handle('dictation:submit-audio', async (_, payload: AudioSubmitPayload) => {
    const job = recording;
    if (!isProcessing || !job?.accept(payload)) return;
    try {
      const pcm = audioSamples(payload.samples);
      await job.ready;
      if (recording !== job) return;
      if (job.quick === 'commandHotkey') return await finishCommand(job, pcm);
      const settings = job.settings;
      const prefix = await job.stream.finish(pcm);
      if (recording !== job) return;
      const result = await mlService.transcribeAndClean(pcm, settings, prefix);
      if (recording !== job) return;
      const send =
        settings.pressEnter && !job.studio
          ? pressEnter(result.finalText)
          : { text: result.finalText, enter: false };
      if (send.text.trim()) result.finalText = send.text;

      if (result.empty || !result.finalText.trim()) {
        refreshTray();
        const silentMic = !recordingStarted && Date.now() - job.createdAt >= 1500;
        const cleared = !silentMic && clearedByCommand(result.rawWhisperText, settings);
        const micText = t(
          'Mikrofonu ve izinleri kontrol edin.',
          'Check microphone and permissions.',
        );
        emitHudState({
          phase: silentMic ? 'error' : 'empty',
          source: payload.source,
          message: silentMic
            ? micText
            : cleared
              ? t('Komut metni sildi', 'Cleared by voice command')
              : t('Konuşma algılanmadı', 'No speech detected'),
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
          emptyReason: silentMic
            ? micText
            : cleared
              ? t(
                  '“Baştan başla” veya “Son cümleyi sil” komutu bu kayıttaki metnin tamamını sildi. Bu sözleri metin olarak yazdırmak için “Son söylediğimi kullan” seçeneğini kapatın.',
                  'A “Start over” or “Delete the last sentence” command removed everything in this take. Turn off “Resolve spoken corrections” to dictate those words as text.',
                )
              : t(
                  'Ses algılanmadı. Mikrofonu kontrol edip tekrar deneyin.',
                  'No speech detected. Check your microphone and try again.',
                ),
        } satisfies DictationCompletedEvent);
        scheduleHudHide(silentMic || cleared ? 2800 : 1600);
        return;
      }

      // Studio recordings stay in the editor, even when the user changes focus.
      let pasteOutcome = { pasted: false, method: 'studio-scratchpad' };
      let focusLost = job.unidentified || (!job.studio && Boolean(mainWindow?.isFocused()));
      const outgoing = framePrompt(result.finalText, settings);
      if (!result.needsReview && !job.studio && !focusLost) {
        try {
          pasteOutcome = await deliverText(
            outgoing,
            settings,
            hotkeyManager.getUiohookAdapter(),
            () => recording === job && !mainWindow?.isFocused(),
            async () => {
              focusLost = !(await job.stillFocused(foregroundApp));
              return !focusLost;
            },
          );
        } catch {
          // Preserve the text in the studio if the OS clipboard is unavailable.
          pasteOutcome = { pasted: false, method: 'studio-scratchpad' };
        }
      }
      if (recording !== job) return;
      if (send.enter && pasteOutcome.pasted && !focusLost)
        await sendEnter(hotkeyManager.getUiohookAdapter()).catch(() => undefined);
      if (recording !== job) return;
      const sent = pasteOutcome.method === 'studio-scratchpad' ? result.finalText : outgoing;
      last.sent(sent, !!result.needsReview);
      recordUsage(result.finalText, pcm);
      let savedEntry: HistoryEntry | undefined;
      let historySaved = true;
      if (settings.saveHistory && store.getSettings().saveHistory) {
        const entry: HistoryEntry = {
          id: crypto.randomUUID(),
          createdAt: new Date().toISOString(),
          mode: settings.mode,
          spokenLanguage: settings.mode === 'tr-to-en' ? 'turkish' : settings.sameLanguageSource,
          rawWhisperText: result.rawWhisperText,
          needsReview: result.needsReview,
          stage1Text: result.stage1Text,
          finalText: result.finalText,
          sentText: sent !== result.finalText ? sent : undefined,
          usedLlm: result.usedLlm,
          whisperModel: settings.whisperModel,
          cleanupLlmModel:
            result.usedLlm && settings.editor === 'qwen' ? settings.cleanupLlmModel : undefined,
          durationMs: result.durationMs,
          audioDurationMs: Math.round(pcm.length / 16),
          pasted: pasteOutcome.pasted,
          pasteMethod: pasteOutcome.method,
          source: payload.source,
        };
        try {
          const updatedHistory = await store.addHistoryEntry(entry);
          savedEntry = entry;
          if (last.text === sent) last.saved(entry.id);
          sendToMain('history:changed', updatedHistory);
        } catch {
          historySaved = false;
        }
        if (recording !== job) return;
      }

      refreshTray();

      const wordCount = result.finalText.split(/\s+/).filter(Boolean).length;
      const action =
        pasteOutcome.method === 'studio-scratchpad'
          ? t('Karalamaya eklendi', 'Added to Scratchpad')
          : pasteOutcome.pasted
            ? t('Yapıştırıldı', 'Pasted')
            : t('Kopyalandı', 'Copied');
      const doneMessage =
        action + ' · ' + wordCount + t(' kelime', wordCount === 1 ? ' word' : ' words');

      emitHudState({
        phase: 'done',
        source: payload.source,
        message: focusLost
          ? t('Hedef değişti · Karalamada', 'Target changed · In Scratchpad')
          : result.needsReview
            ? t('Karalamada kontrol edin', 'Review in Scratchpad')
            : doneMessage,
        wordCount,
        usedLlm: result.usedLlm,
        durationMs: result.durationMs,
      });

      sendToMain('dictation:result', {
        entry: savedEntry,
        profileName: job.profileName,
        focusLost,
        correctedSource: result.correctedSource,
        needsReview: result.needsReview,
        review: result.review,
        timing: result.timing,
        directFallback: result.directFallback,
        editorFallback: result.editorFallback,
        finalText: result.finalText,
        rawWhisperText: result.rawWhisperText,
        stage1Text: result.stage1Text,
        usedLlm: result.usedLlm,
        durationMs: result.durationMs,
        pasted: pasteOutcome.pasted,
        pasteMethod: pasteOutcome.method,
        source: payload.source,
      } satisfies DictationCompletedEvent);

      if (!historySaved) {
        emitHudState({
          phase: 'error',
          message: t('Metin geçmişe kaydedilemedi.', 'Unable to save history.'),
        });
      }
      scheduleHudHide(result.needsReview || focusLost ? 4000 : 1600);
    } catch {
      if (recording !== job) return;
      const message = t(
        'Ses işlenemedi. Seçili modeli kontrol edin.',
        'Could not process audio. Check the selected model.',
      );
      emitHudState({
        phase: 'error',
        source: payload.source,
        message,
      });
      sendToMain('dictation:result', emptyResult(payload.source, message));
      scheduleHudHide(3000);
    } finally {
      if (recording === job) {
        releaseRecording();
        refreshTray();
      }
    }
  });
}

function recordUsage(text: string, pcm: Float32Array): void {
  void store
    .addUsage(wordCount(text), Math.round(pcm.length / 16))
    .then((stats) => sendToMain('stats:changed', stats))
    .catch(() => undefined);
}

// "Make this shorter": the take is an instruction, the text is whatever is selected.
async function finishCommand(job: Dictation, pcm: Float32Array): Promise<void> {
  const say = (phase: 'done' | 'empty' | 'error', message: string) => {
    refreshTray();
    emitHudState({ phase, source: job.source, message });
    scheduleHudHide(phase === 'done' ? 1600 : 3000);
  };
  const heard = await mlService.transcribeAndClean(pcm, job.settings);
  if (recording !== job) return;
  const instruction = heard.finalText.trim();
  if (!instruction) return say('empty', t('Konuşma algılanmadı', 'No speech detected'));
  const adapter = hotkeyManager.getUiohookAdapter();
  const active = () => recording === job && !mainWindow?.isFocused();
  if (job.studio || !(await job.stillFocused(foregroundApp)) || !active())
    return say(
      'error',
      t(
        'Düzenlenecek metni başka bir uygulamada seçin.',
        'Select the text to edit in another app.',
      ),
    );
  const selection = await copySelection(adapter, job.settings.pasteMethod);
  if (recording !== job) return;
  let text = '';
  try {
    text = await mlService.runCommand(instruction, selection.slice(0, 8000), job.settings);
  } catch {
    // Reported below.
  }
  if (recording !== job) return;
  if (!text)
    return say(
      'error',
      t('Yapay zekâ düzenleyicisi yanıt vermedi.', 'The AI editor did not answer.'),
    );
  const outcome = await deliverText(
    text,
    { ...job.settings, autoPaste: true },
    adapter,
    active,
    () => job.stillFocused(foregroundApp),
  );
  if (recording !== job) return;
  last.sent(text, false);
  say('done', outcome.pasted ? t('Uygulandı', 'Applied') : t('Kopyalandı', 'Copied'));
}

function configureMediaPermissions(): void {
  // The studio tests the microphone. Only the HUD records dictations.
  const trusted = (sender: Electron.WebContents | null, url?: string) =>
    trustedPage(sender, url, false) || trustedPage(sender, url, true);
  session.defaultSession.setPermissionCheckHandler(
    (sender, permission, _origin, details) =>
      permission === 'media' &&
      details.isMainFrame &&
      details.mediaType === 'audio' &&
      trusted(sender, details.requestingUrl),
  );
  session.defaultSession.setPermissionRequestHandler((sender, permission, callback, details) => {
    callback(
      permission === 'media' &&
        details.isMainFrame &&
        trusted(sender, details.requestingUrl) &&
        'mediaTypes' in details &&
        details.mediaTypes?.length === 1 &&
        details.mediaTypes[0] === 'audio',
    );
  });
}

async function lifecycleCheck(modelReady: boolean): Promise<void> {
  const hud = hudWindow!;
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const until = async (cond: () => boolean, ms: number) => {
    const end = Date.now() + ms;
    while (!cond()) {
      if (Date.now() > end) return false;
      await sleep(25);
    }
    return true;
  };
  const last = () => smokeLog.flatMap((e) => (e.kind === 'hud' ? [e.payload] : [])).at(-1);
  const fail = (label: string): never => {
    throw new Error(`${label} (HUD: ${last()?.phase} ${last()?.message ?? ''})`);
  };
  const results = () => smokeLog.flatMap((e) => (e.kind === 'result' ? [e.payload] : []));
  const syncs = () => smokeLog.filter((e) => e.kind === 'sync').length;
  const idle = () => !isRecording && !isProcessing && recording === null;
  const micText = t('Mikrofonu ve izinleri kontrol edin.', 'Check microphone and permissions.');
  const failedWith = (message: string) => () =>
    idle() && last()?.phase === 'error' && last()?.message === message;
  const stubMicrophone = (stub: string) =>
    hud.webContents.executeJavaScript(
      `(() => { const media = navigator.mediaDevices; window.__sozyazOpen ??= media.getUserMedia; media.getUserMedia = ${stub}; return true; })()`,
    );
  const restoreMicrophone = () =>
    hud.webContents.executeJavaScript(
      '(() => { navigator.mediaDevices.getUserMedia = window.__sozyazOpen; return true; })()',
    );
  const takeReady = async (label: string) => {
    startRecording('hotkey', true, true);
    if (!(await until(() => recordingStarted > 0, OPEN_TIMEOUT_MS + 2000)))
      fail(label + ': microphone not ready');
  };
  if (!(await until(() => syncs() > 0, 5000))) fail('HUD did not subscribe');
  probe = 'model';
  updateMicrophone();

  modelTask = 'delete';
  startRecording('hotkey', false);
  if (!hud.isVisible()) fail('refused start: HUD hidden');
  if (
    last()?.phase !== 'error' ||
    last()?.message !== t('Hazırlanıyor, tekrar deneyin.', 'Getting ready. Please try again.')
  )
    fail('refused start: no message');
  if (isRecording) fail('refused start: recording');
  modelTask = null;
  if (!(await until(() => last()?.phase === 'idle' && !hud.isVisible(), 3000)))
    fail('refused start: HUD stayed open');

  if (!modelReady) {
    const before = results().length;
    const modelText = t(
      'Konuşma modeli yüklü değil. Modeller sekmesinden indirin.',
      'No speech model is installed. Download one in Models.',
    );
    startRecording('hotkey', true, true);
    if (!(await until(() => !isRecording && results().length > before, 2000)))
      fail('preflight: take not aborted');
    await sleep(100);
    if (results().length !== before + 1 || results().at(-1)?.emptyReason !== modelText)
      fail('preflight: wrong result');
    if (last()?.phase !== 'error') fail('preflight: no error');
  }
  probe = 'takes';

  let before = results().length;
  await takeReady('take');
  if (!hud.isVisible() || last()?.phase !== 'listening') fail('take: HUD not listening');
  await sleep(700);
  stopRecording();
  if (!(await until(() => !isProcessing, modelReady ? 120000 : 15000)))
    fail('take: still processing');
  if (results().length !== before + 1) fail('take: expected one result');
  if (!['done', 'empty', 'error'].includes(last()?.phase ?? '')) fail('take: not finished');
  if (recording !== null) fail('take: not released');

  before = results().length;
  await takeReady('cancel');
  cancelRecording();
  if (!idle() || hud.isVisible() || last()?.phase !== 'idle') fail('cancel: not idle');
  await sleep(300);
  if (results().length !== before) fail('cancel: produced a result');

  before = results().length;
  startRecording('hotkey', false);
  stopRecording();
  if (!(await until(idle, modelReady ? 120000 : 15000))) fail('quick release: not settled');
  await sleep(100);
  if (results().length !== before + 1) fail('quick release: expected one result');

  await stubMicrophone("() => Promise.reject(new DOMException('Denied', 'NotAllowedError'))");
  startRecording('hotkey', true, true);
  if (!(await until(failedWith(micText), 3000))) fail('microphone failure: not reported');
  await restoreMicrophone();

  await stubMicrophone('() => new Promise(() => {})');
  startRecording('hotkey', true, true);
  if (!(await until(failedWith(micText), OPEN_TIMEOUT_MS + 2000)))
    fail('hung microphone: not reported');
  await restoreMicrophone();

  await takeReady('reload');
  const subscribed = syncs();
  hud.webContents.reload();
  stopRecording();
  const ended = () =>
    idle() && (modelReady ? ['done', 'empty', 'error'] : ['error']).includes(last()?.phase ?? '');
  if (!(await until(ended, SUBMIT_TIMEOUT_MS + 3000))) fail('reload: take not settled');
  if (!(await until(() => syncs() > subscribed && !hud.webContents.isLoading(), 10000)))
    fail('reload: HUD did not load');
  await takeReady('after reload');
  cancelRecording();
  if (!idle()) fail('after reload: not idle');
  probe = null;
  updateMicrophone();
  process.stdout.write('SOZYAZ_LIFECYCLE_OK\n');
}

async function runSmokeTest(): Promise<void> {
  const expire = () => {
    console.error('SOZYAZ_SMOKE_TEST_TIMEOUT');
    app.exit(1);
  };
  let timeout = setTimeout(expire, 90000);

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
    await mlService.engine.call({ type: 'check-detector' });
    // Exercise the sandboxed preload and real IPC, including role separation.
    if (!mainWindow || !hudWindow) throw new Error('Missing window');
    const [studioReady, hudReady] = await Promise.all([
      mainWindow.webContents.executeJavaScript(
        '(async () => { const api = window.sozyaz; return !api.submitAudio && !api.reportReady && !api.reportChunk && !api.onMicrophone && !!(await api.getSettings()).uiLanguage })()',
      ),
      hudWindow.webContents.executeJavaScript(
        "typeof window.sozyaz?.submitAudio === 'function' && typeof window.sozyaz.reportReady === 'function' && typeof window.sozyaz.reportChunk === 'function' && !window.sozyaz.getHistory && !window.sozyaz.updateSettings && !window.sozyaz.detectProgram",
      ),
    ]);
    if (!studioReady || !hudReady) throw new Error('Invalid preload surface');
    if (process.platform !== 'darwin' && session.defaultSession.getSpellCheckerLanguages().length)
      throw new Error('Spellcheck languages configured');
    const models = await mlService.listModels(store.getSettings());
    const activeWhisper = models.find((m) => m.id === store.getSettings().whisperModel);
    if (activeWhisper?.downloaded && activeWhisper.bundled) {
      process.stdout.write('SOZYAZ_BUNDLED_MODEL_READY\n');
    }
    if (activeWhisper?.downloaded) {
      clearTimeout(timeout);
      timeout = setTimeout(expire, 180000);
    }
    await lifecycleCheck(!!activeWhisper?.downloaded);
    restHud(true);
    const [barWidth, barHeight] = hudWindow.getSize();
    if (!hudWindow.isVisible() || barWidth > 120 || barHeight > 60)
      throw new Error(`Idle bar covers the screen: ${barWidth}x${barHeight}`);
    restHud(false);
    await runUiChecks(mainWindow);
    clearTimeout(timeout);
    process.stdout.write('SOZYAZ_SMOKE_TEST_OK\n');
    await mlService.terminate();
    app.exit(0);
  } catch (err) {
    clearTimeout(timeout);
    console.error('SOZYAZ_SMOKE_TEST_FAILED:', err);
    app.exit(1);
  }
}

async function quickAction(action: QuickKey) {
  if (isProcessing || recovering) return;
  if (action !== 'recoverHotkey') {
    if (isRecording) {
      hotkeyManager.forceIdle();
      stopRecording();
    } else startRecording('hotkey', true, true, action);
    return;
  }
  if (isRecording || !hudWindow) return;
  recovering = true;
  const text = last.text;
  const active = () => !isQuitting && !mainWindow?.isFocused() && last.text === text;
  let message = t('Son dikte yok', 'No recent dictation');
  try {
    if (last.needsReview && text) message = t('Karalamada kontrol edin', 'Review in Scratchpad');
    else if (text) {
      message = t('Hedefi kontrol edin', 'Check the target');
      const job = new Dictation(
        crypto.randomUUID(),
        'hotkey',
        store.getSettings(),
        !!mainWindow?.isFocused(),
        foregroundApp,
      );
      await job.ready;
      if (!job.studio && !job.unidentified && active()) {
        const outcome = await deliverText(
          text,
          job.settings,
          hotkeyManager.getUiohookAdapter(),
          active,
          () => job.stillFocused(foregroundApp),
        );
        if (outcome.pasted) message = t('Tekrar yapıştırıldı', 'Pasted again');
        else if (outcome.method === 'clipboard-only') message = t('Kopyalandı', 'Copied');
      } else if (job.studio && text === last.text) {
        await clipboard.writeText(text);
        message = t('Kopyalandı', 'Copied');
      }
    }
  } catch {
    message = t('Pano kullanılamıyor', 'Clipboard unavailable');
  } finally {
    recovering = false;
  }
  if (!isQuitting && !hudWindow.isDestroyed()) {
    positionAndShowHud(hudWindow);
    emitHudState({ phase: 'done', message });
    scheduleHudHide(1800);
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
  // This must be the first use of the default session. Otherwise Chromium
  // downloads Hunspell dictionaries from Google even with spellcheck disabled.
  try {
    session.defaultSession.setSpellCheckerLanguages([]);
    session.defaultSession.setSpellCheckerEnabled(false);
  } catch {
    // macOS uses the system spellchecker.
  }

  configureMediaPermissions();

  const userDataDir = app.getPath('userData');
  const modelsCacheDir = path.join(userDataDir, 'models');
  const bundledModelsDir = app.isPackaged
    ? path.join(process.resourcesPath, 'bundled-models')
    : path.resolve(__dirname, '../../bundled-models');

  store = new AppStore(userDataDir);
  await store.load();
  last.restore(store.getHistory());

  mlService = new MlService(modelsCacheDir, bundledModelsDir);
  mlService.on('download-progress', (event) => {
    sendToMain('models:progress', event);
  });

  const initialSettings = store.getSettings();
  nativeTheme.themeSource = initialSettings.theme;
  mlService.engine.configure(initialSettings);
  hotkeyManager = new HotkeyManager(initialSettings);
  hotkeyManager.on('quick', quickAction);
  hotkeyManager.on('action', (action: HotkeyAction) => handleHotkeyAction(action));
  hotkeyManager.on('toggle-mode', async () => {
    if (isRecording || isProcessing) return;
    const auto =
      !mainWindow?.isFocused() &&
      store.getSettings().profileId === 'auto' &&
      store.getSettings().profiles.some((p) => p.program);
    const program = auto ? (await foregroundApp())?.program : undefined;
    const settings = store.getSettings();
    if (auto && !program) {
      if (hudWindow && !isRecording && !isProcessing) {
        positionAndShowHud(hudWindow);
        emitHudState({ phase: 'error', message: t('Profil seçin', 'Select a profile') });
        scheduleHudHide(1600);
      }
      return;
    }
    const profile = selectProfile(settings, program);
    const mode =
      effectiveSettings(settings, profile).mode === 'tr-to-en' ? 'same-language' : 'tr-to-en';
    void applySettingsPatch(writingPatch(settings, { mode }, profile), {
      showModeHudToast: true,
      program,
    });
  });

  menuCallbacks = {
    onShowStudio: (tab) => showMainWindow(tab),
    onSelectModeAndLanguage: (mode, sameLanguageSource) => {
      const patch = sameLanguageSource ? { mode, sameLanguageSource } : { mode };
      void applySettingsPatch(writingPatch(store.getSettings(), patch), { showModeHudToast: true });
    },
    onUpdatePatch: (patch) => {
      if (isRecording || isProcessing) return;
      void applySettingsPatch(
        patch.cleanupTier || patch.autoPaste !== undefined
          ? writingPatch(store.getSettings(), patch)
          : patch,
      );
    },
    onToggleDictation: () => {
      if (isRecording) {
        hotkeyManager.forceIdle();
        stopRecording();
      } else {
        startRecording('hotkey', true, true);
      }
    },
    onCancelDictation: () => {
      cancelRecording();
    },
    onCopyLastDictation: () => {
      if (last.text) {
        clipboard.writeText(last.text);
      }
    },
    onQuit: () => {
      isQuitting = true;
      app.quit();
    },
  };

  configureNativeApplicationMenu(menuCallbacks, initialSettings.uiLanguage);
  appTray = new AppTray(menuCallbacks);

  registerIpcHandlers();

  mainWindow = createMainWindow(createAppIconImage(false));
  wireMainWindowEvents(mainWindow);
  hudWindow = createHudWindow();
  hudWindow.webContents.on('render-process-gone', () => {
    if (isQuitting) return;
    cancelRecording();
    hudWindow?.reload();
  });

  if (!IS_SMOKE_TEST) {
    const idle = () => !isRecording && !isProcessing && !hideHudTimer;
    hudWindow.webContents.once('did-finish-load', () => idle() && restHud());
    for (const change of ['display-added', 'display-removed', 'display-metrics-changed'] as const)
      screen.on(change as 'display-added', () => idle() && restHud());
    appTray.init({
      settings: effectiveSettings(initialSettings),
      phase: 'idle',
      lastDictationText: last.text,
    });
    hotkeyManager.init(false);
    detectGraphics();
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
