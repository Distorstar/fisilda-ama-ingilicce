import { useContext, useState } from 'react';
import type { HistoryEntry } from '../../../shared/types';
import { modeLabel } from '../../../shared/text';
import { Copy, Icon, Language, useText } from './Ui';

interface Props {
  entries: HistoryEntry[];
  save: boolean;
  insert: (text: string) => void;
  remove: (id: string) => Promise<void>;
  clear: () => Promise<void>;
}
export function HistoryList({ entries, save, insert, remove, clear }: Props) {
  const t = useText();
  const uiLanguage = useContext(Language);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [confirm, setConfirm] = useState('');
  const q = query.trim();
  const matches = (value: string) =>
    ['tr', 'en'].some((locale) =>
      value.toLocaleLowerCase(locale).includes(q.toLocaleLowerCase(locale)),
    );
  const shown = entries.filter(
    (e) =>
      (filter === 'all' || filter === e.mode) &&
      (!q || matches(e.finalText) || matches(e.rawWhisperText)),
  );
  const totalWords = entries.reduce((n, e) => n + e.finalText.trim().split(/\s+/).length, 0);
  const duration = entries.reduce((n, e) => n + e.audioDurationMs, 0) / 60000;

  function erase(id: string) {
    const all = id === 'all';
    if (confirm === id)
      return (
        <div className="row">
          <button className="btn" onClick={() => setConfirm('')}>
            {t('Vazgeç', 'Cancel')}
          </button>
          <button
            className="btn danger"
            onClick={() => {
              setConfirm('');
              void (all ? clear() : remove(id));
            }}
          >
            {all
              ? t('Tümünü kalıcı olarak sil', 'Delete all permanently')
              : t('Silmeyi onayla', 'Confirm delete')}
          </button>
        </div>
      );
    return (
      <button
        className="flat red"
        aria-label={all ? t('Tümünü sil', 'Delete all') : t('Sil', 'Delete')}
        onClick={() => setConfirm(id)}
      >
        <Icon name="trash" />
        {all && t('Tümünü sil', 'Delete all')}
      </button>
    );
  }

  return (
    <>
      <header>
        <h1>{t('Dikte geçmişi', 'Dictation history')}</h1>
        {entries.length > 0 && erase('all')}
      </header>
      {!save && (
        <p className="banner">
          {t(
            'Geçmiş kapalı. Yeni metinler kaydedilmez.',
            'History is off. New transcripts will not be stored.',
          )}
        </p>
      )}
      {!entries.length ? (
        <section className="empty">
          <Icon name="history" />
          <h2>{t('Henüz kayıt yok', 'No dictations yet')}</h2>
          <p>
            {t(
              'Geçmiş açıkken son 200 metin burada görünür. Ses kaydedilmez.',
              'With history on, your last 200 transcripts appear here. Audio is not saved.',
            )}
          </p>
        </section>
      ) : (
        <>
          <p className="meta">
            {entries.length} {t('kayıt', entries.length === 1 ? 'entry' : 'entries')} ·{' '}
            {totalWords.toLocaleString(uiLanguage)}{' '}
            {t('kelime', totalWords === 1 ? 'word' : 'words')} ·{' '}
            {duration.toLocaleString(uiLanguage, { maximumFractionDigits: 1 })} {t('dk', 'min')}
          </p>
          <div className="row">
            <input
              type="search"
              placeholder={t('Metinlerde ara…', 'Search transcripts…')}
              aria-label={t('Ara', 'Search')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              aria-label={t('Mod filtresi', 'Filter by mode')}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">{t('Tüm modlar', 'All modes')}</option>
              <option value="tr-to-en">{t('Çeviri', 'Translation')}</option>
              <option value="same-language">{t('Aynı dil', 'Same language')}</option>
            </select>
          </div>
          {!shown.length && (
            <p className="empty">{t('Eşleşen kayıt yok.', 'No matching dictations.')}</p>
          )}
          {shown.map((e) => (
            <article className="card" key={e.id}>
              <div className="row between meta">
                <span className="badge">
                  {modeLabel({ ...e, uiLanguage, sameLanguageSource: e.spokenLanguage })}
                </span>
                <time dateTime={e.createdAt}>
                  {new Date(e.createdAt).toLocaleString(uiLanguage, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </time>
              </div>
              <div className="transcript">{e.finalText}</div>
              {e.rawWhisperText !== e.finalText && (
                <details>
                  <summary>{t('İlk çıktı', 'Original output')}</summary>
                  <p>{e.rawWhisperText}</p>
                </details>
              )}
              <div className="row between wrap">
                <span className="meta">
                  {(e.audioDurationMs / 1000).toLocaleString(uiLanguage, {
                    maximumFractionDigits: 1,
                  })}{' '}
                  {t('sn', 's')} ·{' '}
                  {e.pasted
                    ? t('Yapıştırıldı', 'Pasted')
                    : e.pasteMethod === 'clipboard-only'
                      ? t('Panoya kopyalandı', 'Copied')
                      : t('Stüdyo', 'Studio')}
                </span>
                <div className="row wrap">
                  <button className="flat" onClick={() => insert(e.finalText)}>
                    <Icon name="add" />
                    {t('İsteme ekle', 'Add to prompt')}
                  </button>
                  <Copy text={e.finalText} />
                  {erase(e.id)}
                </div>
              </div>
            </article>
          ))}
        </>
      )}
    </>
  );
}
