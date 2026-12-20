import { describe, expect, it } from 'vitest';
import { audioSamples, Dictation } from '../src/main/dictation';
import { DEFAULT_SETTINGS, MAX_SECONDS } from '../src/shared/types';

describe('Dikte oturumu', () => {
  it('yalnızca geçerli kaydı bir kez işler', () => {
    const job = new Dictation('new', 'studio-test', DEFAULT_SETTINGS, true);
    expect(job.accept({ id: 'old', source: 'studio-test' })).toBe(false);
    expect(job.accept({ id: 'new', source: 'hotkey' })).toBe(false);
    expect(job.accept({ id: 'new', source: 'studio-test' })).toBe(true);
    expect(job.accept({ id: 'new', source: 'studio-test' })).toBe(false);
  });

  it('ses örneklerinin biçimini, uzunluğunu ve değerlerini denetler', () => {
    expect(audioSamples(Float32Array.of(0.5))[0]).toBe(0.5);
    expect(() => audioSamples(Uint8Array.of(0))).toThrow();
    expect(() => audioSamples(Float32Array.of(NaN))).toThrow();
    expect(() => audioSamples(new Float32Array(MAX_SECONDS * 16000 + 1))).toThrow();
  });
});
