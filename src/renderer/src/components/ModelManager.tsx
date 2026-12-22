import { useState } from 'react';
import type {
  AppSettings,
  DownloadProgressEvent,
  ModelId,
  ModelStatus,
  SystemCapabilities,
} from '../../../shared/types';
import { useText } from './Ui';

interface Props {
  models: ModelStatus[];
  downloading: ModelId | null;
  progress: DownloadProgressEvent | null;
  download: (id: ModelId) => Promise<void>;
  remove: (id: ModelId) => Promise<void>;
  caps: SystemCapabilities;
  settings: AppSettings;
  update: (patch: Partial<AppSettings>) => Promise<void>;
  busy: boolean;
}
export function ModelManager({
  models,
  downloading,
  progress,
  download,
  remove,
  caps,
  settings,
  update,
  busy,
}: Props) {
  const t = useText();
  const [confirm, setConfirm] = useState<ModelId | null>(null);
  const [deleting, setDeleting] = useState(false);
  const disabled = !!downloading || deleting || busy;

  const translator = models.some((m) => m.kind === 'translation' && m.downloaded);

  function row(m: ModelStatus) {
    // Two translators can be on disk; only the better one is used.
    const outdone =
      m.retired &&
      models.some((other) => other.kind === m.kind && !other.retired && other.downloaded);
    const selected =
      m.kind === 'whisper'
        ? m.id === settings.whisperModel
        : m.kind === 'translation'
          ? settings.translation === 'source' && !outdone
          : settings.editor === 'qwen' &&
            m.id === settings.cleanupLlmModel &&
            settings.cleanupTier === 'rules-and-llm';
    const active = selected && m.downloaded;
    const own = progress?.modelId === m.id ? progress : null;
    const raw = own?.progress ?? 0;
    const pct = Math.max(0, Math.min(100, Math.floor(raw)));
    const mb = (n: number) => Math.round(n / 1048576).toLocaleString(settings.uiLanguage);
    const activate = () =>
      update(
        m.kind === 'whisper'
          ? { whisperModel: m.id as AppSettings['whisperModel'] }
          : m.kind === 'translation'
            ? { translation: 'source' }
            : {
                editor: 'qwen',
                cleanupLlmModel: m.id as AppSettings['cleanupLlmModel'],
                cleanupTier: 'rules-and-llm',
              },
      );
    return (
      <div key={m.id} className="model">
        <div className="row between wrap">
          <div className="row wrap">
            <b>{m.name}</b>
            {active && <span className="badge">{t('Etkin', 'Active')}</span>}
            {m.recommended && !active && (!m.gpu || caps.graphics) && (
              <span className="badge new">{t('Önerilir', 'Recommended')}</span>
            )}
            {m.gpu && (
              <span className="meta">
                {caps.graphics?.name ?? t('Ekran kartı gerekir', 'Needs a graphics card')}
              </span>
            )}
            {m.bundled && <span className="meta">{t('Dahili', 'Bundled')}</span>}
          </div>
          <span className="meta">
            {m.downloaded
              ? Math.round(m.sizeBytesOnDisk / 1048576).toLocaleString(settings.uiLanguage)
              : '~' + m.approxSizeMb}{' '}
            MB
          </span>
        </div>
        <p>{settings.uiLanguage === 'tr' ? m.description : m.descriptionEn}</p>
        <div className="row wrap">
          {!m.downloaded ? (
            <button className="btn" disabled={disabled} onClick={() => void download(m.id)}>
              {downloading === m.id
                ? t('İndiriliyor…', 'Downloading…')
                : m.kind === 'translation'
                  ? t('İndir ve kullan', 'Download and use')
                  : t('İndir', 'Download')}
            </button>
          ) : (
            !active &&
            !outdone && (
              <button
                className="btn"
                disabled={disabled || (m.sourceOnly && !translator)}
                onClick={() => void activate()}
              >
                {t('Etkinleştir', 'Activate')}
              </button>
            )
          )}
          {active && m.kind === 'translation' && (
            <button
              className="btn"
              disabled={disabled}
              onClick={() => void update({ translation: 'direct' })}
            >
              {t('Doğrudan çeviriye dön', 'Use direct translation')}
            </button>
          )}
          {m.downloaded &&
            !m.bundled &&
            (confirm !== m.id ? (
              <button className="flat red" disabled={disabled} onClick={() => setConfirm(m.id)}>
                {t('Kaldır', 'Remove')}
              </button>
            ) : (
              <>
                <button className="flat" onClick={() => setConfirm(null)}>
                  {t('Vazgeç', 'Cancel')}
                </button>
                <button
                  className="btn danger"
                  disabled={disabled}
                  onClick={async () => {
                    setDeleting(true);
                    try {
                      await remove(m.id);
                    } finally {
                      setDeleting(false);
                      setConfirm(null);
                    }
                  }}
                >
                  {t('Dosyaları sil', 'Delete files')}
                </button>
              </>
            ))}
        </div>
        {downloading === m.id && (
          <div role="status">
            {raw >= 100 ? (
              <>
                <progress />
                <p>{t('Doğrulanıyor…', 'Verifying…')}</p>
              </>
            ) : own?.total ? (
              <>
                <progress value={pct} max={100} />
                <p>{`${mb(own.loaded ?? 0)} / ${mb(own.total)} MB · ` + t('%' + pct, pct + '%')}</p>
              </>
            ) : own?.loaded ? (
              <>
                <progress />
                <p>{t(`${mb(own.loaded)} MB indirildi`, `${mb(own.loaded)} MB downloaded`)}</p>
              </>
            ) : (
              <>
                <progress />
                <p>{t('Hazırlanıyor…', 'Preparing…')}</p>
              </>
            )}
          </div>
        )}
      </div>
    );
  }
  return (
    <>
      <header>
        <h1>{t('Modeller', 'Models')}</h1>
      </header>
      <p>
        {t(
          'Hepsi cihazınızda çalışır. İnternet yalnızca indirirken gerekir; indirme sürerken dikte edebilirsiniz.',
          'Everything runs on your device. You only need the internet to download, and you can keep dictating meanwhile.',
        )}
      </p>
      {settings.profiles.some((p) => p.id === settings.profileId) && (
        <p>
          {t('Etkin profil', 'Active profile')} ·{' '}
          <b>{settings.profiles.find((p) => p.id === settings.profileId)?.name}</b>
        </p>
      )}
      {busy && (
        <p role="status">
          {t(
            'Model değiştirmek için diktenin bitmesini bekleyin.',
            'Wait for dictation to finish before changing models.',
          )}
        </p>
      )}
      <section className="card">
        <h2>{t('Konuşma tanıma', 'Speech recognition')}</h2>
        {models.filter((m) => m.kind === 'whisper').map(row)}
      </section>
      <section className="card">
        <h2>{t('Çeviri', 'Translation')}</h2>
        {models.filter((m) => m.kind === 'translation').map(row)}
      </section>
      <section className="card">
        <h2>{t('Yapay zekâ düzenleyicisi', 'AI editor')}</h2>
        {models.filter((m) => m.kind === 'llm').map(row)}
      </section>
      <details>
        <summary>{t('Dosya konumları', 'Storage locations')}</summary>
        <p>{caps.bundledModelsDir}</p>
        <p>{caps.modelsCacheDir}</p>
      </details>
    </>
  );
}
