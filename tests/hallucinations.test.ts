import { describe, expect, it } from 'vitest';
import {
  computeAudioStats,
  isAudioSilent,
  isKnownWhisperSilenceHallucination,
  trimSilence,
  WHISPER_SAMPLE_RATE,
} from '../src/main/cleanup/hallucinations';

describe('audio silence gate and Whisper hallucination filter', () => {
  it('flags empty, too-short, or silent audio buffers', () => {
    const empty = new Float32Array(0);
    expect(isAudioSilent(empty)).toBe(true);

    const tooShort = new Float32Array(Math.round(WHISPER_SAMPLE_RATE * 0.15)).fill(0.2);
    expect(isAudioSilent(tooShort)).toBe(true);

    const deadAir = new Float32Array(WHISPER_SAMPLE_RATE).fill(0.0005);
    expect(isAudioSilent(deadAir)).toBe(true);

    const spoken = new Float32Array(WHISPER_SAMPLE_RATE);
    for (let i = 0; i < spoken.length; i++) {
      spoken[i] = Math.sin(i * 0.1) * 0.08;
    }
    expect(isAudioSilent(spoken)).toBe(false);
    expect(computeAudioStats(spoken).durationMs).toBe(1000);
  });

  it('trims leading and trailing silence while preserving active speech padding', () => {
    const samples = new Float32Array(WHISPER_SAMPLE_RATE * 2).fill(0.0001);
    // Put active speech between 0.8s and 1.2s
    for (let i = 12800; i < 19200; i++) {
      samples[i] = 0.25;
    }
    const trimmed = trimSilence(samples, 0.008, 1600);
    expect(trimmed.length).toBeLessThan(samples.length);
    expect(trimmed.length).toBeGreaterThanOrEqual(6400);
  });

  it('filters common Whisper silence hallucinations in English and Turkish', () => {
    expect(isKnownWhisperSilenceHallucination('Thank you for watching.', false)).toBe(true);
    expect(isKnownWhisperSilenceHallucination('Altyazı M.K.', false)).toBe(true);
    expect(isKnownWhisperSilenceHallucination('İzlediğiniz için teşekkürler.', false)).toBe(true);
    expect(isKnownWhisperSilenceHallucination('...', false)).toBe(true);
    expect(isKnownWhisperSilenceHallucination('Thank you.', true)).toBe(true);
    expect(isKnownWhisperSilenceHallucination('Thank you.', false)).toBe(false);
    expect(isKnownWhisperSilenceHallucination('Let us check the pull request.', true)).toBe(false);
  });
});
