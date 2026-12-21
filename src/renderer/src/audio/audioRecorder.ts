import { openMicrophone } from './warm';
import { MAX_SECONDS } from '../../../shared/types';
const TARGET_SAMPLE_RATE = 16000;
const BAR_COUNT = 24;

export interface RecordedAudio {
  samples: Float32Array;
  durationMs: number;
  failed?: boolean;
}

function resampleTo16k(input: Float32Array, sourceRate: number): Promise<Float32Array> {
  if (sourceRate === TARGET_SAMPLE_RATE || input.length === 0) {
    return Promise.resolve(input);
  }
  const targetLength = Math.max(1, Math.round((input.length * TARGET_SAMPLE_RATE) / sourceRate));
  const offline = new OfflineAudioContext(1, targetLength, TARGET_SAMPLE_RATE);
  const buffer = offline.createBuffer(1, input.length, sourceRate);
  buffer.getChannelData(0).set(input);
  const src = offline.createBufferSource();
  src.buffer = buffer;
  src.connect(offline.destination);
  src.start(0);
  return offline.startRendering().then((rendered) => new Float32Array(rendered.getChannelData(0)));
}

export class AudioRecorder {
  constructor(
    private readonly acquire = openMicrophone,
    private readonly ready?: () => void,
    private readonly streamChunk?: (samples: Float32Array) => void,
  ) {}
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private scriptNode: ScriptProcessorNode | null = null;
  private muteGain: GainNode | null = null;
  private chunks: Float32Array[] = [];
  private rafId: number | null = null;
  private startedAt = 0;
  private actualSampleRate = TARGET_SAMPLE_RATE;

  // Lifecycle guards so rapid stop/cancel while getUserMedia/AudioWorklet is initializing
  // can never leak an open microphone stream or orphaned AudioContext.
  private sessionSeq = 0;
  private activeSession = 0;
  private startPromise: Promise<void> | null = null;
  private acquiring = false;
  private startFailed = false;

  public async start(deviceId: string, onLevels: (bars: number[]) => void): Promise<void> {
    const mySession = ++this.sessionSeq;
    this.activeSession = mySession;

    const task = this.startInternal(mySession, deviceId, onLevels);
    this.startPromise = task;
    try {
      await task;
    } finally {
      if (this.startPromise === task) {
        this.startPromise = null;
      }
    }
  }

  private isSessionStale(session: number): boolean {
    return this.activeSession !== session;
  }

  private async startInternal(
    session: number,
    deviceId: string,
    onLevels: (bars: number[]) => void,
  ): Promise<void> {
    await this.cleanupNodes();
    if (this.isSessionStale(session)) return;

    this.chunks = [];
    this.startedAt = 0;

    let acquiredStream: MediaStream;
    this.startFailed = false;
    this.acquiring = true;
    try {
      acquiredStream = await this.acquire(deviceId);
    } catch (error) {
      this.startFailed = true;
      if (this.isSessionStale(session)) return;
      throw error;
    } finally {
      this.acquiring = false;
    }

    if (this.isSessionStale(session)) {
      for (const track of acquiredStream.getTracks()) {
        track.stop();
      }
      return;
    }

    this.stream = acquiredStream;
    const ctx = new AudioContext({ sampleRate: TARGET_SAMPLE_RATE });
    this.audioCtx = ctx;

    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (this.isSessionStale(session)) {
      await this.cleanupNodes();
      return;
    }

    this.actualSampleRate = ctx.sampleRate;
    this.sourceNode = ctx.createMediaStreamSource(acquiredStream);
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 64;
    this.analyser.smoothingTimeConstant = 0.72;

    this.muteGain = ctx.createGain();
    this.muteGain.gain.value = 0;

    this.sourceNode.connect(this.analyser);

    let remaining = this.actualSampleRate * MAX_SECONDS;
    let batch = new Float32Array(TARGET_SAMPLE_RATE);
    let offset = 0;
    const capture = (chunk: Float32Array) => {
      if (remaining <= 0) return;
      if (!this.chunks.length) this.ready?.();
      chunk = chunk.subarray(0, remaining);
      this.chunks.push(chunk);
      if (this.streamChunk && this.actualSampleRate === TARGET_SAMPLE_RATE) {
        const copied = Math.min(chunk.length, batch.length - offset);
        batch.set(chunk.subarray(0, copied), offset);
        offset += copied;
        if (offset === batch.length) {
          this.streamChunk(batch);
          batch = new Float32Array(TARGET_SAMPLE_RATE);
          batch.set(chunk.subarray(copied));
          offset = chunk.length - copied;
        }
      }
      remaining -= chunk.length;
    };
    let usedWorklet = false;
    if (ctx.audioWorklet) {
      try {
        await ctx.audioWorklet.addModule(new URL('./capture.js', import.meta.url).href);
        if (this.isSessionStale(session)) {
          await this.cleanupNodes();
          return;
        }
        this.workletNode = new AudioWorkletNode(ctx, 'sozyaz-pcm-processor');
        this.workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
          if (!this.isSessionStale(session) && event.data instanceof Float32Array) {
            capture(event.data);
          }
        };
        this.sourceNode.connect(this.workletNode);
        this.workletNode.connect(this.muteGain);
        this.muteGain.connect(ctx.destination);
        usedWorklet = true;
      } catch {
        usedWorklet = false;
      }
    }

    if (this.isSessionStale(session)) {
      await this.cleanupNodes();
      return;
    }

    if (!usedWorklet) {
      this.scriptNode = ctx.createScriptProcessor(4096, 1, 1);
      this.scriptNode.onaudioprocess = (event) => {
        if (this.isSessionStale(session)) return;
        const input = event.inputBuffer.getChannelData(0);
        const copy = new Float32Array(input.length);
        copy.set(input);
        capture(copy);
      };
      this.sourceNode.connect(this.scriptNode);
      this.scriptNode.connect(this.muteGain);
      this.muteGain.connect(ctx.destination);
    }

    this.startedAt = performance.now();

    const freqData = new Uint8Array(this.analyser.frequencyBinCount);
    const smoothed = new Array<number>(BAR_COUNT).fill(0.1);

    const tick = () => {
      if (!this.analyser || this.isSessionStale(session)) return;
      this.analyser.getByteFrequencyData(freqData);
      const step = Math.max(1, Math.floor(freqData.length / BAR_COUNT));
      for (let i = 0; i < BAR_COUNT; i++) {
        const mirroredIndex = i < BAR_COUNT / 2 ? BAR_COUNT / 2 - 1 - i : i - BAR_COUNT / 2;
        const bin = Math.min(freqData.length - 1, mirroredIndex * step);
        const normalized = Math.min(1, Math.max(0.1, freqData[bin] / 195));
        smoothed[i] = smoothed[i] * 0.55 + normalized * 0.45;
      }
      onLevels([...smoothed]);
      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  public async stop(): Promise<RecordedAudio> {
    // A pending getUserMedia may never settle. Its stream is released when it
    // arrives because the session is already stale.
    const pendingStart = this.acquiring ? null : this.startPromise;
    this.activeSession = 0;
    if (pendingStart) {
      try {
        await pendingStart;
      } catch {
        // ignore aborted start error
      }
    }

    const durationMs = this.startedAt > 0 ? Math.round(performance.now() - this.startedAt) : 0;
    const sampleRate = this.actualSampleRate;
    const chunks = this.chunks;
    this.chunks = [];
    this.startedAt = 0;
    await this.cleanupNodes();

    const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
    const merged = new Float32Array(totalLen);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }

    const samples = await resampleTo16k(merged, sampleRate);
    return { samples, durationMs, failed: this.startFailed };
  }

  public async cancel(): Promise<void> {
    const pendingStart = this.acquiring ? null : this.startPromise;
    this.activeSession = 0;
    if (pendingStart) {
      try {
        await pendingStart;
      } catch {
        // ignore
      }
    }
    this.chunks = [];
    this.startedAt = 0;
    await this.cleanupNodes();
  }

  private async cleanupNodes(): Promise<void> {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      this.workletNode.disconnect();
      this.workletNode = null;
    }

    if (this.scriptNode) {
      this.scriptNode.onaudioprocess = null;
      this.scriptNode.disconnect();
      this.scriptNode = null;
    }

    if (this.analyser) {
      this.analyser.disconnect();
      this.analyser = null;
    }

    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }

    if (this.muteGain) {
      this.muteGain.disconnect();
      this.muteGain = null;
    }

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }

    if (this.audioCtx) {
      const ctx = this.audioCtx;
      this.audioCtx = null;
      try {
        await ctx.close();
      } catch {
        // ignore close failure
      }
    }
  }
}
