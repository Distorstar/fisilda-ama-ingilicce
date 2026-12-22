import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GPU_WHISPER, OLD_TRANSLATOR, TRANSLATOR, type TranslationInfo } from '../src/shared/types';

const state = vi.hoisted(() => ({
  tmp: '',
  port: null as unknown as EventEmitter & { postMessage: ReturnType<typeof vi.fn> },
}));
const pipeline = vi.hoisted(() => vi.fn());

vi.mock('node:worker_threads', () => ({
  get parentPort() {
    return state.port;
  },
  get workerData() {
    return { cacheDir: state.tmp, bundledModelsDir: state.tmp, vadPath: 'unused.onnx' };
  },
}));
vi.mock('onnxruntime-node', () => ({
  listSupportedBackends: () => [
    { name: 'cpu', bundled: true },
    { name: 'cuda', bundled: true },
    { name: 'dml', bundled: true },
    { name: 'coreml', bundled: true },
  ],
  InferenceSession: { create: vi.fn() },
  Tensor: class {},
}));
vi.mock('@huggingface/transformers', () => ({ env: {}, pipeline }));
const card = vi.hoisted(() => ({
  load: vi.fn(),
  text: vi.fn(),
  gpu: { name: 'Test RTX', api: 'Vulkan' } as { name: string; api: string } | undefined,
}));
vi.mock('../src/main/ml/speech', () => ({ loadSpeech: card.load }));
vi.mock('../src/main/ml/runtime', () => ({
  runtime: async () => ({ gpu: card.gpu }),
  loadText: card.text,
}));

state.tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sozyaz-worker-'));
afterAll(() => fs.rmSync(state.tmp, { recursive: true, force: true }));

const whisper = 'onnx-community/whisper-small';
const expected =
  process.platform === 'win32' ? 'dml' : process.platform === 'darwin' ? 'coreml' : 'cuda';

let counter = 0;
async function request(message: Record<string, unknown>) {
  const requestId = String(++counter);
  const reply = new Promise<{ ok: boolean; result?: unknown; error?: string }>((resolve) => {
    const check = () => {
      const found = state.port.postMessage.mock.calls
        .map(([m]) => m)
        .find((m) => m.type === 'response' && m.requestId === requestId);
      if (found) resolve(found);
      else setTimeout(check, 1);
    };
    check();
  });
  state.port.emit('message', { requestId, ...message });
  return reply;
}

function devices() {
  return pipeline.mock.calls
    .filter(([task]) => task === 'automatic-speech-recognition')
    .map(([, , options]) => options.device);
}

function backends() {
  return state.port.postMessage.mock.calls
    .map(([m]) => m)
    .filter((m) => m.type === 'backend')
    .map((m) => m.name);
}

function asr(run: (...args: unknown[]) => unknown = () => ({ text: '' })) {
  return Object.assign(vi.fn(run), { dispose: vi.fn() });
}

beforeEach(async () => {
  vi.resetModules();
  pipeline.mockReset();
  state.port = Object.assign(new EventEmitter(), { postMessage: vi.fn() });
  await import('../src/main/ml/worker');
});

describe('worker device fallback', () => {
  it('keeps the accelerator when a download fails', async () => {
    pipeline.mockRejectedValue(new Error('fetch failed'));
    const download = await request({ type: 'download-model', modelId: whisper });
    expect(download).toMatchObject({ ok: false, error: 'fetch failed' });

    pipeline.mockReset();
    pipeline.mockResolvedValue(asr());
    const load = await request({ type: 'load-model', modelId: whisper });
    expect(load.ok).toBe(true);
    expect(devices()[0]).toBe(expected);
    expect(devices()[0]).not.toBe('cpu');
    expect(backends()).not.toContain('cpu');
  });

  it('switches to the CPU once the CPU load works', async () => {
    pipeline.mockRejectedValueOnce(new Error('no gpu')).mockResolvedValue(asr());
    const load = await request({ type: 'load-model', modelId: whisper });
    expect(load.ok).toBe(true);
    expect(devices()).toEqual([expected, 'cpu']);
    expect(backends()).toEqual(['cpu']);

    await request({ type: 'unload-model', modelId: whisper });
    await request({ type: 'load-model', modelId: whisper });
    expect(devices()).toEqual([expected, 'cpu', 'cpu']);
  });

  it('tries the accelerator again when the CPU load fails too', async () => {
    pipeline.mockRejectedValue(new Error('broken'));
    const load = await request({ type: 'load-model', modelId: whisper });
    expect(load.ok).toBe(false);
    expect(devices()).toEqual([expected, 'cpu']);

    await request({ type: 'load-model', modelId: whisper });
    expect(devices()).toEqual([expected, 'cpu', expected, 'cpu']);
  });

  const transcribe = {
    type: 'transcribe-and-clean',
    samplesBuffer: new Float32Array(16000).fill(0.1).buffer,
    lowEnergy: false,
    mode: 'same-language',
    tone: 'natural',
    selfCorrections: false,
    sameLanguageSource: 'english',
    cleanupTier: 'off',
    whisperModel: whisper,
    cleanupLlmModel: 'onnx-community/Qwen2.5-0.5B-Instruct',
    llmDownloaded: false,
    terms: [],
  };

  it('retries inference on the CPU after an accelerator error', async () => {
    pipeline
      .mockResolvedValueOnce(
        asr(() => {
          throw new Error('kernel failed');
        }),
      )
      .mockResolvedValue(asr(() => ({ text: 'hello world' })));
    const reply = await request(transcribe);
    expect(reply).toMatchObject({ ok: true, result: { finalText: 'hello world' } });
    expect(devices()).toEqual([expected, 'cpu']);
    expect(backends()).toEqual([expected, 'cpu']);
  });

  it('restores the accelerator when the CPU retry fails too', async () => {
    const failing = () =>
      asr(() => {
        throw new Error('kernel failed');
      });
    pipeline.mockImplementation(async () => failing());
    const reply = await request(transcribe);
    expect(reply.ok).toBe(false);
    expect(devices()).toEqual([expected, 'cpu']);

    pipeline.mockResolvedValue(asr());
    await request({ type: 'load-model', modelId: whisper });
    expect(devices().at(-1)).toBe(expected);
  });
});

describe('worker graphics card', () => {
  const take = {
    type: 'transcribe-and-clean',
    samplesBuffer: new Float32Array(16000).fill(0.1).buffer,
    lowEnergy: false,
    mode: 'tr-to-en',
    translation: 'source',
    translationModel: TRANSLATOR,
    translationCacheDir: 'models',
    tone: 'natural',
    selfCorrections: true,
    sameLanguageSource: 'turkish',
    cleanupTier: 'rules-only',
    whisperModel: GPU_WHISPER,
    whisperCacheDir: 'models',
    spareWhisper: { id: 'onnx-community/whisper-medium-ONNX', cacheDir: 'spare' },
    cleanupLlmModel: 'onnx-community/Qwen2.5-0.5B-Instruct',
    llmDownloaded: false,
    technical: true,
    terms: [],
    snippets: [],
  };
  const translated = { complete: vi.fn(async () => 'Merge the branch.'), dispose: vi.fn() };
  beforeEach(() => {
    card.load.mockReset();
    card.text.mockReset().mockResolvedValue(translated);
    translated.complete.mockClear();
  });

  it('listens on the card and translates the corrected Turkish', async () => {
    const transcribe = vi.fn(async () => 'Brenci mörç et.');
    card.load.mockResolvedValue({ transcribe, dispose: vi.fn() });
    const reply = await request(take);
    expect(reply).toMatchObject({
      ok: true,
      result: { correctedSource: "Branch'i merge et.", finalText: 'Merge the branch.' },
    });
    expect(card.load).toHaveBeenCalledWith(expect.stringContaining('ggml-large-v3-turbo-q5_0.bin'));
    expect(transcribe).toHaveBeenCalledWith(
      expect.any(Float32Array),
      'turkish',
      expect.stringContaining('pull request'),
    );
    expect(translated.complete).toHaveBeenCalledWith(
      expect.stringContaining("Branch'i merge et."),
      expect.any(Number),
    );
    expect(pipeline).not.toHaveBeenCalled();
    expect(backends()).toEqual(['vulkan']);
    expect((reply.result as TranslationInfo).timing).toEqual({
      speech: expect.any(Number),
      translation: expect.any(Number),
    });
  });

  it('listens again without the hint when Whisper reads it back', async () => {
    const transcribe = vi
      .fn()
      .mockResolvedValueOnce("Commit'ten sonra pull request aç, frontend'i Vercel'e deploy et.")
      .mockResolvedValueOnce('Testleri yaz.');
    card.load.mockResolvedValue({ transcribe, dispose: vi.fn() });
    expect(await request(take)).toMatchObject({ result: { rawWhisperText: 'Testleri yaz.' } });
    expect(transcribe.mock.calls[1][2]).toBe('');
  });

  it('translates on the CPU when the card has no room for the translator', async () => {
    card.load.mockResolvedValue({
      transcribe: vi.fn(async () => 'Testleri yaz.'),
      dispose: vi.fn(),
    });
    const full = {
      complete: vi.fn().mockRejectedValue(new Error('out of memory')),
      dispose: vi.fn(async () => {}),
    };
    card.text.mockReset().mockResolvedValueOnce(full).mockResolvedValue(translated);
    expect(await request(take)).toMatchObject({ result: { finalText: 'Merge the branch.' } });
    expect(full.dispose).toHaveBeenCalledOnce();
    expect(card.text.mock.calls.map((call) => call[3])).toEqual([true, false]);
  });

  it.each([
    ['no card is usable', () => card.load.mockResolvedValue(undefined)],
    ['the driver fails to load', () => card.load.mockRejectedValue(new Error('device lost'))],
    [
      'the card fails mid-take',
      () =>
        card.load.mockResolvedValue({
          transcribe: vi.fn().mockRejectedValue(new Error('device lost')),
          dispose: vi.fn(async () => {}),
        }),
    ],
  ])('falls back to the bundled model when %s, and stays there', async (_, arrange) => {
    arrange();
    pipeline.mockResolvedValue(asr(() => ({ text: 'Testleri yaz.' })));
    expect(await request(take)).toMatchObject({
      ok: true,
      result: { rawWhisperText: 'Testleri yaz.' },
    });
    expect(pipeline.mock.calls[0][1]).toBe('onnx-community/whisper-medium-ONNX');
    // The 8-bit model never goes to a graphics card.
    expect(devices()).toEqual(['cpu']);
    await request(take);
    expect(card.load).toHaveBeenCalledOnce();
  });
});

describe('worker download progress', () => {
  function libraryEvents() {
    const files = { 'config.json': 251, 'onnx/model.onnx': 300_000 };
    const total = 300_251;
    const events: Record<string, unknown>[] = [];
    let done = 0;
    const chunk = (file: keyof typeof files, loaded: number) => {
      events.push(
        {
          status: 'progress_total',
          name: 'm',
          progress: ((done + loaded) / total) * 100,
          loaded: done + loaded,
          total,
        },
        {
          status: 'progress',
          name: 'm',
          file,
          progress: (loaded / files[file]) * 100,
          loaded,
          total: files[file],
        },
      );
    };
    for (const file of Object.keys(files) as (keyof typeof files)[]) {
      events.push({ status: 'initiate', name: 'm', file }, { status: 'download', name: 'm', file });
    }
    chunk('config.json', 251);
    events.push({ status: 'done', name: 'm', file: 'config.json' });
    done = 251;
    for (let i = 1; i <= 300; i++) chunk('onnx/model.onnx', i * 1000);
    events.push(
      { status: 'done', name: 'm', file: 'onnx/model.onnx' },
      { status: 'ready', task: 't', model: 'm' },
    );
    return events;
  }

  it.each([whisper, OLD_TRANSLATOR, 'onnx-community/Qwen2.5-0.5B-Instruct'])(
    'forwards only throttled progress then one ready for %s',
    async (id) => {
      const emitted = libraryEvents();
      pipeline.mockImplementation(
        async (
          _task: string,
          _model: string,
          options: { progress_callback?: (e: unknown) => void },
        ) => {
          for (const event of emitted) options.progress_callback?.(event);
          return asr();
        },
      );
      const reply = await request({ type: 'download-model', modelId: id });
      expect(reply.ok).toBe(true);
      const events = state.port.postMessage.mock.calls
        .map(([m]) => m)
        .filter((m) => m.type === 'download-progress')
        .map((m) => m.event);
      expect(events.length).toBeGreaterThan(1);
      expect(events.length).toBeLessThan(emitted.length / 10);
      const progress = events.slice(0, -1);
      expect(progress.every((e) => e.status === 'progress' && e.modelId === id)).toBe(true);
      expect(progress.every((e) => e.total === 300_251)).toBe(true);
      for (let i = 1; i < progress.length; i++) {
        expect(progress[i].progress).toBeGreaterThanOrEqual(progress[i - 1].progress);
      }
      expect(progress.at(-1).progress).toBe(100);
      expect(events.at(-1)).toEqual({ modelId: id, status: 'ready', progress: 100 });
    },
  );
});

describe('worker Turkish-first glossary', () => {
  it('applies personal terms before translating when cleanup is off', async () => {
    const inputs: string[] = [];
    pipeline.mockImplementation(async (task: string) => {
      if (task !== 'translation') throw new Error('unexpected ' + task);
      return Object.assign(
        vi.fn(async (input: string) => {
          inputs.push(input);
          return [{ translation_text: 'Open the Supabase project.' }];
        }),
        { dispose: vi.fn() },
      );
    });
    const reply = await request({
      type: 'test-cleanup',
      text: 'super base projesini aç',
      mode: 'tr-to-en',
      tone: 'natural',
      translation: 'source',
      translationModel: OLD_TRANSLATOR,
      translationCacheDir: state.tmp,
      selfCorrections: false,
      cleanupTier: 'off',
      useLlm: false,
      cleanupLlmModel: 'onnx-community/Qwen2.5-0.5B-Instruct',
      llmDownloaded: false,
      terms: [{ heard: 'super base', written: 'Supabase' }],
    });
    expect(reply.ok).toBe(true);
    expect(inputs.join(' ')).toContain('Supabase');
  });
});

describe('worker Turkish-first spoken edits', () => {
  const english: Record<string, string> = {
    'Bu paragrafı kısalt.': 'Shorten this paragraph.',
    'Son cümleyi kaldır.': 'Remove the last sentence.',
    'E-postayı daha resmi yaz.': 'Write the email more formally.',
    'Önceki cümleyi çıkar.': 'Erase the previous sentence.',
    'Kod hâlâ hatalı.': 'The code is still wrong.',
    'Yeniden başla.': 'Start again.',
    'Bunu yaz.': 'Write this.',
  };
  function cleanup(text: string) {
    pipeline.mockImplementation(async (task: string) => {
      if (task !== 'translation') throw new Error('unexpected ' + task);
      return Object.assign(
        vi.fn(async (input: string) => [{ translation_text: english[input] ?? input }]),
        { dispose: vi.fn() },
      );
    });
    return request({
      type: 'test-cleanup',
      text,
      mode: 'tr-to-en',
      tone: 'natural',
      translation: 'source',
      translationModel: OLD_TRANSLATOR,
      translationCacheDir: state.tmp,
      selfCorrections: true,
      cleanupTier: 'rules-only',
      useLlm: false,
      cleanupLlmModel: 'onnx-community/Qwen2.5-0.5B-Instruct',
      llmDownloaded: false,
      terms: [],
    });
  }

  it.each([
    [
      'Bu paragrafı kısalt. Son cümleyi kaldır.',
      'Shorten this paragraph. Remove the last sentence.',
    ],
    [
      'E-postayı daha resmi yaz. Önceki cümleyi çıkar.',
      'Write the email more formally. Erase the previous sentence.',
    ],
    ['Kod hâlâ hatalı. Yeniden başla.', 'The code is still wrong. Start again.'],
  ])('does not run the commands again on the translation of %s', async (text, expected) => {
    const reply = await cleanup(text);
    expect(reply).toMatchObject({
      ok: true,
      result: { stage1Text: expected, finalText: expected },
    });
  });

  it('still applies the Turkish commands before translating', async () => {
    const reply = await cleanup('Bunu yaz. Son cümleyi sil. Bu paragrafı kısalt.');
    expect(reply).toMatchObject({ ok: true, result: { finalText: 'Shorten this paragraph.' } });
  });
});

describe('worker review notes', () => {
  function translator(translate: (input: string) => string) {
    return Object.assign(
      vi.fn(async (input: string) => [{ translation_text: translate(input) }]),
      { dispose: vi.fn() },
    );
  }
  function cleanup(text: string, translate: (input: string) => string) {
    pipeline.mockImplementation(async (task: string) => {
      if (task !== 'translation') throw new Error('unexpected ' + task);
      return translator(translate);
    });
    return request({
      type: 'test-cleanup',
      text,
      mode: 'tr-to-en',
      tone: 'natural',
      translation: 'source',
      translationModel: OLD_TRANSLATOR,
      translationCacheDir: state.tmp,
      selfCorrections: false,
      cleanupTier: 'off',
      useLlm: false,
      cleanupLlmModel: 'onnx-community/Qwen2.5-0.5B-Instruct',
      llmDownloaded: false,
      terms: [],
    });
  }
  const audio = {
    type: 'transcribe-and-clean',
    samplesBuffer: new Float32Array(16000).fill(0.1).buffer,
    lowEnergy: false,
    mode: 'same-language',
    tone: 'natural',
    selfCorrections: false,
    sameLanguageSource: 'turkish',
    cleanupTier: 'off',
    whisperModel: whisper,
    cleanupLlmModel: 'onnx-community/Qwen2.5-0.5B-Instruct',
    llmDownloaded: false,
    terms: [],
  };

  it('returns the reason and the sentence pair when a number changes', async () => {
    const reply = await cleanup('Kodu incele. Üç örnek ver.', (input) =>
      input === 'Üç örnek ver.' ? 'Give me five examples.' : 'Review the code.',
    );
    expect(reply).toMatchObject({
      ok: true,
      result: {
        needsReview: true,
        finalText: 'Review the code. Give me five examples.',
        review: [{ reason: 'number', source: 'Üç örnek ver.', output: 'Give me five examples.' }],
      },
    });
  });

  it('leaves the notes out when nothing was flagged', async () => {
    const reply = await cleanup('Kodu incele.', () => 'Review the code.');
    expect(reply.ok).toBe(true);
    expect(reply.result).not.toHaveProperty('review');
    expect(reply.result).not.toHaveProperty('needsReview');
  });

  it('keeps at most six bounded notes', async () => {
    const long = 'Give me five examples. ' + 'Add more detail. '.repeat(40);
    const reply = await cleanup('Üç örnek ver. '.repeat(8).trim(), () => long);
    const { needsReview, review } = reply.result as TranslationInfo;
    expect(needsReview).toBe(true);
    expect(review).toHaveLength(6);
    for (const { output } of review ?? []) {
      expect(output.length).toBeLessThanOrEqual(400);
      expect(output.length).toBeGreaterThan(360);
      expect(output.endsWith('…')).toBe(true);
      expect(long.startsWith(output.slice(0, -1))).toBe(true);
      expect(long[output.length - 1]).toBe(' ');
    }
    expect(review?.every((note) => note.source === 'Üç örnek ver.')).toBe(true);
  });

  it('marks a note cut inside a long word', async () => {
    const long = 'Give me five examples: ' + 'x'.repeat(500);
    const reply = await cleanup('Üç örnek ver.', () => long);
    const [note] = (reply.result as TranslationInfo).review ?? [];
    expect(note.output).toHaveLength(400);
    expect(note.output).toBe('Give me five examples: ' + 'x'.repeat(376) + '…');
  });

  it('adds one name note when the translation drops a product name', async () => {
    const reply = await cleanup('Supabase projesini aç.', () => 'Open the super base project.');
    expect(reply).toMatchObject({
      ok: true,
      result: { needsReview: true, review: [{ reason: 'name', source: '', output: '' }] },
    });
  });

  it('drops the notes and the review flag of a translation it had to abandon', async () => {
    pipeline.mockImplementation(async (task: string) =>
      task === 'translation'
        ? translator((input) => (input === 'Üç örnek ver.' ? 'Give me five examples.' : ''))
        : asr((_, options) => ({
            text:
              (options as { task: string }).task === 'translate'
                ? 'Give me three examples. Review the code.'
                : 'Üç örnek ver. Kodu incele.',
          })),
    );
    const reply = await request({
      ...audio,
      mode: 'tr-to-en',
      translation: 'source',
      translationModel: OLD_TRANSLATOR,
      translationCacheDir: state.tmp,
    });
    expect(reply).toMatchObject({
      ok: true,
      result: { directFallback: true, finalText: 'Give me three examples. Review the code.' },
    });
    expect(reply.result).not.toHaveProperty('review');
    expect(reply.result).not.toHaveProperty('needsReview');
  });

  it.each([
    ['the translation fails', { translationModel: OLD_TRANSLATOR, translationCacheDir: state.tmp }],
    ['the translation model is missing', {}],
  ])('leaves a take with a Turkish prefix to the caller when %s', async (_, options) => {
    const tasks: string[] = [];
    pipeline.mockImplementation(async (task: string) =>
      task === 'translation'
        ? translator(() => '')
        : asr((_, decoding) => {
            const { task } = decoding as { task: string };
            tasks.push(task);
            return { text: task === 'translate' ? 'Run the tests.' : 'Testleri çalıştır.' };
          }),
    );
    const reply = await request({
      ...audio,
      ...options,
      mode: 'tr-to-en',
      translation: 'source',
      prefix: 'Önce kodu incele.',
    });
    expect(reply).toMatchObject({
      ok: true,
      result: { directFallback: true, empty: true, finalText: '', rawWhisperText: '' },
    });
    expect(tasks).not.toContain('translate');
  });

  it('strips a phantom closing line but still empties a phantom-only take', async () => {
    let text = 'Kodu incele. İzlediğiniz için teşekkürler.';
    pipeline.mockResolvedValue(asr(() => ({ text })));
    const reply = await request(audio);
    expect(reply).toMatchObject({
      ok: true,
      result: { rawWhisperText: 'Kodu incele.', finalText: 'Kodu incele.', empty: false },
    });

    text = 'İzlediğiniz için teşekkürler. Abone olmayı unutmayın.';
    expect(await request(audio)).toMatchObject({
      ok: true,
      result: { rawWhisperText: '', empty: true },
    });
  });
});
