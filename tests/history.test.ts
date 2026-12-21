import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ADDED_MS,
  createAddHold,
  dayKey,
  filterHistory,
  groupByDay,
  historyTotals,
  joinTakes,
} from '../src/shared/history';
import type { HistoryEntry } from '../src/shared/types';

process.env.TZ = 'Europe/Istanbul';

let next = 0;
const entry = (patch: Partial<HistoryEntry> = {}): HistoryEntry => ({
  id: 'e' + ++next,
  createdAt: new Date(2026, 11, 20, 9, 0).toISOString(),
  mode: 'tr-to-en',
  spokenLanguage: 'turkish',
  rawWhisperText: 'ham metin',
  stage1Text: 'ham metin',
  finalText: 'final text',
  usedLlm: false,
  whisperModel: 'onnx-community/whisper-base',
  durationMs: 100,
  audioDurationMs: 1000,
  pasted: true,
  pasteMethod: 'clipboard',
  source: 'hotkey',
  ...patch,
});
const at = (year: number, month: number, day: number, hour: number, minute: number) =>
  entry({ createdAt: new Date(year, month, day, hour, minute).toISOString() });

describe('Geçmiş gün grupları', () => {
  it('yerel günü sıfır dolgulu anahtara çevirir', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(dayKey(new Date(2026, 11, 20, 0, 0))).toBe('2026-12-20');
    expect(dayKey(new Date('2026-12-19T22:30:00Z'))).toBe('2026-12-20');
  });
  it('bugün, dün ve daha eski günleri sırayı bozmadan ayırır', () => {
    const entries = [
      at(2026, 11, 20, 23, 50),
      at(2026, 11, 20, 0, 5),
      at(2026, 11, 19, 23, 59),
      at(2026, 11, 1, 12, 0),
    ];
    const groups = groupByDay(entries, new Date(2026, 11, 20, 12, 0));
    expect(groups.map((g) => g.label)).toEqual(['today', 'yesterday', 'date']);
    expect(groups.map((g) => g.entries.length)).toEqual([2, 1, 1]);
    expect(groups.flatMap((g) => g.entries)).toEqual(entries);
    expect(groups.map((g) => g.key)).toEqual(['2026-12-20', '2026-12-19', '2026-12-01']);
    expect(dayKey(groups[2].date)).toBe('2026-12-01');
  });
  it('ay ve yıl başında dünü doğru bulur', () => {
    const groups = groupByDay(
      [at(2026, 0, 1, 8, 0), at(2025, 11, 31, 22, 0), at(2025, 11, 30, 22, 0)],
      new Date(2026, 0, 1, 9, 0),
    );
    expect(groups.map((g) => g.label)).toEqual(['today', 'yesterday', 'date']);
  });
  it('boş geçmişte grup döndürmez', () => {
    expect(groupByDay([], new Date(2026, 11, 20, 12, 0))).toEqual([]);
  });
});

describe('Geçmiş araması', () => {
  const istanbul = entry({ finalText: 'Meeting in istanbul' });
  const isparta = entry({ finalText: 'ısparta notes' });
  const raw = entry({ finalText: 'Send the report', rawWhisperText: 'raporu gönder alpha' });
  const flagged = entry({ finalText: 'Pay 300 dollars', needsReview: true });
  const same = entry({ mode: 'same-language', finalText: 'Bugün toplantı var' });
  const all = [istanbul, isparta, raw, flagged, same];

  it('Türkçe büyük harfleri doğru eşler', () => {
    expect(filterHistory(all, 'İSTANBUL', 'all')).toEqual([istanbul]);
    expect(filterHistory(all, 'ISPARTA', 'all')).toEqual([isparta]);
  });
  it('büyük I ve İ harflerini iki yazımda da bulur', () => {
    const english = entry({ finalText: 'Meeting in Istanbul' });
    const turkish = entry({ finalText: 'İzmir office' });
    const dotless = entry({ finalText: 'sık sorulanlar' });
    const list = [english, turkish, dotless];
    expect(filterHistory(list, 'İstanbul', 'all')).toEqual([english]);
    expect(filterHistory(list, 'IZMIR', 'all')).toEqual([turkish]);
    expect(filterHistory(list, 'istanbul', 'all')).toEqual([english]);
    expect(filterHistory(list, 'İZMİR', 'all')).toEqual([turkish]);
    expect(filterHistory(list, 'sik', 'all')).toEqual([]);
  });
  it('yalnızca ilk çıktıda geçen sözcüğü de bulur', () => {
    expect(filterHistory(all, 'alpha', 'all')).toEqual([raw]);
  });
  it('kontrol gerekenleri ayırır', () => {
    expect(filterHistory(all, '', 'review')).toEqual([flagged]);
    expect(filterHistory(all, 'report', 'review')).toEqual([]);
  });
  it('çeviri filtresi aynı dil kayıtlarını dışarıda bırakır', () => {
    expect(filterHistory(all, '', 'tr-to-en')).toEqual([istanbul, isparta, raw, flagged]);
    expect(filterHistory(all, '', 'same-language')).toEqual([same]);
  });
  it('yalnızca boşluk içeren arama her şeyi gösterir', () => {
    expect(filterHistory(all, '   ', 'all')).toEqual(all);
    expect(filterHistory(all, '  istanbul ', 'all')).toEqual([istanbul]);
  });
});

describe('Geçmiş özeti', () => {
  it('kelime ve dakikayı yalnızca görünen kayıtlardan sayar', () => {
    const long = entry({
      finalText: 'Summarize this report in five bullet points.',
      audioDurationMs: 30000,
    });
    const flagged = entry({
      finalText: 'Pay 300 dollars',
      needsReview: true,
      audioDurationMs: 6000,
    });
    const all = [long, flagged];
    expect(historyTotals(all)).toEqual({ words: 10, minutes: 0.6 });
    expect(historyTotals(filterHistory(all, '', 'review'))).toEqual({ words: 3, minutes: 0.1 });
    expect(historyTotals([])).toEqual({ words: 0, minutes: 0 });
  });
  it('boş metni kelime olarak saymaz', () => {
    expect(historyTotals([entry({ finalText: '  ' })]).words).toBe(0);
  });
});

describe('Görünenleri kopyalama', () => {
  it('metinleri boş satırla birleştirir', () => {
    expect(joinTakes([entry({ finalText: 'a' }), entry({ finalText: 'b' })])).toBe('a\n\nb');
    expect(joinTakes([])).toBe('');
  });
});

describe('İsteme ekleme', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('çift tıklamada aynı kaydı ikinci kez eklemez', () => {
    vi.useFakeTimers();
    const seen: string[][] = [];
    const hold = createAddHold((ids) => seen.push([...ids]));
    expect(hold('a')).toBe(true);
    expect(hold('a')).toBe(false);
    vi.advanceTimersByTime(ADDED_MS - 1);
    expect(hold('a')).toBe(false);
    expect(seen).toEqual([['a']]);
    vi.advanceTimersByTime(1);
    expect(seen.at(-1)).toEqual([]);
    expect(hold('a')).toBe(true);
  });
  it('her kaydın eklendi işaretini kendi süresince tutar', () => {
    vi.useFakeTimers();
    let shown: string[] = [];
    const hold = createAddHold((ids) => (shown = [...ids]));
    hold('a');
    vi.advanceTimersByTime(100);
    hold('b');
    expect(shown).toEqual(['a', 'b']);
    vi.advanceTimersByTime(ADDED_MS - 101);
    expect(shown).toEqual(['a', 'b']);
    vi.advanceTimersByTime(1);
    expect(shown).toEqual(['b']);
    vi.advanceTimersByTime(100);
    expect(shown).toEqual([]);
  });
});
