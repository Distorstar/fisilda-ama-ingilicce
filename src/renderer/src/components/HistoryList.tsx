import { Fragment, useContext, useState } from 'react';
import {
  createAddHold,
  filterHistory,
  groupByDay,
  joinTakes,
  type HistoryDay,
  type HistoryFilter,
} from '../../../shared/history';
import type { HistoryEntry } from '../../../shared/types';
import { modeLabel } from '../../../shared/text';
import { Copy, Icon, Language, useText } from './Ui';
import '../styles/history.css';

interface Props {
  entries: HistoryEntry[];
  save: boolean;
  insert: (text: string) => void;
  openStudio: () => void;
  remove: (id: string) => Promise<void>;
  clear: () => Promise<void>;
}

const initial: { query: string; filter: HistoryFilter } = { query: '', filter: 'all' };
// Outlives the component so a search survives trips to Studio and back.
let remembered = initial;

export function HistoryList({ entries, save, insert, openStudio, remove, clear }: Props) {
  const t = useText();
  const uiLanguage = useContext(Language);
  const [query, setQuery] = useState(remembered.query);
  const [filter, setFilter] = useState(remembered.filter);
  const [confirm, setConfirm] = useState('');
  const [added, setAdded] = useState<ReadonlySet<string>>(() => new Set());
  const [hold] = useState(() => createAddHold(setAdded));
  const [addedCount, setAddedCount] = useState(0);
  const shown = filterHistory(entries, query, filter);
  const narrowed = !!query.trim() || filter !== 'all';
  const unit = entries.length === 1 ? 'entry' : 'entries';
  const count = narrowed
    ? t(
        `${shown.length} / ${entries.length} kayıt`,
        `${shown.length} of ${entries.length} ${unit}`,
      )
    : t(`${entries.length} kayıt`, `${entries.length} ${unit}`);
  const now = new Date();
  const totalWords = entries.reduce((n, e) => n + e.finalText.trim().split(/\s+/).length, 0);
  const duration = entries.reduce((n, e) => n + e.audioDurationMs, 0) / 60000;

  function remember(next: typeof remembered) {
    remembered = next;
    setQuery(next.query);
    setFilter(next.filter);
  }

  function add(e: HistoryEntry) {
    if (!hold(e.id)) return;
    insert(e.finalText);
    setAddedCount((n) => n + 1);
  }

  const dayLabel = (day: HistoryDay) =>
    day.label === 'today'
      ? t('Bugün', 'Today')
      : day.label === 'yesterday'
        ? t('Dün', 'Yesterday')
        : day.date.toLocaleDateString(uiLanguage, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: day.date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
          });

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
              void (all ? clear().then(() => remember(initial)) : remove(id));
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
            {count} ·{' '}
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
              onChange={(e) => remember({ query: e.target.value, filter })}
            />
            <select
              aria-label={t('Mod filtresi', 'Filter by mode')}
              value={filter}
              onChange={(e) => remember({ query, filter: e.target.value as HistoryFilter })}
            >
              <option value="all">{t('Tüm modlar', 'All modes')}</option>
              <option value="tr-to-en">{t('Çeviri', 'Translation')}</option>
              <option value="same-language">{t('Aynı dil', 'Same language')}</option>
              <option value="review">{t('Kontrol gerekenler', 'Needs review')}</option>
            </select>
            <Copy text={joinTakes(shown)} label={t('Görünenleri kopyala', 'Copy shown')} />
          </div>
          {addedCount > 0 && (
            <p role="status" className="history-added">
              {t(
                `${addedCount} kayıt isteme eklendi.`,
                addedCount === 1
                  ? '1 entry added to the prompt.'
                  : `${addedCount} entries added to the prompt.`,
              )}
              <button className="link" onClick={openStudio}>
                {t('Stüdyoya git', 'Go to Studio')}
              </button>
            </p>
          )}
          {!shown.length && (
            <p className="empty">{t('Eşleşen kayıt yok.', 'No matching dictations.')}</p>
          )}
          {groupByDay(shown, now).map((day) => (
            <Fragment key={day.entries[0].id}>
              <h2 className="day">{dayLabel(day)}</h2>
              {day.entries.map((e) => (
                <article className="card" key={e.id}>
                  <div className="row between meta">
                    <span className="row">
                      <span className="badge">
                        {modeLabel({ ...e, uiLanguage, sameLanguageSource: e.spokenLanguage })}
                      </span>
                      {e.needsReview && (
                        <span className="badge review">{t('Kontrol edin', 'Review')}</span>
                      )}
                    </span>
                    <time dateTime={e.createdAt}>
                      {new Date(e.createdAt).toLocaleString(uiLanguage, { timeStyle: 'short' })}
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
                      <button className="flat" onClick={() => add(e)}>
                        <Icon name={added.has(e.id) ? 'check' : 'add'} />
                        <span aria-live="polite">
                          {added.has(e.id)
                            ? t('Eklendi', 'Added')
                            : t('İsteme ekle', 'Add to prompt')}
                        </span>
                      </button>
                      <Copy text={e.finalText} />
                      {erase(e.id)}
                    </div>
                  </div>
                </article>
              ))}
            </Fragment>
          ))}
        </>
      )}
    </>
  );
}
