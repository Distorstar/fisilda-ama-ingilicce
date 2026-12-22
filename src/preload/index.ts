declare const location: { pathname: string };
import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppSettings,
  AppTabId,
  AudioSubmitPayload,
  DictationCompletedEvent,
  DictationMode,
  DictationSource,
  DownloadProgressEvent,
  SozyazApi,
  HistoryEntry,
  HudPayload,
  ModelId,
  SpokenLanguage,
} from '../shared/types';

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: Electron.IpcRendererEvent, payload: T) => {
    listener(payload);
  };
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.removeListener(channel, handler);
  };
}

const api: SozyazApi = {
  detectProgram: () => ipcRenderer.invoke('profiles:detect'),
  onLevels: (listener) => subscribe('dictation:levels', listener),
  onMicrophone: (listener) => {
    // Subscribe before asking for preferences, including on HUD reload.
    const unsubscribe = subscribe('hud:microphone', listener);
    void ipcRenderer.invoke('hud:sync');
    return unsubscribe;
  },
  reportReady: (id) => ipcRenderer.invoke('hud:ready', id),
  reportChunk: (id, samples) => ipcRenderer.invoke('hud:chunk', id, samples),
  reportLevels: (id, levels) => ipcRenderer.invoke('hud:levels', { id, levels }),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch: Partial<AppSettings>) => ipcRenderer.invoke('settings:update', patch),
  resetSettings: () => ipcRenderer.invoke('settings:reset'),
  getModels: () => ipcRenderer.invoke('models:list'),
  downloadModel: (modelId: ModelId) => ipcRenderer.invoke('models:download', modelId),
  deleteModel: (modelId: ModelId) => ipcRenderer.invoke('models:delete', modelId),
  getHistory: () => ipcRenderer.invoke('history:get'),
  deleteHistoryItem: (id: string) => ipcRenderer.invoke('history:delete', id),
  clearHistory: () => ipcRenderer.invoke('history:clear'),
  getStats: () => ipcRenderer.invoke('stats:get'),
  getCapabilities: () => ipcRenderer.invoke('system:capabilities'),
  requestPermissions: (kind: 'microphone' | 'accessibility') =>
    ipcRenderer.invoke('system:request-permission', kind),
  setHotkeyCaptureMode: (capturing: boolean) =>
    ipcRenderer.invoke('hotkeys:capture-mode', capturing),
  copyToClipboard: (text: string) => ipcRenderer.invoke('clipboard:write', text),
  startFromBar: () => ipcRenderer.invoke('dictation:start-bar'),
  startStudioDictation: () => ipcRenderer.invoke('dictation:start-studio'),
  stopStudioDictation: () => ipcRenderer.invoke('dictation:stop-studio'),
  stopDictation: () => ipcRenderer.invoke('dictation:stop'),
  cancelDictation: () => ipcRenderer.invoke('dictation:cancel'),
  testSmartCleanup: (
    text: string,
    mode: DictationMode,
    useLlm: boolean,
    spokenLanguage?: SpokenLanguage,
    translateSource?: boolean,
  ) => ipcRenderer.invoke('cleanup:test', { text, mode, useLlm, spokenLanguage, translateSource }),

  submitAudio: (payload: AudioSubmitPayload) =>
    ipcRenderer.invoke('dictation:submit-audio', payload),
  reportHudError: (message, source, id) =>
    ipcRenderer.invoke('hud:report-error', { message, source, id }),

  onHudState: (listener: (payload: HudPayload) => void) => subscribe('hud:state', listener),
  onHudStartRecording: (
    listener: (payload: {
      source: DictationSource;
      deviceId: string;
      id: string;
      incremental: boolean;
      sounds: boolean;
    }) => void,
  ) => subscribe('hud:start-recording', listener),
  onHudStopRecording: (listener: (payload: { source: DictationSource; id: string }) => void) =>
    subscribe('hud:stop-recording', listener),
  onHudCancelRecording: (listener: () => void) => {
    const handler = () => listener();
    ipcRenderer.on('hud:cancel-recording', handler);
    return () => {
      ipcRenderer.removeListener('hud:cancel-recording', handler);
    };
  },

  onSettingsChanged: (listener: (settings: AppSettings) => void) =>
    subscribe('settings:changed', listener),
  onModelProgress: (listener: (event: DownloadProgressEvent) => void) =>
    subscribe('models:progress', listener),
  onDictationResult: (listener: (result: DictationCompletedEvent) => void) =>
    subscribe('dictation:result', listener),
  onHistoryChanged: (listener: (entries: HistoryEntry[]) => void) =>
    subscribe('history:changed', listener),
  onSystemChanged: (listener) => subscribe('system:changed', listener),
  onStats: (listener) => subscribe('stats:changed', listener),
  onNavigateTab: (listener: (tab: AppTabId) => void) => subscribe('app:navigate-tab', listener),
};

const {
  onMicrophone,
  reportReady,
  reportChunk,
  reportLevels,
  submitAudio,
  reportHudError,
  onHudStartRecording,
  onHudStopRecording,
  onHudCancelRecording,
  startFromBar,
  onHudState,
  stopDictation,
  cancelDictation,
  ...studio
} = api;
const common = { onHudState, stopDictation, cancelDictation };
const hud = {
  startFromBar,
  onMicrophone,
  reportReady,
  reportChunk,
  reportLevels,
  submitAudio,
  reportHudError,
  onHudStartRecording,
  onHudStopRecording,
  onHudCancelRecording,
};
contextBridge.exposeInMainWorld(
  'sozyaz',
  location.pathname.endsWith('/hud.html') ? { ...common, ...hud } : { ...common, ...studio },
);
