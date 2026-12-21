import { TRANSLATOR } from '../../../shared/types';
import { Profiles, type ProfileDraft } from './Profiles';
import { effectiveSettings, writingPatch } from '../../../shared/profiles';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { formatAcceleratorForDisplay } from '../../../shared/hotkeys';
import { setupIssues } from '../../../shared/setup';
import { tabShortcutIndex } from '../../../shared/tabs';
import { appendTake, textFor } from '../../../shared/text';
import { reviewLabel } from '../../../shared/review';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type AppTabId,
  type DictationCompletedEvent,
  type DownloadProgressEvent,
  type HistoryEntry,
  type HudPayload,
  type ModelId,
  type ModelStatus,
  type SystemCapabilities,
} from '../../../shared/types';
import { DictateStudio } from './DictateStudio';
import { HistoryList } from './HistoryList';
import { ModelManager } from './ModelManager';
import { SettingsPanel, type SettingsPanelId } from './SettingsPanel';
import { Icon, Language } from './Ui';

const api = window.sozyaz;
const tabs: AppTabId[] = ['dictate', 'history', 'models', 'settings', 'profiles'];

export function App() {
  const [active, setActive] = useState<AppTabId>('dictate');
  const [settingsPanel, setSettingsPanel] = useState<SettingsPanelId>('audio');
  const [profileDraft, setProfileDraft] = useState<ProfileDraft | null>(null);
  const [issue, setIssue] = useState<SystemCapabilities['settingsIssue']>();
  const openTab = (tab: AppTabId, panel?: SettingsPanelId) => {
    if (panel) setSettingsPanel(panel);
    setActive(tab);
  };
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const current = useRef(settings);
  const [models, setModels] = useState<ModelStatus[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [caps, setCaps] = useState<SystemCapabilities | null>(null);
  const platform = useRef<NodeJS.Platform>('linux');
  const focusedAt = useRef(0);
  const [phase, setPhase] = useState<HudPayload['phase']>('idle');
  const [startedAt, setStartedAt] = useState(0);
  const [draft, setDraft] = useState('');
  const [follow, setFollow] = useState(false);
  const [result, setResult] = useState<DictationCompletedEvent | null>(null);
  const [notice, setNotice] = useState('');
  const [failed, setFailed] = useState(false);
  const [downloading, setDownloading] = useState<ModelId | null>(null);
  const [progress, setProgress] = useState<DownloadProgressEvent | null>(null);
  const t = textFor(settings.uiLanguage);
  const labels = {
    dictate: t('Stüdyo', 'Studio'),
    history: t('Geçmiş', 'History'),
    models: t('Modeller', 'Models'),
    settings: t('Ayarlar', 'Settings'),
    profiles: t('Profiller', 'Profiles'),
  };
  const hotkey = (key: string) =>
    formatAcceleratorForDisplay(key, caps?.platform ?? 'linux', settings.uiLanguage);
  const whisper = models.find((m) => m.id === settings.whisperModel);
  const ready = !!whisper?.downloaded;
  const listening = phase === 'listening';
  const busy = listening || phase === 'processing';
  const refresh = useCallback(async () => setCaps(await api.getCapabilities()), []);
  const update = useCallback(async (patch: Partial<AppSettings>) => {
    await api.updateSettings(patch);
  }, []);

  useEffect(() => {
    let live = true;
    function sync(s: AppSettings) {
      if (current.current.uiLanguage !== s.uiLanguage) setNotice('');
      current.current = s;
      setSettings(s);
    }
    const onError = (event: PromiseRejectionEvent) => {
      event.preventDefault();
      setNotice(
        textFor(current.current.uiLanguage)(
          'İşlem tamamlanamadı. Ayarlarınızı kontrol edip tekrar deneyin.',
          'Action failed. Check your settings and try again.',
        ),
      );
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      const { code, ctrlKey, metaKey, altKey, shiftKey } = event;
      const altGraph = event.getModifierState('AltGraph');
      const index = tabShortcutIndex(
        { code, ctrlKey, metaKey, altKey, shiftKey, altGraph },
        platform.current,
      );
      if (index !== null) {
        event.preventDefault();
        setActive(tabs[index]);
      }
    };
    const onFocus = () => {
      if (Date.now() - focusedAt.current < 2000) return;
      focusedAt.current = Date.now();
      void refresh();
    };
    window.addEventListener('unhandledrejection', onError);
    window.addEventListener('keydown', onKey);
    window.addEventListener('focus', onFocus);
    void Promise.all([api.getSettings(), api.getModels(), api.getHistory(), api.getCapabilities()])
      .then(([s, m, h, c]) => {
        if (live) {
          sync(s);
          setModels(m);
          setHistory(h);
          setCaps(c);
          setIssue(c.settingsIssue);
        }
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    const unsubs = [
      api.onSettingsChanged((s) => {
        sync(s);
        void refresh();
        void api.getModels().then(setModels);
      }),
      api.onHistoryChanged(setHistory),
      api.onNavigateTab(setActive),
      api.onModelProgress(setProgress),
      api.onHudState((h) => {
        setPhase(h.phase);
        setStartedAt(h.startedAt ?? 0);
        if (h.phase === 'listening') setNotice(h.partial ? '… ' + h.partial.slice(-120) : '');
        if (h.phase === 'idle' || h.phase === 'processing')
          setNotice((old) => (old.startsWith('… ') ? '' : old));
        if (h.phase === 'error' && h.message) setNotice(h.message);
      }),
      api.onDictationResult((r) => {
        void refresh();
        if (!r.finalText) {
          setNotice(r.emptyReason ?? '');
          return;
        }
        const translate = textFor(current.current.uiLanguage);
        setNotice(
          r.focusLost
            ? translate(
                'Hedef uygulama değişti veya algılanamadı. Metin stüdyoda.',
                'The target changed or could not be detected. Your text is in Studio.',
              )
            : r.needsReview
              ? r.review?.length
                ? reviewLabel(r.review[0].reason, current.current.uiLanguage) +
                  '. ' +
                  translate(
                    'Yapıştırmadan önce son dikteyi kontrol edin.',
                    'Review the last dictation before pasting.',
                  )
                : translate(
                    'Çeviride bir ayrıntı değişmiş olabilir. Yapıştırmadan önce son dikteyi kontrol edin.',
                    'A detail may have changed in translation. Review the last dictation before pasting.',
                  )
              : r.directFallback
                ? translate(
                    'OPUS-MT kullanılamadı. Whisper doğrudan çevirdi.',
                    'OPUS-MT was unavailable. Whisper translated directly.',
                  )
                : r.editorFallback
                  ? translate(
                      'Düzenleyici kullanılamadı veya metnin anlamı değişti. Kurallar uygulandı.',
                      'The editor was unavailable or changed a protected detail. Kept rule-based cleanup.',
                    )
                  : '',
        );
        setResult(r);
        if (r.source === 'studio-test' || r.pasteMethod === 'studio-scratchpad') {
          setDraft((prev) => appendTake(prev, r.finalText, current.current.paragraph));
        }
      }),
    ];
    return () => {
      live = false;
      unsubs.forEach((fn) => fn());
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('unhandledrejection', onError);
    };
  }, [refresh]);
  useEffect(() => {
    if (caps) platform.current = caps.platform;
  }, [caps]);
  useEffect(() => {
    document.documentElement.lang = settings.uiLanguage;
    document.title = 'Sözyaz · ' + labels[active];
  }, [active, settings.uiLanguage]);
  // A layout effect, so Studio's own passive effects can still scroll its editor into view.
  useLayoutEffect(() => {
    document.querySelector('main')?.scrollTo(0, 0);
  }, [active]);
  useEffect(() => {
    if (!busy) return;
    const abort = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void api.cancelDictation();
    };
    window.addEventListener('keydown', abort);
    return () => window.removeEventListener('keydown', abort);
  }, [busy]);

  async function download(id: ModelId) {
    setNotice('');
    setProgress(null);
    setDownloading(id);
    try {
      setModels(await api.downloadModel(id));
      if (id === TRANSLATOR) {
        const latest = await api.getSettings();
        if (latest.profileId === settings.profileId)
          await update(writingPatch(latest, { translation: 'source' }));
      }
    } catch {
      setNotice(
        t(
          'İndirme başarısız. Bağlantınızı ve boş disk alanını kontrol edin.',
          'Download failed. Check your connection and free space.',
        ),
      );
    } finally {
      setDownloading(null);
    }
  }

  const llmReady =
    settings.editor !== 'qwen' ||
    models.some((m) => m.downloaded && m.id === settings.cleanupLlmModel);
  const translatorReady = models.some((m) => m.kind === 'translation' && m.downloaded);
  const visible = effectiveSettings(settings);
  const editWriting = (patch: Partial<AppSettings>) => update(writingPatch(settings, patch));
  const needsSetup = !!caps && setupIssues(caps, visible).length > 0;
  const dot = (kind: 'warn' | 'live', label: string) => (
    <i className={'dot ' + kind} role="img" aria-label={label} title={label} />
  );
  if (!caps)
    return (
      <div className="loading" role="status">
        Sözyaz{' '}
        {failed ? (
          <button className="btn" onClick={() => location.reload()}>
            Tekrar dene / Retry
          </button>
        ) : (
          '…'
        )}
      </div>
    );
  return (
    <Language.Provider value={settings.uiLanguage}>
      <div className="layout">
        <aside>
          <div className="brand">
            <span className="mark" aria-hidden="true">
              {[10, 20, 27, 17, 9].map((h) => (
                <i key={h} style={{ height: h }} />
              ))}
            </span>
            Sözyaz
          </div>
          <nav aria-label={t('Ana menü', 'Navigation')}>
            {tabs.map((tab, i) => (
              <button
                key={tab}
                id={'nav-' + tab}
                aria-current={active === tab ? 'page' : undefined}
                onClick={() => setActive(tab)}
                title={labels[tab] + ' · ' + (caps.platform === 'darwin' ? '⌘' : 'Ctrl+') + (i + 1)}
              >
                <Icon name={tab} />
                {labels[tab]}
                {tab === 'history' && history.length > 0 && <small>{history.length}</small>}
                {tab === 'models' &&
                  (!ready || downloading) &&
                  dot(
                    'warn',
                    downloading
                      ? t('İndiriliyor', 'Downloading')
                      : t('Model gerekli', 'Model required'),
                  )}
                {tab === 'dictate' &&
                  busy &&
                  dot(
                    'live',
                    listening ? t('Dinleniyor', 'Listening') : t('İşleniyor', 'Processing'),
                  )}
                {tab === 'profiles' &&
                  profileDraft &&
                  active !== 'profiles' &&
                  dot('warn', t('Kaydedilmemiş profil', 'Unsaved profile'))}
                {tab === 'dictate' &&
                  !busy &&
                  needsSetup &&
                  active !== 'dictate' &&
                  dot('warn', t('Kurulum eksik', 'Setup incomplete'))}
              </button>
            ))}
          </nav>
          <div className="side-bottom">
            <div className="side-info">
              <div className="eyebrow">{t('Kısayollar', 'Shortcuts')}</div>
              <button onClick={() => openTab('settings', 'shortcuts')}>
                {t('Dikte', 'Dictate')} <kbd>{hotkey(settings.hotkey)}</kbd>
              </button>
              <button onClick={() => openTab('settings', 'shortcuts')}>
                {t('Mod', 'Mode')} <kbd>{hotkey(settings.modeSwitchHotkey)}</kbd>
              </button>
            </div>
            <div className="side-footer">
              <span>Ege Berk</span>
              <div
                className="segmented mini"
                role="group"
                aria-label="Arayüz dili / Interface language"
              >
                {(['tr', 'en'] as const).map((lang) => (
                  <button
                    key={lang}
                    lang={lang}
                    aria-pressed={settings.uiLanguage === lang}
                    aria-label={lang === 'tr' ? 'Türkçe' : 'English'}
                    onClick={() => void update({ uiLanguage: lang })}
                  >
                    {lang.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </aside>
        <main>
          <div className="inner">
            {issue && (
              <div className="banner" role="alert" id="settings-issue">
                {
                  {
                    corrupt: t(
                      'Ayar dosyası bozuk olduğu için varsayılan ayarlara dönüldü. Eski dosya settings.json.corrupt adıyla saklandı. Dikte geçmişi kapatıldı; Ayarlar → Gizlilik ve sistem bölümünden yeniden açabilirsiniz.',
                      'Your settings file was damaged, so defaults were restored. The old file was kept as settings.json.corrupt. Dictation history was turned off; you can turn it back on under Settings → Privacy & system.',
                    ),
                    unreadable: t(
                      'Ayar dosyası şu anda okunamıyor. Varsayılan ayarlar kullanılıyor ve dikte geçmişi kapalı. Bu oturumda yaptığınız değişiklikler kaydedilmez. Kayıtlı ayarlarınız silinmedi; Sözyaz’ı yeniden başlatmayı deneyin. Sorun sürerse Ayarlar sekmesindeki Varsayılana dön düğmesiyle yeni bir ayar dosyası başlatın; okunamayan dosya settings.json.corrupt adıyla saklanır.',
                      'Your settings file cannot be read right now. Default settings are in use and dictation history is off. Changes made in this session are not saved. Your saved settings were not deleted; try restarting Sözyaz. If this keeps happening, use Restore defaults in Settings to start a new settings file; the unreadable file is kept as settings.json.corrupt.',
                    ),
                    partial:
                      t(
                        'Kayıtlı ayarların bir bölümü okunamadı; bu ayarlar atlandı veya sıfırlandı. Özgün dosya settings.json.corrupt adıyla saklandı.',
                        'Some saved settings could not be read and were skipped or reset. The original file was kept as settings.json.corrupt.',
                      ) +
                      (settings.saveHistory
                        ? ''
                        : t(
                            ' Dikte geçmişi kapalı; Ayarlar → Gizlilik ve sistem bölümünden açabilirsiniz.',
                            ' Dictation history is off; you can turn it on under Settings → Privacy & system.',
                          )),
                  }[issue]
                }
                {issue !== 'unreadable' && (
                  <button
                    className="flat"
                    aria-label={t('Kapat', 'Dismiss')}
                    onClick={() => setIssue(undefined)}
                  >
                    <Icon name="close" />
                  </button>
                )}
              </div>
            )}
            {notice && (
              <div className="banner" role="alert">
                {notice}
                <button
                  className="flat"
                  aria-label={t('Kapat', 'Dismiss')}
                  onClick={() => setNotice('')}
                >
                  <Icon name="close" />
                </button>
              </div>
            )}
            {busy && active !== 'dictate' && (
              <div className="banner" role="status">
                {listening ? t('Dinleniyor…', 'Listening…') : t('İşleniyor…', 'Processing…')}
                <div className="row">
                  <button className="btn" onClick={() => void api.cancelDictation()}>
                    {t('İptal', 'Cancel')}
                  </button>
                  {listening && (
                    <button className="btn primary" onClick={() => void api.stopDictation()}>
                      {t('Bitir', 'Finish')}
                    </button>
                  )}
                </div>
              </div>
            )}
            {active === 'dictate' && (
              <DictateStudio
                {...{
                  draft,
                  setDraft,
                  result,
                  phase,
                  startedAt,
                  caps,
                  ready,
                  llmReady,
                  translatorReady,
                }}
                installTranslator={() => download(TRANSLATOR)}
                settings={visible}
                update={editWriting}
                model={whisper?.name ?? 'Whisper'}
                downloading={!!downloading}
                open={openTab}
                forget={() => setResult(null)}
                follow={follow}
                followed={() => setFollow(false)}
                refreshCaps={refresh}
              />
            )}
            {active === 'profiles' && (
              <Profiles
                {...{ settings, update, busy, caps, llmReady, translatorReady }}
                editing={profileDraft}
                setEditing={setProfileDraft}
              />
            )}
            {active === 'history' && (
              <HistoryList
                entries={history}
                save={settings.saveHistory}
                insert={(text) => {
                  setDraft((prev) => appendTake(prev, text, true));
                  setFollow(true);
                }}
                openStudio={() => setActive('dictate')}
                remove={async (id) => {
                  await api.deleteHistoryItem(id);
                  if (result?.entry?.id === id) setResult(null);
                }}
                clear={async () => {
                  await api.clearHistory();
                  setResult(null);
                }}
              />
            )}
            {active === 'models' && (
              <ModelManager
                {...{ models, downloading, progress, download, caps, busy }}
                settings={visible}
                update={editWriting}
                remove={async (id) => setModels(await api.deleteModel(id))}
              />
            )}
            {active === 'settings' && (
              <SettingsPanel
                busy={busy}
                panel={settingsPanel}
                onPanel={setSettingsPanel}
                settings={settings}
                capabilities={caps}
                onUpdateSettings={update}
                onRefreshCapabilities={refresh}
                onResetSettings={async () => {
                  await api.resetSettings();
                  const c = await api.getCapabilities();
                  setCaps(c);
                  setIssue((old) => (old === 'unreadable' ? c.settingsIssue : old));
                }}
              />
            )}
          </div>
        </main>
      </div>
    </Language.Provider>
  );
}
