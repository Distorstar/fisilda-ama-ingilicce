import { EditorOptions, OutputOptions } from './OutputOptions';
import { Icon, useText } from './Ui';
import React, { useEffect, useRef, useState } from 'react';
import {
  acceleratorsConflict,
  formatAcceleratorForDisplay,
  parseAccelerator,
} from '../../../shared/hotkeys';
import { termKey } from '../../../shared/text';
import {
  QUICK_KEYS,
  type QuickKey,
  type AppSettings,
  type SystemCapabilities,
} from '../../../shared/types';

type ShortcutKey = 'hotkey' | 'modeSwitchHotkey' | QuickKey;
export type SettingsPanelId = 'audio' | 'shortcuts' | 'writing' | 'privacy';
interface SettingsPanelProps {
  busy: boolean;
  panel: SettingsPanelId;
  onPanel: (panel: SettingsPanelId) => void;
  settings: AppSettings;
  capabilities: SystemCapabilities | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onResetSettings: () => Promise<void>;
  onRefreshCapabilities: () => Promise<void>;
}

const MODIFIER_EVENT_KEYS = new Set([
  'Control',
  'Shift',
  'Alt',
  'AltGraph',
  'Meta',
  'OS',
  'CapsLock',
  'NumLock',
]);

const CODE_TO_KEY_TOKEN: Record<string, string> = {
  Space: 'Space',
  Enter: 'Enter',
  NumpadEnter: 'Enter',
  Tab: 'Tab',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Insert: 'Insert',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
  Semicolon: 'Semicolon',
  Equal: 'Equal',
  Comma: 'Comma',
  Minus: 'Minus',
  Period: 'Period',
  Slash: 'Slash',
  Backquote: 'Backquote',
  BracketLeft: 'BracketLeft',
  Backslash: 'Backslash',
  BracketRight: 'BracketRight',
  Quote: 'Quote',
};

function extractModifierTokens(e: KeyboardEvent, platform: NodeJS.Platform): string[] {
  const mods: string[] = [];
  if (e.ctrlKey) {
    mods.push('Ctrl');
  }
  if (e.altKey || e.key === 'AltGraph') {
    mods.push('Alt');
  }
  if (e.shiftKey) {
    mods.push('Shift');
  }
  if (e.metaKey) {
    mods.push(platform === 'darwin' ? 'Command' : 'Super');
  }
  return mods;
}

function extractMainKeyToken(e: KeyboardEvent): string | null {
  if (MODIFIER_EVENT_KEYS.has(e.key)) {
    return null;
  }

  if (/^Key([A-Z])$/.test(e.code)) {
    return e.code.slice(3);
  }
  if (/^Digit([0-9])$/.test(e.code)) {
    return e.code.slice(5);
  }
  if (/^F([1-9]|1[0-2])$/i.test(e.code)) {
    return e.code.toUpperCase();
  }
  if (e.code in CODE_TO_KEY_TOKEN) {
    return CODE_TO_KEY_TOKEN[e.code];
  }

  if (e.key.length === 1 && /[a-z0-9]/i.test(e.key)) {
    return e.key.toUpperCase();
  }
  if (/^F([1-9]|1[0-2])$/i.test(e.key)) {
    return e.key.toUpperCase();
  }
  return null;
}

const presets = (platform: NodeJS.Platform) =>
  platform === 'darwin'
    ? ['Ctrl+Alt', 'AltRight', 'MetaRight', 'Ctrl+Alt+Space', 'CommandOrControl+Shift+Space']
    : ['Ctrl+Alt', 'CtrlRight', 'Ctrl+Shift', 'Ctrl+Alt+Space', 'CommandOrControl+Shift+Space'];

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  busy,
  panel,
  onPanel,
  settings,
  capabilities,
  onUpdateSettings,
  onResetSettings,
  onRefreshCapabilities,
}) => {
  const t = useText();
  useEffect(() => {
    stopMicTest();
    setCapturingTarget(null);
  }, [panel]);
  const [heard, setHeard] = useState('');
  const [written, setWritten] = useState('');
  const [micError, setMicError] = useState(false);
  const micSession = useRef(0);
  const platform: NodeJS.Platform = capabilities?.platform ?? 'linux';
  const [capturingTarget, setCapturingTarget] = useState<ShortcutKey | null>(null);
  const [livePreviewChord, setLivePreviewChord] = useState<string | null>(null);
  const [shortcutError, setShortcutError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [testingMic, setTestingMic] = useState(false);
  const [micLevel, setMicLevel] = useState(0);

  const peakModifierChordRef = useRef<string | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef<number | null>(null);

  const loadDevices = async () => {
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices(list.filter((d) => d.kind === 'audioinput' && d.deviceId));
    } catch {
      setDevices([]);
    }
  };

  useEffect(() => {
    const stop = () => {
      stopMicTest();
      setCapturingTarget(null);
    };
    window.addEventListener('blur', stop);
    void loadDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', loadDevices);
    return () => {
      window.removeEventListener('blur', stop);
      navigator.mediaDevices?.removeEventListener?.('devicechange', loadDevices);
      stopMicTest();
    };
  }, []);

  const commitCapturedAccelerator = (target: ShortcutKey, accelerator: string) => {
    const keys: ShortcutKey[] = ['hotkey', 'modeSwitchHotkey', ...QUICK_KEYS];
    if (
      keys.some(
        (key) => key !== target && acceleratorsConflict(accelerator, settings[key], platform),
      )
    ) {
      setShortcutError(t('Bu kısayol zaten atanmış.', 'That shortcut is already in use.'));
      setCapturingTarget(null);
      setLivePreviewChord(null);
      peakModifierChordRef.current = null;
      return;
    }

    setShortcutError(null);
    setCapturingTarget(null);
    setLivePreviewChord(null);
    peakModifierChordRef.current = null;
    void onUpdateSettings({ [target]: accelerator });
  };

  useEffect(() => {
    if (!capturingTarget) {
      setLivePreviewChord(null);
      peakModifierChordRef.current = null;
      return;
    }

    setShortcutError(null);
    peakModifierChordRef.current = null;
    void window.sozyaz.setHotkeyCaptureMode(true);

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      if (e.key === 'Escape') {
        setCapturingTarget(null);
        setLivePreviewChord(null);
        peakModifierChordRef.current = null;
        return;
      }

      const mods = extractModifierTokens(e, platform);
      const mainKey = extractMainKeyToken(e);

      if (!mainKey) {
        if (mods.length > 0) {
          const joined = mods.join('+');
          setLivePreviewChord(joined);
          if (capturingTarget === 'hotkey' && mods.length >= 2) {
            peakModifierChordRef.current = joined;
          }
        }
        return;
      }

      if (mods.length === 0 && !/^F([1-9]|1[0-2])$/.test(mainKey)) {
        setShortcutError(
          t(
            'Bir değiştirici tuş ekleyin veya F1–F12 kullanın.',
            'Include a modifier key or use F1–F12.',
          ),
        );
        return;
      }

      const fullAccelerator = [...mods, mainKey].join('+');
      commitCapturedAccelerator(capturingTarget, fullAccelerator);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      if (capturingTarget === 'hotkey' && peakModifierChordRef.current) {
        const chord = peakModifierChordRef.current;
        commitCapturedAccelerator('hotkey', chord);
        return;
      }

      const remaining = extractModifierTokens(e, platform);
      setLivePreviewChord(remaining.length > 0 ? remaining.join('+') : null);
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      void window.sozyaz.setHotkeyCaptureMode(false);
    };
  }, [capturingTarget, onUpdateSettings, platform, settings.hotkey, settings.modeSwitchHotkey]);

  const stopMicTest = () => {
    micSession.current++;
    if (micRafRef.current !== null) {
      cancelAnimationFrame(micRafRef.current);
      micRafRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (micCtxRef.current) {
      void micCtxRef.current.close();
      micCtxRef.current = null;
    }
    setTestingMic(false);
    setMicLevel(0);
  };

  const toggleMicTest = async () => {
    if (testingMic) {
      stopMicTest();
      return;
    }
    const session = ++micSession.current;
    setMicError(false);
    setTestingMic(true);
    try {
      const constraints: MediaStreamConstraints = {
        audio:
          settings.microphoneDeviceId && settings.microphoneDeviceId !== 'default'
            ? { deviceId: { exact: settings.microphoneDeviceId } }
            : true,
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      if (session !== micSession.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      micStreamRef.current = stream;
      void loadDevices();
      const ctx = new AudioContext();
      micCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);

      const buf = new Uint8Array(analyser.frequencyBinCount);
      const loop = () => {
        analyser.getByteTimeDomainData(buf);
        let peak = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = Math.abs((buf[i] - 128) / 128);
          if (v > peak) peak = v;
        }
        setMicLevel(Math.min(100, Math.round(peak * 220)));
        micRafRef.current = requestAnimationFrame(loop);
      };
      micRafRef.current = requestAnimationFrame(loop);
    } catch {
      if (micSession.current !== session) return;
      setMicError(true);
      stopMicTest();
    }
  };

  useEffect(() => {
    if (busy) {
      stopMicTest();
      setCapturingTarget(null);
    }
  }, [busy]);
  const shortcut = (target: ShortcutKey, label: string) => {
    const capturing = capturingTarget === target;
    return (
      <div className="setting">
        <span>{label}</span>
        <div className="row">
          <kbd>
            {capturing
              ? livePreviewChord || t('Tuşlara basın…', 'Press keys…')
              : settings[target]
                ? formatAcceleratorForDisplay(settings[target], platform, settings.uiLanguage)
                : t('Atanmadı', 'Unassigned')}
          </kbd>
          {target !== 'hotkey' &&
            target !== 'modeSwitchHotkey' &&
            settings[target] &&
            !capturing && (
              <button
                className="link"
                disabled={busy}
                onClick={() => void onUpdateSettings({ [target]: '' })}
              >
                {t('Kaldır', 'Clear')}
              </button>
            )}
          <button
            className="btn"
            disabled={busy}
            onClick={() => setCapturingTarget(capturing ? null : target)}
          >
            {capturing ? t('İptal', 'Cancel') : t('Değiştir', 'Change')}
          </button>
        </div>
      </div>
    );
  };
  const toggle = (
    key:
      | 'autoPaste'
      | 'restoreClipboard'
      | 'saveHistory'
      | 'incremental'
      | 'sounds'
      | 'warmMicrophone'
      | 'technical'
      | 'startHidden'
      | 'launchAtLogin'
      | 'voiceDetection',
    label: string,
    hint: string,
  ) => (
    <div className="setting">
      <div>
        {label}
        <p>{hint}</p>
      </div>
      <button
        className="flat"
        role="switch"
        aria-checked={settings[key]}
        aria-label={label}
        disabled={
          (key !== 'saveHistory' && busy) || (key === 'launchAtLogin' && !capabilities?.packaged)
        }
        onClick={() => void onUpdateSettings({ [key]: !settings[key] })}
      >
        <span className="switch" />
      </button>
    </div>
  );
  const request = async (kind: 'microphone' | 'accessibility') => {
    await window.sozyaz.requestPermissions(kind);
    await onRefreshCapabilities();
  };
  const canAdd =
    !!heard.trim() &&
    !!written.trim() &&
    settings.terms.length < 100 &&
    !settings.terms.some((term) => termKey(term.heard) === termKey(heard.trim()));
  return (
    <>
      <header>
        <h1>{t('Ayarlar', 'Settings')}</h1>
        {confirmReset ? (
          <div className="row wrap">
            <button className="btn" onClick={() => setConfirmReset(false)}>
              {t('Vazgeç', 'Cancel')}
            </button>
            <button
              className="btn danger"
              disabled={busy}
              onClick={() => {
                setConfirmReset(false);
                void onResetSettings();
              }}
            >
              {t('Ayarları ve sözlüğü sıfırla', 'Reset settings and glossary')}
            </button>
          </div>
        ) : (
          <button className="btn" onClick={() => setConfirmReset(true)}>
            {t('Varsayılana dön', 'Restore defaults')}
          </button>
        )}
      </header>
      <div className="settings-nav">
        {(
          [
            ['audio', t('Ses ve hız', 'Audio & speed')],
            ['shortcuts', t('Kısayollar', 'Shortcuts')],
            ['writing', t('Yazım ve pano', 'Writing & paste')],
            ['privacy', t('Gizlilik ve sistem', 'Privacy & system')],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            id={'settings-' + id}
            aria-pressed={panel === id}
            onClick={() => {
              stopMicTest();
              setCapturingTarget(null);
              onPanel(id);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {panel === 'shortcuts' && (
        <section className="card">
          <h2>{t('Genel kısayollar', 'Global shortcuts')}</h2>
          {capabilities?.hotkeyWarning && (
            <p className="banner">
              {t(
                'Kısayol kullanılamıyor. Ctrl + Alt + Space gibi farklı bir birleşim deneyin.',
                'Shortcut unavailable. Try another combination such as Ctrl + Alt + Space.',
              )}
            </p>
          )}
          {shortcutError && (
            <p role="alert" className="red">
              {shortcutError}
            </p>
          )}
          {shortcut('hotkey', t('Dikteyi başlat veya bitir', 'Start or finish dictation'))}
          {parseAccelerator(settings.hotkey, platform)?.soloKey && (
            <p>
              {t(
                '{ad} tek başına kullanıldığında dikteyi başlatır. Başka bir tuşla birlikte basıldığında yok sayılır.',
                '{name} starts dictation when used on its own. It is ignored when pressed together with another key.',
              ).replace(
                /\{(ad|name)\}/,
                formatAcceleratorForDisplay(settings.hotkey, platform, settings.uiLanguage),
              )}
            </p>
          )}
          <div className="row wrap">
            {presets(platform).map((acc) => (
              <button
                key={acc}
                disabled={busy}
                className="btn"
                aria-pressed={acceleratorsConflict(settings.hotkey, acc, platform)}
                onClick={() => commitCapturedAccelerator('hotkey', acc)}
              >
                {formatAcceleratorForDisplay(acc, platform, settings.uiLanguage)}
              </button>
            ))}
          </div>
          {shortcut(
            'modeSwitchHotkey',
            t('Çeviri ve aynı dil arasında geçiş', 'Switch between translation and same language'),
          )}
          <div className="setting">
            <span>{t('Tuş davranışı', 'Shortcut behavior')}</span>
            <div
              className="segmented"
              role="group"
              aria-label={t('Tuş davranışı', 'Shortcut behavior')}
            >
              {(
                [
                  ['hybrid', t('Karma', 'Hybrid')],
                  ['hold', t('Basılı tut', 'Hold')],
                  ['toggle', t('Aç / kapat', 'Toggle')],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  disabled={busy}
                  aria-pressed={settings.triggerMode === v}
                  onClick={() => void onUpdateSettings({ triggerMode: v })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <h2>{t('Tek seferlik kısayollar', 'One-time shortcuts')}</h2>
          <p>
            {t(
              'Başlatmak için bir kez, bitirmek için tekrar basın. Profil ayarları korunur.',
              'Press once to start and again to finish. Your profile stays unchanged.',
            )}
          </p>
          {shortcut('rawHotkey', t('Ham dikte · aynı dil', 'Raw dictation · same language'))}
          {shortcut(
            'translateHotkey',
            t('Türkçeden İngilizceye çevir', 'Translate Turkish to English'),
          )}
          {shortcut('promptHotkey', t('İngilizce yapay zekâ istemi', 'Structured English prompt'))}
          {shortcut(
            'recoverHotkey',
            t('Son dikteyi tekrar yapıştır', 'Paste last dictation again'),
          )}
          {!!capabilities?.unavailableShortcuts?.length && (
            <p role="alert" className="red">
              {t('Kullanılamayan kısayollar', 'Unavailable shortcuts')} ·{' '}
              {capabilities.unavailableShortcuts.map((k) => settings[k]).join(', ')}
            </p>
          )}
        </section>
      )}
      {panel === 'writing' && (
        <>
          <EditorOptions
            key={settings.editorModel}
            settings={settings}
            busy={busy}
            update={onUpdateSettings}
          />
          <section className="card">
            <h2>{t('Genel yazım ve yapıştırma', 'Global writing and paste settings')}</h2>
            <p>
              {t(
                'Uygulamaya özel değişiklikler için Profiller bölümünü kullanın.',
                'Use Profiles to override these settings for individual apps.',
              )}
            </p>
            <OutputOptions
              value={settings}
              disabled={busy}
              mac={platform === 'darwin'}
              change={(p) => void onUpdateSettings(p)}
              restore={settings.restoreClipboard}
            />
          </section>
          <section className="card">
            <h2>
              {t('Kişisel sözlük', 'Personal glossary')} <small>{settings.terms.length}/100</small>
            </h2>
            <p>
              {t(
                'Çeviri veya dikte sonucunda sıkça yanlış yazılan ifadeleri otomatik düzeltin.',
                'Automatically correct words that often come out wrong after translation or dictation.',
              )}
            </p>
            {toggle(
              'technical',
              t('Teknik terimleri tanı', 'Recognize technical terms'),
              t(
                'Supabase, PostgreSQL, Next.js ve benzer adları düzeltir. Önce Türkçe modunda çeviriden önce uygulanır.',
                'Correct names like Supabase, PostgreSQL and Next.js before translation in Turkish-first mode.',
              ),
            )}
            <form
              className="row"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!canAdd) return;
                await onUpdateSettings({
                  terms: [...settings.terms, { heard: heard.trim(), written: written.trim() }],
                });
                setHeard('');
                setWritten('');
              }}
            >
              <input
                maxLength={80}
                aria-label={t('Algılanan ifade', 'Recognized phrase')}
                value={heard}
                placeholder="super base"
                onChange={(e) => setHeard(e.target.value)}
              />
              <Icon name="arrow" />
              <input
                maxLength={160}
                aria-label={t('Doğru yazım', 'Correct spelling')}
                value={written}
                placeholder="Supabase"
                onChange={(e) => setWritten(e.target.value)}
              />
              <button className="btn primary" disabled={!canAdd}>
                {t('Ekle', 'Add')}
              </button>
            </form>
            {settings.terms.map((term) => (
              <div className="row term" key={term.heard}>
                <span>{term.heard}</span>
                <Icon name="arrow" />
                <span>{term.written}</span>
                <button
                  className="flat red"
                  aria-label={t('Sil', 'Delete') + ' ' + term.heard}
                  onClick={() =>
                    void onUpdateSettings({
                      terms: settings.terms.filter((other) => other !== term),
                    })
                  }
                >
                  <Icon name="trash" />
                </button>
              </div>
            ))}
          </section>
        </>
      )}
      {panel === 'audio' && (
        <>
          <section className="card">
            <h2>{t('Ses girişi', 'Audio input')}</h2>
            <div className="row wrap">
              <select
                disabled={testingMic}
                value={settings.microphoneDeviceId}
                onChange={(e) => void onUpdateSettings({ microphoneDeviceId: e.target.value })}
                aria-label={t('Mikrofon', 'Microphone')}
              >
                <option value="default">{t('Sistem mikrofonu', 'System microphone')}</option>
                {settings.microphoneDeviceId !== 'default' &&
                  !devices.some((d) => d.deviceId === settings.microphoneDeviceId) && (
                    <option value={settings.microphoneDeviceId}>
                      {t('Seçili mikrofon', 'Selected microphone')}
                    </option>
                  )}
                {devices
                  .filter((d) => d.deviceId !== 'default')
                  .map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || t('Mikrofon ', 'Microphone ') + (i + 1)}
                    </option>
                  ))}
              </select>
              <button className="btn" disabled={busy} onClick={() => void toggleMicTest()}>
                {testingMic
                  ? t('Testi durdur', 'Stop test')
                  : t('Mikrofonu dene', 'Test microphone')}
              </button>
            </div>
            {testingMic && (
              <progress aria-label={t('Ses düzeyi', 'Volume')} max={100} value={micLevel} />
            )}
            {micError && (
              <p role="alert">
                {t(
                  'Mikrofon iznini ve seçili cihazı kontrol edin.',
                  'Check microphone permissions and the selected device.',
                )}
              </p>
            )}
            {toggle(
              'warmMicrophone',
              t('Mikrofonu hazır tut', 'Keep microphone warm'),
              t(
                'Dikte dışında da mikrofon açık kalır. Boştayken ses kaydedilmez.',
                'Keeps the microphone open between recordings. No idle audio is stored.',
              ),
            )}
            {toggle(
              'sounds',
              t('Dikte sesleri', 'Recording sounds'),
              t(
                'Mikrofon hazır olduğunda ve kayıt bittiğinde kısa bir ses çalar.',
                'Play a short cue when the microphone is ready and recording ends.',
              ),
            )}
            {toggle(
              'voiceDetection',
              t('Konuşmayı algıla', 'Detect speech'),
              t(
                'Silero ile sessiz ve yalnızca gürültü içeren kısımları atlar.',
                'Use Silero to skip silence and background noise.',
              ),
            )}
          </section>
          <section className="card">
            <div className="row between">
              <h2>{t('Konuşma motoru', 'Speech engine')}</h2>
              <button className="link" onClick={() => void onRefreshCapabilities()}>
                {capabilities?.speechBackend && capabilities.speechBackend !== 'idle'
                  ? capabilities.speechBackend.toUpperCase()
                  : t('Beklemede', 'Idle')}{' '}
                · {t('Yenile', 'Refresh')}
              </button>
            </div>
            <div className="fields">
              <label>
                {t('Donanım hızlandırması', 'Acceleration')}
                <select
                  disabled={busy}
                  value={settings.acceleration}
                  onChange={(e) =>
                    void onUpdateSettings({
                      acceleration: e.target.value as AppSettings['acceleration'],
                    })
                  }
                >
                  <option value="auto">
                    {t('Otomatik', 'Automatic')} ·{' '}
                    {platform === 'darwin' ? 'Core ML' : platform === 'win32' ? 'DirectML' : 'CUDA'}{' '}
                    / CPU
                  </option>
                  <option value="cpu">{t('Yalnızca CPU', 'CPU only')}</option>
                </select>
              </label>
              <label>
                {t('Boştayken belleği boşalt', 'Unload idle models')}
                <select
                  disabled={busy}
                  value={settings.idleMinutes}
                  onChange={(e) => void onUpdateSettings({ idleMinutes: Number(e.target.value) })}
                >
                  {[1, 5, 15, 30].map((n) => (
                    <option key={n} value={n}>
                      {n} {t('dk', 'min')}
                    </option>
                  ))}
                  <option value={0}>{t('Bellekte tut', 'Keep loaded')}</option>
                </select>
              </label>
            </div>
            {toggle(
              'incremental',
              t('Konuşurken yazıya çevir', 'Transcribe while speaking'),
              t(
                'Duraklamalarda tamamlanan bölümleri işler. Yalnızca son metin yapıştırılır.',
                'Process complete phrases at pauses. Only the finished text is pasted.',
              ),
            )}
          </section>
        </>
      )}
      {panel === 'privacy' && (
        <>
          <section className="card">
            <h2>{t('Başlangıç', 'Startup')}</h2>
            {toggle(
              'launchAtLogin',
              t('Oturum açıldığında başlat', 'Launch at login'),
              capabilities?.packaged
                ? t(
                    'Bilgisayarınızda oturum açtığınızda Sözyaz başlar.',
                    'Start Sözyaz when you sign in.',
                  )
                : t('Kurulu uygulamada kullanılabilir.', 'Available in the packaged app.'),
            )}
            {toggle(
              'startHidden',
              t('Arka planda başlat', 'Start in the background'),
              t(
                'Stüdyoyu açmak için tepsi simgesine tıklayın.',
                'Click the tray icon to open Studio.',
              ),
            )}
          </section>
          <section className="card">
            <h2>{t('Pano ve gizlilik', 'Clipboard and privacy')}</h2>
            {toggle(
              'autoPaste',
              t('Otomatik yapıştır', 'Auto-paste'),
              t(
                'Kısayolla başlatılan dikteyi odaktaki uygulamaya yapıştırır. Kapalıysa yalnızca panoya kopyalar.',
                'Paste shortcut dictations into the focused app. When off, only copy them to the clipboard.',
              ),
            )}
            {toggle(
              'restoreClipboard',
              t('Önceki pano içeriğini geri yükle', 'Restore previous clipboard'),
              t(
                'Metin, biçimlendirme ve görseller geri yüklenir. Kopyalanmış dosyalar geri yüklenmeyebilir.',
                'Restores text, formatting and images. Copied files may not be restored.',
              ),
            )}
            {toggle(
              'saveHistory',
              t('Dikte geçmişi', 'Dictation history'),
              t(
                'Son 200 metin cihazda şifrelenmeden saklanır. Kapatmak önceki kayıtları silmez.',
                'The last 200 transcripts are stored locally without encryption. Turning this off keeps existing entries.',
              ),
            )}
          </section>
          {capabilities && (
            <section className="card">
              <div className="row between">
                <h2>{t('Sistem ve izinler', 'System and permissions')}</h2>
                <button className="btn" onClick={() => void onRefreshCapabilities()}>
                  {t('Yenile', 'Refresh')}
                </button>
              </div>
              <p>
                {platform} · {capabilities.displayServer} ·{' '}
                {capabilities.hotkeyBackend === 'unavailable'
                  ? t('Kısayol devre dışı', 'Shortcut inactive')
                  : capabilities.hotkeyBackend}{' '}
                ·{' '}
                {capabilities.pasteToolAvailable
                  ? capabilities.pasteToolName
                  : t('Yapıştırma aracı bulunamadı', 'Paste tool unavailable')}
              </p>
              {platform === 'darwin' && (
                <div className="row wrap">
                  <button
                    className="btn"
                    disabled={capabilities.micAccessStatus === 'granted'}
                    onClick={() => void request('microphone')}
                  >
                    {t('Mikrofon', 'Microphone')}{' '}
                    {capabilities.micAccessStatus === 'granted' && '✓'}
                  </button>
                  <button
                    className="btn"
                    disabled={capabilities.accessibilityTrusted}
                    onClick={() => void request('accessibility')}
                  >
                    {t('Erişilebilirlik', 'Accessibility')}{' '}
                    {capabilities.accessibilityTrusted && '✓'}
                  </button>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </>
  );
};
