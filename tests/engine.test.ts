import { EventEmitter } from 'node:events';
import type { UtilityProcess } from 'electron';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/shared/types';
import { VoiceDetector, provider } from '../src/main/ml/voice';
import { Supervisor } from '../src/main/ml/supervisor';
class FakeProcess extends EventEmitter {
  kill = vi.fn();
  postMessage = vi.fn();
}
function setup() {
  const workers: FakeProcess[] = [];
  const start = vi.fn(() => {
    const child = new FakeProcess();
    workers.push(child);
    return child as unknown as UtilityProcess;
  });
  return { engine: new Supervisor(start, vi.fn()), workers, start };
}
afterEach(() => vi.useRealTimers());
describe('Inference isolation', () => {
  it('replays an interrupted recording once on CPU, ignoring late replies', async () => {
    const { engine, workers, start } = setup();
    const pcm = new Float32Array([1, 2, 3]).buffer;
    const result = engine.call({ samplesBuffer: pcm });
    workers[0].emit('exit', 1);
    await Promise.resolve();
    expect(start).toHaveBeenLastCalledWith('cpu');
    expect(workers[1].postMessage).toHaveBeenCalledWith({ samplesBuffer: pcm, requestId: 2 });
    workers[0].emit('message', { type: 'response', ok: true, requestId: 2, result: 'old' });
    workers[1].emit('message', { type: 'response', ok: true, requestId: 2, result: 'new' });
    await expect(result).resolves.toBe('new');
    engine.shutdown();
  });
  it('never loops or replays downloads or intentional stops', async () => {
    const { engine, workers } = setup();
    const interrupted = engine.call({});
    workers[0].emit('exit', 1);
    await Promise.resolve();
    workers[1].emit('exit', 1);
    await expect(interrupted).rejects.toThrow();
    const download = engine.call({ type: 'download-model' });
    workers[2].emit('exit', 1);
    await expect(download).rejects.toThrow();
    const pending = engine.call({});
    engine.shutdown();
    await expect(pending).rejects.toThrow();
    await expect(engine.call({})).rejects.toThrow();
    expect(workers).toHaveLength(4);
  });
  it('unloads only after the last request finishes', async () => {
    vi.useFakeTimers();
    const { engine, workers } = setup();
    engine.configure({ ...DEFAULT_SETTINGS, idleMinutes: 1 });
    const pending = engine.call({});
    vi.advanceTimersByTime(61000);
    expect(workers[0].kill).not.toHaveBeenCalled();
    workers[0].emit('message', { type: 'response', ok: true, requestId: 1 });
    await pending;
    engine.setRecording(true);
    vi.advanceTimersByTime(61000);
    expect(workers[0].kill).not.toHaveBeenCalled();
    engine.setRecording(false);
    vi.advanceTimersByTime(60000);
    expect(workers[0].kill).toHaveBeenCalledOnce();
  });
  it('uses only available providers and respects CPU mode', () => {
    for (const [os, ep] of [
      ['win32', 'dml'],
      ['darwin', 'coreml'],
      ['linux', 'cuda'],
    ] as const) {
      expect(provider(os, [ep], 'auto')).toBe(ep);
      expect(provider(os, [ep], 'cpu')).toBe('cpu');
      expect(provider(os, [], 'auto')).toBe('cpu');
    }
  });
  it('runs the bundled Silero model and filters a continuous tone and silence', async () => {
    const detector = new VoiceDetector('node_modules/@ricky0123/vad-web/dist/silero_vad_v5.onnx');
    const samples = Float32Array.from(
      { length: 32000 },
      (_, i) => 0.1 * Math.sin((Math.PI * 440 * i) / 8000),
    );
    expect((await detector.speech(samples)).length).toBe(0);
    expect((await detector.speech(samples.fill(0))).length).toBe(0);
  });
});
