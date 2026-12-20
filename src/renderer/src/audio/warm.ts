export async function openMicrophone(deviceId: string) {
  return navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      ...(deviceId && deviceId !== 'default' ? { deviceId: { exact: deviceId } } : {}),
    },
  });
}

// Only the idle input is held open. No worklet, PCM buffer or level meter
// exists on it until the user starts a recording.
export class WarmMicrophone {
  private stream?: MediaStream;
  private device?: string;
  private loading?: Promise<void>;
  private generation = 0;
  configure(device?: string) {
    if (device === this.device && (this.loading || this.stream?.active)) return;
    this.close();
    if (!device) return;
    this.device = device;
    const generation = this.generation;
    this.loading = openMicrophone(device)
      .then((stream) => {
        if (generation !== this.generation) stream.getTracks().forEach((track) => track.stop());
        else this.stream = stream;
      })
      .catch(() => {})
      .finally(() => {
        if (generation === this.generation) this.loading = undefined;
      });
  }
  async acquire(device: string) {
    if (device !== this.device) return openMicrophone(device);
    await this.loading;
    return this.stream?.active ? this.stream.clone() : openMicrophone(device);
  }
  close() {
    ++this.generation;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = undefined;
    this.loading = undefined;
    this.device = undefined;
  }
}

export function cue(start: boolean) {
  const context = new AudioContext();
  const oscillator = context.createOscillator();
  oscillator.frequency.value = start ? 880 : 554;
  const envelope = context.createGain();
  const time = context.currentTime;
  envelope.gain.setValueAtTime(0, time);
  envelope.gain.linearRampToValueAtTime(0.06, time + 0.008);
  envelope.gain.exponentialRampToValueAtTime(0.0001, time + 0.095);
  oscillator.connect(envelope).connect(context.destination);
  oscillator.onended = () => void context.close();
  oscillator.start();
  oscillator.stop(time + 0.1);
}
