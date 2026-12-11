import React, { useEffect, useRef, useState } from 'react';
import type { DictationSource, HudPayload } from '../../../shared/types';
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
    recorderRef.current = new AudioRecorder();

    const unsubState = window.fisilda.onHudState((payload) => {
      setHudState(payload);
      if (payload.phase !== 'listening') {
        stopTimer();
      }
    });

    const unsubStart = window.fisilda.onHudStartRecording(async ({ source, deviceId }) => {
      setElapsedSec(0);
      setBars(INITIAL_BARS);
      stopTimer();
      const started = Date.now();
      timerRef.current = setInterval(() => {
        setElapsedSec(Math.floor((Date.now() - started) / 1000));
      }, 250);

      try {
        await recorderRef.current?.start(deviceId, (nextBars) => {
          setBars(nextBars);
        });
      } catch (err) {
        stopTimer();
        const message =
          err instanceof Error ? err.message : 'Microphone permission denied or unavailable';
        await window.fisilda.reportHudError(message, source);
      }
    });

    const unsubStop = window.fisilda.onHudStopRecording(async ({ source }) => {
      stopTimer();
      setBars(INITIAL_BARS);
      try {
        const recorded = await recorderRef.current?.stop();
        if (!recorded) return;
        await window.fisilda.submitAudio({
          samples: recorded.samples,
          audioDurationMs: recorded.durationMs,
          source,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to process audio';
        await window.fisilda.reportHudError(message, source);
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
          : 'AUTO';

  const handleStopClick = () => {
    const src: DictationSource = hudState.source;
    if (src === 'studio-test') {
      void window.fisilda.stopStudioDictation();
    } else {
      void window.fisilda.cancelDictation();
    }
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
            <div className="hud-waveform" aria-label="Live microphone waveform">
              {bars.map((val, idx) => (
                <div
                  key={idx}
                  className="hud-bar"
                  style={{ height: `${Math.round(val * 28)}px` }}
                />
              ))}
            </div>
          ) : hudState.phase === 'processing' ? (
            <span className="hud-status-text">
              {hudState.mode === 'tr-to-en'
                ? 'Translating Turkish → English…'
                : hudState.message || 'Transcribing offline…'}
            </span>
          ) : hudState.phase === 'done' ? (
            <span className="hud-status-text">{hudState.message || 'Done'}</span>
          ) : hudState.phase === 'empty' ? (
            <span className="hud-status-text muted">
              {hudState.message || 'No speech detected'}
            </span>
          ) : hudState.phase === 'error' ? (
            <span className="hud-status-text">{hudState.message || 'Dictation error'}</span>
          ) : (
            <span className="hud-status-text muted">Ready offline</span>
          )}
        </div>

        <div className="hud-right">
          {hudState.phase === 'listening' && (
            <>
              {hudState.locked && <span className="hud-lock-tag">LOCKED</span>}
              <span className="hud-timer">{formatElapsed(elapsedSec)}</span>
              {hudState.locked && (
                <button
                  type="button"
                  className="hud-stop-btn"
                  onClick={handleStopClick}
                  title="Stop or cancel dictation"
                >
                  {hudState.source === 'studio-test' ? 'Stop' : 'Esc'}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
