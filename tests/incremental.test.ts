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
