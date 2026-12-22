import { GPU_WHISPER, TRANSLATOR } from '../../../shared/types';
import { getModelSpec } from '../../../shared/models';
import { NO_USAGE, type UsageStats } from '../../../shared/stats';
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
import { Dictionary } from './Dictionary';
import { HistoryList } from './HistoryList';
import { Snippets } from './Snippets';
import { ModelManager } from './ModelManager';
import { SettingsPanel, type SettingsPanelId } from './SettingsPanel';
import { Icon, Language, Wordmark } from './Ui';

const api = window.sozyaz;
const tabs: AppTabId[] = [
  'history',
  'dictionary',
  'snippets',
  'profiles',
  'dictate',
  'models',
  'settings',
];
// Models and settings sit at the foot of the sidebar.
const MAIN_TABS = 5;

export function App() {
  const [active, setActive] = useState<AppTabId>('history');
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
  const [stats, setStats] = useState<UsageStats>(NO_USAGE);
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
  const [upgrading, setUpgrading] = useState<ModelId[]>([]);
  const t = textFor(settings.uiLanguage);
  const labels = {
    history: t('Ana sayfa', 'Home'),
    dictionary: t('Sözlük', 'Dictionary'),
    snippets: t('Kısa metinler', 'Snippets'),
    profiles: t('Üslup', 'Style'),
    dictate: t('Karalama', 'Scratchpad'),
    models: t('Modeller', 'Models'),
    settings: t('Ayarlar', 'Settings'),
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
    void Promise.all([
      api.getSettings(),
      api.getModels(),
      api.getHistory(),
      api.getCapabilities(),
      api.getStats(),
    ])
      .then(([s, m, h, c, usage]) => {
        if (live) {
          sync(s);
          setModels(m);
          setHistory(h);
          setStats(usage);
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
      api.onStats(setStats),
      api.onSystemChanged(() => void refresh()),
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
                'Hedef uygulama değişti veya algılanamadı. Metin Karalama’da.',
                'The target changed or could not be detected. Your text is in Scratchpad.',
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
                    'Çeviri modeli kullanılamadı. Whisper doğrudan çevirdi.',
                    'The translation model was unavailable. Whisper translated directly.',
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

  async function download(id: ModelId): Promise<boolean> {
    setNotice('');
    setProgress(null);
    setDownloading(id);
    try {
      setModels(await api.downloadModel(id));
      if (id === GPU_WHISPER) await update({ whisperModel: GPU_WHISPER });
      if (id === TRANSLATOR) {
        const latest = await api.getSettings();
        await update({
          translation: 'source',
          profiles: latest.profiles.map((p) => ({ ...p, translation: 'source' })),
        });
      }
      return true;
    } catch {
      setNotice(
        t(
          'İndirme başarısız. Bağlantınızı ve boş disk alanını kontrol edin.',
          'Download failed. Check your connection and free space.',
        ),
      );
      return false;
    } finally {
      setDownloading(null);
    }
  }

  // What this computer is missing for the best result: always the translator, and the speech model
  // for the graphics card when there is a card.
  const wanted = ([TRANSLATOR, ...(caps?.graphics ? [GPU_WHISPER] : [])] as ModelId[]).filter(
    (id) => models.some((m) => m.id === id && !m.downloaded),
  );
  async function upgrade() {
    setUpgrading(wanted);
    for (const id of wanted) if (!(await download(id))) break;
    setUpgrading([]);
  }
  const upgradeProgress = () => {
    const bytes = (id: ModelId) => getModelSpec(id).file?.bytes ?? 0;
    const total = upgrading.reduce((sum, id) => sum + bytes(id), 0);
    const done = upgrading
      .slice(0, Math.max(0, upgrading.indexOf(downloading as ModelId)))
      .reduce((sum, id) => sum + bytes(id), 0);
    const now = progress?.modelId === downloading ? (progress?.loaded ?? 0) : 0;
    return total ? Math.min(100, ((done + now) / total) * 100) : 0;
  };

  const llmReady =
    settings.editor !== 'qwen' ||
    models.some((m) => m.downloaded && m.id === settings.cleanupLlmModel);
  const translatorReady = models.some((m) => m.id === TRANSLATOR && m.downloaded);
  const canTranslateText = models.some((m) => m.kind === 'translation' && m.downloaded);
  const translatorName = (translatorReady ? 'Hy-MT3' : 'OPUS-MT') as string;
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
          <Wordmark live={listening} />
          {[tabs.slice(0, MAIN_TABS), tabs.slice(MAIN_TABS)].map((group, end) => (
            <nav
              key={end}
              className={end ? 'nav-end' : ''}
              aria-label={end ? t('Uygulama', 'App') : t('Ana menü', 'Navigation')}
            >
              {group.map((tab) => (
                <button
                  key={tab}
                  id={'nav-' + tab}
                  aria-current={active === tab ? 'page' : undefined}
                  onClick={() => setActive(tab)}
                  title={
                    labels[tab] +
                    ' · ' +
                    (caps.platform === 'darwin' ? '⌘' : 'Ctrl+') +
                    (tabs.indexOf(tab) + 1)
                  }
                >
                  <Icon name={tab} />
                  {labels[tab]}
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
          ))}
          <div className="side-bottom">
            <div className="side-info">
              <button onClick={() => openTab('settings', 'shortcuts')}>
                {t('Dikte', 'Dictate')} <kbd>{hotkey(settings.hotkey)}</kbd>
              </button>
            </div>
            <div className="side-footer">
              <span>Ege Berk</span>
              <div className="langs" role="group" aria-label="Arayüz dili / Interface language">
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
          <div className={active === 'dictate' ? 'inner studio' : 'inner'}>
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
              <div className={'banner ' + (listening ? 'on-air' : 'working')} role="status">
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
                  translatorReady: canTranslateText,
                  translatorName,
                }}
                installTranslator={async () => void (await download(TRANSLATOR))}
                settings={visible}
                update={editWriting}
                model={whisper?.name ?? 'Whisper'}
                downloading={!!downloading}
                open={openTab}
                forget={() => setResult(null)}
                follow={follow}
                followed={() => setFollow(false)}
              />
            )}
            {active === 'profiles' && (
              <Profiles
                {...{ settings, visible, update, editWriting, busy, caps, llmReady }}
                translatorReady={canTranslateText}
                editing={profileDraft}
                setEditing={setProfileDraft}
              />
            )}
            {active === 'history' && (
              <HistoryList
                {...{ stats, busy, caps }}
                entries={history}
                settings={visible}
                update={editWriting}
                hotkey={hotkey(settings.hotkey)}
                open={openTab}
                refreshCaps={refresh}
                upgrade={
                  wanted.length || upgrading.length
                    ? {
                        start: upgrade,
                        running: upgrading.length > 0,
                        blocked: !!downloading,
                        percent: upgradeProgress(),
                        bytes: (upgrading.length ? upgrading : wanted).reduce(
                          (sum, id) => sum + (getModelSpec(id).file?.bytes ?? 0),
                          0,
                        ),
                        graphics: caps.graphics?.name,
                      }
                    : undefined
                }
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
            {active === 'dictionary' && <Dictionary {...{ settings, update }} />}
            {active === 'snippets' && <Snippets {...{ settings, update }} />}
            {active === 'models' && (
              <ModelManager
                {...{ models, downloading, progress, caps, busy }}
                download={async (id) => void (await download(id))}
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
