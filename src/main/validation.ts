import { validLocalModel } from './ml/localEditor';
import { profileConflict, profileSettings, validProgram } from '../shared/profiles';
import { acceleratorsConflict, parseAccelerator } from '../shared/hotkeys';
import { MODEL_SPECS } from '../shared/models';
import {
  DEFAULT_SETTINGS,
  QUICK_KEYS,
  type AppSettings,
  type HistoryEntry,
  type ModelId,
} from '../shared/types';

export function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('Geçersiz istek / Invalid request');
}

export function boundedText(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value.length <= limit && !value.includes('\0');
}

export function knownModel(value: unknown, kind?: 'llm' | 'whisper'): value is ModelId {
  return MODEL_SPECS.some((spec) => spec.id === value && (!kind || spec.kind === kind));
}

function shortcut(value: unknown, allowChord: boolean): boolean {
  if (!boundedText(value, 80)) return false;
  const parsed = parseAccelerator(value, process.platform);
  return (
    !!parsed &&
    (parsed.isModifierOnly
      ? allowChord
      : parsed.modifiers.size > 0 || /^F([1-9]|1[0-2])$/.test(parsed.keyName ?? ''))
  );
}

const bool = (v: unknown) => typeof v === 'boolean';
const profileId = (id: unknown) =>
  boundedText(id, 64) && /^[a-z0-9_-]+$/i.test(id) && id !== 'default' && id !== 'auto';
const validators: Record<keyof AppSettings, (value: unknown) => boolean> = {
  acceleration: (v) => v === 'auto' || v === 'cpu',
  idleMinutes: (v) => typeof v === 'number' && [0, 1, 5, 15, 30].includes(v),
  voiceDetection: bool,
  incremental: bool,
  warmMicrophone: bool,
  sounds: bool,
  editor: (v) => v === 'qwen' || v === 'ollama' || v === 'lmstudio',
  editorModel: validLocalModel,
  instructions: (v) => boundedText(v, 1000),
  structure: bool,
  technical: bool,
  profileId: (v) => v === 'default' || v === 'auto' || profileId(v),
  profiles: (v) => {
    if (!Array.isArray(v) || v.length > 40 || new Set(v.map((p) => p?.id)).size !== v.length)
      return false;
    const keys = Object.keys(profileSettings(DEFAULT_SETTINGS)) as (keyof ReturnType<
      typeof profileSettings
    >)[];
    return (
      v.every(
        (p) =>
          p &&
          profileId(p.id) &&
          boundedText(p.name, 40) &&
          p.name.trim() &&
          p.name === p.name.trim() &&
          !/[\p{Cc}\p{Cf}]/u.test(p.name) &&
          boundedText(p.program, 128) &&
          (!p.program || validProgram(p.program)) &&
          bool(p.skipHistory) &&
          Object.keys(p).length === keys.length + 4 &&
          keys.every((key) => validators[key](p[key])),
      ) && v.every((p) => !profileConflict(v, p))
    );
  },
  uiLanguage: (v) => v === 'tr' || v === 'en',
  translation: (v) => v === 'direct' || v === 'source',
  tone: (v) => v === 'natural' || v === 'prompt' || v === 'formal' || v === 'casual',
  selfCorrections: bool,
  paragraph: bool,
  terms: (v) =>
    Array.isArray(v) &&
    v.length <= 100 &&
    v.every(
      (term) =>
        term &&
        boundedText(term.heard, 80) &&
        boundedText(term.written, 160) &&
        term.heard.trim() &&
        term.written.trim() &&
        Object.keys(term).length === 2,
    ),
  mode: (v) => v === 'tr-to-en' || v === 'same-language',
  sameLanguageSource: (v) => v === 'turkish' || v === 'english' || v === 'auto',
  cleanupTier: (v) => v === 'rules-only' || v === 'rules-and-llm' || v === 'off',
  triggerMode: (v) => v === 'hybrid' || v === 'hold' || v === 'toggle',
  whisperModel: (v) => knownModel(v, 'whisper'),
  cleanupLlmModel: (v) => knownModel(v, 'llm'),
  hotkey: (v) => shortcut(v, true),
  modeSwitchHotkey: (v) => shortcut(v, false),
  rawHotkey: (v) => v === '' || shortcut(v, false),
  translateHotkey: (v) => v === '' || shortcut(v, false),
  promptHotkey: (v) => v === '' || shortcut(v, false),
  recoverHotkey: (v) => v === '' || shortcut(v, false),
  pasteMethod: (v) => v === 'default' || v === 'shift-v' || v === 'insert',
  restoreDelay: (v) => typeof v === 'number' && [150, 350, 700, 1200, 2000].includes(v),
  launchAtLogin: bool,
  startHidden: bool,
  microphoneDeviceId: (v) => boundedText(v, 512) && v.length > 0,
  autoPaste: bool,
  restoreClipboard: bool,
  saveHistory: bool,
};

export function readSettings(
  input: unknown,
  base: AppSettings = DEFAULT_SETTINGS,
  strict = true,
): AppSettings {
  check(input && typeof input === 'object' && !Array.isArray(input));
  const result = { ...base };
  for (const [key, raw] of Object.entries(input)) {
    // Migrate stored profiles only. Live IPC must supply a complete, valid profile.
    const value =
      !strict && key === 'profiles' && Array.isArray(raw)
        ? raw.map((p) => ({
            instructions: '',
            structure: false,
            pasteMethod: 'default',
            restoreDelay: 350,
            ...p,
          }))
        : raw;
    const valid = Object.hasOwn(validators, key) && validators[key as keyof AppSettings](value);
    if (strict) check(valid);
    if (valid) Object.assign(result, { [key]: value });
  }
  if (profileId(result.profileId) && !result.profiles.some((p) => p.id === result.profileId)) {
    check(!strict);
    result.profileId = 'auto';
  }
  if (acceleratorsConflict(result.hotkey, result.modeSwitchHotkey, process.platform)) {
    check(!strict);
    result.hotkey = DEFAULT_SETTINGS.hotkey;
    result.modeSwitchHotkey = DEFAULT_SETTINGS.modeSwitchHotkey;
  }
  const assigned = [result.hotkey, result.modeSwitchHotkey];
  for (const key of QUICK_KEYS) {
    if (!result[key]) continue;
    if (assigned.some((a) => acceleratorsConflict(result[key], a, process.platform))) {
      check(!strict);
      result[key] = '';
    } else assigned.push(result[key]);
  }
  return result;
}

export function validHistory(item: Partial<HistoryEntry> | null): item is HistoryEntry {
  return (
    !!item &&
    boundedText(item.id, 128) &&
    !!item.id &&
    boundedText(item.createdAt, 64) &&
    Number.isFinite(Date.parse(item.createdAt)) &&
    validators.mode(item.mode) &&
    validators.sameLanguageSource(item.spokenLanguage) &&
    boundedText(item.finalText, 100000) &&
    boundedText(item.rawWhisperText, 100000) &&
    boundedText(item.stage1Text, 100000) &&
    boundedText(item.pasteMethod, 128) &&
    Number.isFinite(item.durationMs) &&
    Number.isFinite(item.audioDurationMs) &&
    bool(item.pasted) &&
    bool(item.usedLlm)
  );
}

export function checkPreview(payload: {
  text: unknown;
  mode: unknown;
  spokenLanguage?: unknown;
  useLlm: unknown;
  translateSource?: unknown;
}) {
  check(
    payload &&
      boundedText(payload.text, 4000) &&
      validators.mode(payload.mode) &&
      (payload.spokenLanguage === undefined ||
        validators.sameLanguageSource(payload.spokenLanguage)) &&
      (payload.translateSource === undefined || bool(payload.translateSource)) &&
      (!payload.translateSource || payload.mode === 'tr-to-en') &&
      bool(payload.useLlm),
  );
}
