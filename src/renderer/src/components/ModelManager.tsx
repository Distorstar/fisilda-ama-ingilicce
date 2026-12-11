import React from 'react';
import type { AppSettings, DownloadProgressEvent, ModelId, ModelStatus } from '../../../shared/types';

interface ModelManagerProps {
  models: ModelStatus[];
  settings: AppSettings;
  cacheDir: string;
  bundledDir: string;
  downloadingId: ModelId | null;
  progressByModel: Partial<Record<ModelId, DownloadProgressEvent>>;
  errorMessage: string | null;
  onDownload: (modelId: ModelId) => Promise<void>;
  onDelete: (modelId: ModelId) => Promise<void>;
  onActivate: (model: ModelStatus) => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (!bytes) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2)} GB`;
  }
  return `${Math.round(mb)} MB`;
}

export const ModelManager: React.FC<ModelManagerProps> = ({
  models,
  cacheDir,
  bundledDir,
  downloadingId,
  progressByModel,
  errorMessage,
  onDownload,
  onDelete,
  onActivate,
}) => {
  const whisperModels = models.filter((m) => m.kind === 'whisper');
  const llmModels = models.filter((m) => m.kind === 'llm');

  const renderSection = (title: string, desc: string, items: ModelStatus[]) => (
    <section className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">{title}</h2>
          <p className="card-desc">{desc}</p>
        </div>
      </div>

      <div className="model-list">
        {items.map((model) => {
          const progress = progressByModel[model.id];
          const isDownloading = downloadingId === model.id;
          const pct = typeof progress?.progress === 'number' ? Math.round(progress.progress) : 0;

          return (
            <div key={model.id} className={`model-row ${model.active ? 'active' : ''}`}>
              <div className="model-row-main">
                <div className="model-info">
                  <div className="model-title-line">
                    <span className="model-name">{model.name}</span>
                    {model.active && <span className="pill-tag active">Active</span>}
                    {model.downloaded ? (
                      <span className="pill-tag ready">
                        {model.bundled ? 'Bundled · Instant Offline' : 'Offline Ready'} (
                        {formatBytes(model.sizeBytesOnDisk)})
                      </span>
                    ) : (
                      <span className="pill-tag">~{model.approxSizeMb} MB</span>
                    )}
                  </div>
                  <div className="model-meta">
                    {model.id} · {model.subtitle}
                  </div>
                  <p className="model-desc">{model.description}</p>
                </div>

                <div className="model-actions">
                  {!model.downloaded ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={Boolean(downloadingId)}
                      onClick={() => void onDownload(model.id)}
                    >
                      {isDownloading ? 'Downloading…' : 'Download'}
                    </button>
                  ) : (
                    <>
                      {!model.active && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={Boolean(downloadingId)}
                          onClick={() => void onActivate(model)}
                        >
                          Set Active
                        </button>
                      )}
                      {!model.bundled && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={Boolean(downloadingId)}
                          onClick={() => void onDelete(model.id)}
                        >
                          Delete
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {isDownloading && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${Math.max(4, pct)}%` }} />
                  </div>
                  <span className="progress-caption">
                    {progress?.file
                      ? `Fetching ${progress.file} (${pct}%)`
                      : 'Preparing local ONNX pipeline…'}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );

  return (
    <>
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">100% Local Model Cache</h2>
            <p className="card-desc">
              Whisper Medium is pre-bundled inside Fısılda so Turkish-to-English dictation works immediately offline. Optional models download only when requested and always run with{' '}
              <code>local_files_only: true</code>.
            </p>
          </div>
        </div>
        <div className="diag-grid">
          <div className="diag-item">
            <span className="diag-key">Pre-Bundled Models Directory</span>
            <span className="diag-val">{bundledDir || 'Initializing…'}</span>
          </div>
          <div className="diag-item">
            <span className="diag-key">User Model Cache Directory</span>
            <span className="diag-val">{cacheDir || 'Initializing…'}</span>
          </div>
        </div>
        {errorMessage && (
          <div className="setup-banner">
            <div className="setup-banner-text">
              <strong>Model operation failed</strong>
              <span>{errorMessage}</span>
            </div>
          </div>
        )}
      </section>

      {renderSection(
        'Speech & Turkish → English Translation (Whisper ONNX)',
        'Whisper Medium is pre-bundled for top Turkish-to-English accuracy. Optional lighter models can be downloaded if needed.',
        whisperModels,
      )}

      {renderSection(
        'Optional Stage 2 Smart Cleanup (Qwen 2.5 Instruct ONNX)',
        'Optional local instruct LLM for extra multi-clause polishing. Instant Smart Rules always run in <1ms without downloading an LLM.',
        llmModels,
      )}
    </>
  );
};
