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
          <h3 className="card-title">{title}</h3>
          <p className="card-desc">{desc}</p>
        </div>
      </div>

      <div className="model-list">
        {items.map((model) => {
          const progress = progressByModel[model.id];
          const isDownloading = downloadingId === model.id;
          const pct = typeof progress?.progress === 'number' ? Math.round(progress.progress) : 0;
          const isActiveAndReady = model.active && model.downloaded;

          return (
            <div key={model.id} className={`model-row ${isActiveAndReady ? 'active' : ''}`}>
              <div className="model-row-main">
                <div className="model-info">
                  <div className="model-title-line">
                    <span className="model-name">{model.name}</span>
                    {isActiveAndReady && <span className="pill-tag active">Aktif</span>}
                    {model.downloaded ? (
                      <span className="pill-tag ready">
                        {model.bundled ? 'Gömülü · Anında Çevrimdışı' : 'Çevrimdışı Hazır'} (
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
                      {isDownloading ? 'İndiriliyor…' : 'İndir'}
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
                          Aktif Yap
                        </button>
                      )}
                      {!model.bundled && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={Boolean(downloadingId)}
                          onClick={() => void onDelete(model.id)}
                        >
                          Sil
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
                      ? `${progress.file} indiriliyor (%${pct})`
                      : 'Yerel ONNX modeli hazırlanıyor…'}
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
      <div className="page-header">
        <div>
          <h2 className="page-title">Yerel Çevrimdışı Modeller</h2>
          <p className="page-subtitle">
            Tüm modeller bilgisayarınızın işlemcisi (CPU) üzerinde ONNX Runtime ile <code>local_files_only: true</code> modunda %100 çevrimdışı çalışır.
          </p>
        </div>
      </div>

      <section className="card">
        <div className="diag-grid">
          <div className="diag-item">
            <span className="diag-key">Gömülü Model Dizini</span>
            <span className="diag-val">{bundledDir || 'Hazırlanıyor…'}</span>
          </div>
          <div className="diag-item">
            <span className="diag-key">Kullanıcı Model Önbellek Dizini</span>
            <span className="diag-val">{cacheDir || 'Hazırlanıyor…'}</span>
          </div>
        </div>
        {errorMessage && (
          <div className="setup-banner">
            <div className="setup-banner-text">
              <strong>Model işlemi başarısız oldu</strong>
              <span>{errorMessage}</span>
            </div>
          </div>
        )}
      </section>

      {renderSection(
        'Konuşma Tanıma ve Türkçe → İngilizce Çeviri (Whisper ONNX)',
        'En yüksek Türkçe → İngilizce çeviri doğruluğu için Whisper Medium uygulama içinde gömülü gelir. İhtiyaç halinde daha hafif modeller indirilebilir.',
        whisperModels,
      )}

      {renderSection(
        'İsteğe Bağlı 2. Aşama Akıllı Düzenleme (Qwen 2.5 Instruct ONNX)',
        'Uzun paragrafları akıcılaştırmak için isteğe bağlı yerel dil modeli. Anlık Akıllı Kurallar herhangi bir LLM indirmeden her zaman <1 ms içinde çalışır.',
        llmModels,
      )}
    </>
  );
};
