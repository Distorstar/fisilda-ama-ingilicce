import { Fragment, useContext, useState } from 'react';
import {
  createAddHold,
  filterHistory,
  groupByDay,
  historyTotals,
  joinTakes,
  type HistoryDay,
  type HistoryFilter,
} from '../../../shared/history';
import type {
  AppSettings,
  AppTabId,
  HistoryEntry,
  SystemCapabilities,
} from '../../../shared/types';
import { streak, wordsPerMinute, type UsageStats } from '../../../shared/stats';
import { setupIssues } from '../../../shared/setup';
import type { SettingsPanelId } from './SettingsPanel';
import { SetupCard } from './SetupCard';
import { modeLabel } from '../../../shared/text';
import { Copy, Icon, Language, useText } from './Ui';

interface Upgrade {
  start: () => Promise<void>;
  running: boolean;
  blocked: boolean;
  percent: number;
  bytes: number;
  /** Name of the graphics card, when there is one to use. */
  graphics?: string;
}

interface Props {
  stats: UsageStats;
  settings: AppSettings;
  update: (patch: Partial<AppSettings>) => Promise<void>;
  busy: boolean;
  caps: SystemCapabilities;
  hotkey: string;
  open: (tab: AppTabId, panel?: SettingsPanelId) => void;
  refreshCaps: () => Promise<void>;
  /** Missing once the better translator is installed. */
  upgrade?: Upgrade;
  entries: HistoryEntry[];
  save: boolean;
  insert: (text: string) => void;
  openStudio: () => void;
  remove: (id: string) => Promise<void>;
  clear: () => Promise<void>;
}

const initial: { query: string; filter: HistoryFilter } = {
  query: '',
  filter: 'all',
};
// Outlives the component so a search survives trips to Studio and back.
let remembered = initial;

function UpgradeCard({ start, running, blocked, percent: exact, bytes, graphics }: Upgrade) {
  const t = useText();
  const percent = Math.floor(exact);
  const size = (language: 'tr' | 'en') =>
    (bytes / 1e9).toLocaleString(language, { maximumFractionDigits: 1 }) + ' GB';
  return (
    <section className="hero new" id="upgrade">
      <h2>
        {graphics ? (
          <>
            {t('Ekran kartınız', 'Put your graphics card')}{' '}
            <em>{t('işe koyulsun.', 'to work.')}</em>
          </>
        ) : (
          <>
            {t('Teknik terimler', 'Technical terms,')}{' '}
            <em>{t('doğru yazılsın.', 'written right.')}</em>
          </>
        )}
      </h2>
      <p>
        {graphics
          ? t(
              `${graphics} bulundu. Ekran kartı için hazırlanmış konuşma ve çeviri modellerini bir kez indirin (${size('tr')}). Metin çok daha çabuk yazılır, teknik terimler doğru çıkar. Her şey cihazınızda kalır.`,
              `Found ${graphics}. Download the speech and translation models made for graphics cards once (${size('en')}). Text appears much sooner and technical terms come out right. Everything stays on your device.`,
            )
          : t(
              `Hy-MT3 çeviri modelini bir kez indirin (${size('tr')}). Sözyaz önce Türkçenizi yazıya döker, sonra ne istediğinizi bozmadan İngilizceye çevirir. Her şey cihazınızda kalır.`,
              `Download the Hy-MT3 translation model once (${size('en')}). Sözyaz then writes down your Turkish first and turns it into English without changing what you asked for. Everything stays on your device.`,
            )}
      </p>
      {running ? (
        <div role="status">
          {percent > 0 && percent < 100 ? <progress max={100} value={percent} /> : <progress />}
          <p>
            {percent >= 100
              ? t('Doğrulanıyor…', 'Verifying…')
              : t(`İndiriliyor… %${percent}`, `Downloading… ${percent}%`)}
          </p>
        </div>
      ) : (
        <div className="row">
          <button className="btn primary" disabled={blocked} onClick={() => void start()}>
            {t('İndir ve kullan', 'Download and use')}
          </button>
        </div>
      )}
    </section>
  );
}

export function HistoryList({
  stats,
  settings,
  update,
  busy,
  caps,
  hotkey,
  open,
  refreshCaps,
  upgrade,
  entries,
  save,
  insert,
  openStudio,
  remove,
  clear,
}: Props) {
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
    ? t(`${shown.length} / ${entries.length} kayıt`, `${shown.length} of ${entries.length} ${unit}`)
    : t(`${entries.length} kayıt`, `${entries.length} ${unit}`);
  const now = new Date();
  const { words: totalWords, minutes: duration } = historyTotals(shown);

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
      <button className="flat red" onClick={() => setConfirm(id)}>
        {all ? t('Tümünü sil', 'Delete all') : t('Sil', 'Delete')}
      </button>
    );
  }

  const hour = now.getHours();
  const greeting =
    hour < 5 || hour >= 18
      ? t('İyi akşamlar', 'Good evening')
      : hour < 12
        ? t('Günaydın', 'Good morning')
        : t('İyi günler', 'Good afternoon');
  const issues = setupIssues(caps, settings);
  const days = streak(stats, now);
  const pace = wordsPerMinute(stats);
  const translating = settings.mode === 'tr-to-en';

  return (
    <>
      <header>
        <h1>{greeting}</h1>
        {stats.words > 0 && (
          <div className="stats">
            <span>
              <b>{days}</b> {t('gün üst üste', days === 1 ? 'day streak' : 'day streak')}
            </span>
            <span>
              <b>{stats.words.toLocaleString(uiLanguage)}</b> {t('kelime', 'words')}
            </span>
            {pace > 0 && (
              <span>
                <b>{pace}</b> {t('kelime/dk', 'words/min')}
              </span>
            )}
          </div>
        )}
      </header>
      {issues.length > 0 && (
        <SetupCard {...{ issues, caps, settings, open }} refresh={refreshCaps} />
      )}
      {upgrade && (translating || upgrade.graphics) && <UpgradeCard {...upgrade} />}
      {!entries.length && (
        <section className="hero">
          <h2>
            {t('Siz konuşun,', 'You talk.')} <em>{t('Sözyaz yazsın.', 'Sözyaz writes.')}</em>
          </h2>
          <p>
            {t('İmleci herhangi bir uygulamaya koyun, ', 'Put the cursor in any app, hold ')}
            <kbd>{hotkey}</kbd>
            {t(
              ' tuşlarını basılı tutup konuşun. Bırakınca metin oraya yazılır.',
              ' and speak. Let go and the text appears there.',
            )}
          </p>
          <div className="row">
            <button className="btn primary" onClick={openStudio}>
              {t('Karalamada dene', 'Try it in Scratchpad')}
            </button>
          </div>
        </section>
      )}
      <div className="finder">
        <div className="segmented" role="group" aria-label={t('Dikte modu', 'Dictation mode')}>
          <button
            disabled={busy}
            aria-pressed={translating}
            onClick={() => void update({ mode: 'tr-to-en' })}
          >
            {t('Türkçe', 'Turkish')}
            <Icon name="arrow" />
            {t('İngilizce', 'English')}
          </button>
          <button
            disabled={busy}
            aria-pressed={!translating}
            onClick={() => void update({ mode: 'same-language' })}
          >
            {t('Aynı dil', 'Same language')}
          </button>
        </div>
        {entries.length > 0 && (
          <>
            <input
              type="search"
              placeholder={t('Ara…', 'Search…')}
              aria-label={t('Ara', 'Search')}
              value={query}
              onChange={(e) => remember({ query: e.target.value, filter })}
            />
            <select
              aria-label={t('Filtre', 'Filter')}
              value={filter}
              onChange={(e) => remember({ query, filter: e.target.value as HistoryFilter })}
            >
              <option value="all">{t('Tüm kayıtlar', 'All entries')}</option>
              <option value="tr-to-en">{t('Çeviri', 'Translation')}</option>
              <option value="same-language">{t('Aynı dil', 'Same language')}</option>
              <option value="review">{t('Kontrol edilecekler', 'Needs review')}</option>
            </select>
          </>
        )}
      </div>
      {!save && (
        <p className="banner">
          {t(
            'Geçmiş kapalı. Yeni metinler kaydedilmez.',
            'History is off. New transcripts will not be stored.',
          )}
        </p>
      )}
      {entries.length > 0 && (
        <>
          <div className="row between wrap">
            <p className="meta">
              {count} · {totalWords.toLocaleString(uiLanguage)}{' '}
              {t('kelime', totalWords === 1 ? 'word' : 'words')} ·{' '}
              {duration.toLocaleString(uiLanguage, { maximumFractionDigits: 1 })} {t('dk', 'min')}
            </p>
            <div className="row">
              <Copy text={joinTakes(shown)} label={t('Görünenleri kopyala', 'Copy shown')} plain />
              {erase('all')}
            </div>
          </div>
          {!shown.length && (
            <p className="empty">{t('Eşleşen kayıt yok.', 'No matching dictations.')}</p>
          )}
          {groupByDay(shown, now).map((day) => (
            <Fragment key={day.entries[0].id}>
              <h2 className="day">{dayLabel(day)}</h2>
              <div className="takes">
                {day.entries.map((e) => (
                  <article className="card" key={e.id}>
                    <time className="meta" dateTime={e.createdAt}>
                      {new Date(e.createdAt).toLocaleString(uiLanguage, { timeStyle: 'short' })}
                    </time>
                    <div className="entry">
                      <div className="transcript">
                        {e.needsReview && (
                          <>
                            <mark>{t('Kontrol edin', 'Review')}</mark>{' '}
                          </>
                        )}
                        {e.finalText}
                      </div>
                      <span className="meta">
                        {modeLabel({ ...e, uiLanguage, sameLanguageSource: e.spokenLanguage })} ·{' '}
                        {e.pasted
                          ? t('Yapıştırıldı', 'Pasted')
                          : e.pasteMethod === 'clipboard-only'
                            ? t('Panoya kopyalandı', 'Copied')
                            : t('Karalama', 'Scratchpad')}
                      </span>
                      {e.rawWhisperText !== e.finalText && (
                        <details>
                          <summary>{t('Söylediğim hâli', 'What I said')}</summary>
                          <p>{e.rawWhisperText}</p>
                          <Copy text={e.rawWhisperText} plain />
                        </details>
                      )}
                    </div>
                    <div className="actions">
                      <button className="flat" onClick={() => add(e)}>
                        <span aria-live="polite">
                          {added.has(e.id)
                            ? t('Eklendi', 'Added')
                            : t('Karalamaya ekle', 'Add to scratchpad')}
                        </span>
                      </button>
                      <Copy text={e.finalText} plain />
                      {erase(e.id)}
                    </div>
                  </article>
                ))}
              </div>
            </Fragment>
          ))}
          {addedCount > 0 && (
            <p role="status" className="history-added">
              {t(
                `${addedCount} kayıt karalamaya eklendi.`,
                addedCount === 1
                  ? '1 entry added to the scratchpad.'
                  : `${addedCount} entries added to the scratchpad.`,
              )}
              <button className="link" onClick={openStudio}>
                {t('Karalamayı aç', 'Open Scratchpad')}
              </button>
            </p>
          )}
        </>
      )}
    </>
  );
}
