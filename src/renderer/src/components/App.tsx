import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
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

type TabId = 'dictate' | 'models' | 'settings' | 'history';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabId>('dictate');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [models, setModels] = useState<ModelStatus[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [capabilities, setCapabilities] = useState<SystemCapabilities | null>(null);
  const [hudPhase, setHudPhase] = useState<HudPayload['phase']>('idle');
  const [scratchpadText, setScratchpadText] = useState('');
  const [lastResult, setLastResult] = useState<DictationCompletedEvent | null>(null);
  const [downloadingId, setDownloadingId] = useState<ModelId | null>(null);
  const [progressByModel, setProgressByModel] = useState<Partial<Record<ModelId, DownloadProgressEvent>>>({});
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
    });

    const unsubSettings = window.fisilda.onSettingsChanged((next) => {
      setSettings(next);
      void window.fisilda.getModels().then(setModels);
    });

    const unsubHistory = window.fisilda.onHistoryChanged((entries) => {
      setHistory(entries);
    });

    const unsubHud = window.fisilda.onHudState((payload) => {
      setHudPhase(payload.phase);
    });

    const unsubProgress = window.fisilda.onModelProgress((event) => {
      setProgressByModel((prev) => ({ ...prev, [event.modelId]: event }));
      if (event.status === 'error' && event.message) {
        setModelError(event.message);
      }
    });

    const unsubResult = window.fisilda.onDictationResult((result) => {
      if (!result.finalText) return;
      setLastResult(result);
      if (result.source === 'studio-test') {
        setScratchpadText((prev) =>
          prev.trim() ? `${prev.trimEnd()} ${result.finalText}` : result.finalText,
        );
      }
    });

    return () => {
      mounted = false;
      unsubSettings();
      unsubHistory();
      unsubHud();
      unsubProgress();
      unsubResult();
    };
  }, []);

  const handleUpdateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const next = await window.fisilda.updateSettings(patch);
    setSettings(next);
    const refreshedModels = await window.fisilda.getModels();
    setModels(refreshedModels);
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
    const updated = await window.fisilda.deleteModel(modelId);
    setModels(updated);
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

  const activeWhisperReady = useMemo(
    () => models.some((m) => m.id === settings.whisperModel && m.downloaded),
    [models, settings.whisperModel],
  );

  const activeLlmReady = useMemo(
    () => models.some((m) => m.id === settings.cleanupLlmModel && m.downloaded),
    [models, settings.cleanupLlmModel],
  );

  const toggleQuickMode = () => {
    void handleUpdateSettings({
      mode: settings.mode === 'tr-to-en' ? 'same-language' : 'tr-to-en',
    });
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="topbar-row">
            <div className="brand">
              <div className="brand-mark" aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
              </div>
              <div>
                <h1 className="brand-title">Fısılda</h1>
                <p className="brand-sub">Fısılda ama İngilicce · Local Voice Dictation</p>
              </div>
            </div>

            <div className="topbar-actions">
              <div className="offline-badge">
                <span className="offline-dot" />
                <span>100% Local · Offline</span>
              </div>

              <button
                type="button"
                className="quick-mode-btn"
                onClick={toggleQuickMode}
                title="Click to switch dictation mode"
              >
                <span>Mode</span>
                <span className={`quick-mode-pill ${settings.mode === 'tr-to-en' ? 'tr' : ''}`}>
                  {settings.mode === 'tr-to-en' ? 'TR → EN' : 'Same Language'}
                </span>
              </button>
            </div>
          </div>

          <nav className="nav-tabs" aria-label="Primary sections">
            <button
              type="button"
              className={`nav-tab ${activeTab === 'dictate' ? 'active' : ''}`}
              onClick={() => setActiveTab('dictate')}
            >
              Dictate &amp; Test
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'models' ? 'active' : ''}`}
              onClick={() => setActiveTab('models')}
            >
              Local Models
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'settings' ? 'active' : ''}`}
              onClick={() => setActiveTab('settings')}
            >
              Shortcuts &amp; System
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'history' ? 'active' : ''}`}
              onClick={() => setActiveTab('history')}
            >
              History
              {history.length > 0 && <span className="nav-tab-count">{history.length}</span>}
            </button>
          </nav>
        </div>
      </header>

      <main className="main-container">
        {!activeWhisperReady && activeTab !== 'models' && (
          <div className="setup-banner">
            <div className="setup-banner-text">
              <strong>Download a local Whisper model once to enable offline dictation</strong>
              <span>
                Recommended: Whisper Medium (~945 MB) for best Turkish-to-English speech translation on CPU.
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
                {downloadingId ? 'Downloading…' : 'Download Whisper Medium'}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setActiveTab('models')}
              >
                Browse Models
              </button>
            </div>
          </div>
        )}

        {activeTab === 'dictate' && (
          <DictateStudio
            settings={settings}
            platform={capabilities?.platform ?? 'linux'}
            whisperReady={activeWhisperReady}
            llmReady={activeLlmReady}
            hudPhase={hudPhase}
            lastResult={lastResult}
            scratchpadText={scratchpadText}
            onScratchpadChange={setScratchpadText}
            onUpdateSettings={handleUpdateSettings}
            onOpenModels={() => setActiveTab('models')}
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
            onRefreshCapabilities={refreshCapabilities}
          />
        )}

        {activeTab === 'history' && (
          <HistoryList
            entries={history}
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
      </main>
    </div>
  );
};
