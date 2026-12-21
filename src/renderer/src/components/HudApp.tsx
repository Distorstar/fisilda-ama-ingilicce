import { WarmMicrophone, cue } from '../audio/warm';
import { textFor } from '../../../shared/text';
import React, { useEffect, useRef, useState } from 'react';
import type { HudPayload } from '../../../shared/types';
import { AudioRecorder } from '../audio/audioRecorder';
import { Icon } from './Ui';

const INITIAL_BARS = new Array<number>(24).fill(0.12);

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

  const { phase, locked, profileName } = hudState;
  const recording = phase === 'listening' && !!hudState.startedAt;
  const cancel = (
    <button
      type="button"
      className="hud-cancel"
      onClick={handleCancelClick}
      title={t('Dikteyi iptal et (Esc)', 'Cancel dictation (Esc)')}
      aria-label={t('Dikteyi iptal et', 'Cancel dictation')}
    >
      <Icon name="close" />
    </button>
  );
  if (phase === 'idle')
    return (
      <div className="hud-shell">
        <button
          type="button"
          className="hud-rest"
          onClick={() => void window.sozyaz.startFromBar()}
          title={t('Dikteye başla', 'Start dictating')}
          aria-label={t('Dikteye başla', 'Start dictating')}
        >
          <Icon name="mic" />
        </button>
      </div>
    );
  const message = {
    listening: t('Mikrofon açılıyor…', 'Opening mic…'),
    processing: t('Yazılıyor…', 'Writing…'),
    done: hudState.message || t('Tamamlandı', 'Done'),
    empty: hudState.message || t('Konuşma algılanmadı', 'No speech detected'),
    error: hudState.message || t('Dikte hatası', 'Dictation error'),
  }[phase];
  // The five-minute limit only matters once it comes into view.
  const time = `${Math.floor(elapsedSec / 60)}:${String(elapsedSec % 60).padStart(2, '0')}`;

  return (
    <div className="hud-shell">
      <div className={`hud ${phase} ${locked ? '' : 'hud-hold'}`} role="status">
        {(phase === 'processing' || (phase === 'listening' && locked)) && cancel}
        {recording ? (
          <>
            <div
              className="hud-level"
              role="img"
              aria-label={t('Mikrofon ses düzeyi', 'Microphone level')}
            >
              {bars.slice(0, 16).map((val, idx) => (
                <i key={idx} style={{ height: `${Math.round(val * 26)}px` }} />
              ))}
            </div>
            <span className="hud-note">
              {[modeLabel, profileName, elapsedSec >= 30 && time].filter(Boolean).join(' · ')}
            </span>
          </>
        ) : (
          <>
            {phase === 'processing' && (
              <span className="thinking" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            )}
            <span className="hud-message">{message}</span>
          </>
        )}
        {phase === 'listening' && locked && (
          <button
            type="button"
            className="hud-finish"
            onClick={handleFinishClick}
            title={t('Bitir ve yazdır', 'Finish and paste')}
            aria-label={t('Bitir', 'Finish')}
          />
        )}
      </div>
    </div>
  );
};
