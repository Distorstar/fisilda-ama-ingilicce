import type { UsageStats } from './stats';

export type DictationMode = 'tr-to-en' | 'same-language';

export type SpokenLanguage = 'turkish' | 'english' | 'auto';

export type TriggerMode = 'hybrid' | 'hold' | 'toggle';

export type CleanupTier = 'rules-and-llm' | 'rules-only' | 'off';

export type WhisperModelId =
  | 'onnx-community/whisper-base'
  | 'onnx-community/whisper-small'
  | 'onnx-community/whisper-medium-ONNX'
  | 'ggerganov/whisper-large-v3-turbo';

export type CleanupLlmModelId =
  | 'onnx-community/Qwen2.5-0.5B-Instruct'
  | 'onnx-community/Qwen2.5-1.5B-Instruct';

export const TRANSLATOR = 'tencent/Hy-MT3-1.8B-GGUF';
/** Offered before 0.7. Still used by people who downloaded it, no longer offered to others. */
export const OLD_TRANSLATOR = 'Xenova/opus-mt-tr-en';
export type TranslatorId = typeof TRANSLATOR | typeof OLD_TRANSLATOR;
export type ModelId = WhisperModelId | CleanupLlmModelId | TranslatorId;
/** Speech recognition on the graphics card. */
export const GPU_WHISPER = 'ggerganov/whisper-large-v3-turbo';

export type ModelKind = 'whisper' | 'llm' | 'translation';

/** 'history' is the home page, 'dictate' the scratchpad and 'profiles' the style page. */
export type AppTabId =
  | 'history'
  | 'dictionary'
  | 'snippets'
  | 'profiles'
  | 'dictate'
  | 'models'
  | 'settings';

export type UiLanguage = 'tr' | 'en';
export interface Term {
  heard: string;
  written: string;
}

/** Room in the dictionary, and in the snippets. */
export const MAX_ENTRIES = 300;
/** Say the trigger, get the text. */
export interface Snippet {
  trigger: string;
  text: string;
}

export type Tone = 'natural' | 'prompt' | 'formal' | 'casual';

export interface WritingStyle {
  tone: Tone;
  selfCorrections: boolean;
}

export type ProfileSettings = Pick<
  AppSettings,
  | 'tone'
  | 'selfCorrections'
  | 'translation'
  | 'mode'
  | 'sameLanguageSource'
  | 'cleanupTier'
  | 'autoPaste'
  | 'instructions'
  | 'promptPrefix'
  | 'promptSuffix'
  | 'structure'
  | 'pasteMethod'
  | 'restoreDelay'
>;
export interface AppProfile extends ProfileSettings {
  id: string;
  name: string;
  program: string;
  skipHistory: boolean;
}
export const QUICK_KEYS = [
  'rawHotkey',
  'translateHotkey',
  'promptHotkey',
  'recoverHotkey',
  'commandHotkey',
] as const;
export type QuickKey = (typeof QUICK_KEYS)[number];
export interface AppSettings extends WritingStyle, Record<QuickKey, string> {
  theme: 'system' | 'light' | 'dark';
  /** Keep a small bar on screen between dictations. */
  bar: boolean;
  /** A take that ends with "press enter" also sends the message. */
  pressEnter: boolean;
  pasteMethod: 'default' | 'shift-v' | 'insert';
  restoreDelay: number;
  launchAtLogin: boolean;
  startHidden: boolean;
  acceleration: 'auto' | 'cpu';
  idleMinutes: number;
  voiceDetection: boolean;
  incremental: boolean;
  warmMicrophone: boolean;
  sounds: boolean;
  editor: 'qwen' | 'ollama' | 'lmstudio';
  editorModel: string;
  structure: boolean;
  instructions: string;
  promptPrefix: string;
  promptSuffix: string;
  technical: boolean;
  profiles: AppProfile[];
  profileId: string;
  uiLanguage: UiLanguage;
  translation: 'direct' | 'source';
  terms: Term[];
  snippets: Snippet[];
  paragraph: boolean;
  mode: DictationMode;
  sameLanguageSource: SpokenLanguage;
  cleanupTier: CleanupTier;
  whisperModel: WhisperModelId;
  cleanupLlmModel: CleanupLlmModelId;
  hotkey: string;
  modeSwitchHotkey: string;
  triggerMode: TriggerMode;
  microphoneDeviceId: string;
  autoPaste: boolean;
  restoreClipboard: boolean;
  saveHistory: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  uiLanguage: 'tr',
  theme: 'system',
  bar: true,
  pressEnter: false,
  acceleration: 'auto',
  idleMinutes: 5,
  voiceDetection: true,
  incremental: true,
  warmMicrophone: false,
  sounds: false,
  editor: 'qwen',
  editorModel: 'qwen3:8b',
  structure: false,
  instructions: '',
  promptPrefix: '',
  promptSuffix: '',
  technical: true,
  pasteMethod: 'default',
  restoreDelay: 350,
  launchAtLogin: false,
  startHidden: false,
  rawHotkey: '',
  translateHotkey: '',
  promptHotkey: '',
  recoverHotkey: '',
  commandHotkey: '',
  profiles: [],
  profileId: 'auto',
  tone: 'natural',
  selfCorrections: true,
  terms: [],
  snippets: [],
  translation: 'direct',
  paragraph: false,
  mode: 'tr-to-en',
  sameLanguageSource: 'turkish',
  cleanupTier: 'rules-only',
  whisperModel: 'onnx-community/whisper-medium-ONNX',
  cleanupLlmModel: 'onnx-community/Qwen2.5-0.5B-Instruct',
  hotkey: 'Ctrl+Alt',
  modeSwitchHotkey: 'Ctrl+Alt+M',
  triggerMode: 'hybrid',
  microphoneDeviceId: 'default',
  autoPaste: true,
  restoreClipboard: false,
  saveHistory: true,
};

export type HudPhase = 'idle' | 'listening' | 'processing' | 'done' | 'empty' | 'error';

export type DictationSource = 'hotkey' | 'studio-test';

export interface HudPayload {
  profileName?: string;
  startedAt?: number;
  partial?: string;
  uiLanguage: UiLanguage;
  phase: HudPhase;
  mode: DictationMode;
  sameLanguageSource: SpokenLanguage;
  locked: boolean;
  source: DictationSource;
  message?: string;
  wordCount?: number;
  usedLlm?: boolean;
  durationMs?: number;
}

export type DtypeConfig = string | Record<string, string>;

/** One file from Hugging Face, pinned to a version and checked after the download. */
export interface ModelFile {
  url: string;
  name: string;
  bytes: number;
  sha256: string;
}

export interface GraphicsInfo {
  name: string;
  api: 'Vulkan' | 'Metal';
}

export interface ModelSpec {
  id: ModelId;
  kind: ModelKind;
  name: string;
  subtitle: string;
  approxSizeMb: number;
  recommended: boolean;
  dtype: DtypeConfig;
  /** Runs on whisper.cpp or llama.cpp. Models without it are ONNX folders. */
  file?: ModelFile;
  /** Only worth using with a graphics card. */
  gpu?: boolean;
  /** Listed only while it is on disk. */
  retired?: boolean;
  /** Writes down speech but cannot translate it. */
  sourceOnly?: boolean;
  description: string;
  descriptionEn: string;
}

export interface ModelStatus extends ModelSpec {
  downloaded: boolean;
  bundled: boolean;
  active: boolean;
  sizeBytesOnDisk: number;
  downloadedAt?: string;
}

export interface DownloadProgressEvent {
  modelId: ModelId;
  status: 'initiate' | 'download' | 'progress' | 'done' | 'ready' | 'error';
  file?: string;
  progress?: number;
  loaded?: number;
  total?: number;
  message?: string;
}

export interface HistoryEntry {
  needsReview?: boolean;
  id: string;
  createdAt: string;
  mode: DictationMode;
  spokenLanguage: SpokenLanguage;
  rawWhisperText: string;
  stage1Text: string;
  finalText: string;
  sentText?: string;
  usedLlm: boolean;
  whisperModel: WhisperModelId;
  cleanupLlmModel?: CleanupLlmModelId;
  durationMs: number;
  audioDurationMs: number;
  pasted: boolean;
  pasteMethod: string;
  source: DictationSource;
}

export interface SystemCapabilities {
  /** The card used for AI. Undefined until the engine has looked, null when there is none. */
  graphics?: GraphicsInfo | null;
  speechBackend?: string;
  unavailableShortcuts?: QuickKey[];
  packaged?: boolean;
  platform: NodeJS.Platform;
  displayServer: 'x11' | 'wayland' | 'native';
  uiohookActive: boolean;
  uiohookError?: string;
  hotkeyBackend: 'uiohook' | 'globalShortcut' | 'unavailable';
  hotkeyWarning?: string;
  modeSwitchHotkeyRegistered: boolean;
  pasteToolAvailable: boolean;
  pasteToolName: string;
  micAccessStatus: string;
  accessibilityTrusted: boolean;
  modelsCacheDir: string;
  bundledModelsDir: string;
  settingsIssue?: 'corrupt' | 'unreadable' | 'partial';
}

export const MAX_SECONDS = 300;

export interface AudioSubmitPayload {
  id: string;
  samples: Float32Array;
  source: DictationSource;
}

export const REVIEW_REASONS = [
  'number',
  'literal',
  'negation-lost',
  'only',
  'negation-added',
  'reversed',
  'step',
  'short',
  'name',
] as const;
export type ReviewReason = (typeof REVIEW_REASONS)[number];
export interface ReviewNote {
  reason: ReviewReason;
  source: string;
  output: string;
}

/** Where the waiting time went, in milliseconds. */
export interface Timing {
  speech: number;
  translation: number;
}

export interface TranslationInfo {
  timing?: Timing;
  correctedSource?: string;
  needsReview?: boolean;
  review?: ReviewNote[];
  directFallback?: boolean;
  editorFallback?: boolean;
}

export interface DictationCompletedEvent extends TranslationInfo {
  profileName?: string;
  focusLost?: boolean;
  entry?: HistoryEntry;
  finalText: string;
  rawWhisperText: string;
  stage1Text: string;
  usedLlm: boolean;
  durationMs: number;
  pasted: boolean;
  pasteMethod: string;
  source: DictationSource;
  emptyReason?: string;
}

export interface CleanupPreviewResult extends TranslationInfo {
  rawInput: string;
  stage1Text: string;
  finalText: string;
  usedLlm: boolean;
  durationMs: number;
}

export interface SozyazApi {
  detectProgram: () => Promise<string | null>;
  getSettings: () => Promise<AppSettings>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  resetSettings: () => Promise<AppSettings>;
  getModels: () => Promise<ModelStatus[]>;
  downloadModel: (modelId: ModelId) => Promise<ModelStatus[]>;
  deleteModel: (modelId: ModelId) => Promise<ModelStatus[]>;
  getHistory: () => Promise<HistoryEntry[]>;
  deleteHistoryItem: (id: string) => Promise<HistoryEntry[]>;
  clearHistory: () => Promise<HistoryEntry[]>;
  getStats: () => Promise<UsageStats>;
  getCapabilities: () => Promise<SystemCapabilities>;
  requestPermissions: (kind: 'microphone' | 'accessibility') => Promise<SystemCapabilities>;
  setHotkeyCaptureMode: (capturing: boolean) => Promise<void>;
  copyToClipboard: (text: string) => Promise<void>;
  startStudioDictation: () => Promise<void>;
  startFromBar: () => Promise<void>;
  stopStudioDictation: () => Promise<void>;
  stopDictation: () => Promise<void>;
  cancelDictation: () => Promise<void>;
  testSmartCleanup: (
    text: string,
    mode: DictationMode,
    useLlm: boolean,
    spokenLanguage?: SpokenLanguage,
    translateSource?: boolean,
  ) => Promise<CleanupPreviewResult>;

  onLevels: (listener: (levels: number[]) => void) => () => void;
  reportLevels: (id: string, levels: number[]) => Promise<void>;

  onMicrophone: (listener: (device?: string) => void) => () => void;
  reportReady: (id: string) => Promise<void>;
  reportChunk: (id: string, samples: Float32Array) => Promise<void>;
  // HUD IPC endpoints
  submitAudio: (payload: AudioSubmitPayload) => Promise<void>;
  reportHudError: (message: string, source: DictationSource, id: string) => Promise<void>;
  onHudState: (listener: (payload: HudPayload) => void) => () => void;
  onHudStartRecording: (
    listener: (payload: {
      source: DictationSource;
      deviceId: string;
      id: string;
      incremental: boolean;
      sounds: boolean;
    }) => void,
  ) => () => void;
  onHudStopRecording: (
    listener: (payload: { source: DictationSource; id: string }) => void,
  ) => () => void;
  onHudCancelRecording: (listener: () => void) => () => void;

  // Studio live listeners
  onSettingsChanged: (listener: (settings: AppSettings) => void) => () => void;
  onModelProgress: (listener: (event: DownloadProgressEvent) => void) => () => void;
  onDictationResult: (listener: (result: DictationCompletedEvent) => void) => () => void;
  onHistoryChanged: (listener: (entries: HistoryEntry[]) => void) => () => void;
  onSystemChanged: (listener: () => void) => () => void;
  onStats: (listener: (stats: UsageStats) => void) => () => void;
  onNavigateTab: (listener: (tab: AppTabId) => void) => () => void;
}
