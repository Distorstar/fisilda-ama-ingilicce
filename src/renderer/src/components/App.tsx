import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { formatAcceleratorForDisplay } from '../../../shared/hotkeys';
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
import { SettingsPanel } from './SettingsPanel';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<AppTabId>('dictate');
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [models, setModels] = useState<ModelStatus[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [capabilities, setCapabilities] = useState<SystemCapabilities | null>(null);
  const [hudPhase, setHudPhase] = useState<HudPayload['phase']>('idle');
  const [scratchpadText, setScratchpadText] = useState('');
  const [lastResult, setLastResult] = useState<DictationCompletedEvent | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<ModelId | null>(null);
  const [progressByModel, setProgressByModel] = useState<
    Partial<Record<ModelId, DownloadProgressEvent>>
  >({});
  const [modelError, setModelError] = useState<string | null>(null);

  const refreshCapabilities = useCallback(async () => {
    const caps = await window.fisilda.getCapabilities();
    setCapabilities(caps);
  }, []);

  useEffect(() => {
    let mounted = true;
    void Promise.all([
      window.fisilda.getSettings(),
      window.fisilda.getModels(),
      window.fisilda.getHistory(),
      window.fisilda.getCapabilities(),
    ]).then(([s, m, h, c]) => {
      if (!mounted) return;
      setSettings(s);
      setModels(m);
      setHistory(h);
      setCapabilities(c);
      setIsInitialLoading(false);
    });

    const unsubSettings = window.fisilda.onSettingsChanged((next) => {
      setSettings(next);
      void Promise.all([window.fisilda.getModels(), window.fisilda.getCapabilities()]).then(
        ([m, c]) => {
          if (!mounted) return;
          setModels(m);
          setCapabilities(c);
        },
      );
    });

    const unsubHistory = window.fisilda.onHistoryChanged((entries) => {
      setHistory(entries);
    });

    const unsubHud = window.fisilda.onHudState((payload) => {
      setHudPhase(payload.phase);
      if (payload.phase === 'listening') {
        setStatusNotice(null);
      }
    });

    const unsubProgress = window.fisilda.onModelProgress((event) => {
      setProgressByModel((prev) => ({ ...prev, [event.modelId]: event }));
      if (event.status === 'error' && event.message) {
        setModelError(event.message);
      }
    });

    const unsubResult = window.fisilda.onDictationResult((result) => {
      if (!result.finalText) {
        if (result.emptyReason) {
          setStatusNotice(result.emptyReason);
        }
        return;
      }
      setStatusNotice(null);
      setLastResult(result);
      if (result.source === 'studio-test' || result.pasteMethod === 'studio-scratchpad') {
        setScratchpadText((prev) =>
          prev.trim() ? `${prev.trimEnd()} ${result.finalText}` : result.finalText,
        );
      }
    });

    const unsubNavigate = window.fisilda.onNavigateTab((tab) => {
      setActiveTab(tab);
    });

    const onMenuShortcut = (e: KeyboardEvent) => {
      if (
        (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) ||
        ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey)
      ) {
        const tabByDigit: Record<string, AppTabId> = {
          Digit1: 'dictate',
          Digit2: 'history',
          Digit3: 'models',
          Digit4: 'settings',
        };
        const targetTab = tabByDigit[e.code];
        if (targetTab) {
          e.preventDefault();
          setActiveTab(targetTab);
        }
      }
    };
    window.addEventListener('keydown', onMenuShortcut, false);

    return () => {
      mounted = false;
      window.removeEventListener('keydown', onMenuShortcut, false);
      unsubSettings();
      unsubHistory();
      unsubHud();
      unsubProgress();
      unsubResult();
      unsubNavigate();
    };
  }, []);

  const handleUpdateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const next = await window.fisilda.updateSettings(patch);
    setSettings(next);
    const [refreshedModels, refreshedCaps] = await Promise.all([
      window.fisilda.getModels(),
      window.fisilda.getCapabilities(),
    ]);
    setModels(refreshedModels);
    setCapabilities(refreshedCaps);
  }, []);

  const handleResetSettings = useCallback(async () => {
    const next = await window.fisilda.resetSettings();
    setSettings(next);
    const [refreshedModels, refreshedCaps] = await Promise.all([
      window.fisilda.getModels(),
      window.fisilda.getCapabilities(),
    ]);
    setModels(refreshedModels);
    setCapabilities(refreshedCaps);
  }, []);

  const handleDownloadModel = useCallback(async (modelId: ModelId) => {
    setModelError(null);
    setDownloadingId(modelId);
    try {
      const updated = await window.fisilda.downloadModel(modelId);
      setModels(updated);
    } catch (err) {
      setModelError(err instanceof Error ? err.message : String(err));
    } finally {
      setDownloadingId(null);
    }
  }, []);

  const handleDeleteModel = useCallback(async (modelId: ModelId) => {
    setModelError(null);
    try {
      const updated = await window.fisilda.deleteModel(modelId);
      setModels(updated);
    } catch (err) {
      setModelError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const handleActivateModel = useCallback(
    async (model: ModelStatus) => {
      if (model.kind === 'whisper') {
        await handleUpdateSettings({ whisperModel: model.id as AppSettings['whisperModel'] });
      } else {
        await handleUpdateSettings({ cleanupLlmModel: model.id as AppSettings['cleanupLlmModel'] });
      }
    },
    [handleUpdateSettings],
  );

  const platform = capabilities?.platform ?? 'linux';

  const activeWhisperModel = useMemo(
    () => models.find((m) => m.id === settings.whisperModel),
    [models, settings.whisperModel],
  );

  const activeWhisperReady = isInitialLoading || Boolean(activeWhisperModel?.downloaded);

  const activeLlmReady = useMemo(
    () => models.some((m) => m.id === settings.cleanupLlmModel && m.downloaded),
    [models, settings.cleanupLlmModel],
  );

  const hasSystemWarning = Boolean(
    capabilities &&
      (capabilities.hotkeyWarning ||
        (capabilities.platform === 'darwin' && !capabilities.accessibilityTrusted)),
  );

  const isListening = hudPhase === 'listening';
  const isProcessing = hudPhase === 'processing';
  const hotkeyDisplay = formatAcceleratorForDisplay(settings.hotkey, platform);

  const handleSidebarDictateClick = async () => {
    if (isListening) {
      await window.fisilda.stopDictation();
    } else {
      setActiveTab('dictate');
      await window.fisilda.startStudioDictation();
    }
  };

  return (
    <div className="app-layout">
      <aside className="sidebar" aria-label="Uygulama menüsü">
        <div className="sidebar-top">
          <div className="brand">
            <div className="brand-left">
              <div className={`brand-mark ${isListening ? 'listening' : ''}`} aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
              </div>
              <div>
                <h1 className="brand-title">Fısılda</h1>
                <p className="brand-sub">TR → EN Sesli Dikte</p>
              </div>
            </div>
            <span className="offline-pill" title="%100 yerel ONNX çalışma — buluta veri gönderilmez">
              <span className="offline-dot" />
              Yerel
            </span>
          </div>

          <span className="menu-section-label">Menü</span>

          <nav className="sidebar-nav" aria-label="Ana bölümler">
            <button
              type="button"
              id="nav-dictate"
              className={`menu-item ${activeTab === 'dictate' ? 'active' : ''}`}
              onClick={() => setActiveTab('dictate')}
            >
              <span className="menu-item-left">
                <svg className="menu-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <rect x="7" y="2.5" width="6" height="10" rx="3" stroke="currentColor" strokeWidth="1.6" />
                  <path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5M7 17.5h6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
                <span>Dikte Stüdyosu</span>
              </span>
              {isListening && <span className="menu-status-dot warn" title="Kayıt devam ediyor" />}
            </button>

            <button
              type="button"
              id="nav-history"
              className={`menu-item ${activeTab === 'history' ? 'active' : ''}`}
              onClick={() => setActiveTab('history')}
            >
              <span className="menu-item-left">
                <svg className="menu-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.6" />
                  <path d="M10 6.2V10l2.6 1.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>Geçmiş</span>
              </span>
              <span className="menu-item-right">
                {history.length > 0 && <span className="menu-badge">{history.length}</span>}
              </span>
            </button>

            <button
              type="button"
              id="nav-models"
              className={`menu-item ${activeTab === 'models' ? 'active' : ''}`}
              onClick={() => setActiveTab('models')}
            >
              <span className="menu-item-left">
                <svg className="menu-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path d="M3.5 6.5 10 3l6.5 3.5L10 10 3.5 6.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                  <path d="M3.5 10 10 13.5 16.5 10M3.5 13.5 10 17l6.5-3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>Yerel Modeller</span>
              </span>
              <span className="menu-item-right">
                {downloadingId ? (
                  <span className="menu-badge">İnd…</span>
                ) : (
                  <span
                    className={`menu-status-dot ${activeWhisperReady ? '' : 'warn'}`}
                    title={activeWhisperReady ? 'Whisper modeli çevrimdışı hazır' : 'Model kurulumu gerekli'}
                  />
                )}
              </span>
            </button>

            <button
              type="button"
              id="nav-settings"
              className={`menu-item ${activeTab === 'settings' ? 'active' : ''}`}
              onClick={() => setActiveTab('settings')}
            >
              <span className="menu-item-left">
                <svg className="menu-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path d="M4 6h12M4 10h12M4 14h12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  <circle cx="7.5" cy="6" r="1.8" fill="var(--bg-sidebar)" stroke="currentColor" strokeWidth="1.5" />
                  <circle cx="12.5" cy="10" r="1.8" fill="var(--bg-sidebar)" stroke="currentColor" strokeWidth="1.5" />
                  <circle cx="8.5" cy="14" r="1.8" fill="var(--bg-sidebar)" stroke="currentColor" strokeWidth="1.5" />
                </svg>
                <span>Kısayollar ve Sistem</span>
              </span>
              {hasSystemWarning && (
                <span className="menu-status-dot warn" title="Kısayol veya sistem izni kontrolü gerekli" />
              )}
            </button>
          </nav>
        </div>

        <div className="sidebar-dock" aria-label="Hızlı dikte kontrolleri">
          <div className="dock-header">
            <span className="dock-label">Aktif Mod</span>
            <span className="model-meta">
              {formatAcceleratorForDisplay(settings.modeSwitchHotkey, platform)}
            </span>
          </div>

          <div className="dock-mode-toggle" role="group" aria-label="Hızlı mod seçimi">
            <button
              type="button"
              className={`dock-mode-btn tr ${settings.mode === 'tr-to-en' ? 'active' : ''}`}
              onClick={() => void handleUpdateSettings({ mode: 'tr-to-en' })}
            >
              TR → EN
            </button>
            <button
              type="button"
              className={`dock-mode-btn ${settings.mode === 'same-language' ? 'active' : ''}`}
              onClick={() => void handleUpdateSettings({ mode: 'same-language' })}
            >
              Aynı Dil
            </button>
          </div>

          {settings.mode === 'same-language' && (
            <div className="dock-sublang" role="group" aria-label="Konuşulan dil">
              {(
                [
                  ['turkish', 'TR'],
                  ['english', 'EN'],
                  ['auto', 'Oto'],
                ] as const
              ).map(([lang, label]) => (
                <button
                  key={lang}
                  type="button"
                  className={`dock-sublang-btn ${
                    settings.sameLanguageSource === lang ? 'active' : ''
                  }`}
                  onClick={() => void handleUpdateSettings({ sameLanguageSource: lang })}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <div className="dock-hotkey-row">
            <span>Genel Kısayol</span>
            <span className="kbd">{hotkeyDisplay}</span>
          </div>

          <div className="dock-cta-group">
            <button
              type="button"
              id="sidebar-dictate-btn"
              className={`btn btn-sm ${isListening ? 'btn-danger' : 'btn-primary'}`}
              disabled={isProcessing || (!activeWhisperReady && !isListening)}
              onClick={() => void handleSidebarDictateClick()}
            >
              {isListening
                ? 'Bitir ve Yazdır'
                : isProcessing
                  ? 'İşleniyor…'
                  : 'Stüdyoda Dikte Et'}
            </button>
            {isListening && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void window.fisilda.cancelDictation()}
                title="Dikteyi iptal et (Esc)"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      </aside>

      <main className="workspace">
        <div className="workspace-inner">
          {!activeWhisperReady && activeTab !== 'models' && (
            <div className="setup-banner">
              <div className="setup-banner-text">
                <strong>Çevrimdışı dikte için yerel bir Whisper modeli indirin</strong>
                <span>
                  Önerilen: İşlemci (CPU) üzerinde en iyi Türkçe → İngilizce konuşma çevirisi için Whisper Medium (~945 MB).
                </span>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={Boolean(downloadingId)}
                  onClick={() => {
                    setActiveTab('models');
                    void handleDownloadModel('onnx-community/whisper-medium-ONNX');
                  }}
                >
                  {downloadingId ? 'İndiriliyor…' : 'Whisper Medium İndir'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setActiveTab('models')}
                >
                  Modellere Göz At
                </button>
              </div>
            </div>
          )}

          {capabilities?.hotkeyWarning && activeTab !== 'settings' && (
            <div className="setup-banner">
              <div className="setup-banner-text">
                <strong>Genel kısayol ayarı dikkat gerektiriyor</strong>
                <span>{capabilities.hotkeyWarning}</span>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setActiveTab('settings')}
              >
                Kısayolları Düzenle
              </button>
            </div>
          )}

          {activeTab === 'dictate' && (
            <DictateStudio
              settings={settings}
              platform={platform}
              whisperReady={activeWhisperReady}
              whisperModelName={activeWhisperModel?.name ?? 'Whisper Medium'}
              llmReady={activeLlmReady}
              hudPhase={hudPhase}
              lastResult={lastResult}
              statusNotice={statusNotice}
              onDismissNotice={() => setStatusNotice(null)}
              scratchpadText={scratchpadText}
              onScratchpadChange={setScratchpadText}
              onUpdateSettings={handleUpdateSettings}
              onOpenModels={() => setActiveTab('models')}
              onOpenSettings={() => setActiveTab('settings')}
            />
          )}

          {activeTab === 'models' && (
            <ModelManager
              models={models}
              settings={settings}
              cacheDir={capabilities?.modelsCacheDir ?? ''}
              bundledDir={capabilities?.bundledModelsDir ?? ''}
              downloadingId={downloadingId}
              progressByModel={progressByModel}
              errorMessage={modelError}
              onDownload={handleDownloadModel}
              onDelete={handleDeleteModel}
              onActivate={handleActivateModel}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsPanel
              settings={settings}
              capabilities={capabilities}
              onUpdateSettings={handleUpdateSettings}
              onResetSettings={handleResetSettings}
              onRefreshCapabilities={refreshCapabilities}
            />
          )}

          {activeTab === 'history' && (
            <HistoryList
              entries={history}
              onInsertToScratchpad={(text) => {
                setScratchpadText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${text}` : text));
                setActiveTab('dictate');
              }}
              onDelete={async (id) => {
                const updated = await window.fisilda.deleteHistoryItem(id);
                setHistory(updated);
              }}
              onClearAll={async () => {
                const updated = await window.fisilda.clearHistory();
                setHistory(updated);
              }}
            />
          )}
        </div>
      </main>
    </div>
  );
};
