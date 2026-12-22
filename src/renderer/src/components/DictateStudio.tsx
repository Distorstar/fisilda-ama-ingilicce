import { editorNames } from './OutputOptions';
import { ProfilePicker, TonePicker } from './Profiles';
import { useEffect, useRef, useState } from 'react';
import type {
  AppSettings,
  AppTabId,
  CleanupPreviewResult,
  DictationCompletedEvent,
  HudPayload,
  SpokenLanguage,
  SystemCapabilities,
} from '../../../shared/types';
import { formatAcceleratorForDisplay } from '../../../shared/hotkeys';
import { micAction } from '../../../shared/studio';
import { ReviewFlag, ReviewNotes } from './ReviewNotes';
import type { SettingsPanelId } from './SettingsPanel';
import { Copy, Icon, Thinking, Toggle, useText } from './Ui';

interface Props {
  settings: AppSettings;
  startedAt: number;
  llmReady: boolean;
  translatorReady: boolean;
  translatorName: string;
  installTranslator: () => Promise<void>;
  phase: HudPayload['phase'];
  caps: SystemCapabilities;
  draft: string;
  setDraft: (text: string) => void;
  ready: boolean;
  model: string;
  downloading: boolean;
  result: DictationCompletedEvent | null;
  update: (patch: Partial<AppSettings>) => Promise<void>;
  open: (tab: AppTabId, panel?: SettingsPanelId) => void;
  forget: () => void;
  follow: boolean;
  followed: () => void;
}

const BARS = 16;
// Past this many characters the draft is set in the smaller reading size.
const LONG_DRAFT = 320;

function Level({ levels }: { levels: number[] | null }) {
  return (
    <div className="level" aria-hidden="true">
      {Array.from({ length: BARS }, (_, i) => (
        <i key={i} style={{ height: 3 + (levels?.[i] ?? 0) * 28 }} />
      ))}
    </div>
  );
}

function sample(settings: AppSettings, source: boolean) {
  return source
    ? 'Bu raporu üç değil beş maddede özetle.'
    : settings.mode === 'tr-to-en'
      ? 'Could you please review the api and give me 3, sorry 5 suggestions?'
      : 'Şey, yarın saat ikide, hayır pardon saat üçte buluşalım.';
}

function Preview({ settings, source }: { settings: AppSettings; source: boolean }) {
  const t = useText();
  const [input, setInput] = useState(() => sample(settings, source));
  const [preview, setPreview] = useState<CleanupPreviewResult | null>(null);
  const [running, setRunning] = useState(false);
  const touched = useRef(false);
  const generation = useRef(0);
  const signature =
    String(source) +
    settings.translation +
    settings.mode +
    settings.sameLanguageSource +
    settings.cleanupTier +
    settings.tone +
    settings.selfCorrections +
    JSON.stringify(settings.terms);
  useEffect(() => {
    generation.current++;
    setPreview(null);
    if (!touched.current) setInput(sample(settings, source));
  }, [signature]);
  return (
    <details className="preview">
      <summary>
        {source
          ? t('Türkçe metni çevir', 'Translate typed Turkish')
          : t('Metin temizlemeyi dene', 'Test text cleanup')}
      </summary>
      <p>
        {source
          ? t(
              'Türkçe bir istem yazın ve İngilizce çevirisini deneyin.',
              'Try a Turkish prompt and preview the English translation.',
            )
          : t(
              'Örnek bir çıktıda kuralları ve sözlüğünüzü deneyin. Bu adım çeviri yapmaz.',
              'Try the rules and your glossary on sample output. This step does not translate.',
            )}
      </p>
      <form
        className="row"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!input.trim() || running) return;
          setRunning(true);
          const asked = generation.current;
          try {
            const next = await window.sozyaz.testSmartCleanup(
              input,
              settings.mode,
              settings.cleanupTier === 'rules-and-llm',
              settings.sameLanguageSource,
              source,
            );
            if (asked === generation.current) setPreview(next);
          } finally {
            setRunning(false);
          }
        }}
      >
        <input
          value={input}
          maxLength={4000}
          aria-label={t('Deneme metni', 'Sample text')}
          disabled={running}
          onChange={(e) => {
            touched.current = true;
            setInput(e.target.value);
            setPreview(null);
          }}
        />
        <button className="btn" disabled={!input.trim() || running}>
          {t('Önizle', 'Preview')}
        </button>
      </form>
      {preview && (
        <p role="status">
          {preview.correctedSource && (
            <>
              {preview.correctedSource}
              <br />
            </>
          )}
          {preview.needsReview && <ReviewFlag notes={preview.review} />}
          {preview.editorFallback && (
            <b>{t('Düzenleyici kullanılamadı · ', 'Editor skipped · ')}</b>
          )}
          <span className="prompt-preview">{preview.finalText}</span> ·{' '}
          {preview.usedLlm
            ? editorNames[settings.editor]
            : preview.correctedSource
              ? t('Çeviri', 'Translated')
              : settings.cleanupTier === 'off'
                ? t('Ham', 'Raw')
                : t('Kurallar', 'Rules')}
        </p>
      )}
      {preview && <Copy text={preview.finalText} />}
    </details>
  );
}

function RetryTranslation({
  result,
  settings,
  draft,
  setDraft,
  busy,
}: Pick<Props, 'settings' | 'draft' | 'setDraft'> & {
  result: DictationCompletedEvent;
  busy: boolean;
}) {
  const t = useText();
  const [text, setText] = useState(result.correctedSource ?? '');
  const [preview, setPreview] = useState<CleanupPreviewResult | null>(null);
  const [running, setRunning] = useState(false);
  const [applied, setApplied] = useState<{
    previous: string;
    updated: string;
  } | null>(null);
  const inDraft = result.pasteMethod === 'studio-scratchpad' && draft.endsWith(result.finalText);
  const next = preview?.finalText;
  return (
    <details className="retry">
      <summary>
        {t('Türkçeyi düzenle ve yeniden çevir', 'Edit Turkish and translate again')}
      </summary>
      <p>
        {t(
          'Şu anki üslup ve temizleme ayarları kullanılır. Önceki yapıştırma ve geçmiş değişmez.',
          'Uses the current tone and cleanup. Earlier pastes and history stay unchanged.',
        )}
      </p>
      <textarea
        aria-label={t('Türkçe metin', 'Turkish transcript')}
        value={text}
        maxLength={4000}
        disabled={running}
        onChange={(e) => {
          setText(e.target.value);
          setPreview(null);
        }}
      />
      <div className="row wrap">
        <button
          className="btn"
          id="retry-translation"
          disabled={!text.trim() || running || busy}
          onClick={async () => {
            setRunning(true);
            try {
              setPreview(
                await window.sozyaz.testSmartCleanup(
                  text,
                  'tr-to-en',
                  settings.cleanupTier === 'rules-and-llm',
                  'turkish',
                  true,
                ),
              );
            } finally {
              setRunning(false);
            }
          }}
        >
          {running ? t('Çevriliyor…', 'Translating…') : t('Yeniden çevir', 'Translate again')}
        </button>
        {next && <Copy text={next} />}
        {next && next !== result.finalText && inDraft && !applied && (
          <button
            id="replace-take"
            disabled={busy || running}
            className="btn primary"
            onClick={() => {
              const updated = draft.slice(0, -result.finalText.length) + next;
              setApplied({ previous: draft, updated });
              setDraft(updated);
            }}
          >
            {t('Son dikteyi değiştir', 'Replace last take')}
          </button>
        )}
        {applied && applied.updated === draft && (
          <button
            className="flat"
            disabled={busy}
            onClick={() => {
              setDraft(applied.previous);
              setApplied(null);
            }}
          >
            {t('Geri al', 'Undo')}
          </button>
        )}
      </div>
      {next && (
        <p role="status">
          {preview.needsReview && <ReviewFlag notes={preview.review} />}
          {next}
        </p>
      )}
    </details>
  );
}

export function DictateStudio({
  settings,
  phase,
  startedAt,
  llmReady,
  translatorReady,
  translatorName,
  installTranslator,
  caps,
  draft,
  setDraft,
  ready,
  model,
  downloading,
  result,
  update,
  open,
  forget,
  follow,
  followed,
}: Props) {
  const t = useText();
  const [levels, setLevels] = useState<number[] | null>(null);
  const [undo, setUndo] = useState('');
  const [seconds, setSeconds] = useState(0);
  const listening = phase === 'listening';
  const processing = phase === 'processing';
  const busy = listening || processing;
  const changedAt = useRef(0);
  const mounted = useRef(false);
  const coarse = listening ? 'l' : processing ? 'p' : 'i';
  const micRef = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  useEffect(() => {
    if (mounted.current) changedAt.current = Date.now();
    mounted.current = true;
    if (coarse !== 'i') return;
    // The disabled mic loses focus while processing; hand it back so Space can start the next take.
    if (refocus.current && document.activeElement === document.body) micRef.current?.focus();
    refocus.current = false;
  }, [coarse]);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = editorRef.current;
    if (!el || !result || !draft.endsWith(result.finalText)) return;
    el.scrollTop = el.scrollHeight;
    el.scrollIntoView({ block: 'nearest' });
  }, [result]);
  // Text added from History arrives while Studio is closed, so the end is shown when it opens.
  useEffect(() => {
    const el = editorRef.current;
    if (!el || !follow) return;
    el.scrollTop = el.scrollHeight;
    el.scrollIntoView({ block: 'nearest' });
    followed();
  }, [follow]);
  useEffect(() => {
    if (listening) return window.sozyaz.onLevels(setLevels);
    setLevels(null);
  }, [listening]);
  const translating = settings.mode === 'tr-to-en';
  const hotkey = formatAcceleratorForDisplay(settings.hotkey, caps.platform, settings.uiLanguage);
  const words = draft.trim() ? draft.trim().split(/\s+/u).length : 0;
  useEffect(() => {
    if (!listening) return;
    const start = startedAt || Date.now();
    setSeconds(0);
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 250);
    return () => clearInterval(timer);
  }, [listening, startedAt]);
  useEffect(() => {
    if (draft) setUndo('');
  }, [draft]);
  const seconds1 = (ms: number) =>
    (ms / 1000).toLocaleString(settings.uiLanguage, { maximumFractionDigits: 1 });
  const title = processing
    ? t('İşleniyor…', 'Processing…')
    : !ready
      ? t('Modellere git', 'View models')
      : listening
        ? t('Bitir', 'Finish')
        : t('Dikteyi başlat', 'Start dictation');
  const press = () => {
    const sinceChangeMs = Date.now() - changedAt.current;
    switch (micAction({ ready, downloading, phase, sinceChangeMs })) {
      case 'models':
        return open('models');
      case 'start':
        return void window.sozyaz.startStudioDictation();
      case 'finish':
        refocus.current = document.activeElement === micRef.current;
        return void window.sozyaz.stopDictation();
    }
  };
  const trigger =
    settings.triggerMode === 'toggle' || caps.hotkeyBackend === 'globalShortcut'
      ? t('başlatmak ve bitirmek için basın', 'press to start and finish')
      : settings.triggerMode === 'hold'
        ? t('konuşurken basılı tutun', 'hold while speaking')
        : t('basılı tutun veya bir kez dokunun', 'hold to talk or tap once');
  const langs = {
    turkish: t('Türkçe', 'Turkish'),
    english: t('İngilizce', 'English'),
    auto: t('Otomatik', 'Auto-detect'),
  };

  return (
    <>
      <h1 className="unseen">{t('Karalama', 'Scratchpad')}</h1>
      <div className="desk">
        <div className="sheet">
          <section className="editor">
            <textarea
              id="scratchpad-editor"
              className={draft.length > LONG_DRAFT ? 'long' : ''}
              ref={editorRef}
              value={draft}
              aria-label={t('İstem metni', 'Prompt text')}
              spellCheck={false}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                translating
                  ? t(
                      'Türkçe konuşun, İngilizcesi burada birikir. Dilediğiniz gibi düzenleyin.',
                      'Speak Turkish and the English collects here. Edit it as you like.',
                    )
                  : t('Konuşun, metniniz burada birikir.', 'Speak and your text collects here.')
              }
            />
            <div className="row between editor-bottom">
              <span className="meta">
                {words} {t('kelime', words === 1 ? 'word' : 'words')} · {draft.length}{' '}
                {t('karakter', draft.length === 1 ? 'character' : 'characters')}
              </span>
              <div className="row">
                {undo && !draft ? (
                  <button className="flat" onClick={() => setDraft(undo)}>
                    {t('Geri al', 'Undo')}
                  </button>
                ) : (
                  <button
                    className="flat"
                    disabled={!draft}
                    onClick={() => {
                      setUndo(draft);
                      setDraft('');
                      forget();
                    }}
                  >
                    {t('Temizle', 'Clear')}
                  </button>
                )}
                <Copy text={draft} primary />
              </div>
            </div>
          </section>

          {result && (
            <details className="diff" key={result.rawWhisperText} open={result.needsReview}>
              <summary>
                {t('Son dikte', 'Last dictation')} ·{' '}
                {result.profileName && result.profileName + ' · '}
                {(result.durationMs / 1000).toLocaleString(settings.uiLanguage, {
                  maximumFractionDigits: 1,
                })}{' '}
                {t('sn', 's')}
                {result.timing && result.timing.translation > 0 && (
                  <small>
                    {' '}
                    ({t('tanıma', 'speech')} {seconds1(result.timing.speech)} ·{' '}
                    {t('çeviri', 'translation')} {seconds1(result.timing.translation)})
                  </small>
                )}
              </summary>
              <p>
                <b>
                  {result.correctedSource ? t('Türkçe • Whisper', 'Turkish • Whisper') : 'Whisper'}
                </b>{' '}
                · {result.rawWhisperText}
              </p>
              {result.correctedSource && result.correctedSource !== result.rawWhisperText && (
                <p>
                  <b>{t('Düzeltilen metin', 'Corrected transcript')}</b> · {result.correctedSource}
                </p>
              )}
              <p>
                <b>{t('Sonuç', 'Result')}</b> · {result.finalText}
              </p>
              {!!result.review?.length && <ReviewNotes notes={result.review} />}
              <Copy text={result.finalText} />
              {translatorReady &&
                result.correctedSource &&
                result.correctedSource.length <= 4000 && (
                  <RetryTranslation
                    key={
                      result.durationMs +
                      result.finalText +
                      settings.tone +
                      settings.cleanupTier +
                      settings.selfCorrections +
                      JSON.stringify(settings.terms)
                    }
                    {...{ result, settings, draft, setDraft, busy }}
                  />
                )}
            </details>
          )}
          <Preview
            source={translating && translatorReady && settings.translation === 'source'}
            settings={settings}
          />
        </div>

        <section className="take" aria-label={t('Dikte ayarları', 'Dictation settings')}>
          <div className="segmented" role="group" aria-label={t('Dikte modu', 'Dictation mode')}>
            <button
              disabled={busy}
              aria-pressed={translating}
              onClick={() => void update({ mode: 'tr-to-en' })}
            >
              {langs.turkish}
              <Icon name="arrow" />
              {langs.english}
            </button>
            <button
              disabled={busy}
              aria-pressed={!translating}
              onClick={() => void update({ mode: 'same-language' })}
            >
              {t('Aynı dil', 'Same language')}
            </button>
          </div>
          {!translating && (
            <label className="pick">
              {t('Konuşulan dil', 'Spoken language')}
              <select
                value={settings.sameLanguageSource}
                disabled={busy}
                onChange={(e) =>
                  void update({
                    sameLanguageSource: e.target.value as SpokenLanguage,
                  })
                }
              >
                {Object.entries(langs).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <ProfilePicker {...{ settings, update, busy }} />
          <TonePicker
            value={settings.tone}
            disabled={busy || settings.cleanupTier === 'off'}
            onChange={(tone) => void update({ tone })}
          />
          <label className="pick">
            {t('Temizleme', 'Cleanup')}
            <select
              value={settings.cleanupTier}
              disabled={busy}
              onChange={(e) =>
                void update({
                  cleanupTier: e.target.value as AppSettings['cleanupTier'],
                })
              }
            >
              <option value="off">{t('Kapalı', 'Off')}</option>
              <option value="rules-only">{t('Akıllı kurallar', 'Smart rules')}</option>
              <option value="rules-and-llm">
                {t('Kurallar + ', 'Rules + ') + editorNames[settings.editor]}
              </option>
            </select>
          </label>
          {settings.cleanupTier === 'rules-and-llm' && !llmReady && (
            <div className="banner">
              {t(
                'Qwen yüklü değil. Şimdilik kurallar uygulanır.',
                'Qwen is missing. Using rules for now.',
              )}
              <button className="btn" onClick={() => open('models')}>
                {t('Modeller', 'Models')}
              </button>
            </div>
          )}
          {translating && (
            <>
              <label className="pick">
                {t('Çeviri', 'Translation')}
                <select
                  id="translation"
                  disabled={busy}
                  value={translatorReady ? settings.translation : 'direct'}
                  onChange={(e) =>
                    void update({
                      translation: e.target.value as AppSettings['translation'],
                    })
                  }
                >
                  <option value="direct">{t('Doğrudan · Whisper', 'Direct · Whisper')}</option>
                  {translatorReady && (
                    <option value="source">
                      {t('Önce Türkçe · ', 'Turkish first · ') + translatorName}
                    </option>
                  )}
                </select>
              </label>
              {!translatorReady && (
                <button
                  className="link"
                  disabled={busy || downloading}
                  onClick={() => void installTranslator()}
                >
                  {downloading
                    ? t('İndiriliyor…', 'Downloading…')
                    : t(
                        'Daha doğru çeviri: Hy-MT3 indir (1,3 GB)',
                        'More accurate: download Hy-MT3 (1.3 GB)',
                      )}
                </button>
              )}
            </>
          )}
          <div className="toggles">
            <Toggle
              label={t('Son söylediğimi kullan', 'Resolve spoken corrections')}
              checked={settings.selfCorrections}
              disabled={busy || settings.cleanupTier === 'off'}
              change={(selfCorrections) => void update({ selfCorrections })}
            />
            <Toggle
              label={t('Her kayıtta yeni paragraf', 'New paragraph per take')}
              checked={settings.paragraph}
              change={(paragraph) => void update({ paragraph })}
            />
          </div>
          <div className="take-foot">
            <button className="model-status" onClick={() => open('models')}>
              {!ready && <i className="dot warn" />}
              {ready ? model : t('Model gerekli', 'Model required')}
            </button>
            <p>
              {t('Ses cihazınızda işlenir.', 'Audio is processed on your device.')}{' '}
              {settings.saveHistory
                ? t('Metin geçmişi açık.', 'Text history is on.')
                : t('Metin geçmişi kapalı.', 'Text history is off.')}
            </p>
          </div>
        </section>
      </div>

      <section
        className={'transport ' + (listening ? 'listening' : processing ? 'processing' : '')}
        aria-label={t('Kayıt', 'Recording')}
      >
        {busy && (
          <button
            className="stop"
            title={t('İptal', 'Cancel') + ' · Esc'}
            aria-label={t('İptal', 'Cancel')}
            onClick={() => void window.sozyaz.cancelDictation()}
          >
            <Icon name="close" />
          </button>
        )}
        {listening && <Level levels={levels} />}
        {processing && <Thinking />}
        {listening && startedAt > 0 ? (
          <span className="timer">
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
          </span>
        ) : (
          busy && (
            <strong aria-live="polite">
              {processing
                ? translating
                  ? t('İngilizceye çevriliyor…', 'Translating to English…')
                  : t('Yazılıyor…', 'Writing…')
                : t('Mikrofon açılıyor…', 'Opening microphone…')}
            </strong>
          )
        )}
        <button
          id="studio-dictate-btn"
          ref={micRef}
          className="mic"
          aria-label={title}
          title={title}
          disabled={processing || (!busy && !ready && downloading)}
          onClick={press}
        >
          {listening ? <i className="square" /> : <Icon name="mic" />}
        </button>
        {!busy &&
          (ready ? (
            <>
              <strong>{t('Dikte et', 'Dictate')}</strong>
              <small>
                {caps.hotkeyWarning
                  ? t('Düğmeye tıklayın', 'Click the button')
                  : hotkey + ' · ' + trigger}
              </small>
            </>
          ) : (
            <button className="link" onClick={() => open('models')}>
              {downloading
                ? t('Model indiriliyor…', 'Downloading model…')
                : t('Konuşma modeli indirin', 'Download a speech model')}
            </button>
          ))}
      </section>
    </>
  );
}
