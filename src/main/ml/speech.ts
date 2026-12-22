import path from 'node:path';
import { runtime } from './runtime';

export interface SpeechModel {
  transcribe(samples: Float32Array, language: string, hint: string): Promise<string>;
  dispose(): Promise<void>;
}

const LANGUAGES: Record<string, string> = { turkish: 'tr', english: 'en', auto: 'auto' };
const RATE = 16000;
/** Whisper hears 30 seconds as 1500 steps. */
const FULL = 1500;
/** Longer than this for one second of silence, and the card is no help. */
const TOO_SLOW_MS = 4000;

/**
 * Whisper normally listens to 30 seconds even when you spoke for four. Shortening the window to
 * the recording, with some room to spare, skips most of that work.
 */
export function windowFor(samples: number): number {
  const steps = Math.ceil((samples / RATE + 2) * (FULL / 30));
  return Math.min(FULL, Math.max(512, Math.ceil(steps / 64) * 64));
}

/**
 * On Windows whisper.cpp cannot open a path with a letter like "ö" in it, and the app's own folder
 * is called Sözyaz. From inside the folder, the plain file name is enough.
 */
async function openHere<T>(file: string, open: (file: string) => Promise<T>): Promise<T> {
  if (process.platform !== 'win32') return open(file);
  const before = process.cwd();
  process.chdir(path.dirname(file));
  try {
    return await open(path.basename(file));
  } finally {
    // Windows cannot delete a folder that a program is standing in.
    process.chdir(before);
  }
}

/** Whisper on the graphics card. Resolves to nothing when the card cannot be used for it. */
export async function loadSpeech(file: string): Promise<SpeechModel | undefined> {
  if (!(await runtime(true)).gpu) return undefined;
  const { initWhisper } = await import('@fugood/whisper.node');
  const context = await openHere(file, (filePath) =>
    initWhisper(
      { filePath, useGpu: true, useFlashAttn: true },
      process.platform === 'darwin' ? 'default' : 'vulkan',
    ),
  );
  const run = (samples: Float32Array, language: string, prompt?: string, maxTokens?: number) =>
    context.transcribeData(samples, {
      language,
      temperature: 0,
      audioCtx: windowFor(samples.length),
      suppressNst: true,
      ...(prompt ? { prompt } : {}),
      ...(maxTokens ? { maxTokens } : {}),
    }).promise;
  try {
    // The first run compiles the card's programs. Do that before anyone is waiting.
    const silence = new Float32Array(RATE);
    await run(silence, 'tr', undefined, 1);
    const started = performance.now();
    await run(silence, 'tr', undefined, 1);
    if (performance.now() - started > TOO_SLOW_MS && process.env.SOZYAZ_SOFTWARE_GPU !== '1') {
      await context.release();
      return undefined;
    }
  } catch (error) {
    await context.release().catch(() => undefined);
    throw error;
  }
  return {
    async transcribe(samples, language, hint) {
      const { result } = await run(samples, LANGUAGES[language] ?? 'auto', hint || undefined);
      return result.replace(/\s+/gu, ' ').trim();
    },
    dispose: () => context.release(),
  };
}
