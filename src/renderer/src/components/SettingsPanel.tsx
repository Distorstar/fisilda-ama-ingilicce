import React, { useEffect, useRef, useState } from 'react';
import { formatAcceleratorForDisplay } from '../../../shared/hotkeys';
import type { AppSettings, SystemCapabilities, TriggerMode } from '../../../shared/types';

interface SettingsPanelProps {
  settings: AppSettings;
  capabilities: SystemCapabilities | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onRefreshCapabilities: () => Promise<void>;
}

function keyEventToAccelerator(e: KeyboardEvent, platform: NodeJS.Platform): string | null {
  const ignoredKeys = new Set(['Control', 'Shift', 'Alt', 'Meta', 'CapsLock', 'NumLock']);
  if (ignoredKeys.has(e.key)) {
    return null;
  }

  const parts: string[] = [];
  if (platform === 'darwin') {
    if (e.metaKey) parts.push('CommandOrControl');
    if (e.ctrlKey) parts.push('Ctrl');
  } else {
    if (e.ctrlKey) parts.push('CommandOrControl');
    if (e.metaKey) parts.push('Super');
  }
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');

  let mainKey = '';
  if (e.code === 'Space' || e.key === ' ') {
    mainKey = 'Space';
  } else if (e.key.length === 1 && /[a-z0-9]/i.test(e.key)) {
    mainKey = e.key.toUpperCase();
  } else if (/^F([1-9]|1[0-2])$/i.test(e.key)) {
    mainKey = e.key.toUpperCase();
  } else if (['Enter', 'Tab', 'Backspace', 'Delete', 'Insert', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) {
    mainKey = e.key;
  } else if (e.key.startsWith('Arrow')) {
    mainKey = e.key;
  } else {
    return null;
  }

  parts.push(mainKey);
  return parts.join('+');
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  settings,
  capabilities,
  onUpdateSettings,
  onRefreshCapabilities,
}) => {
  const platform: NodeJS.Platform = capabilities?.platform ?? 'linux';
  const [capturingTarget, setCapturingTarget] = useState<'hotkey' | 'modeSwitchHotkey' | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [testingMic, setTestingMic] = useState(false);
  const [micLevel, setMicLevel] = useState(0);

  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef<number | null>(null);

  const loadDevices = async () => {
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices(list.filter((d) => d.kind === 'audioinput'));
    } catch {
      setDevices([]);
    }
  };

  useEffect(() => {
    void loadDevices();
    return () => {
      stopMicTest();
    };
  }, []);

  useEffect(() => {
    if (!capturingTarget) return;

    void window.fisilda.setHotkeyCaptureMode(true);
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        setCapturingTarget(null);
        return;
      }

      const acc = keyEventToAccelerator(e, platform);
      if (!acc) return;

      const patch =
        capturingTarget === 'hotkey' ? { hotkey: acc } : { modeSwitchHotkey: acc };
      setCapturingTarget(null);
      void onUpdateSettings(patch);
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      void window.fisilda.setHotkeyCaptureMode(false);
    };
  }, [capturingTarget, onUpdateSettings, platform]);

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
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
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

  return (
    <>
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Global Shortcuts &amp; Trigger Behavior</h2>
            <p className="card-desc">
              Configure how Fısılda listens globally while you work in other applications.
            </p>
          </div>
        </div>

        <div className="setting-row">
          <div className="setting-copy">
            <span className="setting-label">Dictation Hotkey</span>
            <span className="setting-hint">
              Press anywhere to capture audio and auto-paste into the active field.
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span className="kbd">{formatAcceleratorForDisplay(settings.hotkey, platform)}</span>
            <button
              type="button"
              className={`btn btn-sm ${capturingTarget === 'hotkey' ? 'btn-primary' : ''}`}
              onClick={() =>
                setCapturingTarget((curr) => (curr === 'hotkey' ? null : 'hotkey'))
              }
            >
              {capturingTarget === 'hotkey' ? 'Press keys… (Esc cancels)' : 'Change'}
            </button>
          </div>
        </div>

        <div className="setting-row">
          <div className="setting-copy">
            <span className="setting-label">Mode Quick-Switch Hotkey</span>
            <span className="setting-hint">
              Instantly flip between Turkish → English and Same Language from anywhere.
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span className="kbd">
              {formatAcceleratorForDisplay(settings.modeSwitchHotkey, platform)}
            </span>
            <button
              type="button"
              className={`btn btn-sm ${capturingTarget === 'modeSwitchHotkey' ? 'btn-primary' : ''}`}
              onClick={() =>
                setCapturingTarget((curr) =>
                  curr === 'modeSwitchHotkey' ? null : 'modeSwitchHotkey',
                )
              }
            >
              {capturingTarget === 'modeSwitchHotkey' ? 'Press keys… (Esc cancels)' : 'Change'}
            </button>
          </div>
        </div>

        <div className="setting-row">
          <div className="setting-copy">
            <span className="setting-label">Trigger Mode</span>
            <span className="setting-hint">
              Hybrid lets you hold to talk OR quick-tap to lock hands-free (like Wispr Flow).
            </span>
          </div>
          <div className="segmented" role="group" aria-label="Trigger mode">
            {(
              [
                ['hybrid', 'Hybrid'],
                ['hold', 'Hold (PTT)'],
                ['toggle', 'Toggle'],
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
            <h2 className="card-title">Microphone &amp; Auto-Paste</h2>
            <p className="card-desc">
              Select your preferred audio input device and clipboard pasting behavior.
            </p>
          </div>
        </div>

        <div className="setting-row">
          <div className="setting-copy">
            <span className="setting-label">Microphone Input</span>
            <span className="setting-hint">
              Captured natively in WebAudio at 16 kHz with zero FFmpeg dependencies.
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <select
              className="select-input"
              value={settings.microphoneDeviceId}
              onChange={(e) => void onUpdateSettings({ microphoneDeviceId: e.target.value })}
              aria-label="Microphone device"
            >
              <option value="default">System Default Microphone</option>
              {devices.map((dev, i) => (
                <option key={dev.deviceId || i} value={dev.deviceId}>
                  {dev.label || `Microphone ${i + 1}`}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-sm" onClick={() => void toggleMicTest()}>
              {testingMic ? 'Stop Test' : 'Test Mic'}
            </button>
            {testingMic && (
              <div className="mic-meter" aria-label="Microphone input level">
                <div className="mic-meter-fill" style={{ width: `${micLevel}%` }} />
              </div>
            )}
          </div>
        </div>

        <div className="setting-row">
          <div className="setting-copy">
            <span className="setting-label">Auto-paste into focused app</span>
            <span className="setting-hint">
              Automatically triggers Cmd+V / Ctrl+V after copying the dictated text.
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
            <span className="setting-label">Restore previous clipboard after paste</span>
            <span className="setting-hint">
              Keep your prior clipboard content intact after Fısılda pastes dictated text.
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
            <span className="setting-label">Save local dictation history</span>
            <span className="setting-hint">
              Stores recent transcriptions locally in your user data directory (max 200 entries).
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
            <h2 className="card-title">System Diagnostics &amp; OS Permissions</h2>
            <p className="card-desc">
              Runtime status for cross-platform global hooks and OS auto-paste backends.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void onRefreshCapabilities()}
          >
            Refresh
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
              <span className="diag-key">Low-Level Hotkey Hook</span>
              <span className="diag-val">
                {capabilities.uiohookActive
                  ? 'Active (uIOhook)'
                  : `Fallback Toggle (${capabilities.uiohookError || 'globalShortcut'})`}
              </span>
            </div>
            <div className="diag-item">
              <span className="diag-key">Auto-Paste Backend</span>
              <span className="diag-val">{capabilities.pasteToolName}</span>
            </div>
            {capabilities.platform === 'darwin' && (
              <div className="diag-item">
                <span className="diag-key">macOS Permissions</span>
                <span className="diag-val">
                  Mic: {capabilities.micAccessStatus} · Accessibility:{' '}
                  {capabilities.accessibilityTrusted ? 'Trusted' : 'Needed'}
                </span>
                <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void window.fisilda.requestPermissions('microphone')}
                  >
                    Allow Mic
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void window.fisilda.requestPermissions('accessibility')}
                  >
                    Allow Accessibility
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
