import { afterEach, describe, expect, it, vi } from 'vitest';
import { audioSamples, clearedByCommand, Dictation } from '../src/main/dictation';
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

describe('Dikte bekçisi', () => {
  afterEach(() => vi.useRealTimers());

  it('süre dolunca bir kez tetiklenir', () => {
    vi.useFakeTimers();
    const job = new Dictation('id', 'hotkey', DEFAULT_SETTINGS, true);
    const expired = vi.fn();
    job.expect(15000, expired);
    vi.advanceTimersByTime(14999);
    expect(expired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(expired).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60000);
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('ses kabul edilince veya kayıt kapanınca susar', () => {
    vi.useFakeTimers();
    const job = new Dictation('id', 'hotkey', DEFAULT_SETTINGS, true);
    const accepted = vi.fn();
    job.expect(15000, accepted);
    expect(job.accept({ id: 'id', source: 'hotkey' })).toBe(true);
    const settled = vi.fn();
    const other = new Dictation('other', 'hotkey', DEFAULT_SETTINGS, true);
    other.expect(15000, settled);
    other.settle();
    vi.advanceTimersByTime(60000);
    expect(accepted).not.toHaveBeenCalled();
    expect(settled).not.toHaveBeenCalled();
  });

  it('yeni bekleme öncekinin yerini alır', () => {
    vi.useFakeTimers();
    const job = new Dictation('id', 'hotkey', DEFAULT_SETTINGS, true);
    const first = vi.fn();
    const second = vi.fn();
    job.expect(1000, first);
    job.expect(5000, second);
    vi.advanceTimersByTime(4999);
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('oluşturulma zamanını tutar', () => {
    const before = Date.now();
    const job = new Dictation('id', 'hotkey', DEFAULT_SETTINGS, true);
    expect(job.createdAt).toBeGreaterThanOrEqual(before);
    expect(job.createdAt).toBeLessThanOrEqual(Date.now());
  });
});

describe('Komutla silinen kayıt', () => {
  it('silme komutu metnin tamamını götürünce bunu söyler', () => {
    for (const raw of ['Bunu yaz. Baştan başla.', 'Son cümleyi sil.', 'Start over.'])
      expect(clearedByCommand(raw, DEFAULT_SETTINGS)).toBe(true);
  });

  it('yalnızca yeni paragraf komutunu silme saymaz', () => {
    expect(clearedByCommand('Yeni paragraf.', DEFAULT_SETTINGS)).toBe(false);
  });

  it('metin kalınca veya düzeltmeler kapalıyken susar', () => {
    expect(clearedByCommand('', DEFAULT_SETTINGS)).toBe(false);
    expect(clearedByCommand('Altyazı M.K.', DEFAULT_SETTINGS)).toBe(false);
    expect(clearedByCommand('Baştan başla. Merhaba dünya.', DEFAULT_SETTINGS)).toBe(false);
    const raw = 'Baştan başla.';
    expect(clearedByCommand(raw, { ...DEFAULT_SETTINGS, selfCorrections: false })).toBe(false);
    expect(clearedByCommand(raw, { ...DEFAULT_SETTINGS, cleanupTier: 'off' })).toBe(false);
  });
});
