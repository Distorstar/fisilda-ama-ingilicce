import { describe, expect, it } from 'vitest';
import { progressReporter } from '../src/main/ml/progress';
import type { DownloadProgressEvent } from '../src/shared/types';

const id = 'onnx-community/whisper-small';

function harness() {
  const sent: DownloadProgressEvent[] = [];
  let clock = 0;
  const report = progressReporter(
    id,
    (event) => sent.push(event),
    () => clock,
  );
  return {
    sent,
    report,
    tick(ms: number) {
      clock += ms;
    },
  };
}

function chunk(files: Record<string, { loaded: number; total: number }>, file: string) {
  const loaded = Object.values(files).reduce((n, f) => n + f.loaded, 0);
  const total = Object.values(files).reduce((n, f) => n + f.total, 0);
  return [
    { status: 'progress_total', progress: (loaded / total) * 100, loaded, total },
    {
      status: 'progress',
      file,
      progress: (files[file].loaded / files[file].total) * 100,
      loaded: files[file].loaded,
      total: files[file].total,
    },
  ];
}

describe('progressReporter', () => {
  it('never goes backwards with interleaved files and ends at 100', () => {
    const { sent, report, tick } = harness();
    const files = { 'a.onnx': { loaded: 0, total: 1000 }, 'b.onnx': { loaded: 0, total: 3000 } };
    for (let i = 0; i < 100; i++) {
      for (const [name, step] of [
        ['a.onnx', 10],
        ['b.onnx', 30],
      ] as const) {
        files[name].loaded += step;
        for (const event of chunk(files, name)) report(event);
        tick(50);
      }
    }
    const values = sent.map((e) => e.progress ?? 0);
    expect(values.length).toBeGreaterThan(1);
    for (let i = 1; i < values.length; i++) expect(values[i]).toBeGreaterThanOrEqual(values[i - 1]);
    expect(values.at(-1)).toBe(100);
    expect(sent.every((e) => e.modelId === id && e.status === 'progress')).toBe(true);
  });

  it('prefers progress_total over per-file events', () => {
    const { sent, report, tick } = harness();
    report({ status: 'progress_total', loaded: 10, total: 4000 });
    report({ status: 'progress', file: 'config.json', loaded: 10, total: 10 });
    tick(200);
    report({ status: 'progress_total', loaded: 20, total: 4000 });
    report({ status: 'progress', file: 'config.json', loaded: 20, total: 20 });
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.every((e) => e.total === 4000)).toBe(true);
    expect(sent.at(-1)?.progress).toBe(0.5);
  });

  it('sends at most 12 messages for 10,000 events within one second', () => {
    const { sent, report, tick } = harness();
    for (let i = 0; i < 10000; i++) {
      report({ status: 'progress_total', loaded: i, total: 20000 });
      tick(0.1);
    }
    expect(sent.length).toBeLessThanOrEqual(12);
  });

  it('always sends the first event', () => {
    const { sent, report } = harness();
    report({ status: 'progress', file: 'a.onnx', loaded: 1, total: 100 });
    expect(sent).toEqual([{ modelId: id, status: 'progress', progress: 1, loaded: 1, total: 100 }]);
  });

  it('sends 100% exactly once', () => {
    const { sent, report, tick } = harness();
    report({ status: 'progress_total', loaded: 10, total: 100 });
    report({ status: 'progress_total', loaded: 100, total: 100 });
    for (let i = 0; i < 5; i++) {
      tick(500);
      report({ status: 'progress_total', loaded: 100, total: 100 });
    }
    expect(sent.filter((e) => e.progress === 100)).toHaveLength(1);
    expect(sent).toHaveLength(2);
  });

  it('signals activity at most every five seconds once 100% was sent', () => {
    const sent: DownloadProgressEvent[] = [];
    let clock = 0;
    let alive = 0;
    const report = progressReporter(
      id,
      (event) => sent.push(event),
      () => clock,
      () => alive++,
    );
    report({ status: 'progress_total', loaded: 100, total: 100 });
    for (let i = 0; i < 600; i++) {
      clock += 100;
      report({ status: 'progress_total', loaded: 100 + i, total: 1000 });
      report({ status: 'progress', file: 'b.onnx', loaded: i, total: 900 });
    }
    expect(sent).toHaveLength(1);
    expect(alive).toBe(12);
    clock += 60000;
    report({ status: 'done', file: 'b.onnx' });
    expect(alive).toBe(12);
  });

  it('sums files without progress_total and stays monotonic when a file starts late', () => {
    const { sent, report, tick } = harness();
    report({ status: 'progress', file: 'a.onnx', loaded: 50, total: 100 });
    tick(200);
    report({ status: 'progress', file: 'a.onnx', loaded: 90, total: 100 });
    tick(200);
    report({ status: 'progress', file: 'b.onnx', loaded: 0, total: 900 });
    tick(200);
    report({ status: 'progress', file: 'b.onnx', loaded: 900, total: 900 });
    tick(200);
    report({ status: 'progress', file: 'a.onnx', loaded: 100, total: 100 });
    expect(sent[0]).toMatchObject({ progress: 50, loaded: 50, total: 100 });
    expect(sent[2]).toMatchObject({ progress: 90, loaded: 90, total: 1000 });
    const values = sent.map((e) => e.progress ?? 0);
    for (let i = 1; i < values.length; i++) expect(values[i]).toBeGreaterThanOrEqual(values[i - 1]);
    expect(values.at(-1)).toBe(100);
  });

  it('reports 0 rather than NaN for empty or missing totals', () => {
    const { sent, report, tick } = harness();
    report({ status: 'progress_total', loaded: 0, total: 0 });
    tick(200);
    report({ status: 'progress_total' });
    tick(200);
    report({ status: 'progress', file: 'a.onnx' });
    expect(sent.length).toBeGreaterThan(0);
    for (const event of sent) expect(event.progress).toBe(0);
  });

  // Mirrors the library: progress_total lists only the files it is tracking.
  function download(prefilled: boolean) {
    const sizes = {
      'config.json': 251,
      'tokenizer.json': 2_000_000,
      'onnx/model.onnx': 300_000_000,
    };
    const tracked: Record<string, { loaded: number; total: number }> = {};
    if (prefilled)
      for (const [file, total] of Object.entries(sizes)) tracked[file] = { loaded: 0, total };
    const events: Record<string, unknown>[] = [];
    for (const [file, total] of Object.entries(sizes)) {
      events.push({ status: 'initiate', file }, { status: 'download', file });
      const step = Math.max(total / 100, 251);
      for (let loaded = step; loaded <= total; loaded += step) {
        tracked[file] = { loaded, total };
        const all = Object.values(tracked);
        events.push(
          {
            status: 'progress_total',
            progress: 0,
            loaded: all.reduce((n, f) => n + f.loaded, 0),
            total: all.reduce((n, f) => n + f.total, 0),
            files: structuredClone(tracked),
          },
          { status: 'progress', file, progress: (loaded / total) * 100, loaded, total },
        );
      }
      events.push({ status: 'done', file });
    }
    return events;
  }

  it('shows the downloaded size, not 100%, while the total is still unknown', () => {
    const { sent, report, tick } = harness();
    for (const event of download(false)) {
      report(event);
      tick(50);
    }
    expect(sent.length).toBeGreaterThan(50);
    expect(sent.every((e) => e.progress === undefined && e.total === undefined)).toBe(true);
    const loaded = sent.map((e) => e.loaded ?? 0);
    for (let i = 1; i < loaded.length; i++) expect(loaded[i]).toBeGreaterThanOrEqual(loaded[i - 1]);
    expect(loaded.at(-1)).toBeGreaterThan(300_000_000);
  });

  it('shows a percentage of the total when the sizes are known up front', () => {
    const { sent, report, tick } = harness();
    for (const event of download(true)) {
      report(event);
      tick(50);
    }
    expect(sent.every((e) => e.total === 302_000_251)).toBe(true);
    expect(sent.filter((e) => (e.progress ?? 0) >= 100)).toHaveLength(1);
    expect(sent.at(-1)).toMatchObject({ progress: 100, loaded: 302_000_251 });
  });

  it('does not forward initiate, download, done or ready', () => {
    const { sent, report, tick } = harness();
    for (const status of ['initiate', 'download', 'done', 'ready']) {
      report({ status, file: 'a.onnx' });
      tick(200);
    }
    expect(sent).toEqual([]);
  });
});
