import React, { useEffect, useMemo, useState } from 'react';
import { formatAcceleratorForDisplay } from '../../../shared/hotkeys';
import type {
  AppSettings,
  CleanupPreviewResult,
  DictationCompletedEvent,
  DictationMode,
  HudPayload,
} from '../../../shared/types';

interface DictateStudioProps {
  settings: AppSettings;
  platform: NodeJS.Platform;
  whisperReady: boolean;
  whisperModelName: string;
  llmReady: boolean;
  hudPhase: HudPayload['phase'];
  lastResult: DictationCompletedEvent | null;
  statusNotice: string | null;
  onDismissNotice: () => void;
  scratchpadText: string;
  onScratchpadChange: (next: string) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onOpenModels: () => void;
  onOpenSettings: () => void;
}

const SAMPLE_PHRASES: Array<{ label: string; mode: DictationMode; text: string }> = [
  {
    label: 'TR → EN Cümle İçi Düzeltme',
    mode: 'tr-to-en',
    text: 'Uh tomorrow at two, no sorry at three let us review the backend pull request, I mean.',
  },
  {
    label: 'Türkçe Dolgu ve Düzeltme',
    mode: 'same-language',
    text: 'Şey yani saat ikide, hayır pardon saat üçte backend api loglarına bakalım yani.',
  },
  {
    label: '"hiçbir şey" Koruması',
    mode: 'same-language',
    text: 'Şey aslında hiçbir şey değişmedi ama başka bir şey daha kontrol edelim.',
  },
  {
    label: '"er ya da geç" Koruması',
    mode: 'same-language',
    text: 'Yani er ya da geç bu pull request merge edilecek.',
  },
];

const SPOKEN_LANG_LABELS: Record<AppSettings['sameLanguageSource'], string> = {
  turkish: 'TÜRKÇE',
  english: 'İNGİLİZCE',
  auto: 'OTOMATİK',
};

export const DictateStudio: React.FC<DictateStudioProps> = ({
  settings,
  platform,
  whisperReady,
  whisperModelName,
  llmReady,
  hudPhase,
  lastResult,
  statusNotice,
  onDismissNotice,
  scratchpadText,
  onScratchpadChange,
  onUpdateSettings,
  onOpenModels,
  onOpenSettings,
}) => {
  const [copiedScratchpad, setCopiedScratchpad] = useState(false);
  const [showDiff, setShowDiff] = useState(true);
  const [sandboxOpen, setSandboxOpen] = useState(false);
  const [sampleInput, setSampleInput] = useState(SAMPLE_PHRASES[0].text);
  const [previewMode, setPreviewMode] = useState<DictationMode>(settings.mode);
  const [previewResult, setPreviewResult] = useState<CleanupPreviewResult | null>(null);
  const [runningPreview, setRunningPreview] = useState(false);

  useEffect(() => {
    setPreviewMode(settings.mode);
  }, [settings.mode]);

  const isListening = hudPhase === 'listening';
  const isProcessing = hudPhase === 'processing';
  const hotkeyText = formatAcceleratorForDisplay(settings.hotkey, platform);
  const modeSwitchText = formatAcceleratorForDisplay(settings.modeSwitchHotkey, platform);

  const scratchpadStats = useMemo(() => {
    const trimmed = scratchpadText.trim();
    if (!trimmed) return { words: 0, chars: 0 };
    return {
      words: trimmed.split(/\s+/).filter(Boolean).length,
      chars: scratchpadText.length,
    };
  }, [scratchpadText]);

  const triggerDesc =
    settings.triggerMode === 'hybrid'
      ? 'Basılı tutarak konuşun veya kısa basarak eller serbest kilitleyin'
      : settings.triggerMode === 'hold'
        ? 'Konuşmak için basılı tutun, yazdırmak için bırakın'
        : 'Başlatmak için bir kez, bitirmek için tekrar basın';

  const handleToggleStudioDictation = async () => {
    if (isListening) {
      await window.fisilda.stopDictation();
    } else {
      await window.fisilda.startStudioDictation();
    }
  };

  const handleCopyScratchpad = async () => {
    if (!scratchpadText.trim()) return;
    await window.fisilda.copyToClipboard(scratchpadText);
    setCopiedScratchpad(true);
    setTimeout(() => setCopiedScratchpad(false), 1500);
  };

  const runPreviewFor = async (textToClean: string, modeToUse: DictationMode) => {
    if (!textToClean.trim()) return;
    setRunningPreview(true);
    try {
      const spokenLang = modeToUse === 'same-language' ? settings.sameLanguageSource : 'turkish';
      const res = await window.fisilda.testSmartCleanup(
        textToClean,
        modeToUse,
        settings.cleanupTier === 'rules-and-llm' && llmReady,
        spokenLang,
      );
      setPreviewResult(res);
    } finally {
      setRunningPreview(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h2 className="page-title">Dikte Stüdyosu</h2>
          <p className="page-subtitle">
            Genel kısayolunuzla istediğiniz uygulamada doğal şekilde konuşun veya doğrudan aşağıdaki alanda dikte edin.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={onOpenSettings}
          title="Kısayolları, tetikleme modunu ve mikrofonu özelleştirin"
        >
          <span>Kısayol:</span>
          <span className="kbd">{hotkeyText}</span>
        </button>
      </div>

      <div className="hero-strip">
        <div className="hero-strip-left">
          <span
            className={`status-dot ${
              isListening ? 'listening' : isProcessing ? 'processing' : whisperReady ? '' : 'warn'
            }`}
          />
          <span className="hero-strip-copy">
            {isListening ? (
              <>
                <strong>Canlı dinleniyor…</strong> Şimdi konuşun; yazdırmak için{' '}
                <span className="kbd">{hotkeyText}</span>, iptal için{' '}
                <span className="kbd">Esc</span> tuşuna basın.
              </>
            ) : isProcessing ? (
              <>
                <strong>
                  {settings.mode === 'tr-to-en'
                    ? 'Türkçe → İngilizce çevriliyor…'
                    : 'Çevrimdışı çözümleniyor…'}
                </strong>{' '}
                {whisperModelName.split(' (')[0]} yerel olarak çalışıyor.
              </>
            ) : (
              <>
                <strong>Her yerde hazır:</strong> <span className="kbd">{hotkeyText}</span> —{' '}
                {triggerDesc}.
              </>
            )}
          </span>
        </div>
        <span className="pill-tag ready">{whisperModelName.split(' (')[0]}</span>
      </div>

      <section className={`card ${isListening ? 'recording-active' : ''}`}>
        <div className="card-header">
          <div>
            <h3 className="card-title">Canlı Dikte Alanı</h3>
            <p className="card-desc">
              Stüdyo odaktayken <span className="kbd">{hotkeyText}</span> kısayoluna basın (veya Başlat’a tıklayın). VS Code, Slack ya da tarayıcıya geçtiğinizde metin doğrudan oraya yapıştırılır.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            {!whisperReady && (
              <button type="button" className="btn btn-sm" onClick={onOpenModels}>
                Model İndir
              </button>
            )}
            {isListening && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void window.fisilda.cancelDictation()}
              >
                İptal (Esc)
              </button>
            )}
            <button
              type="button"
              id="studio-dictate-btn"
              className={`btn ${isListening ? 'btn-danger' : 'btn-primary'}`}
              disabled={isProcessing || (!whisperReady && !isListening)}
              onClick={() => void handleToggleStudioDictation()}
            >
              {isListening
                ? 'Bitir ve Yazdır'
                : isProcessing
                  ? 'Çevrimdışı İşleniyor…'
                  : 'Dikteyi Başlat'}
            </button>
          </div>
        </div>

        {(isListening || isProcessing) && (
          <div className={`live-recording-strip ${isProcessing ? 'processing' : ''}`}>
            <span style={{ fontSize: '12.5px', fontWeight: 600 }}>
              {isListening
                ? settings.mode === 'tr-to-en'
                  ? '● Türkçe konuşma kaydediliyor → temiz İngilizce yazdırılacak'
                  : `● Aynı dilde kayıt yapılıyor (${SPOKEN_LANG_LABELS[settings.sameLanguageSource]})`
                : '⏳ Yerel ONNX çözümleme ve akıllı temizleme çalışıyor…'}
            </span>
            <span className="model-meta">
              {isListening ? 'Yüzen gösterge aktif' : '%100 yerel CPU'}
            </span>
          </div>
        )}

        {statusNotice && !isListening && !isProcessing && (
          <div className="setup-banner info-banner">
            <div className="setup-banner-text">
              <strong>Dikte bildirimi</strong>
              <span>{statusNotice}</span>
            </div>
            <button type="button" className="btn btn-sm" onClick={onDismissNotice}>
              Kapat
            </button>
          </div>
        )}

        <textarea
          id="scratchpad-editor"
          className="scratchpad-textarea"
          value={scratchpadText}
          onChange={(e) => onScratchpadChange(e.target.value)}
          placeholder="Temizlenmiş İngilizce (veya Türkçe) dikte çıktınız burada görünür. Başka bir uygulamadayken Ctrl + Alt kısayolunu basılı tutun veya kısa basın; metin odaktaki alana otomatik yapıştırılır."
        />

        <div className="scratchpad-footer">
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void handleCopyScratchpad()}
              disabled={!scratchpadText.trim()}
            >
              {copiedScratchpad ? 'Kopyalandı!' : 'Metni Kopyala'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onScratchpadChange('')}
              disabled={!scratchpadText}
            >
              Temizle
            </button>
            {scratchpadStats.words > 0 && (
              <span className="scratchpad-stats">
                {scratchpadStats.words} kelime · {scratchpadStats.chars} karakter
              </span>
            )}
          </div>

          {lastResult && lastResult.finalText && (
            <button
              type="button"
              className="chip-btn"
              onClick={() => setShowDiff((v) => !v)}
            >
              {showDiff ? 'Temizleme Farkını Gizle' : 'Temizleme Farkını Göster'} (
              {lastResult.durationMs} ms
              {lastResult.usedLlm ? ' · Qwen' : ' · Kurallar'})
            </button>
          )}
        </div>

        {showDiff && lastResult && lastResult.finalText && (
          <div className="diff-box">
            <div className="diff-row">
              <span className="diff-label">Ham Whisper</span>
              <span className="diff-val">{lastResult.rawWhisperText}</span>
            </div>
            {lastResult.usedLlm && lastResult.stage1Text !== lastResult.finalText && (
              <div className="diff-row">
                <span className="diff-label">1. Aşama Kural</span>
                <span className="diff-val">{lastResult.stage1Text}</span>
              </div>
            )}
            <div className="diff-row">
              <span className="diff-label">Nihai Çıktı</span>
              <span className="diff-val final">{lastResult.finalText}</span>
            </div>
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Çeviri Modu ve Akıllı Temizleme</h3>
            <p className="card-desc">
              Modlar arasında her yerden <span className="kbd">{modeSwitchText}</span> kısayoluyla veya sistem tepsisi menüsünden geçiş yapabilirsiniz.
            </p>
          </div>
        </div>

        <div className="mode-grid">
          <button
            type="button"
            className={`mode-option ${settings.mode === 'tr-to-en' ? 'selected' : ''}`}
            onClick={() => void onUpdateSettings({ mode: 'tr-to-en' })}
          >
            <div className="mode-option-top">
              <span className="mode-option-title">Türkçe Konuş → İngilizce Yaz</span>
              <span className="mode-tag">TR → EN</span>
            </div>
            <p className="mode-option-copy">
              Doğal şekilde Türkçe konuşun (pull request, backend, deploy gibi İngilizce teknik terimleri karıştırabilirsiniz). Akıcı ve temiz İngilizce yazar.
            </p>
          </button>

          <button
            type="button"
            className={`mode-option ${settings.mode === 'same-language' ? 'selected' : ''}`}
            onClick={() => void onUpdateSettings({ mode: 'same-language' })}
          >
            <div className="mode-option-top">
              <span className="mode-option-title">Aynı Dilde Dikte</span>
              <span className="mode-tag">TR / EN</span>
            </div>
            <p className="mode-option-copy">
              Konuştuğunuz dilde yazıya döker ve temizler — Türkçe, İngilizce veya otomatik dil algılama.
            </p>
          </button>
        </div>

        {settings.mode === 'same-language' && (
          <div className="segmented-row">
            <span className="segmented-label">Konuşulan dil</span>
            <div className="segmented" role="group" aria-label="Konuşulan dil">
              {(
                [
                  ['turkish', 'Türkçe'],
                  ['english', 'İngilizce'],
                  ['auto', 'Otomatik Algıla'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`segmented-btn ${settings.sameLanguageSource === val ? 'active' : ''}`}
                  onClick={() => void onUpdateSettings({ sameLanguageSource: val })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="segmented-row">
          <div>
            <span className="segmented-label">Akıllı Metin Temizleme</span>
            <div className="setting-hint">
              {settings.cleanupTier === 'rules-and-llm'
                ? llmReady
                  ? 'Aktif: Anlık Akıllı Kurallar + Yerel Qwen Instruct düzenlemesi.'
                  : 'Yerel Modeller sekmesinden Qwen modeli indirilene kadar Anlık Akıllı Kurallar kullanılır.'
                : settings.cleanupTier === 'rules-only'
                  ? 'Aktif: <1 ms içinde dolgu kelimeleri, kekelemeleri ve cümle içi düzeltmeleri temizler.'
                  : 'Sonradan temizleme olmadan ham Whisper çıktısı.'}
            </div>
          </div>
          <div className="segmented" role="group" aria-label="Akıllı metin temizleme seviyesi">
            {(
              [
                ['rules-only', 'Anlık Kurallar'],
                ['rules-and-llm', 'Kurallar + Yerel LLM'],
                ['off', 'Kapalı'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`segmented-btn ${settings.cleanupTier === val ? 'active' : ''}`}
                onClick={() => void onUpdateSettings({ cleanupTier: val })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="card">
        <button
          type="button"
          className="disclosure-header"
          aria-expanded={sandboxOpen}
          onClick={() => setSandboxOpen((open) => !open)}
        >
          <div>
            <h3 className="card-title">Akıllı Temizleme Deneme Alanı</h3>
            <p className="card-desc">
              Fısılda’nın dolgu ifadeleri (şey, yani, uh) nasıl sildiğini, cümle içi düzeltmeleri nasıl birleştirdiğini ve &ldquo;hiçbir şey&rdquo; gibi gerçek Türkçe kalıpları nasıl koruduğunu test edin.
            </p>
          </div>
          <span className={`disclosure-chevron ${sandboxOpen ? 'open' : ''}`} aria-hidden="true">
            ▼
          </span>
        </button>

        {sandboxOpen && (
          <>
            <div className="sample-chips">
              {SAMPLE_PHRASES.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  className={`chip-btn ${sampleInput === sample.text ? 'active' : ''}`}
                  onClick={() => {
                    setSampleInput(sample.text);
                    setPreviewMode(sample.mode);
                    void runPreviewFor(sample.text, sample.mode);
                  }}
                >
                  {sample.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <input
                type="text"
                className="input-text"
                style={{ flex: 1, minWidth: '240px' }}
                value={sampleInput}
                onChange={(e) => setSampleInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    void runPreviewFor(sampleInput, previewMode);
                  }
                }}
                aria-label="Örnek dikte metni"
              />
              <button
                type="button"
                className="btn"
                disabled={runningPreview || !sampleInput.trim()}
                onClick={() => void runPreviewFor(sampleInput, previewMode)}
              >
                {runningPreview ? 'Temizleniyor…' : 'Temizlemeyi Önizle'}
              </button>
            </div>

            {previewResult && (
              <div className="diff-box">
                <div className="diff-row">
                  <span className="diff-label">Girdi</span>
                  <span className="diff-val">{previewResult.rawInput}</span>
                </div>
                <div className="diff-row">
                  <span className="diff-label">1. Aşama Kural</span>
                  <span className="diff-val">{previewResult.stage1Text}</span>
                </div>
                <div className="diff-row">
                  <span className="diff-label">
                    Nihai ({previewResult.usedLlm ? 'Qwen LLM' : 'Kurallar'})
                  </span>
                  <span className="diff-val final">
                    {previewResult.finalText} ({previewResult.durationMs} ms)
                  </span>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
};
