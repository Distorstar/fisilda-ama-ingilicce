import React, { useEffect, useRef, useState } from 'react';
import type { HudPayload } from '../../../shared/types';
import { AudioRecorder } from '../audio/audioRecorder';

const INITIAL_BARS = new Array<number>(24).fill(0.12);

function formatElapsed(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const HudApp: React.FC = () => {
  const recorderRef = useRef<AudioRecorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [hudState, setHudState] = useState<HudPayload>({
    phase: 'idle',
    uiLanguage: 'tr',
    mode: 'tr-to-en',
    sameLanguageSource: 'turkish',
    locked: false,
    source: 'hotkey',
  });
  const [bars, setBars] = useState<number[]>(INITIAL_BARS);
  const [elapsedSec, setElapsedSec] = useState(0);

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {


    const unsubState = window.fisilda.onHudState((payload) => {
      setHudState(payload);
      if (payload.phase !== 'listening') {
        stopTimer();
      }
    });

    const unsubStart = window.fisilda.onHudStartRecording(async ({ source, deviceId, id }) => {
      const recorder = new AudioRecorder();
      recorderRef.current = recorder;
      setElapsedSec(0);
      setBars(INITIAL_BARS);
      stopTimer();
      const started = Date.now();
      timerRef.current = setInterval(() => {
        setElapsedSec(Math.floor((Date.now() - started) / 1000));
      }, 250);

      try {
        await recorder.start(deviceId, (nextBars) => {
          setBars(nextBars);
        });
      } catch (err) {
        await recorder.cancel();
        if (recorderRef.current !== recorder) return;
        stopTimer();
        const message =
          err instanceof Error ? err.message : 'Mikrofon izni reddedildi veya cihaz kullanılamıyor';
        await window.fisilda.reportHudError(message, source, id);
      }
    });

    const unsubStop = window.fisilda.onHudStopRecording(async ({ source, id }) => {
      stopTimer();
      setBars(INITIAL_BARS);
      try {
        const recorded = await recorderRef.current?.stop();
        if (!recorded) return;
        await window.fisilda.submitAudio({
          samples: recorded.samples,
          id,
          source,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Ses kaydı işlenemedi';
        await window.fisilda.reportHudError(message, source, id);
      }
    });

    const unsubCancel = window.fisilda.onHudCancelRecording(async () => {
      stopTimer();
      setBars(INITIAL_BARS);
      await recorderRef.current?.cancel();
    });

    return () => {
      stopTimer();
      unsubState();
      unsubStart();
      unsubStop();
      unsubCancel();
      void recorderRef.current?.cancel();
    };
  }, []);

  const modeLabel =
    hudState.mode === 'tr-to-en'
      ? 'TR → EN'
      : hudState.sameLanguageSource === 'turkish'
        ? 'TR'
        : hudState.sameLanguageSource === 'english'
          ? 'EN'
          : 'OTO';

  const handleFinishClick = () => {
    void window.fisilda.stopDictation();
  };

  const handleCancelClick = () => {
    void window.fisilda.cancelDictation();
  };

  return (
    <div className="hud-shell">
      <div className={`hud-pill phase-${hudState.phase}`}>
        <div className={`hud-mode-badge ${hudState.mode === 'tr-to-en' ? 'tr-to-en' : ''}`}>
          <span
            className={`hud-dot ${
              hudState.phase === 'listening'
                ? 'recording'
                : hudState.phase === 'processing'
                  ? 'processing'
                  : hudState.phase === 'done'
                    ? 'done'
                    : ''
            }`}
          />
          <span>{modeLabel}</span>
        </div>

        <div className="hud-center">
          {hudState.phase === 'listening' ? (
            <div className="hud-waveform" aria-label="Canlı mikrofon ses dalgası">
              {bars.map((val, idx) => (
                <div
                  key={idx}
                  className="hud-bar"
                  style={{ height: `${Math.round(val * 28)}px` }}
                />
              ))}
            </div>
          ) : hudState.phase === 'processing' ? (
            <>
              <span className="hud-spinner" aria-hidden="true" />
              <span className="hud-status-text">
                {hudState.mode === 'tr-to-en'
                  ? 'TR → EN çevriliyor…'
                  : hudState.message || 'Çevrimdışı çözümleniyor…'}
              </span>
            </>
          ) : hudState.phase === 'done' ? (
            <span className="hud-status-text">{hudState.message || 'Tamamlandı'}</span>
          ) : hudState.phase === 'empty' ? (
            <span className="hud-status-text muted">
              {hudState.message || 'Konuşma algılanmadı'}
            </span>
          ) : hudState.phase === 'error' ? (
            <span className="hud-status-text">{hudState.message || 'Dikte hatası'}</span>
          ) : (
            <span className="hud-status-text muted">Çevrimdışı hazır</span>
          )}
        </div>

        <div className="hud-right">
          {hudState.phase === 'listening' && (
            <>
              <span className={`hud-lock-tag ${hudState.locked ? '' : 'hold'}`}>
                {hudState.locked ? 'KİLİTLİ' : 'BASILI'}
              </span>
              <span className="hud-timer">{formatElapsed(elapsedSec)}</span>
              {hudState.locked && (
                <button
                  type="button"
                  className="hud-action-btn finish"
                  onClick={handleFinishClick}
                  title="Dikteyi bitir ve yazdır"
                >
                  Bitti
                </button>
              )}
              <button
                type="button"
                className="hud-action-btn cancel"
                onClick={handleCancelClick}
                title="Dikteyi iptal et (Esc)"
                aria-label="Dikteyi iptal et"
              >
                ✕
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
