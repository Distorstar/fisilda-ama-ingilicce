const TARGET_SAMPLE_RATE = 16000;
const BAR_COUNT = 24;

const WORKLET_PROCESSOR_CODE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0] && input[0].length > 0) {
      const copy = new Float32Array(input[0].length);
      copy.set(input[0]);
      this.port.postMessage(copy, [copy.buffer]);
    }
    return true;
  }
}
registerProcessor('fisilda-pcm-processor', PcmCaptureProcessor);
`;

export interface RecordedAudio {
  samples: Float32Array;
  durationMs: number;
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

  public async start(
    deviceId: string,
    onLevels: (bars: number[]) => void,
  ): Promise<void> {
    await this.cleanupNodes();
    this.chunks = [];

    const audioConstraints: MediaTrackConstraints = {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    };

    if (deviceId && deviceId !== 'default') {
      audioConstraints.deviceId = { exact: deviceId };
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
    } catch {
      // Fallback to default device if exact device constraint failed
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    }

    this.audioCtx = new AudioContext({ sampleRate: TARGET_SAMPLE_RATE });
    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume();
    }
    this.actualSampleRate = this.audioCtx.sampleRate;

    this.sourceNode = this.audioCtx.createMediaStreamSource(this.stream);
    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 64;
    this.analyser.smoothingTimeConstant = 0.72;

    this.muteGain = this.audioCtx.createGain();
    this.muteGain.gain.value = 0;

    this.sourceNode.connect(this.analyser);

    let usedWorklet = false;
    if (this.audioCtx.audioWorklet) {
      const blob = new Blob([WORKLET_PROCESSOR_CODE], { type: 'application/javascript' });
      const workletUrl = URL.createObjectURL(blob);
      try {
        await this.audioCtx.audioWorklet.addModule(workletUrl);
        this.workletNode = new AudioWorkletNode(this.audioCtx, 'fisilda-pcm-processor');
        this.workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
          if (event.data instanceof Float32Array) {
            this.chunks.push(event.data);
          }
        };
        this.sourceNode.connect(this.workletNode);
        this.workletNode.connect(this.muteGain);
        this.muteGain.connect(this.audioCtx.destination);
        usedWorklet = true;
      } catch {
        usedWorklet = false;
      } finally {
        URL.revokeObjectURL(workletUrl);
      }
    }

    if (!usedWorklet) {
      this.scriptNode = this.audioCtx.createScriptProcessor(4096, 1, 1);
      this.scriptNode.onaudioprocess = (event) => {
        const input = event.inputBuffer.getChannelData(0);
        const copy = new Float32Array(input.length);
        copy.set(input);
        this.chunks.push(copy);
      };
      this.sourceNode.connect(this.scriptNode);
      this.scriptNode.connect(this.muteGain);
      this.muteGain.connect(this.audioCtx.destination);
    }

    this.startedAt = performance.now();

    const freqData = new Uint8Array(this.analyser.frequencyBinCount);
    const smoothed = new Array<number>(BAR_COUNT).fill(0.1);

    const tick = () => {
      if (!this.analyser) return;
      this.analyser.getByteFrequencyData(freqData);
      const step = Math.max(1, Math.floor(freqData.length / BAR_COUNT));
      for (let i = 0; i < BAR_COUNT; i++) {
        // Mirror around center so waveform reads smoothly like a studio pill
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
    const durationMs = this.startedAt > 0 ? Math.round(performance.now() - this.startedAt) : 0;
    const sampleRate = this.actualSampleRate;
    const chunks = this.chunks;
    this.chunks = [];
    await this.cleanupNodes();

    const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
    const merged = new Float32Array(totalLen);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }

    const samples = await resampleTo16k(merged, sampleRate);
    return { samples, durationMs };
  }

  public async cancel(): Promise<void> {
    this.chunks = [];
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
      try {
        await this.audioCtx.close();
      } catch {
        // ignore close failure
      }
      this.audioCtx = null;
    }
  }
}
