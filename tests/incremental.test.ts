import { it, expect, vi } from 'vitest';
import { Incremental } from '../src/main/ml/incremental';
const voice = new Float32Array(16000).fill(0.2);
const pause = new Float32Array(16000);
function feed(stream: Incremental, recognize: () => Promise<string>, preview = vi.fn()) {
  for (let i = 0; i < 7; i++) stream.push(i === 6 ? pause : voice, recognize, preview);
}
it('keeps in-flight audio until a complete pause, and only reuses matching PCM', async () => {
  const stream = new Incremental();
  const recognize = vi.fn(async () => 'Bana üç örnek ver.');
  const preview = vi.fn();
  feed(stream, recognize, preview);
  const pcm = new Float32Array(7 * 16000);
  pcm.fill(0.2, 0, 6 * 16000);
  const prefix = await stream.finish(pcm);
  expect(prefix?.offset).toBeGreaterThan(96000);
  expect(prefix?.text).toBe('Bana üç örnek ver.');
  expect(preview).toHaveBeenCalledWith(prefix?.text);
  expect(recognize).toHaveBeenCalledOnce();
  pcm[100] = 0;
  expect(await stream.finish(pcm)).toBeUndefined();
});
it('cannot leak a stale transcript after cancellation or reuse a failed partial', async () => {
  const stream = new Incremental();
  const preview = vi.fn();
  feed(stream, async () => 'private', preview);
  stream.cancel();
  expect(await stream.finish(pause)).toBeUndefined();
  expect(preview).not.toHaveBeenCalled();
  const failed = new Incremental();
  feed(failed, async () => {
    throw new Error('offline');
  });
  expect(await failed.finish(voice)).toBeUndefined();
});
it('never cuts through continuous speech', () => {
  const recognize = vi.fn();
  const stream = new Incremental();
  for (let i = 0; i < 30; i++) stream.push(voice, recognize, vi.fn());
  expect(recognize).not.toHaveBeenCalled();
});
function controlled() {
  const calls: {
    chunk: Float32Array;
    resolve: (text: string) => void;
    reject: (error: Error) => void;
  }[] = [];
  const recognize = vi.fn(
    (chunk: Float32Array) =>
      new Promise<string>((resolve, reject) => calls.push({ chunk, resolve, reject })),
  );
  const fed: Float32Array[] = [];
  const stream = new Incremental();
  const say = (speech: number, silence = 0) => {
    for (let i = 0; i < speech + silence; i++) {
      const block = i < speech ? voice : pause;
      fed.push(block);
      stream.push(block, recognize, vi.fn());
    }
  };
  const take = () => {
    const pcm = new Float32Array(fed.length * 16000);
    fed.forEach((block, i) => pcm.set(block, i * 16000));
    return pcm;
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  return { stream, recognize, calls, say, take, settle };
}
it('decodes a pause heard while the previous chunk was still being decoded', async () => {
  const { stream, recognize, calls, say, take, settle } = controlled();
  say(6, 1);
  say(6, 1);
  expect(recognize).toHaveBeenCalledOnce();
  calls[0].resolve('bir');
  await settle();
  expect(recognize).toHaveBeenCalledTimes(2);
  expect(calls[1].chunk.length / 16000).toBeCloseTo(7, 5);
  say(6);
  calls[1].resolve('iki');
  const prefix = await stream.finish(take());
  expect((prefix?.offset ?? 0) / 16000).toBeCloseTo(13.85, 5);
  expect(prefix?.text).toBe('bir iki');
});
it('starts nothing new once the take has ended', async () => {
  const { stream, recognize, calls, say, take, settle } = controlled();
  say(6, 1);
  say(6, 1);
  const finished = stream.finish(take());
  calls[0].resolve('bir');
  await settle();
  expect(recognize).toHaveBeenCalledOnce();
  const prefix = await finished;
  expect((prefix?.offset ?? 0) / 16000).toBeCloseTo(6.85, 5);
  expect(prefix?.text).toBe('bir');
  say(6, 1);
  await settle();
  expect(recognize).toHaveBeenCalledOnce();
  expect(stream.length / 16000).toBe(14);
});
it('never starts a chunk from a pause that is already consumed', async () => {
  const { recognize, calls, say, settle } = controlled();
  say(6, 1);
  calls[0].resolve('bir');
  await settle();
  say(2, 1);
  say(4);
  await settle();
  expect(recognize).toHaveBeenCalledOnce();
});
it('does not reuse a consumed pause for a long phrase that follows it', async () => {
  const { recognize, calls, say, settle } = controlled();
  say(6, 1);
  calls[0].resolve('bir');
  await settle();
  say(12);
  await settle();
  expect(recognize).toHaveBeenCalledOnce();
});
it('starts nothing after a cancellation during a pending chunk', async () => {
  const { stream, recognize, calls, say, settle } = controlled();
  say(6, 1);
  say(6, 1);
  stream.cancel();
  calls[0].resolve('bir');
  await settle();
  say(6, 1);
  await settle();
  expect(recognize).toHaveBeenCalledOnce();
});
it('starts nothing after a rejected chunk', async () => {
  const { stream, recognize, calls, say, take, settle } = controlled();
  say(6, 1);
  say(6, 1);
  calls[0].reject(new Error('offline'));
  await settle();
  say(6, 1);
  await settle();
  expect(recognize).toHaveBeenCalledOnce();
  expect(await stream.finish(take())).toBeUndefined();
});
