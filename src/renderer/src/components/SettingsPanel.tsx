import React, { useEffect, useRef, useState } from 'react';
import {
  acceleratorsConflict,
  formatAcceleratorForDisplay,
} from '../../../shared/hotkeys';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type SystemCapabilities,
  type TriggerMode,
} from '../../../shared/types';

interface SettingsPanelProps {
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

const HOTKEY_PRESETS: Array<{ label: string; accelerator: string }> = [
  { label: 'Ctrl + Alt (Varsayılan)', accelerator: 'Ctrl+Alt' },
  { label: 'Ctrl + Shift', accelerator: 'Ctrl+Shift' },
  { label: 'Ctrl + Alt + Space', accelerator: 'Ctrl+Alt+Space' },
  { label: 'Ctrl + Shift + Space', accelerator: 'CommandOrControl+Shift+Space' },
];

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  settings,
  capabilities,
  onUpdateSettings,
  onResetSettings,
  onRefreshCapabilities,
}) => {
  const platform: NodeJS.Platform = capabilities?.platform ?? 'linux';
  const [capturingTarget, setCapturingTarget] = useState<'hotkey' | 'modeSwitchHotkey' | null>(null);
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
    void loadDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', loadDevices);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', loadDevices);
      stopMicTest();
    };
  }, []);

  const commitCapturedAccelerator = (
    target: 'hotkey' | 'modeSwitchHotkey',
    accelerator: string,
  ) => {
    const otherAcc = target === 'hotkey' ? settings.modeSwitchHotkey : settings.hotkey;
    if (acceleratorsConflict(accelerator, otherAcc, platform)) {
      setShortcutError(
        `${formatAcceleratorForDisplay(accelerator, platform)} zaten ${
          target === 'hotkey' ? 'Hızlı Mod Değiştirme' : 'Dikte Kısayolu'
        } için atanmış. Lütfen farklı bir kısayol seçin.`,
      );
      setCapturingTarget(null);
      setLivePreviewChord(null);
      peakModifierChordRef.current = null;
      return;
    }

    setShortcutError(null);
    setCapturingTarget(null);
    setLivePreviewChord(null);
    peakModifierChordRef.current = null;
    const patch = target === 'hotkey' ? { hotkey: accelerator } : { modeSwitchHotkey: accelerator };
    void onUpdateSettings(patch);
  };

  useEffect(() => {
    if (!capturingTarget) {
      setLivePreviewChord(null);
      peakModifierChordRef.current = null;
      return;
    }

    setShortcutError(null);
    peakModifierChordRef.current = null;
    void window.fisilda.setHotkeyCaptureMode(true);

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

      if (capturingTarget === 'modeSwitchHotkey' && mods.length === 0 && !/^F([1-9]|1[0-2])$/.test(mainKey)) {
        setShortcutError('Mod değiştirme kısayolu için en az bir değiştirici tuş kullanın (örn. Ctrl + Alt + M).');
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
      void window.fisilda.setHotkeyCaptureMode(false);
    };
  }, [capturingTarget, onUpdateSettings, platform, settings.hotkey, settings.modeSwitchHotkey]);

  const stopMicTest = () => {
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
    try {
      const constraints: MediaStreamConstraints = {
        audio:
          settings.microphoneDeviceId && settings.microphoneDeviceId !== 'default'
            ? { deviceId: { exact: settings.microphoneDeviceId } }
            : true,
      };
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints);
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      await loadDevices();
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);

      micStreamRef.current = stream;
      micCtxRef.current = ctx;
      setTestingMic(true);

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
      stopMicTest();
    }
  };

  const hasSavedDeviceInList =
    settings.microphoneDeviceId === 'default' ||
    devices.some((d) => d.deviceId === settings.microphoneDeviceId);

  return (
    <>
      <div className="page-header">
        <div>
          <h2 className="page-title">Kısayollar ve Sistem</h2>
          <p className="page-subtitle">
            Ctrl + Alt gibi genel dikte kısayollarını, tetikleme davranışını, mikrofon girişini ve otomatik yapıştırmayı yapılandırın.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          {confirmReset ? (
            <>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  setConfirmReset(false);
                  setShortcutError(null);
                  void onResetSettings();
                }}
              >
                Sıfırlamayı Onayla
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setConfirmReset(false)}
              >
                Vazgeç
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setConfirmReset(true)}
              title={`Varsayılan ayarlara dön (${formatAcceleratorForDisplay(DEFAULT_SETTINGS.hotkey, platform)})`}
            >
              Varsayılanlara Sıfırla
            </button>
          )}
        </div>
      </div>

      {capabilities?.hotkeyWarning && (
        <div className="setup-banner">
          <div className="setup-banner-text">
            <strong>Kısayol altyapısı bildirimi</strong>
            <span>{capabilities.hotkeyWarning}</span>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void onUpdateSettings({ hotkey: 'Ctrl+Alt+Space' })}
          >
            Ctrl + Alt + Space Kullan
          </button>
        </div>
      )}

      {shortcutError && (
        <div className="setup-banner">
          <div className="setup-banner-text">
            <strong>Kısayol çakışması</strong>
            <span>{shortcutError}</span>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => setShortcutError(null)}>
            Kapat
          </button>
        </div>
      )}

      <section className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Genel Kısayollar ve Tetikleme Davranışı</h3>
            <p className="card-desc">
              Hem <strong>Ctrl + Alt</strong> gibi yalnızca değiştirici tuşlardan oluşan kısayolları hem de çoklu tuş kombinasyonlarını destekler. Diğer kısayollarınız (Ctrl + Alt + T, Ctrl + Alt + M veya Türkçe Q klavyedeki AltGr karakterleri) etkilenmeden çalışmaya devam eder.
            </p>
          </div>
        </div>

        <div className="setting-row">
          <div className="setting-copy">
            <span className="setting-label">Dikte Kısayolu</span>
            <span className="setting-hint">
              Herhangi bir uygulamada sesi kaydetmek ve odaktaki alana otomatik yapıştırmak için basılı tutun veya kısa basın.
            </span>
            <div className="preset-row">
              <span className="preset-label">Hazır seçenekler:</span>
              {HOTKEY_PRESETS.map((preset) => (
                <button
                  key={preset.accelerator}
                  type="button"
                  className={`chip-btn ${
                    acceleratorsConflict(settings.hotkey, preset.accelerator, platform)
                      ? 'active'
                      : ''
                  }`}
                  onClick={() => commitCapturedAccelerator('hotkey', preset.accelerator)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span className={`kbd ${capturingTarget === 'hotkey' ? 'capturing' : ''}`}>
              {capturingTarget === 'hotkey'
                ? livePreviewChord
                  ? `${formatAcceleratorForDisplay(livePreviewChord, platform)} (bırakın veya tuş ekleyin…)`
                  : 'Tuşlara basın…'
                : formatAcceleratorForDisplay(settings.hotkey, platform)}
            </span>
            <button
              type="button"
              id="record-dictation-hotkey-btn"
              className={`btn btn-sm ${capturingTarget === 'hotkey' ? 'btn-primary' : ''}`}
              onClick={() =>
                setCapturingTarget((curr) => (curr === 'hotkey' ? null : 'hotkey'))
              }
            >
              {capturingTarget === 'hotkey' ? 'İptal (Esc)' : 'Tuş Ata'}
            </button>
          </div>
        </div>

        <div className="setting-row">
          <div className="setting-copy">
            <span className="setting-label">Hızlı Mod Değiştirme Kısayolu</span>
            <span className="setting-hint">
              Türkçe Konuş → İngilizce Yaz ile Aynı Dil modları arasında her yerden anında geçiş yapar.
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span className={`kbd ${capturingTarget === 'modeSwitchHotkey' ? 'capturing' : ''}`}>
              {capturingTarget === 'modeSwitchHotkey'
                ? livePreviewChord
                  ? `${formatAcceleratorForDisplay(livePreviewChord, platform)} + …`
                  : 'Değiştirici + tuş basın…'
                : formatAcceleratorForDisplay(settings.modeSwitchHotkey, platform)}
            </span>
            <button
              type="button"
              id="record-mode-hotkey-btn"
              className={`btn btn-sm ${capturingTarget === 'modeSwitchHotkey' ? 'btn-primary' : ''}`}
              onClick={() =>
                setCapturingTarget((curr) =>
                  curr === 'modeSwitchHotkey' ? null : 'modeSwitchHotkey',
                )
              }
            >
              {capturingTarget === 'modeSwitchHotkey' ? 'İptal (Esc)' : 'Tuş Ata'}
            </button>
          </div>
        </div>

        <div className="setting-row">
          <div className="setting-copy">
            <span className="setting-label">Tetikleme Modu</span>
            <span className="setting-hint">
              Hibrit modda basılı tutarak konuşabilir VEYA kısa basarak (&lt;260 ms) eller serbest dikteyi kilitleyebilirsiniz.
            </span>
          </div>
          <div className="segmented" role="group" aria-label="Tetikleme modu">
            {(
              [
                ['hybrid', 'Hibrit'],
                ['hold', 'Bas-Konuş'],
                ['toggle', 'Aç / Kapat'],
              ] as Array<[TriggerMode, string]>
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`segmented-btn ${settings.triggerMode === val ? 'active' : ''}`}
                onClick={() => void onUpdateSettings({ triggerMode: val })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Mikrofon ve Otomatik Yapıştırma</h3>
            <p className="card-desc">
              Tercih ettiğiniz ses giriş cihazını ve pano yapıştırma davranışını seçin.
            </p>
          </div>
        </div>

        <div className="setting-row">
          <div className="setting-copy">
            <span className="setting-label">Mikrofon Girişi</span>
            <span className="setting-hint">
              Ek bağımlılık gerektirmeden WebAudio ile 16 kHz’de yakalanır ve sessiz bölümler otomatik kırpılır.
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <select
              className="select-input"
              value={settings.microphoneDeviceId}
              onChange={(e) => void onUpdateSettings({ microphoneDeviceId: e.target.value })}
              aria-label="Mikrofon cihazı"
            >
              <option value="default">Sistem Varsayılan Mikrofonu</option>
              {!hasSavedDeviceInList && (
                <option value={settings.microphoneDeviceId}>
                  Bağlantısı kesilmiş mikrofon (varsayılan kullanılıyor)
                </option>
              )}
              {devices
                .filter((dev) => dev.deviceId !== 'default')
                .map((dev, i) => (
                  <option key={dev.deviceId || i} value={dev.deviceId}>
                    {dev.label || `Mikrofon ${i + 1}`}
                  </option>
                ))}
            </select>
            <button type="button" className="btn btn-sm" onClick={() => void toggleMicTest()}>
              {testingMic ? 'Testi Durdur' : 'Mikrofonu Test Et'}
            </button>
            {testingMic && (
              <div className="mic-meter" aria-label="Mikrofon ses seviyesi">
                <div className="mic-meter-fill" style={{ width: `${micLevel}%` }} />
              </div>
            )}
          </div>
        </div>

        <div className="setting-row">
          <div className="setting-copy">
            <span className="setting-label">Odaktaki uygulamaya otomatik yapıştır</span>
            <span className="setting-hint">
              Metin panoya kopyalandıktan ve kısayol tuşları bırakıldıktan sonra otomatik Cmd+V / Ctrl+V gönderir.
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.autoPaste}
            className={`toggle-switch ${settings.autoPaste ? 'on' : ''}`}
            onClick={() => void onUpdateSettings({ autoPaste: !settings.autoPaste })}
          >
            <span className="toggle-knob" />
          </button>
        </div>

        <div className="setting-row">
          <div className="setting-copy">
            <span className="setting-label">Yapıştırma sonrasında önceki panoyu geri yükle</span>
            <span className="setting-hint">
              Fısılda dikte metnini yapıştırdıktan sonra panonuzdaki önceki içeriği korur.
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.restoreClipboard}
            className={`toggle-switch ${settings.restoreClipboard ? 'on' : ''}`}
            onClick={() =>
              void onUpdateSettings({ restoreClipboard: !settings.restoreClipboard })
            }
          >
            <span className="toggle-knob" />
          </button>
        </div>

        <div className="setting-row">
          <div className="setting-copy">
            <span className="setting-label">Yerel dikte geçmişini kaydet</span>
            <span className="setting-hint">
              Son diktelerinizi yalnızca bilgisayarınızdaki yerel veri klasöründe saklar (en fazla 200 kayıt).
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.saveHistory}
            className={`toggle-switch ${settings.saveHistory ? 'on' : ''}`}
            onClick={() => void onUpdateSettings({ saveHistory: !settings.saveHistory })}
          >
            <span className="toggle-knob" />
          </button>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Sistem Tanılama ve İzinler</h3>
            <p className="card-desc">
              Genel klavye kancası ve işletim sistemi otomatik yapıştırma altyapısının çalışma durumu.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void onRefreshCapabilities()}
          >
            Yenile
          </button>
        </div>

        {capabilities && (
          <div className="diag-grid">
            <div className="diag-item">
              <span className="diag-key">Platform</span>
              <span className="diag-val">
                {capabilities.platform} ({capabilities.displayServer})
              </span>
            </div>
            <div className="diag-item">
              <span className="diag-key">Dikte Kısayol Altyapısı</span>
              <span className="diag-val">
                {capabilities.hotkeyBackend === 'uiohook'
                  ? 'Aktif (uIOhook düşük seviye)'
                  : capabilities.hotkeyBackend === 'globalShortcut'
                    ? 'Aktif (Electron globalShortcut)'
                    : `Kullanılamıyor (${capabilities.uiohookError || 'kısayolu kontrol edin'})`}
              </span>
            </div>
            <div className="diag-item">
              <span className="diag-key">Otomatik Yapıştırma Altyapısı</span>
              <span className="diag-val">{capabilities.pasteToolName}</span>
            </div>
            {capabilities.platform === 'darwin' && (
              <div className="diag-item">
                <span className="diag-key">macOS İzinleri</span>
                <span className="diag-val">
                  Mikrofon: {capabilities.micAccessStatus} · Erişilebilirlik:{' '}
                  {capabilities.accessibilityTrusted ? 'İzin Verildi' : 'Gerekli'}
                </span>
                <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void window.fisilda.requestPermissions('microphone')}
                  >
                    Mikrofona İzin Ver
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void window.fisilda.requestPermissions('accessibility')}
                  >
                    Erişilebilirliğe İzin Ver
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </>
  );
};
