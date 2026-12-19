import { MAX_SECONDS, type AppSettings, type DictationSource } from '../shared/types';
import { check } from './validation';

export class Dictation {
  private submitted = false;
  constructor(
    readonly id: string,
    readonly source: DictationSource,
    readonly settings: AppSettings,
    readonly studio: boolean,
  ) {}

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
