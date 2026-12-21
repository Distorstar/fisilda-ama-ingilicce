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

// Patterns are written with a plain i: İ, I and ı are folded before matching.
const ALWAYS_HALLUCINATION_PATTERNS: RegExp[] = [
  /^[\s.,!?…\-–—'"`~*]+$/u,
  /^thank(?:s| you)(?: so much| very much)? for watching[.!]?$/,
  /^please subscribe[.!]?$/,
  /^(?:subtitles|captions|captioned|transcribed|transcription|translated) by(?: [\p{L}\p{N}.'’-]+){1,5}[.!]?$/u,
  /^(?:çeviri ve )?altyazi(?:lar)?\s*[:\-–]?\s*m\.?\s*k\.?(?:\s+tarafindan.*)?[.!]?$/,
  /^izlediğiniz için (?:çok )?teşekkür(?:ler| ederim| ederiz)[.!]?$/,
  /^(?:bir )?sonraki videoda görüş(?:mek üzere|ürüz)[.!]?$/,
  /^(?=.{0,80}$).*abone olmayi.*unutmayin[.!]?$/,
  /^(?:i'?ll )?see you (?:in the )?next (?:video|time)[.!]?$/,
  /^amara\.org$/,
  /^mbc\s.*\p{Script=Hangul}/u,
];

const LOW_ENERGY_HALLUCINATION_PATTERNS: RegExp[] = [
  /^thank you[.!]?$/,
  /^thanks[.!]?$/,
  /^you$/,
  /^the$/,
  /^bye[.!]?$/,
  /^teşekkürler[.!]?$/,
  /^teşekkür ederim[.!]?$/,
  /^bye[- ]bye[.!]?$/,
  /^thank you very much[.!]?$/,
  /^www\.[^\s]+$/,
];

const normalize = (text: string) =>
  text.trim().replace(/[İI]/g, 'i').replace(/ı/g, 'i').toLowerCase();
// Whole-text non-speech tags such as '[Müzik]' or '♪ ... ♪'. Removing closed tags
// keeps this linear; a single nested pattern backtracks exponentially on lyrics.
const closedTags = /\[[^\[\]]{0,40}\]|\([^()]{0,40}\)|\*[^*]{1,40}\*|♪[^♪]{1,40}♪/gu;
const isOnlyTags = (norm: string) =>
  /^[\[(*♪]/u.test(norm) && !/[^\s*♪]/u.test(norm.replace(closedTags, ''));
const isAlwaysHallucination = (norm: string) =>
  ALWAYS_HALLUCINATION_PATTERNS.some((pattern) => pattern.test(norm)) || isOnlyTags(norm);

export function isKnownWhisperSilenceHallucination(text: string, lowEnergy: boolean): boolean {
  const norm = normalize(text);
  if (!norm) return true;
  if (isAlwaysHallucination(norm)) return true;
  if (!lowEnergy) return false;
  return (
    LOW_ENERGY_HALLUCINATION_PATTERNS.some((pattern) => pattern.test(norm)) ||
    !/[\p{Script=Latin}\d]/u.test(norm)
  );
}

const sentences = new Intl.Segmenter('tr', { granularity: 'sentence' });
const inlineTags =
  /[^\S\n]*(?:\[(?:müz[iİ]k|mus[iİ]c|alk[ıI]ş|applause|gülüşmeler|laughter|sess[iİ]zl[iİ]k|s[iİ]lence|blank_aud[iİ]o)\]|\((?:müz[iİ]k|mus[iİ]c|alk[ıI]ş|applause|gülüşmeler|laughter|sess[iİ]zl[iİ]k|s[iİ]lence|blank_aud[iİ]o)\))/giu;

// Only the ALWAYS list applies here: a quiet "Teşekkürler." closing a real
// message is speech, not a phantom line.
export function stripHallucinatedEdges(text: string): string {
  const parts = Array.from(sentences.segment(text), (s) => s.segment);
  while (parts.length >= 2 && isAlwaysHallucination(normalize(parts[parts.length - 1])))
    parts.pop();
  while (parts.length >= 2 && isAlwaysHallucination(normalize(parts[0]))) parts.shift();
  return parts
    .join('')
    .replace(inlineTags, '')
    .replace(/ {2,}/g, ' ')
    .replace(/\n /g, '\n')
    .trim();
}
