import { Incremental } from './ml/incremental';
import { effectiveSettings, selectProfile } from '../shared/profiles';
import { sameTarget, type Foreground } from './foreground';
import {
  MAX_SECONDS,
  type QuickKey,
  type AppSettings,
  type DictationSource,
} from '../shared/types';
import { check } from './validation';

export class Dictation {
  readonly stream = new Incremental();
  private submitted = false;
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
    quick?: QuickKey,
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
        this.settings = { ...this.settings, mode: 'same-language', cleanupTier: 'off', terms: [] };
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
    return true;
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
