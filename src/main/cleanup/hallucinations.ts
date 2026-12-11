export const WHISPER_SAMPLE_RATE = 16000;

export interface AudioStats {
  rms: number;
  peak: number;
  durationMs: number;
}

export function computeAudioStats(samples: Float32Array, sampleRate = WHISPER_SAMPLE_RATE): AudioStats {
  if (samples.length === 0) {
    return { rms: 0, peak: 0, durationMs: 0 };
  }

  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > peak) peak = abs;
    sumSq += samples[i] * samples[i];
  }

  const rms = Math.sqrt(sumSq / samples.length);
  const durationMs = Math.round((samples.length / sampleRate) * 1000);
  return { rms, peak, durationMs };
}

export function trimSilence(
  samples: Float32Array,
  threshold = 0.008,
  padSamples = 2400,
): Float32Array {
  if (samples.length === 0) return samples;

  let firstActive = -1;
  for (let i = 0; i < samples.length; i++) {
    if (Math.abs(samples[i]) >= threshold) {
      firstActive = i;
      break;
    }
  }

  if (firstActive === -1) {
    return new Float32Array(0);
  }

  let lastActive = firstActive;
  for (let i = samples.length - 1; i >= firstActive; i--) {
    if (Math.abs(samples[i]) >= threshold) {
      lastActive = i;
      break;
    }
  }

  const start = Math.max(0, firstActive - padSamples);
  const end = Math.min(samples.length, lastActive + padSamples + 1);
  return samples.slice(start, end);
}

export function isAudioSilent(samples: Float32Array, sampleRate = WHISPER_SAMPLE_RATE): boolean {
  const stats = computeAudioStats(samples, sampleRate);
  if (stats.durationMs < 280) {
    return true;
  }
  return stats.rms < 0.0035 || stats.peak < 0.015;
}

const ALWAYS_HALLUCINATION_PATTERNS: RegExp[] = [
  /^[\s.,!?…\-–—'"`~*]+$/,
  /^thank you for watching[.!]?$/i,
  /^thanks for watching[.!]?$/i,
  /^please subscribe[.!]?$/i,
  /^subtitles by\b/i,
  /^captioned by\b/i,
  /^transcribed by\b/i,
  /^altyazı\s*m\.?\s*k\.?[.!]?$/i,
  /^altyazı\b.*$/i,
  /^izlediğiniz için teşekkürler[.!]?$/i,
  /^izlediğiniz için teşekkür ederim[.!]?$/i,
  /^abone olmayı unutmayın[.!]?$/i,
  /^amara\.org$/i,
  /^mbc\b.*$/i,
  /^www\.[^\s]+$/i,
];

const LOW_ENERGY_HALLUCINATION_PATTERNS: RegExp[] = [
  /^thank you[.!]?$/i,
  /^thanks[.!]?$/i,
  /^you$/i,
  /^the$/i,
  /^bye[.!]?$/i,
  /^teşekkürler[.!]?$/i,
  /^teşekkür ederim[.!]?$/i,
];

export function isKnownWhisperSilenceHallucination(text: string, lowEnergy: boolean): boolean {
  const normalized = text.trim().toLocaleLowerCase('tr-TR');
  if (!normalized) return true;

  for (const pattern of ALWAYS_HALLUCINATION_PATTERNS) {
    if (pattern.test(normalized)) {
      return true;
    }
  }

  if (lowEnergy) {
    for (const pattern of LOW_ENERGY_HALLUCINATION_PATTERNS) {
      if (pattern.test(normalized)) {
        return true;
      }
    }
  }

  return false;
}
