import { WarmMicrophone, cue } from '../audio/warm';
import { textFor } from '../../../shared/text';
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
    const unsubState = window.sozyaz.onHudState((payload) => {
      document.documentElement.lang = payload.uiLanguage;
      document.title = textFor(payload.uiLanguage)('Sözyaz Göstergesi', 'Sözyaz Recorder');
      setHudState(payload);
      if (payload.phase !== 'listening') {
        stopTimer();
      }
    });

    const warm = new WarmMicrophone();
    const unsubWarm = window.sozyaz.onMicrophone((device) => warm.configure(device));
    let endCue = false;
    const unsubStart = window.sozyaz.onHudStartRecording(
      async ({ source, deviceId, id, sounds, incremental }) => {
        endCue = false;
        const recorder = new AudioRecorder(
          (device) => warm.acquire(device),
          () => {
            void window.sozyaz.reportReady(id);
            endCue = sounds;
            if (sounds) cue(true);
          },
          incremental ? (samples) => void window.sozyaz.reportChunk(id, samples) : undefined,
        );
        recorderRef.current = recorder;
        setElapsedSec(0);
        setBars(INITIAL_BARS);
        stopTimer();
        const started = Date.now();
        timerRef.current = setInterval(() => {
          setElapsedSec(Math.floor((Date.now() - started) / 1000));
        }, 250);

        try {
          let lastUpdate = 0;
          await recorder.start(deviceId, (nextBars) => {
            setBars(nextBars);
            if (performance.now() - lastUpdate >= 80) {
              lastUpdate = performance.now();
              void window.sozyaz.reportLevels(id, nextBars);
            }
          });
        } catch (err) {
          await recorder.cancel();
          if (recorderRef.current !== recorder) return;
          stopTimer();
          const message = 'mic';
          await window.sozyaz.reportHudError(message, source, id);
        }
      },
    );

    const unsubStop = window.sozyaz.onHudStopRecording(async ({ source, id }) => {
      stopTimer();
      setBars(INITIAL_BARS);
      try {
        const recorder = recorderRef.current;
        if (!recorder) {
          await window.sozyaz.reportHudError('audio', source, id);
          return;
        }
        const recorded = await recorder.stop();
        if (recorded.failed) {
          await window.sozyaz.reportHudError('mic', source, id);
          return;
        }
        if (endCue) cue(false);
        await window.sozyaz.submitAudio({
          samples: recorded.samples,
          id,
          source,
        });
      } catch (err) {
        const message = 'audio';
        await window.sozyaz.reportHudError(message, source, id);
      }
    });

    const unsubCancel = window.sozyaz.onHudCancelRecording(async () => {
      stopTimer();
      setBars(INITIAL_BARS);
      await recorderRef.current?.cancel();
    });

    return () => {
      stopTimer();
      unsubWarm();
      warm.close();
      unsubState();
      unsubStart();
      unsubStop();
      unsubCancel();
      void recorderRef.current?.cancel();
    };
  }, []);

  const t = textFor(hudState.uiLanguage);
  const modeLabel =
    hudState.mode === 'tr-to-en'
      ? 'TR → EN'
      : hudState.sameLanguageSource === 'turkish'
        ? 'TR'
        : hudState.sameLanguageSource === 'english'
          ? 'EN'
          : t('OTO', 'AUTO');

  const handleFinishClick = () => {
    void window.sozyaz.stopDictation();
  };

  const handleCancelClick = () => {
    void window.sozyaz.cancelDictation();
  };

  return (
    <div className="hud-shell">
      <div className={`hud-pill phase-${hudState.phase}`}>
        <div className={`hud-mode-badge ${hudState.mode === 'tr-to-en' ? 'tr-to-en' : ''}`}>
          <span
            className={`hud-dot ${
              hudState.phase === 'listening' && hudState.startedAt
                ? 'recording'
                : hudState.phase === 'processing'
                  ? 'processing'
                  : hudState.phase === 'done'
                    ? 'done'
                    : ''
            }`}
          />
          <span>{modeLabel}</span>
          {hudState.profileName && hudState.phase === 'listening' && (
            <span className="hud-profile">{hudState.profileName}</span>
          )}
        </div>

        <div className="hud-center">
          {hudState.phase === 'listening' && !hudState.startedAt ? (
            <span className="hud-status-text">{t('Mikrofon açılıyor…', 'Opening mic…')}</span>
          ) : hudState.phase === 'listening' ? (
            <div
              className="hud-waveform"
              aria-label={t('Canlı mikrofon ses dalgası', 'Microphone level')}
            >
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
                  ? t('TR → EN çevriliyor…', 'Translating TR → EN…')
                  : hudState.message || t('Çevrimdışı çözümleniyor…', 'Processing offline…')}
              </span>
            </>
          ) : hudState.phase === 'done' ? (
            <span className="hud-status-text">{hudState.message || t('Tamamlandı', 'Done')}</span>
          ) : hudState.phase === 'empty' ? (
            <span className="hud-status-text muted">
              {hudState.message || t('Konuşma algılanmadı', 'No speech detected')}
            </span>
          ) : hudState.phase === 'error' ? (
            <span className="hud-status-text">
              {hudState.message || t('Dikte hatası', 'Dictation error')}
            </span>
          ) : (
            <span className="hud-status-text muted">{t('Çevrimdışı hazır', 'Ready offline')}</span>
          )}
        </div>

        <div className="hud-right">
          {hudState.phase === 'processing' && (
            <button
              className="hud-action-btn cancel"
              onClick={handleCancelClick}
              aria-label={t('İptal', 'Cancel')}
            >
              ✕
            </button>
          )}
          {hudState.phase === 'listening' && (
            <>
              <span className={`hud-lock-tag ${hudState.locked ? '' : 'hold'}`}>
                {hudState.locked ? t('KİLİTLİ', 'LOCKED') : t('BASILI', 'HOLD')}
              </span>
              <span className="hud-timer">{formatElapsed(elapsedSec)}</span>
              {hudState.locked && (
                <button
                  type="button"
                  className="hud-action-btn finish"
                  onClick={handleFinishClick}
                  title={t('Dikteyi bitir ve yazdır', 'Finish dictation')}
                >
                  {t('Bitti', 'Finish')}
                </button>
              )}
              <button
                type="button"
                className="hud-action-btn cancel"
                onClick={handleCancelClick}
                title={t('Dikteyi iptal et (Esc)', 'Cancel dictation (Esc)')}
                aria-label={t('Dikteyi iptal et', 'Cancel dictation')}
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
