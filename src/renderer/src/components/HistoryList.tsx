import React, { useMemo, useState } from 'react';
import type { DictationMode, HistoryEntry } from '../../../shared/types';

interface HistoryListProps {
  entries: HistoryEntry[];
  onDelete: (id: string) => Promise<void>;
  onClearAll: () => Promise<void>;
}

export const HistoryList: React.FC<HistoryListProps> = ({
  entries,
  onDelete,
  onClearAll,
}) => {
  const [query, setQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | DictationMode>('all');
  const [expandedRaw, setExpandedRaw] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (modeFilter !== 'all' && entry.mode !== modeFilter) return false;
      if (!q) return true;
      return (
        entry.finalText.toLowerCase().includes(q) ||
        entry.rawWhisperText.toLowerCase().includes(q)
      );
    });
  }, [entries, modeFilter, query]);

  const handleCopy = async (entry: HistoryEntry) => {
    await window.fisilda.copyToClipboard(entry.finalText);
    setCopiedId(entry.id);
    setTimeout(() => setCopiedId((curr) => (curr === entry.id ? null : curr)), 1400);
  };

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Local Dictation History</h2>
          <p className="card-desc">
            Stored strictly on disk in your local app directory. Inspect raw transcripts alongside cleaned output.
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
                  Confirm Clear All
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setConfirmClear(false)}
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setConfirmClear(true)}
              >
                Clear All
              </button>
            ))}
        </div>
      </div>

      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          type="search"
          className="input-text"
          style={{ flex: 1, minWidth: '220px' }}
          placeholder="Search dictations…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="segmented" role="group" aria-label="Filter dictation mode">
          {(
            [
              ['all', 'All'],
              ['tr-to-en', 'TR → EN'],
              ['same-language', 'Same Lang'],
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
            ? 'No dictations saved yet. Press your global hotkey or use Studio Dictation to create your first entry.'
            : 'No history items match your current filter.'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {filtered.map((entry) => {
            const isExpanded = Boolean(expandedRaw[entry.id]);
            const formattedDate = new Date(entry.createdAt).toLocaleString();

            return (
              <article key={entry.id} className="history-item">
                <div className="history-meta-row">
                  <div className="history-badges">
                    <span
                      className={`pill-tag ${entry.mode === 'tr-to-en' ? 'active' : ''}`}
                    >
                      {entry.mode === 'tr-to-en' ? 'TR → EN' : `SAME (${entry.spokenLanguage.toUpperCase()})`}
                    </span>
                    <span className="pill-tag">
                      {entry.durationMs}ms · {entry.usedLlm ? 'Qwen + Rules' : 'Smart Rules'}
                    </span>
                    <span className="pill-tag">
                      {entry.pasted ? `Pasted (${entry.pasteMethod})` : entry.pasteMethod}
                    </span>
                    <span className="model-meta">{formattedDate}</span>
                  </div>

                  <div style={{ display: 'flex', gap: '6px' }}>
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
                        {isExpanded ? 'Hide Raw' : 'View Raw'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void handleCopy(entry)}
                    >
                      {copiedId === entry.id ? 'Copied!' : 'Copy'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => void onDelete(entry.id)}
                    >
                      Delete
                    </button>
                  </div>
                </div>

                <p className="history-text">{entry.finalText}</p>

                {isExpanded && (
                  <p className="history-raw">
                    <strong>Raw Whisper:</strong> {entry.rawWhisperText}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
