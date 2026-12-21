import { Incremental } from './ml/incremental';
import { effectiveSettings, selectProfile } from '../shared/profiles';
import { sameTarget, type Foreground } from './foreground';
import {
  MAX_SECONDS,
  type QuickKey,
  type AppSettings,
  type DictationSource,
  type HistoryEntry,
} from '../shared/types';
import { check } from './validation';
import { spokenEdits } from './cleanup/prompt';

export class Dictation {
  readonly stream = new Incremental();
  readonly createdAt = Date.now();
  private submitted = false;
  private watchdog: ReturnType<typeof setTimeout> | undefined;
  readonly ready: Promise<void>;
  private target: Foreground | null = null;
  settings: AppSettings;
  profileName?: string;
  unidentified = false;
  constructor(
    readonly id: string,
    readonly source: DictationSource,
    base: AppSettings,
    readonly studio: boolean,
    detect?: () => Promise<Foreground | null>,
    readonly quick?: QuickKey,
  ) {
    this.settings = effectiveSettings(base);
    this.profileName = selectProfile(base)?.name;
    this.ready = (
      studio || !detect
        ? Promise.resolve()
        : detect()
            .catch(() => null)
            .then((target) => {
              this.target = target;
              if (!target && base.profileId === 'auto' && base.profiles.some((p) => p.program)) {
                // An unidentified destination may have forbidden history or pasting.
                this.unidentified = true;
                this.settings = { ...base, saveHistory: false };
                return;
              }
              const profile = selectProfile(base, target?.program);
              this.settings = effectiveSettings(base, profile);
              this.profileName = profile?.name;
            })
    ).then(() => {
      // These overrides are scoped to one recording, after program detection.
      if (quick === 'rawHotkey')
        this.settings = {
          ...this.settings,
          mode: 'same-language',
          cleanupTier: 'off',
          terms: [],
          snippets: [],
          promptPrefix: '',
          promptSuffix: '',
        };
      else if (quick === 'commandHotkey')
        // The instruction itself is only read, so it needs neither English nor a tone.
        this.settings = {
          ...this.settings,
          mode: 'same-language',
          sameLanguageSource:
            this.settings.mode === 'tr-to-en' ? 'turkish' : this.settings.sameLanguageSource,
          cleanupTier: 'rules-only',
          tone: 'natural',
          structure: false,
          incremental: false,
          snippets: [],
        };
      else if (quick === 'translateHotkey')
        this.settings = {
          ...this.settings,
          mode: 'tr-to-en',
          tone: 'natural',
          cleanupTier: 'rules-only',
        };
      else if (quick === 'promptHotkey')
        this.settings = {
          ...this.settings,
          mode: 'tr-to-en',
          tone: 'prompt',
          selfCorrections: true,
          structure: true,
          cleanupTier:
            this.settings.cleanupTier === 'off' ? 'rules-only' : this.settings.cleanupTier,
        };
    });
  }

  async stillFocused(detect: () => Promise<Foreground | null>) {
    if (this.studio || this.unidentified) return false;
    if (!this.target) return true;
    return sameTarget(this.target, await detect());
  }

  matches(payload: { id: string; source: DictationSource }) {
    return payload?.id === this.id && payload.source === this.source;
  }

  accept(payload: { id: string; source: DictationSource }) {
    if (!this.matches(payload) || this.submitted) return false;
    this.submitted = true;
    this.settle();
    return true;
  }

  expect(ms: number, expired: () => void) {
    this.settle();
    this.watchdog = setTimeout(expired, ms);
  }

  settle() {
    clearTimeout(this.watchdog);
    this.watchdog = undefined;
  }
}

export function audioSamples(samples: unknown): Float32Array {
  check(
    samples instanceof Float32Array &&
      samples.length <= MAX_SECONDS * 16000 &&
      samples.every(Number.isFinite),
  );
  return samples;
}

// Only an erase command removes words; a take of new paragraph commands has none to remove.
const PARAGRAPH = /yeni paragraf|new paragraph/giu;

export function clearedByCommand(raw: string, settings: AppSettings): boolean {
  return (
    settings.selfCorrections &&
    settings.cleanupTier !== 'off' &&
    /\p{L}/u.test(raw.replace(PARAGRAPH, '')) &&
    !spokenEdits(raw).trim()
  );
}

// The recover shortcut and the tray copy repeat exactly what the last take sent.
export class LastDictation {
  text?: string;
  needsReview = false;
  private id?: string;

  sent(text: string | undefined, needsReview: boolean, id?: string) {
    this.text = text;
    this.needsReview = needsReview;
    this.id = id;
  }

  saved(id: string) {
    this.id = id;
  }

  restore([entry]: HistoryEntry[]) {
    if (!entry) return this.sent(undefined, false);
    const text = typeof entry.sentText === 'string' ? entry.sentText : entry.finalText;
    this.sent(text, !!entry.needsReview, entry.id);
  }

  deleted(id: string, history: HistoryEntry[]) {
    if (id === this.id) this.restore(history);
  }
}
