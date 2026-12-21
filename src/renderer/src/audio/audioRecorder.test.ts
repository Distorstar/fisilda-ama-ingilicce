import { describe, expect, it, vi } from 'vitest';
import { AudioRecorder } from './audioRecorder';

function within<T>(task: Promise<T>, ms = 100) {
  return Promise.race([
    task,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}

function fakeStream() {
  const track = { stop: vi.fn() };
  return { track, stream: { getTracks: () => [track] } as unknown as MediaStream };
}

describe('Ses kaydedici', () => {
  it('mikrofon hiç açılmazsa durdurma ve iptal beklemede kalmaz', async () => {
    const recorder = new AudioRecorder(() => new Promise<MediaStream>(() => {}));
    void recorder.start('default', () => {});
    await new Promise((done) => setTimeout(done, 0));
    const recorded = await within(recorder.stop());
    expect(recorded.samples.length).toBe(0);
    expect(recorded.failed).toBeFalsy();

    const other = new AudioRecorder(() => new Promise<MediaStream>(() => {}));
    void other.start('default', () => {});
    await new Promise((done) => setTimeout(done, 0));
    await within(other.cancel());
  });

  it('durdurmadan sonra gelen mikrofon akışını kapatır', async () => {
    const { track, stream } = fakeStream();
    let resolve!: (stream: MediaStream) => void;
    const recorder = new AudioRecorder(
      () => new Promise<MediaStream>((done) => (resolve = done)),
    );
    const started = recorder.start('default', () => {});
    await new Promise((done) => setTimeout(done, 0));
    await within(recorder.stop());
    resolve(stream);
    await started;
    expect(track.stop).toHaveBeenCalled();
  });

  it('mikrofon açılamazsa kaydı başarısız olarak bildirir', async () => {
    const recorder = new AudioRecorder(() => Promise.reject(new Error('denied')));
    await expect(recorder.start('default', () => {})).rejects.toThrow('denied');
    const recorded = await within(recorder.stop());
    expect(recorded.samples.length).toBe(0);
    expect(recorded.failed).toBe(true);
  });
});
