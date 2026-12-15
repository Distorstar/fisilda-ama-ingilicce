import React, { useMemo, useState } from 'react';
import type { DictationMode, HistoryEntry } from '../../../shared/types';

interface HistoryListProps {
  entries: HistoryEntry[];
  onInsertToScratchpad: (text: string) => void;
  onDelete: (id: string) => Promise<void>;
  onClearAll: () => Promise<void>;
}

const SPOKEN_SHORT: Record<HistoryEntry['spokenLanguage'], string> = {
  turkish: 'TR',
  english: 'EN',
  auto: 'OTO',
};

function formatPasteLabel(entry: HistoryEntry): string {
  if (entry.pasted) {
    return `Yapıştırıldı (${entry.pasteMethod})`;
  }
  if (entry.pasteMethod === 'studio-scratchpad') {
    return 'Stüdyo Alanı';
  }
  if (entry.pasteMethod === 'clipboard-only') {
    return 'Panoya Kopyalandı';
  }
  return entry.pasteMethod;
}

export const HistoryList: React.FC<HistoryListProps> = ({
  entries,
  onInsertToScratchpad,
  onDelete,
  onClearAll,
}) => {
  const [query, setQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | DictationMode>('all');
  const [expandedRaw, setExpandedRaw] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const stats = useMemo(() => {
    let totalWords = 0;
    let totalAudioMs = 0;
    for (const e of entries) {
      totalWords += e.finalText.split(/\s+/).filter(Boolean).length;
      totalAudioMs += e.audioDurationMs || 0;
    }
    return {
      count: entries.length,
      totalWords,
      totalMinutes: (totalAudioMs / 60000).toFixed(1),
    };
  }, [entries]);

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('tr-TR');
    return entries.filter((entry) => {
      if (modeFilter !== 'all' && entry.mode !== modeFilter) return false;
      if (!q) return true;
      return (
        entry.finalText.toLocaleLowerCase('tr-TR').includes(q) ||
        entry.rawWhisperText.toLocaleLowerCase('tr-TR').includes(q)
      );
    });
  }, [entries, modeFilter, query]);

  const handleCopy = async (entry: HistoryEntry) => {
    await window.fisilda.copyToClipboard(entry.finalText);
    setCopiedId(entry.id);
    setTimeout(() => setCopiedId((curr) => (curr === entry.id ? null : curr)), 1400);
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h2 className="page-title">Dikte Geçmişi</h2>
          <p className="page-subtitle">
            Yalnızca bilgisayarınızdaki yerel veri dizininde saklanır. Kopyalayabilir, ham Whisper çıktısını inceleyebilir veya Stüdyo alanına aktarabilirsiniz.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          {entries.length > 0 &&
            (confirmClear ? (
              <>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => {
                    setConfirmClear(false);
                    void onClearAll();
                  }}
                >
                  Temizlemeyi Onayla
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setConfirmClear(false)}
                >
                  Vazgeç
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setConfirmClear(true)}
              >
                Tümünü Temizle
              </button>
            ))}
        </div>
      </div>

      {entries.length > 0 && (
        <div className="diag-grid">
          <div className="diag-item">
            <span className="diag-key">Kayıtlı Dikte</span>
            <span className="diag-val">{stats.count}</span>
          </div>
          <div className="diag-item">
            <span className="diag-key">Toplam Kelime</span>
            <span className="diag-val">{stats.totalWords.toLocaleString('tr-TR')}</span>
          </div>
          <div className="diag-item">
            <span className="diag-key">Kaydedilen Ses Süresi</span>
            <span className="diag-val">{stats.totalMinutes} dk</span>
          </div>
        </div>
      )}

      <section className="card">
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="search"
            className="input-text"
            style={{ flex: 1, minWidth: '220px' }}
            placeholder="Dikte geçmişinde ara…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="segmented" role="group" aria-label="Dikte moduna göre filtrele">
            {(
              [
                ['all', 'Tümü'],
                ['tr-to-en', 'TR → EN'],
                ['same-language', 'Aynı Dil'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`segmented-btn ${modeFilter === val ? 'active' : ''}`}
                onClick={() => setModeFilter(val)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            {entries.length === 0
              ? 'Henüz kayıtlı dikte yok. İlk kaydınızı oluşturmak için herhangi bir yerde Ctrl + Alt kısayolunu kullanın veya Dikte Stüdyosu’ndan başlatın.'
              : 'Mevcut arama filtrenizle eşleşen dikte kaydı bulunamadı.'}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {filtered.map((entry) => {
              const isExpanded = Boolean(expandedRaw[entry.id]);
              const formattedDate = new Date(entry.createdAt).toLocaleString('tr-TR');
              const audioSec = entry.audioDurationMs
                ? `${(entry.audioDurationMs / 1000).toFixed(1)} sn ses → `
                : '';

              return (
                <article key={entry.id} className="history-item">
                  <div className="history-meta-row">
                    <div className="history-badges">
                      <span
                        className={`pill-tag ${entry.mode === 'tr-to-en' ? 'active' : ''}`}
                      >
                        {entry.mode === 'tr-to-en'
                          ? 'TR → EN'
                          : `AYNI DİL (${SPOKEN_SHORT[entry.spokenLanguage]})`}
                      </span>
                      <span className="pill-tag">
                        {audioSec}
                        {entry.durationMs} ms · {entry.usedLlm ? 'Qwen + Kurallar' : 'Akıllı Kurallar'}
                      </span>
                      <span className="pill-tag">{formatPasteLabel(entry)}</span>
                      <span className="model-meta">{formattedDate}</span>
                    </div>

                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      {entry.rawWhisperText && entry.rawWhisperText !== entry.finalText && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            setExpandedRaw((prev) => ({
                              ...prev,
                              [entry.id]: !isExpanded,
                            }))
                          }
                        >
                          {isExpanded ? 'Ham Metni Gizle' : 'Ham Metin'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onInsertToScratchpad(entry.finalText)}
                        title="Stüdyo dikte alanına aktar"
                      >
                        Stüdyoya Aktar
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => void handleCopy(entry)}
                      >
                        {copiedId === entry.id ? 'Kopyalandı!' : 'Kopyala'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => void onDelete(entry.id)}
                      >
                        Sil
                      </button>
                    </div>
                  </div>

                  <p className="history-text">{entry.finalText}</p>

                  {isExpanded && (
                    <p className="history-raw">
                      <strong>Ham Whisper:</strong> {entry.rawWhisperText}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
};
