import type { UtilityProcess } from 'electron';
import type { AppSettings, DownloadProgressEvent } from '../../shared/types';

class ProcessFailure extends Error {
  constructor(
    message: string,
    readonly slowCpu = false,
  ) {
    super(message);
  }
}

interface Request {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  budget: number;
  stall: boolean;
  timer?: NodeJS.Timeout;
}

export function budgetFor(payload: Record<string, unknown>) {
  if (payload.type === 'download-model') return 600000;
  // Float32 PCM at 16 kHz: 64 bytes per millisecond.
  const audioMs =
    payload.samplesBuffer instanceof ArrayBuffer ? payload.samplesBuffer.byteLength / 64 : 0;
  return 180000 + 3 * audioMs;
}

export class Supervisor {
  private child?: UtilityProcess;
  private requests = new Map<number, Request>();
  private sequence = 0;
  private closed = false;
  private timer?: NodeJS.Timeout;
  private idleMs = 300000;
  private acceleration: AppSettings['acceleration'] = 'auto';
  private forceCpu = false;
  private recording = false;
  backend = 'idle';

  constructor(
    private readonly start: (acceleration: AppSettings['acceleration']) => UtilityProcess,
    private readonly progress: (event: DownloadProgressEvent) => void,
  ) {}

  configure(settings: AppSettings) {
    this.idleMs = settings.idleMinutes * 60000;
    if (this.acceleration !== settings.acceleration) {
      this.acceleration = settings.acceleration;
      this.forceCpu = false;
      this.stop(new Error('Engine changed'));
    }
    this.armTimer();
  }

  setRecording(active: boolean) {
    this.recording = active;
    this.armTimer();
  }

  private armTimer() {
    clearTimeout(this.timer);
    if (this.child && !this.requests.size && this.idleMs && !this.recording)
      this.timer = setTimeout(() => this.stop(), this.idleMs);
  }

  private open() {
    if (this.child) return this.child;
    const worker = this.start(this.forceCpu ? 'cpu' : this.acceleration);
    this.child = worker;
    worker.on('message', (msg) => {
      if (this.child !== worker) return;
      if (msg.type === 'download-progress' || msg.type === 'download-activity') {
        const head = this.requests.values().next().value;
        if (head?.stall) {
          clearTimeout(head.timer);
          head.timer = undefined;
          this.watchHead();
        }
        if (msg.type === 'download-progress') this.progress(msg.event);
        return;
      }
      if (msg.type === 'backend') {
        this.backend = msg.name;
        return;
      }
      const call = this.requests.get(msg.requestId);
      if (!call || msg.type !== 'response') return;
      clearTimeout(call.timer);
      this.requests.delete(msg.requestId);
      this.watchHead();
      this.armTimer();
      if (msg.ok) call.resolve(msg.result);
      else call.reject(new Error(msg.error || 'Inference error'));
    });
    worker.on('exit', () => {
      if (this.child === worker) this.stop(new ProcessFailure('Inference stopped'), false);
    });
    return worker;
  }

  // The worker runs one request at a time, so only the head can be hung.
  private watchHead() {
    const head = this.requests.values().next().value;
    if (!head || head.timer) return;
    const worker = this.child;
    head.timer = setTimeout(() => {
      if (this.child !== worker) return;
      const slowCpu = this.forceCpu || this.acceleration === 'cpu' || this.backend === 'cpu';
      this.stop(new ProcessFailure('Inference timeout', slowCpu));
    }, head.budget);
  }

  private stop(error = new Error('Cancelled'), kill = true) {
    const worker = this.child;
    this.child = undefined;
    this.backend = 'idle';
    clearTimeout(this.timer);
    for (const call of this.requests.values()) {
      clearTimeout(call.timer);
      call.reject(error);
    }
    this.requests.clear();
    if (kill) worker?.kill();
  }

  shutdown() {
    this.closed = true;
    this.stop();
  }

  cancel() {
    if (this.requests.size) this.stop();
  }

  /** Gives the memory back once nothing is running. */
  release() {
    if (!this.requests.size) this.stop();
  }

  async call<T>(payload: Record<string, unknown>, retry = true): Promise<T> {
    if (this.closed) throw new Error('Service closed');
    const child = this.open();
    clearTimeout(this.timer);
    const requestId = ++this.sequence;
    const download = payload.type === 'download-model';
    try {
      return await new Promise<T>((resolve, reject) => {
        this.requests.set(requestId, {
          resolve: resolve as Request['resolve'],
          reject,
          budget: budgetFor(payload),
          stall: download,
        });
        this.watchHead();
        try {
          // Keep the original PCM in the parent for a single replay after a native crash.
          child.postMessage({ ...payload, requestId });
        } catch {
          this.stop(new ProcessFailure('Inference process unavailable'));
        }
      });
    } catch (error) {
      if (!retry || download || !(error instanceof ProcessFailure) || error.slowCpu || this.closed)
        throw error;
      this.forceCpu = true;
      return this.call<T>(payload, false);
    }
  }
}
