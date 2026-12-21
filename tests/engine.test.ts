import { EventEmitter } from 'node:events';
import type { UtilityProcess } from 'electron';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/shared/types';
import { VoiceDetector, provider } from '../src/main/ml/voice';
import { Supervisor, budgetFor } from '../src/main/ml/supervisor';
import { progressReporter } from '../src/main/ml/progress';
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
const seconds = (s: number) => new ArrayBuffer(s * 16000 * 4);
const progress = { type: 'download-progress', event: {} };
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
  it('budgets each request by its audio length', () => {
    expect(budgetFor({ type: 'download-model' })).toBe(600000);
    expect(budgetFor({ type: 'load-model' })).toBe(180000);
    expect(budgetFor({ type: 'transcribe-and-clean', samplesBuffer: seconds(10) })).toBe(210000);
    expect(budgetFor({ type: 'transcribe-and-clean', samplesBuffer: seconds(300) })).toBe(1080000);
    expect(budgetFor({ samplesBuffer: new Float32Array(160000) })).toBe(180000);
  });
  it('a queued request cannot time out an in-flight download', async () => {
    vi.useFakeTimers();
    const { engine, workers, start } = setup();
    const download = engine.call({ type: 'download-model' });
    const cleanup = engine.call({ type: 'test-cleanup' });
    for (let i = 0; i < 4; i++) {
      await vi.advanceTimersByTimeAsync(300000);
      workers[0].emit('message', progress);
    }
    expect(workers[0].kill).not.toHaveBeenCalled();
    workers[0].emit('message', { type: 'response', ok: true, requestId: 1, result: 'model' });
    await expect(download).resolves.toBe('model');
    await vi.advanceTimersByTimeAsync(179000);
    expect(workers[0].kill).not.toHaveBeenCalled();
    workers[0].emit('message', { type: 'response', ok: true, requestId: 2, result: 'clean' });
    await expect(cleanup).resolves.toBe('clean');
    expect(start).toHaveBeenCalledOnce();
    engine.shutdown();
  });
  it('a queued request is guarded once it becomes head', async () => {
    vi.useFakeTimers();
    const { engine, workers, start } = setup();
    engine.configure({ ...DEFAULT_SETTINGS, acceleration: 'cpu' });
    const load = engine.call({ type: 'load-model' });
    const result = engine.call({ type: 'transcribe-and-clean', samplesBuffer: seconds(10) });
    const settled = expect(result).rejects.toThrow('Inference timeout');
    await vi.advanceTimersByTimeAsync(100000);
    workers[0].emit('message', { type: 'response', ok: true, requestId: 1 });
    await load;
    await vi.advanceTimersByTimeAsync(209999);
    expect(workers[0].kill).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(workers[0].kill).toHaveBeenCalledOnce();
    await settled;
    expect(start).toHaveBeenCalledOnce();
  });
  it('budget scales with the recording', async () => {
    vi.useFakeTimers();
    const { engine, workers, start } = setup();
    const result = engine.call({ type: 'transcribe-and-clean', samplesBuffer: seconds(300) });
    const settled = expect(result).rejects.toThrow('Inference timeout');
    workers[0].emit('message', { type: 'backend', name: 'cpu' });
    await vi.advanceTimersByTimeAsync(180000 + 900000 - 1);
    expect(workers[0].kill).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(workers[0].kill).toHaveBeenCalledOnce();
    await settled;
    expect(start).toHaveBeenCalledOnce();
  });
  it('a hung accelerated run is still replayed once on CPU', async () => {
    vi.useFakeTimers();
    const { engine, workers, start } = setup();
    const result = engine.call({ type: 'transcribe-and-clean', samplesBuffer: seconds(10) });
    workers[0].emit('message', { type: 'backend', name: 'dml' });
    await vi.advanceTimersByTimeAsync(210001);
    expect(workers[0].kill).toHaveBeenCalledOnce();
    expect(start).toHaveBeenLastCalledWith('cpu');
    workers[1].emit('message', { type: 'response', ok: true, requestId: 2, result: 'replayed' });
    await expect(result).resolves.toBe('replayed');
    engine.shutdown();
  });
  it('CPU-configured engine does not replay a timeout', async () => {
    vi.useFakeTimers();
    const { engine, start } = setup();
    engine.configure({ ...DEFAULT_SETTINGS, acceleration: 'cpu' });
    const result = engine.call({ type: 'test-cleanup' });
    const settled = expect(result).rejects.toThrow('Inference timeout');
    await vi.advanceTimersByTimeAsync(180000);
    await settled;
    expect(start).toHaveBeenCalledOnce();
  });
  it('does not replay a timeout once a crash has forced CPU', async () => {
    vi.useFakeTimers();
    const { engine, workers, start } = setup();
    const first = engine.call({ type: 'test-cleanup' });
    workers[0].emit('exit', 1);
    await Promise.resolve();
    workers[1].emit('message', { type: 'response', ok: true, requestId: 2, result: 'ok' });
    await expect(first).resolves.toBe('ok');
    const result = engine.call({ type: 'test-cleanup' });
    const settled = expect(result).rejects.toThrow('Inference timeout');
    await vi.advanceTimersByTimeAsync(180000);
    expect(start.mock.calls).toEqual([['auto'], ['cpu']]);
    await settled;
  });
  it('fails a download only after ten minutes without progress', async () => {
    vi.useFakeTimers();
    const { engine, workers, start } = setup();
    const download = engine.call({ type: 'download-model' });
    const settled = expect(download).rejects.toThrow('Inference timeout');
    for (let i = 0; i < 30; i++) {
      await vi.advanceTimersByTimeAsync(300000);
      workers[0].emit('message', progress);
    }
    expect(workers[0].kill).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(600000);
    expect(workers[0].kill).toHaveBeenCalledOnce();
    await settled;
    expect(start).toHaveBeenCalledOnce();
  });
  it('keeps a download alive while bytes arrive after the bar reached 100%', async () => {
    vi.useFakeTimers();
    const forwarded: number[] = [];
    const workers: FakeProcess[] = [];
    const engine = new Supervisor(
      () => {
        const child = new FakeProcess();
        workers.push(child);
        return child as unknown as UtilityProcess;
      },
      (event) => forwarded.push(event.progress ?? -1),
    );
    const id = 'onnx-community/whisper-medium-ONNX';
    const download = engine.call({ type: 'download-model', modelId: id });
    const report = progressReporter(
      id,
      (event) => workers[0].emit('message', { type: 'download-progress', event }),
      Date.now,
      () => workers[0].emit('message', { type: 'download-activity' }),
    );
    // Without file sizes up front the library's total grows file by file.
    const files: Record<string, { loaded: number; total: number }> = {};
    const chunk = (file: string, loaded: number, total: number) => {
      files[file] = { loaded, total };
      const sum = (key: 'loaded' | 'total') =>
        Object.values(files).reduce((n, f) => n + f[key], 0);
      report({ status: 'progress_total', loaded: sum('loaded'), total: sum('total') });
      report({ status: 'progress', file, loaded, total });
    };
    chunk('config.json', 1000, 2000);
    chunk('config.json', 2000, 2000);
    const size = 1_200_000_000;
    for (let s = 1; s <= 900; s++) {
      await vi.advanceTimersByTimeAsync(1000);
      chunk('onnx/encoder_model.onnx', Math.round((s / 900) * size), size);
    }
    expect(workers[0].kill).not.toHaveBeenCalled();
    expect(forwarded.filter((p) => p === 100)).toHaveLength(1);
    workers[0].emit('message', { type: 'response', ok: true, requestId: 1, result: 'model' });
    await expect(download).resolves.toBe('model');
  });
  it('re-arms the stall window on activity without forwarding it', async () => {
    vi.useFakeTimers();
    const worker = new FakeProcess();
    const forward = vi.fn();
    const engine = new Supervisor(() => worker as unknown as UtilityProcess, forward);
    const download = engine.call({ type: 'download-model' });
    const settled = expect(download).rejects.toThrow('Inference timeout');
    for (let i = 0; i < 12; i++) {
      await vi.advanceTimersByTimeAsync(300000);
      worker.emit('message', { type: 'download-activity' });
    }
    expect(worker.kill).not.toHaveBeenCalled();
    expect(forward).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(600000);
    expect(worker.kill).toHaveBeenCalledOnce();
    await settled;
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
