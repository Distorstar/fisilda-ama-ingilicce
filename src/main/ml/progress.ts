import type { DownloadProgressEvent, ModelId } from '../../shared/types';

export function progressReporter(
  modelId: ModelId,
  send: (event: DownloadProgressEvent) => void,
  now: () => number = Date.now,
  alive: () => void = () => {},
) {
  const files = new Map<string, { loaded: number; total: number }>();
  let aggregated = false;
  let lastPct = 0;
  let lastSent: number | null = null;
  let finished = false;
  return (info: {
    status?: string;
    file?: string;
    progress?: number;
    loaded?: number;
    total?: number;
  }) => {
    let loaded: number;
    let total: number;
    if (info.status === 'progress_total') {
      aggregated = true;
      loaded = info.loaded ?? 0;
      total = info.total ?? 0;
    } else if (info.status === 'progress' && info.file) {
      files.set(info.file, { loaded: info.loaded ?? 0, total: info.total ?? 0 });
      if (aggregated) return;
      loaded = total = 0;
      for (const file of files.values()) {
        loaded += file.loaded;
        total += file.total;
      }
    } else {
      return;
    }
    const raw = total > 0 ? (loaded / total) * 100 : 0;
    const pct = Math.max(lastPct, Math.min(100, Math.max(0, Number.isFinite(raw) ? raw : 0)));
    lastPct = pct;
    const time = now();
    if (finished) {
      // Without file sizes up front the total can reach 100% while later files still download.
      if (lastSent !== null && time - lastSent >= 5000) {
        lastSent = time;
        alive();
      }
      return;
    }
    if (lastSent !== null && time - lastSent < 100 && pct < 100) return;
    if (pct >= 100) finished = true;
    lastSent = time;
    send({ modelId, status: 'progress', progress: pct, loaded, total });
  };
}
