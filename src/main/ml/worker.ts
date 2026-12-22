import { editLocally } from './localEditor';
import { vocabulary, structurePrompt, lostNames, protectTranslation } from '../cleanup/prompt';
import type { AppSettings } from '../../shared/types';
import { downloadFile } from './download';
import { translatorPrompt } from './translatorPrompt';
import { loadText, runtime, type TextModel } from './runtime';
import { loadSpeech, type SpeechModel } from './speech';
import { listSupportedBackends } from 'onnxruntime-node';
import { VoiceDetector, provider } from './voice';
import {
  GPU_WHISPER,
  TRANSLATOR,
  type ReviewNote,
  type TranslationInfo,
  type TranslatorId,
} from '../../shared/types';
import { buildCommandMessages, cleanReply } from '../cleanup/command';
import { holdSnippets, wholeSnippet } from '../cleanup/snippets';
import { echoesHint, speechHint } from './hint';
import { translateSource, translationChunks } from './translation';
import { progressReporter } from './progress';
import { availableParallelism } from 'node:os';
import { parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  env,
  pipeline,
  type AutomaticSpeechRecognitionPipeline,
  type TextGenerationPipeline,
  type TranslationPipeline,
} from '@huggingface/transformers';
import { getModelSpec, isTranslator, isWhisperModel, needsTranslator } from '../../shared/models';
import type {
  WritingStyle,
  CleanupLlmModelId,
  CleanupTier,
  DictationMode,
  DownloadProgressEvent,
  ModelId,
  SpokenLanguage,
  WhisperModelId,
} from '../../shared/types';
import {
  isKnownWhisperSilenceHallucination,
  stripHallucinatedEdges,
} from '../cleanup/hallucinations';
import {
  buildCleanupChatMessages,
  deterministicSmartCleanup,
  validateCleanedOutputWithMeta,
} from '../cleanup/smartCleanup';

interface WorkerInitData {
  cacheDir: string;
  bundledModelsDir?: string;
}

/** The ONNX model that takes over when the graphics card cannot be used. */
interface SpareWhisper {
  id: WhisperModelId;
  cacheDir: string;
}

type EditorOptions = Pick<
  AppSettings,
  'instructions' | 'structure' | 'editor' | 'editorModel' | 'technical' | 'terms' | 'snippets'
> & { translationModel?: TranslatorId; translationCacheDir?: string };
type WorkerRequest =
  | { requestId: string; type: 'ping' }
  | { requestId: string; type: 'check-detector' }
  | { requestId: string; type: 'graphics' }
  | { requestId: string; type: 'download-model'; modelId: ModelId }
  | {
      requestId: string;
      type: 'load-model';
      modelId: ModelId;
      modelCacheDir?: string;
      spare?: SpareWhisper;
    }
  | { requestId: string; type: 'unload-model'; modelId: ModelId }
  | (EditorOptions & {
      requestId: string;
      type: 'command';
      instruction: string;
      selection: string;
      cleanupLlmModel: CleanupLlmModelId;
      llmCacheDir?: string;
    })
  | (EditorOptions & {
      requestId: string;
      type: 'translate-ahead';
      text: string;
      selfCorrections: boolean;
      cleanupTier: CleanupTier;
    })
  | (EditorOptions & {
      requestId: string;
      type: 'transcribe-and-clean';
      samplesBuffer: ArrayBuffer;
      lowEnergy: boolean;
      voiceDetection?: boolean;
      prefix?: string;
      mode: DictationMode;
      tone: WritingStyle['tone'];
      translation?: 'source';
      selfCorrections: boolean;
      sameLanguageSource: SpokenLanguage;
      cleanupTier: CleanupTier;
      whisperModel: WhisperModelId;
      whisperCacheDir?: string;
      spareWhisper?: SpareWhisper;
      cleanupLlmModel: CleanupLlmModelId;
      llmCacheDir?: string;
      llmDownloaded: boolean;
    })
  | (EditorOptions & {
      requestId: string;
      type: 'test-cleanup';
      text: string;
      mode: DictationMode;
      tone: WritingStyle['tone'];
      translation?: 'source';
      selfCorrections: boolean;
      spokenLanguage?: SpokenLanguage;
      cleanupTier: CleanupTier;
      useLlm: boolean;
      cleanupLlmModel: CleanupLlmModelId;
      llmCacheDir?: string;
      llmDownloaded: boolean;
    });

const port = parentPort ?? process.parentPort;
const [root, bundle, preference, vadPath] = process.argv.slice(-4);
const { cacheDir, bundledModelsDir } = (workerData ?? {
  cacheDir: root,
  bundledModelsDir: bundle,
}) as WorkerInitData;
const detector = new VoiceDetector(workerData?.vadPath ?? vadPath);
let device: ReturnType<typeof provider> = provider(
  process.platform,
  listSupportedBackends()
    .filter(
      (b) => b.bundled || (b.name === 'cuda' && require('node:fs').existsSync('/dev/nvidiactl')),
    )
    .map((b) => b.name),
  preference === 'cpu' ? 'cpu' : 'auto',
);

// The CPU build stays in charge after a crash: the parent restarts this process with 'cpu'.
const allowGpu = preference !== 'cpu' && workerData?.acceleration !== 'cpu';
const modelFile = (id: ModelId, root: string) =>
  path.join(root, ...id.split('/'), getModelSpec(id).file!.name);

let speech: { id: WhisperModelId; model: SpeechModel } | undefined;
// Set once the card has failed, so nobody waits for the same failure twice.
let speechBroken = false;

async function disposeSpeech() {
  const previous = speech;
  speech = undefined;
  await previous?.model.dispose().catch(() => undefined);
}

async function ensureSpeechLoaded(id: WhisperModelId, root: string) {
  if (speech?.id === id) return speech.model;
  if (speechBroken || !allowGpu) return undefined;
  await disposeSpeech();
  try {
    const model = await loadSpeech(modelFile(id, root));
    if (model) {
      speech = { id, model };
      const { gpu } = await runtime(true);
      port.postMessage({ type: 'backend', name: gpu?.api.toLowerCase() ?? 'vulkan' });
      return model;
    }
  } catch {
    // The spare model answers instead.
  }
  speechBroken = true;
  return undefined;
}

env.cacheDir = cacheDir;
env.localModelPath = bundledModelsDir || cacheDir;
env.allowLocalModels = true;
env.useFSCache = true;
env.allowRemoteModels = false;

let activeWhisperId: WhisperModelId | null = null;
let activeWhisperCacheDir: string | null = null;
let activeWhisperPipeline: AutomaticSpeechRecognitionPipeline | null = null;
// How many tokens of the running request are the hint rather than speech.
let hintTokens = 0;

let activeLlmId: CleanupLlmModelId | null = null;
let activeLlmCacheDir: string | null = null;
let activeLlmPipeline: TextGenerationPipeline | null = null;

type ProgressCallback = ReturnType<typeof progressReporter>;
/** One sentence in, English out. Names are spellings the translation must keep. */
type Translate = (text: string, developer: boolean, names?: string[]) => Promise<string>;
let translator: { id: TranslatorId; run: Translate; dispose: () => Promise<unknown> } | undefined;
// Sentences finished while the user is still talking are already here when the take ends.
const translated = new Map<string, string>();

async function disposeTranslator() {
  translated.clear();
  const previous = translator;
  translator = undefined;
  await previous?.dispose();
}

async function loadTranslator(id: TranslatorId, root: string, report?: ProgressCallback) {
  if (translator?.id === id && !report) return translator;
  await disposeTranslator();
  if (id === TRANSLATOR) {
    const open = async (onCard: boolean) => {
      const loaded: TextModel = await loadText(modelFile(id, root), allowGpu, 2048, onCard);
      try {
        // Reads the fixed part of the prompt, and on a graphics card compiles its programs, so
        // that the first sentence does not wait for either.
        await loaded.complete(translatorPrompt('Merhaba.', true), 1);
        return loaded;
      } catch (error) {
        await loaded.dispose();
        throw error;
      }
    };
    const model = await open(true).catch((error) => {
      // Another program may be holding the card's memory. The CPU takes about a second.
      if (!allowGpu) throw error;
      return open(false);
    });
    translator = {
      id,
      dispose: () => model.dispose(),
      run: async (text, developer, names) => {
        const output = await model.complete(
          translatorPrompt(text, developer, names),
          Math.min(512, 48 + text.length),
        );
        return output.replace(/\s+/gu, ' ').trim();
      },
    };
    return translator;
  }
  const previous = env.allowRemoteModels;
  env.allowRemoteModels = !!report;
  try {
    const model: TranslationPipeline = await pipeline('translation', id, {
      local_files_only: !report,
      cache_dir: root,
      device: 'cpu',
      dtype: 'q8',
      session_options: {
        intraOpNumThreads: Math.min(4, availableParallelism()),
        interOpNumThreads: 1,
      },
      progress_callback: report,
    });
    translator = {
      id,
      dispose: () => model.dispose(),
      run: async (text) => {
        const result = await model(text, { max_new_tokens: 300, do_sample: false });
        return (result[0] as { translation_text: string }).translation_text;
      },
    };
    return translator;
  } finally {
    env.allowRemoteModels = previous;
  }
}

async function remembered(
  model: NonNullable<typeof translator>,
  text: string,
  developer: boolean,
  names?: string[],
) {
  if (names?.length) return model.run(text, developer, names);
  const key = Number(developer) + text;
  const known = translated.get(key);
  if (known !== undefined) return known;
  const output = await model.run(text, developer);
  if (translated.size >= 200) translated.clear();
  translated.set(key, output);
  return output;
}

// Quiet speech in a shared room: the detector judges loudness, Whisper itself does not.
function lift(samples: Float32Array) {
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  if (peak >= 0.25 || peak < 0.004) return samples;
  const gain = Math.min(12, 0.5 / peak);
  return samples.map((sample) => sample * gain);
}

function clip(text: string, max = 400) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return (space >= max - 40 ? cut.slice(0, space).trimEnd() : cut) + '…';
}

let queue: Promise<void> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task, task);
  queue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function getMarkerPath(modelId: ModelId): string {
  return path.join(cacheDir, ...modelId.split('/'), '.fisilda-ready.json');
}

async function writeReadyMarker(modelId: ModelId): Promise<void> {
  const markerPath = getMarkerPath(modelId);
  await fs.mkdir(path.dirname(markerPath), { recursive: true });
  await fs.writeFile(
    markerPath,
    JSON.stringify({ modelId, downloadedAt: new Date().toISOString() }, null, 2),
    'utf-8',
  );
}

// Test builds of 0.7 stored these two as ONNX folders that nothing can open any more.
const REPLACED: Partial<Record<ModelId, string>> = {
  [TRANSLATOR]: 'konstbet/Hy-MT3-1.8B-ONNX',
  [GPU_WHISPER]: 'onnx-community/whisper-large-v3-turbo',
};
async function removeReplaced(id: ModelId) {
  const old = REPLACED[id];
  if (old)
    await fs
      .rm(path.join(cacheDir, ...old.split('/')), { recursive: true, force: true })
      .catch(() => undefined);
}

async function disposeWhisper(): Promise<void> {
  await disposeSpeech();
  if (activeWhisperPipeline) {
    try {
      await activeWhisperPipeline.dispose();
    } catch {
      // ignore disposal issues
    }
    activeWhisperPipeline = null;
    activeWhisperId = null;
    activeWhisperCacheDir = null;
  }
}

async function disposeLlm(): Promise<void> {
  if (activeLlmPipeline) {
    try {
      await activeLlmPipeline.dispose();
    } catch {
      // ignore disposal issues
    }
    activeLlmPipeline = null;
    activeLlmId = null;
    activeLlmCacheDir = null;
  }
}

interface Decoder {
  generate(options: unknown): Promise<{ slice(...ranges: unknown[]): unknown }>;
}
interface Tokens {
  encode(text: string, options: { add_special_tokens: boolean }): number[];
  convert_tokens_to_ids(tokens: string[]): number[];
}

// The decoder returns the hint together with the speech. Cut it off before it becomes text.
function hideHint(asr: AutomaticSpeechRecognitionPipeline) {
  const model = (asr as unknown as { model?: Decoder }).model;
  if (!model?.generate) return;
  const generate = model.generate.bind(model);
  model.generate = async (options) => {
    const output = await generate(options);
    return hintTokens ? (output.slice(null, [hintTokens, null]) as typeof output) : output;
  };
}

/** Whisper's own prompt format: the hint, then the usual language and task tokens. */
function hintedStart(asr: AutomaticSpeechRecognitionPipeline, hint: string) {
  const tokenizer = (asr as unknown as { tokenizer?: Tokens }).tokenizer;
  if (!hint || !tokenizer?.convert_tokens_to_ids) return undefined;
  // Whisper reads at most 224 tokens of prompt. The end matters most.
  const prompt = tokenizer.encode(' ' + hint, { add_special_tokens: false }).slice(-220);
  const special = tokenizer.convert_tokens_to_ids([
    '<|startofprev|>',
    '<|startoftranscript|>',
    '<|tr|>',
    '<|transcribe|>',
    '<|notimestamps|>',
  ]);
  if (special.length !== 5 || special.some((id) => !Number.isInteger(id))) return undefined;
  return { ids: [special[0], ...prompt, ...special.slice(1)], length: prompt.length + 1 };
}

async function ensureWhisperLoaded(
  modelId: WhisperModelId,
  allowDownload: boolean,
  targetCacheDir = cacheDir,
  onProgress?: ProgressCallback,
): Promise<AutomaticSpeechRecognitionPipeline> {
  if (
    activeWhisperPipeline &&
    activeWhisperId === modelId &&
    activeWhisperCacheDir === targetCacheDir &&
    !allowDownload
  ) {
    return activeWhisperPipeline;
  }

  await disposeWhisper();

  const spec = getModelSpec(modelId);
  const prevRemote = env.allowRemoteModels;
  env.allowRemoteModels = allowDownload;
  try {
    const load = (target: typeof device) =>
      pipeline('automatic-speech-recognition', modelId, {
        local_files_only: !allowDownload,
        cache_dir: targetCacheDir,
        dtype: spec.dtype as never,
        device: target,
        session_options: {
          ...(target === 'dml'
            ? { enableMemPattern: false, executionMode: 'sequential' as const }
            : {}),
          intraOpNumThreads: Math.min(8, availableParallelism()),
          interOpNumThreads: 1,
        },
        progress_callback: onProgress,
      });
    // An 8-bit encoder uses operations that graphics cards do not have. Every one of them would
    // be handed back to the CPU, which is slower than staying there.
    const target =
      typeof spec.dtype === 'object' && spec.dtype.encoder_model === 'q8' ? 'cpu' : device;
    let asr;
    try {
      asr = await load(target);
    } catch (error) {
      if (target === 'cpu') throw error;
      asr = await load('cpu');
      device = 'cpu';
    }
    hideHint(asr);
    port.postMessage({ type: 'backend', name: target === 'cpu' ? 'cpu' : device });
    activeWhisperPipeline = asr;
    activeWhisperId = modelId;
    activeWhisperCacheDir = targetCacheDir;
    return asr;
  } finally {
    env.allowRemoteModels = prevRemote;
  }
}

async function ensureLlmLoaded(
  modelId: CleanupLlmModelId,
  allowDownload: boolean,
  targetCacheDir = cacheDir,
  onProgress?: ProgressCallback,
): Promise<TextGenerationPipeline> {
  if (
    activeLlmPipeline &&
    activeLlmId === modelId &&
    activeLlmCacheDir === targetCacheDir &&
    !allowDownload
  ) {
    return activeLlmPipeline;
  }

  await disposeLlm();

  const spec = getModelSpec(modelId);
  const prevRemote = env.allowRemoteModels;
  env.allowRemoteModels = allowDownload;
  try {
    const generator = await pipeline('text-generation', modelId, {
      local_files_only: !allowDownload,
      cache_dir: targetCacheDir,
      dtype: spec.dtype as never,
      device: 'cpu',
      progress_callback: onProgress,
    });
    activeLlmPipeline = generator;
    activeLlmId = modelId;
    activeLlmCacheDir = targetCacheDir;
    return generator;
  } finally {
    env.allowRemoteModels = prevRemote;
  }
}

async function runLlmPolish(
  draftText: string,
  mode: DictationMode,
  modelId: CleanupLlmModelId,
  style: WritingStyle & EditorOptions,
  llmCacheDir = cacheDir,
): Promise<{ text: string; usedLlm: boolean }> {
  const wordCount = draftText.split(/\s+/).filter(Boolean).length;
  const messages = buildCleanupChatMessages(draftText, mode, style);
  if (style.editor === 'ollama' || style.editor === 'lmstudio') {
    if (draftText.length > 8000) return { text: draftText, usedLlm: false };
    const reply = await editLocally(style.editor, style.editorModel, [
      messages[0],
      messages[messages.length - 1],
    ]);
    const result = validateCleanedOutputWithMeta(reply, draftText, mode);
    return { text: result.text, usedLlm: result.accepted };
  }
  if (wordCount < 2 || draftText.length > 700) {
    return { text: draftText, usedLlm: false };
  }

  const generator = await ensureLlmLoaded(modelId, false, llmCacheDir);
  const maxNewTokens = Math.min(256, Math.max(48, Math.ceil(draftText.length * 0.65)));

  const output = await generator(messages, {
    max_new_tokens: maxNewTokens,
    do_sample: false,
  });

  const first = Array.isArray(output) ? output[0] : output;
  const generated = (
    first as { generated_text?: Array<{ role: string; content: string }> | string }
  )?.generated_text;

  let reply = '';
  if (Array.isArray(generated)) {
    reply = generated.at(-1)?.content ?? '';
  } else if (typeof generated === 'string') {
    reply = generated;
  }

  const validated = validateCleanedOutputWithMeta(reply, draftText, mode);
  return {
    text: validated.text,
    usedLlm: validated.accepted,
  };
}

function turkishSource(
  text: string,
  options: Pick<AppSettings, 'selfCorrections' | 'cleanupTier' | 'terms' | 'technical'>,
) {
  const process = options.cleanupTier !== 'off';
  return vocabulary(
    process
      ? deterministicSmartCleanup(text, {
          targetLanguage: 'turkish',
          selfCorrections: options.selfCorrections,
        })
      : text,
    options.terms,
    process && options.technical,
    true,
  );
}

async function handleRequest(msg: WorkerRequest): Promise<unknown> {
  switch (msg.type) {
    case 'check-detector': {
      const silence = await detector.speech(new Float32Array(16000));
      if (silence.length) throw new Error('Invalid speech detector');
      return { ok: true };
    }
    case 'graphics': {
      return { gpu: allowGpu ? ((await runtime(true)).gpu ?? null) : null };
    }
    case 'ping': {
      return { ok: true, cacheDir: env.cacheDir, bundledModelsDir: env.localModelPath };
    }

    case 'download-model': {
      const report = progressReporter(
        msg.modelId,
        (event) => port.postMessage({ type: 'download-progress', event }),
        Date.now,
        () => port.postMessage({ type: 'download-activity' }),
      );
      try {
        const { file } = getModelSpec(msg.modelId);
        if (file) {
          await downloadFile(file, path.dirname(modelFile(msg.modelId, cacheDir)), (info) =>
            report(info),
          );
          await removeReplaced(msg.modelId);
        } else if (isTranslator(msg.modelId)) await loadTranslator(msg.modelId, cacheDir, report);
        else if (isWhisperModel(msg.modelId)) {
          await ensureWhisperLoaded(msg.modelId, true, cacheDir, report);
        } else {
          await ensureLlmLoaded(msg.modelId, true, cacheDir, report);
        }
        await writeReadyMarker(msg.modelId);
        port.postMessage({
          type: 'download-progress',
          event: {
            modelId: msg.modelId,
            status: 'ready',
            progress: 100,
          } satisfies DownloadProgressEvent,
        });
        return { downloaded: true };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        port.postMessage({
          type: 'download-progress',
          event: {
            modelId: msg.modelId,
            status: 'error',
            message,
          } satisfies DownloadProgressEvent,
        });
        throw error;
      }
    }

    case 'load-model': {
      const targetDir = msg.modelCacheDir || cacheDir;
      if (isTranslator(msg.modelId)) await loadTranslator(msg.modelId, targetDir);
      else if (isWhisperModel(msg.modelId)) {
        if (!getModelSpec(msg.modelId).file)
          await ensureWhisperLoaded(msg.modelId, false, targetDir);
        else if (!(await ensureSpeechLoaded(msg.modelId, targetDir)) && msg.spare)
          await ensureWhisperLoaded(msg.spare.id, false, msg.spare.cacheDir);
      } else {
        await ensureLlmLoaded(msg.modelId, false, targetDir);
      }
      return { loaded: true };
    }

    case 'unload-model': {
      if (translator?.id === msg.modelId) await disposeTranslator();
      if (activeWhisperId === msg.modelId || speech?.id === msg.modelId) {
        await disposeWhisper();
      }
      if (activeLlmId === msg.modelId) {
        await disposeLlm();
      }
      return { unloaded: true };
    }

    case 'command': {
      const messages = buildCommandMessages(msg.instruction, msg.selection);
      if (msg.editor !== 'qwen')
        return { text: cleanReply(await editLocally(msg.editor, msg.editorModel, messages)) };
      const generator = await ensureLlmLoaded(
        msg.cleanupLlmModel,
        false,
        msg.llmCacheDir || cacheDir,
      );
      const output = await generator(messages, { max_new_tokens: 700, do_sample: false });
      const reply = (output as { generated_text: { content: string }[] }[])[0].generated_text;
      return { text: cleanReply(reply.at(-1)?.content ?? '') };
    }

    case 'translate-ahead': {
      if (!msg.translationModel || !msg.translationCacheDir || msg.cleanupTier === 'off') return {};
      const model = await loadTranslator(msg.translationModel, msg.translationCacheDir);
      const source = turkishSource(holdSnippets(msg.text, msg.snippets ?? []).held, msg);
      for (const line of source.split(/\n+/u))
        for (const part of translationChunks(line))
          await remembered(model, part, msg.technical !== false);
      return {};
    }

    case 'test-cleanup':
    case 'transcribe-and-clean': {
      const startedAt = Date.now();
      const info: TranslationInfo = {};
      const notes: ReviewNote[] = [];
      const fromAudio = msg.type === 'transcribe-and-clean';
      const useSource =
        msg.mode === 'tr-to-en' &&
        msg.translation === 'source' &&
        !!msg.translationCacheDir &&
        !!msg.translationModel;
      if (msg.translation === 'source' && !useSource) {
        if (!fromAudio) throw new Error('Missing translation model');
        info.directFallback = true;
      }
      const spoken = fromAudio ? msg.sameLanguageSource : (msg.spokenLanguage ?? 'auto');
      const targetLanguage = msg.mode === 'tr-to-en' ? 'english' : spoken;
      const processText = msg.cleanupTier !== 'off';
      let samples: Float32Array = fromAudio
        ? new Float32Array(msg.samplesBuffer)
        : new Float32Array(0);
      if (fromAudio && msg.voiceDetection && samples.length) {
        try {
          samples = await detector.speech(lift(samples));
        } catch {
          /* Keep energy-gated PCM if Silero cannot initialize. */
        }
      }
      const recognize = async (transcribeTurkish: boolean) => {
        if (msg.type === 'test-cleanup') return msg.text;
        if (!samples.length) return '';
        const root = msg.whisperCacheDir || cacheDir;
        const language = msg.mode === 'tr-to-en' ? 'turkish' : msg.sameLanguageSource;
        const opts: Record<string, unknown> = {
          chunk_length_s: 30,
          stride_length_s: 5,
          task: msg.mode === 'tr-to-en' && !transcribeTurkish ? 'translate' : 'transcribe',
        };
        if (language !== 'auto') opts.language = language;
        const onCard = !!getModelSpec(msg.whisperModel).file;
        const card =
          onCard && opts.task === 'transcribe'
            ? await ensureSpeechLoaded(msg.whisperModel, root)
            : undefined;
        const spare = onCard ? msg.spareWhisper : { id: msg.whisperModel, cacheDir: root };
        if (!card && (!spare || (opts.task === 'translate' && needsTranslator(spare.id))))
          throw new Error(
            card === undefined && onCard
              ? 'Graphics card unavailable'
              : 'Missing translation model',
          );
        const load = () => ensureWhisperLoaded(spare!.id, false, spare!.cacheDir);
        // An English hint pulls ordinary words towards software when Whisper translates, so only
        // Turkish written as Turkish gets one.
        let hint =
          language === 'turkish' && opts.task === 'transcribe'
            ? speechHint(msg.terms ?? [], msg.technical !== false, msg.snippets)
            : '';
        if (card) {
          const hear = (prompt: string) => card.transcribe(samples, language, prompt);
          try {
            let text = await hear(hint);
            if (hint && echoesHint(text, hint)) text = await hear('');
            text = stripHallucinatedEdges(text);
            return isKnownWhisperSilenceHallucination(text, msg.lowEnergy) ? '' : text;
          } catch (error) {
            if (!spare) throw error;
            await disposeSpeech();
            speechBroken = true;
          }
        }
        const run = async () => {
          const asr = await load();
          const start = hintedStart(asr, hint);
          hintTokens = start?.length ?? 0;
          try {
            return await asr(samples, start ? { ...opts, decoder_input_ids: start.ids } : opts);
          } finally {
            hintTokens = 0;
          }
        };
        let output: Awaited<ReturnType<typeof run>>;
        try {
          output = await run();
        } catch (error) {
          if (device === 'cpu') throw error;
          const previous = device;
          device = 'cpu';
          await disposeWhisper();
          try {
            output = await run();
          } catch (again) {
            device = previous;
            await disposeWhisper();
            throw again;
          }
        }
        const read = (result: typeof output) =>
          ((Array.isArray(result) ? result[0] : result)?.text ?? '').trim();
        if (hint && echoesHint(read(output), hint)) {
          hint = '';
          output = await run();
        }
        const raw = stripHallucinatedEdges(read(output));
        return isKnownWhisperSilenceHallucination(raw, msg.lowEnergy) ? '' : raw;
      };
      // Direct decoding cannot reuse a Turkish prefix: the caller decodes the whole take again.
      const reusable = !(fromAudio && msg.prefix && msg.translation === 'source');
      const timing = { speech: 0, translation: 0 };
      let clock = performance.now();
      const lap = (part: keyof typeof timing) => {
        timing[part] += Math.round(performance.now() - clock);
        clock = performance.now();
      };
      let rawWhisperText =
        useSource || reusable
          ? [fromAudio ? msg.prefix : '', await recognize(useSource)].filter(Boolean).join(' ')
          : '';
      lap('speech');
      if (fromAudio) info.timing = timing;
      const snippets = msg.snippets ?? [];
      const whole = wholeSnippet(rawWhisperText, snippets);
      if (whole !== undefined)
        return {
          ...info,
          ...(fromAudio ? { empty: !whole.trim(), rawWhisperText } : { rawInput: msg.text }),
          stage1Text: whole,
          finalText: whole,
          usedLlm: false,
          durationMs: Date.now() - startedAt,
        };
      let { held: draft, release } = holdSnippets(rawWhisperText, snippets);
      if (draft && useSource && msg.translationCacheDir && msg.translationModel) {
        const source = turkishSource(draft, msg);
        try {
          const model = await loadTranslator(msg.translationModel, msg.translationCacheDir);
          draft = await translateSource(
            source,
            (part) =>
              protectTranslation(
                part,
                async (input, names) => {
                  const output = await remembered(model, input, msg.technical !== false, names);
                  return processText ? vocabulary(output, [], msg.technical, false) : output;
                },
                msg.terms,
              ),
            (note) => {
              info.needsReview = true;
              if (notes.length < 6)
                notes.push({
                  reason: note.reason,
                  source: clip(note.source),
                  output: clip(note.output),
                });
            },
          );
          info.correctedSource = release(source);
          lap('translation');
        } catch (error) {
          if (!fromAudio) throw error;
          // A missing or damaged optional model must never paste Turkish into an English prompt.
          info.directFallback = true;
          delete info.needsReview;
          clock = performance.now();
          rawWhisperText = reusable ? await recognize(false) : '';
          lap('speech');
          ({ held: draft, release } = holdSnippets(rawWhisperText, snippets));
        }
      }
      // The Turkish source already applied the spoken commands and corrections.
      const stage1Text = processText
        ? deterministicSmartCleanup(draft, {
            targetLanguage,
            tone: msg.tone,
            selfCorrections: info.correctedSource ? false : msg.selfCorrections,
          })
        : draft;
      let finalText = vocabulary(
        stage1Text,
        info.correctedSource ? [] : msg.terms,
        processText && msg.technical !== false,
        targetLanguage === 'auto' ? undefined : targetLanguage === 'turkish',
      );
      if (info.correctedSource && lostNames(info.correctedSource, finalText, msg.terms)) {
        info.needsReview = true;
        notes.push({ reason: 'name', source: '', output: '' });
      }
      if (notes.length && info.correctedSource) info.review = notes;
      let usedLlm = false;
      if (
        msg.cleanupTier === 'rules-and-llm' &&
        (fromAudio || msg.useLlm) &&
        finalText &&
        !info.needsReview
      ) {
        try {
          if (!msg.llmDownloaded && (!msg.editor || msg.editor === 'qwen'))
            throw new Error('Missing model');
          const polished = await runLlmPolish(
            finalText,
            msg.mode,
            msg.cleanupLlmModel,
            msg,
            msg.llmCacheDir || cacheDir,
          );
          if (polished.usedLlm && !lostNames(finalText, polished.text, msg.terms)) {
            finalText = polished.text;
            usedLlm = true;
          }
        } catch {
          // Keep the local rules result if the optional editor fails.
        }
        if (!usedLlm) info.editorFallback = true;
      }
      if (processText && msg.structure && msg.tone === 'prompt') {
        finalText = structurePrompt(
          finalText,
          targetLanguage === 'turkish' ||
            (targetLanguage === 'auto' && /[ıİğĞüÜşŞçÇöÖ]/u.test(finalText)),
        );
      }
      return {
        ...info,
        ...(fromAudio ? { empty: !finalText.trim(), rawWhisperText } : { rawInput: msg.text }),
        stage1Text: release(stage1Text),
        finalText: release(finalText),
        usedLlm,
        durationMs: Date.now() - startedAt,
      };
    }
  }
}

function receive(msg: WorkerRequest) {
  void enqueue(() => handleRequest(msg))
    .then((result) => {
      port.postMessage({ type: 'response', requestId: msg.requestId, ok: true, result });
    })
    .catch((err) => {
      const error = err instanceof Error ? err.message : String(err);
      port.postMessage({ type: 'response', requestId: msg.requestId, ok: false, error });
    });
}
if (parentPort) parentPort.on('message', receive);
else process.parentPort.on('message', (event) => receive(event.data));
