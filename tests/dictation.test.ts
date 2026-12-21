import { afterEach, describe, expect, it, vi } from 'vitest';
import { audioSamples, clearedByCommand, Dictation, LastDictation } from '../src/main/dictation';
import { DEFAULT_SETTINGS, MAX_SECONDS, type HistoryEntry } from '../src/shared/types';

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

  it('her silme komutunu tanır', () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      selfCorrections: true,
      cleanupTier: 'rules-only' as const,
    };
    for (const raw of [
      'Önceki cümleyi sil.',
      'Merhaba dünya. Önceki cümleyi sil.',
      'Fix it. Remove the last sentence.',
      'Erase the previous sentence.',
      'Yeni paragraf. Son cümleyi sil.',
    ])
      expect(clearedByCommand(raw, settings)).toBe(true);
  });

  it('yalnızca yeni paragraf komutunu silme saymaz', () => {
    expect(clearedByCommand('Yeni paragraf.', DEFAULT_SETTINGS)).toBe(false);
    expect(clearedByCommand('New paragraph. Yeni paragraf.', DEFAULT_SETTINGS)).toBe(false);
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

describe('Son dikte', () => {
  const framed = 'Second prompt.\n\nPlease answer in Turkish.';
  const entry = (id: string, finalText: string, extra: Partial<HistoryEntry> = {}) =>
    ({ id, finalText, ...extra }) as HistoryEntry;
  const second = entry('b', 'Second prompt.', { sentText: framed });
  const first = entry('a', 'First prompt.', {
    sentText: 'First prompt.\n\nPlease answer in Turkish.',
  });

  it('başka bir kayıt silinince gönderilen çerçeveli metni korur', () => {
    const last = new LastDictation();
    last.sent(framed, false);
    last.saved('b');
    last.deleted('a', [second]);
    expect(last.text).toBe(framed);
  });

  it('geçmişe yazılmayan son dikteyi kayıt silinince unutmaz', () => {
    const last = new LastDictation();
    last.restore([second, first]);
    last.sent('Not saved.', false);
    last.deleted('b', [first]);
    expect(last.text).toBe('Not saved.');
  });

  it('açılışta gönderilen metni geri yükler', () => {
    const last = new LastDictation();
    last.restore([second, first]);
    expect(last.text).toBe(framed);
    last.restore([entry('c', 'Old entry.'), first]);
    expect(last.text).toBe('Old entry.');
    last.restore([entry('d', 'Bad entry.', { sentText: 3 as unknown as string })]);
    expect(last.text).toBe('Bad entry.');
  });

  it('son dikte silinince bir önceki kayda döner, geçmiş temizlenince unutur', () => {
    const last = new LastDictation();
    last.restore([second, first]);
    last.deleted('b', [entry('a', 'First prompt.', { needsReview: true })]);
    expect(last).toMatchObject({ text: 'First prompt.', needsReview: true });
    last.deleted('a', []);
    expect(last).toMatchObject({ text: undefined, needsReview: false });
    last.sent(framed, false);
    last.restore([]);
    expect(last.text).toBeUndefined();
  });
});
