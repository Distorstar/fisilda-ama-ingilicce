import { validLocalModel } from './ml/localEditor';
import { profileConflict, profileSettings, validProgram } from '../shared/profiles';
import { acceleratorsConflict, parseAccelerator } from '../shared/hotkeys';
import { MODEL_SPECS } from '../shared/models';
import {
  DEFAULT_SETTINGS,
  MAX_ENTRIES,
  QUICK_KEYS,
  type AppProfile,
  type AppSettings,
  type HistoryEntry,
  type ModelId,
  type ProfileSettings,
  type Snippet,
  type Term,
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
      ? allowChord &&
        (!parsed.soloKey || parsed.keyName === 'CtrlRight' || process.platform === 'darwin')
      : parsed.modifiers.size > 0 || /^F([1-9]|1[0-2])$/.test(parsed.keyName ?? ''))
  );
}

const bool = (v: unknown) => typeof v === 'boolean';
const profileId = (id: unknown) =>
  boundedText(id, 64) && /^[a-z0-9_-]+$/i.test(id) && id !== 'default' && id !== 'auto';
const profileKeys = Object.keys(profileSettings(DEFAULT_SETTINGS)) as (keyof ProfileSettings)[];
const plainObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const profileIdentity = (p: Record<string, unknown>) =>
  profileId(p.id) &&
  boundedText(p.name, 40) &&
  !!p.name.trim() &&
  p.name === p.name.trim() &&
  !/[\p{Cc}\p{Cf}]/u.test(p.name) &&
  boundedText(p.program, 128) &&
  (!p.program || validProgram(p.program));

export function validProfile(p: unknown): p is AppProfile {
  return (
    plainObject(p) &&
    profileIdentity(p) &&
    bool(p.skipHistory) &&
    Object.keys(p).length === profileKeys.length + 4 &&
    profileKeys.every((key) => validators[key](p[key]))
  );
}

export function validTerm(t: unknown): t is Term {
  return (
    plainObject(t) &&
    boundedText(t.heard, 80) &&
    boundedText(t.written, 160) &&
    !!t.heard.trim() &&
    !!t.written.trim()
  );
}

export function validSnippet(s: unknown): s is Snippet {
  return (
    plainObject(s) &&
    boundedText(s.trigger, 60) &&
    boundedText(s.text, 4000) &&
    /[\p{L}\p{N}]/u.test(s.trigger) &&
    !!s.text.trim()
  );
}

const validators: Record<keyof AppSettings, (value: unknown) => boolean> = {
  theme: (v) => v === 'system' || v === 'light' || v === 'dark',
  bar: bool,
  pressEnter: bool,
  acceleration: (v) => v === 'auto' || v === 'cpu',
  idleMinutes: (v) => typeof v === 'number' && [0, 1, 5, 15, 30].includes(v),
  voiceDetection: bool,
  incremental: bool,
  warmMicrophone: bool,
  sounds: bool,
  editor: (v) => v === 'qwen' || v === 'ollama' || v === 'lmstudio',
  editorModel: validLocalModel,
  instructions: (v) => boundedText(v, 1000),
  promptPrefix: (v) => boundedText(v, 500),
  promptSuffix: (v) => boundedText(v, 500),
  structure: bool,
  technical: bool,
  profileId: (v) => v === 'default' || v === 'auto' || profileId(v),
  profiles: (v) =>
    Array.isArray(v) &&
    v.length <= 40 &&
    new Set(v.map((p) => p?.id)).size === v.length &&
    v.every(validProfile) &&
    v.every((p) => !profileConflict(v, p)),
  uiLanguage: (v) => v === 'tr' || v === 'en',
  translation: (v) => v === 'direct' || v === 'source',
  tone: (v) => v === 'natural' || v === 'prompt' || v === 'formal' || v === 'casual',
  selfCorrections: bool,
  paragraph: bool,
  terms: (v) =>
    Array.isArray(v) &&
    v.length <= MAX_ENTRIES &&
    v.every((term) => validTerm(term) && Object.keys(term).length === 2),
  snippets: (v) =>
    Array.isArray(v) &&
    v.length <= MAX_ENTRIES &&
    v.every((snippet) => validSnippet(snippet) && Object.keys(snippet).length === 2),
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
  commandHotkey: (v) => v === '' || shortcut(v, false),
  pasteMethod: (v) => v === 'default' || v === 'shift-v' || v === 'insert',
  restoreDelay: (v) => typeof v === 'number' && [150, 350, 700, 1200, 2000].includes(v),
  launchAtLogin: bool,
  startHidden: bool,
  microphoneDeviceId: (v) => boundedText(v, 512) && v.length > 0,
  autoPaste: bool,
  restoreClipboard: bool,
  saveHistory: bool,
};

// Stored data is salvaged item by item; missing newer fields and unknown keys are
// an ordinary upgrade, anything dropped or replaced is reported as a repair.
function storedProfiles(raw: unknown[], repair: () => void): AppProfile[] {
  const kept: AppProfile[] = [];
  for (const p of raw) {
    if (!plainObject(p) || !profileIdentity(p) || kept.length === 40) {
      repair();
      continue;
    }
    const settings = profileSettings(DEFAULT_SETTINGS) as unknown as Record<string, unknown>;
    for (const key of profileKeys) {
      if (!Object.hasOwn(p, key)) continue;
      if (validators[key](p[key])) settings[key] = p[key];
      else repair();
    }
    if (Object.hasOwn(p, 'skipHistory') && !bool(p.skipHistory)) repair();
    const profile = {
      ...(settings as unknown as ProfileSettings),
      id: p.id as string,
      name: p.name as string,
      program: p.program as string,
      skipHistory: bool(p.skipHistory) ? p.skipHistory : true,
    };
    if (kept.some((k) => k.id === profile.id) || profileConflict(kept, profile)) repair();
    else kept.push(profile);
  }
  return kept;
}

function storedTerms(raw: unknown[], repair: () => void): Term[] {
  const kept: Term[] = [];
  for (const t of raw) {
    if (validTerm(t) && kept.length < MAX_ENTRIES)
      kept.push({ heard: t.heard, written: t.written });
    else repair();
  }
  return kept;
}

function storedSnippets(raw: unknown[], repair: () => void): Snippet[] {
  const kept: Snippet[] = [];
  for (const s of raw) {
    if (validSnippet(s) && kept.length < MAX_ENTRIES)
      kept.push({ trigger: s.trigger, text: s.text });
    else repair();
  }
  return kept;
}
const stored = { profiles: storedProfiles, terms: storedTerms, snippets: storedSnippets };

export function readSettings(
  input: unknown,
  base: AppSettings = DEFAULT_SETTINGS,
  strict = true,
  out: { repaired?: boolean } = {},
): AppSettings {
  check(input && typeof input === 'object' && !Array.isArray(input));
  const repair = () => {
    check(!strict);
    out.repaired = true;
  };
  const result = { ...base };
  for (const [key, given] of Object.entries(input)) {
    // Test builds of 0.7 knew this model under its ONNX name.
    const raw =
      !strict && key === 'whisperModel' && given === 'onnx-community/whisper-large-v3-turbo'
        ? DEFAULT_SETTINGS.whisperModel
        : given;
    const known = Object.hasOwn(validators, key);
    if (!strict && known && Array.isArray(raw) && Object.hasOwn(stored, key)) {
      Object.assign(result, { [key]: stored[key as keyof typeof stored](raw, repair) });
      continue;
    }
    const valid = known && validators[key as keyof AppSettings](raw);
    if (strict) check(valid);
    if (valid) Object.assign(result, { [key]: raw });
    else if (known) {
      repair();
      if (key === 'saveHistory') result.saveHistory = false;
    }
  }
  if (profileId(result.profileId) && !result.profiles.some((p) => p.id === result.profileId)) {
    repair();
    result.profileId = 'auto';
  }
  if (acceleratorsConflict(result.hotkey, result.modeSwitchHotkey, process.platform)) {
    repair();
    result.hotkey = DEFAULT_SETTINGS.hotkey;
    result.modeSwitchHotkey = DEFAULT_SETTINGS.modeSwitchHotkey;
  }
  const assigned = [result.hotkey, result.modeSwitchHotkey];
  for (const key of QUICK_KEYS) {
    if (!result[key]) continue;
    if (assigned.some((a) => acceleratorsConflict(result[key], a, process.platform))) {
      repair();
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
