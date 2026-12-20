import { InferenceSession, Tensor } from 'onnxruntime-node';
import type { AppSettings } from '../../shared/types';

export function provider(
  platform: NodeJS.Platform,
  available: string[],
  preference: AppSettings['acceleration'],
) {
  const preferred = platform === 'win32' ? 'dml' : platform === 'darwin' ? 'coreml' : 'cuda';
  return preference === 'auto' && available.includes(preferred) ? preferred : 'cpu';
}

// Silero v5 expects 32 ms frames, 4 ms of context and per-recording recurrent state.
export class VoiceDetector {
  private session?: InferenceSession;
  constructor(private readonly model: string) {}

  async speech(samples: Float32Array): Promise<Float32Array> {
    const session = (this.session ??= await InferenceSession.create(this.model, {
      executionProviders: ['cpu'],
      intraOpNumThreads: 1,
      interOpNumThreads: 1,
    }));
    const sr = new Tensor('int64', BigInt64Array.of(16000n), []);
    let state = new Tensor('float32', new Float32Array(256), [2, 1, 128]);
    const frame = new Float32Array(576);
    const spans: { start: number; end: number }[] = [];
    let consecutive = 0;
    for (let pos = 0; pos < samples.length; pos += 512) {
      frame.fill(0);
      frame.set(samples.subarray(Math.max(0, pos - 64), pos + 512), pos === 0 ? 64 : 0);
      const result = await session.run({
        input: new Tensor('float32', frame, [1, 576]),
        state,
        sr,
      });
      state = result.stateN as typeof state;
      const confidence = Number(result.output.data[0]);
      consecutive = confidence >= 0.35 ? consecutive + 1 : 0;
      if (consecutive < 2) continue;
      const start = Math.max(0, pos - 4096);
      const end = Math.min(samples.length, pos + 4608);
      const last = spans.at(-1);
      if (last && start <= last.end + 8000) last.end = end;
      else spans.push({ start, end });
    }
    const audio = new Float32Array(spans.reduce((n, r) => n + r.end - r.start, 0));
    let i = 0;
    for (const { start, end } of spans) {
      audio.set(samples.subarray(start, end), i);
      i += end - start;
    }
    return audio;
  }
}
