// Decode complete phrases only. If no pause is found, let Whisper handle
// continuous speech with its normal overlapping windows at the end.
export class Incremental {
  private blocks: Float32Array[] = [];
  private end = 0;
  private quiet = 0;
  private consumed = 0;
  private boundary = 0;
  private transcript = '';
  private pending?: Promise<void>;
  private stopped = false;
  private failed = false;
  private sealed = false;

  push(
    block: Float32Array,
    recognize: (block: Float32Array) => Promise<string>,
    preview: (text: string) => void,
  ) {
    if (this.stopped || this.failed || this.sealed) return;
    const start = this.end;
    this.blocks.push(block);
    this.end += block.length;
    for (let pos = 0; pos + 320 <= block.length; pos += 320) {
      let energy = 0;
      for (let j = pos; j < pos + 320; ++j) energy += block[j] ** 2;
      this.quiet = energy / 320 < 0.005 ** 2 ? this.quiet + 320 : 0;
      if (this.quiet >= 4800) this.boundary = start + pos - 2080;
    }
    this.drain(recognize, preview);
  }

  // A pause heard while a chunk is decoding is used as soon as the engine is
  // free. If the user stops shortly after, this costs one more Whisper window
  // than decoding that audio together with the tail would have.
  private drain(
    recognize: (block: Float32Array) => Promise<string>,
    preview: (text: string) => void,
  ) {
    if (this.pending || this.stopped || this.failed || this.sealed) return;
    const cut = this.boundary;
    if (cut - this.consumed < 96000 - 2080) return;
    const chunk = new Float32Array(cut - this.consumed);
    let index = 0;
    for (const part of this.blocks) {
      if (index >= cut) break;
      const from = Math.max(0, this.consumed - index);
      if (from < part.length)
        chunk.set(part.subarray(from, cut - index), index + from - this.consumed);
      index += part.length;
    }
    this.pending = recognize(chunk)
      .then((text) => {
        if (this.stopped) return;
        this.consumed = cut;
        if (text) {
          this.transcript = (this.transcript + ' ' + text).trim();
          preview(this.transcript);
        }
      })
      .catch(() => {
        this.failed = true;
      })
      .finally(() => {
        this.pending = undefined;
        this.drain(recognize, preview);
      });
  }

  get length() {
    return this.end;
  }
  cancel() {
    this.stopped = true;
    this.blocks = [];
  }

  async finish(samples: Float32Array) {
    this.sealed = true;
    await this.pending;
    if (
      this.failed ||
      this.stopped ||
      !this.consumed ||
      !this.transcript ||
      this.end > samples.length
    )
      return;
    // A missing or out-of-order IPC packet invalidates the prefix.
    let i = 0;
    for (const block of this.blocks) {
      for (const x of block) if (x !== samples[i++]) return;
      if (i >= this.consumed) break;
    }
    return { offset: this.consumed, text: this.transcript };
  }
}
