import { editLocally } from './localEditor';
import { vocabulary, structurePrompt, lostNames, protectTranslation } from '../cleanup/prompt';
import type { AppSettings } from '../../shared/types';
import { listSupportedBackends } from 'onnxruntime-node';
import { VoiceDetector, provider } from './voice';
import { TRANSLATOR, type TranslationInfo } from '../../shared/types';
import { translateSource } from './translation';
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
import { getModelSpec, isWhisperModel } from '../../shared/models';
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
import { isKnownWhisperSilenceHallucination } from '../cleanup/hallucinations';
import {
  buildCleanupChatMessages,
  deterministicSmartCleanup,
  validateCleanedOutputWithMeta,
} from '../cleanup/smartCleanup';

interface WorkerInitData {
  cacheDir: string;
  bundledModelsDir?: string;
}

type EditorOptions = Pick<
  AppSettings,
  'instructions' | 'structure' | 'editor' | 'editorModel' | 'technical' | 'terms'
>;
type WorkerRequest =
  | { requestId: string; type: 'ping' }
  | { requestId: string; type: 'check-detector' }
  | { requestId: string; type: 'download-model'; modelId: ModelId }
  | { requestId: string; type: 'load-model'; modelId: ModelId; modelCacheDir?: string }
  | { requestId: string; type: 'unload-model'; modelId: ModelId }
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
      translationCacheDir?: string;
      selfCorrections: boolean;
      sameLanguageSource: SpokenLanguage;
      cleanupTier: CleanupTier;
      whisperModel: WhisperModelId;
      whisperCacheDir?: string;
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
      translationCacheDir?: string;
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

env.cacheDir = cacheDir;
env.localModelPath = bundledModelsDir || cacheDir;
env.allowLocalModels = true;
env.useFSCache = true;
env.allowRemoteModels = false;

let activeWhisperId: WhisperModelId | null = null;
let activeWhisperCacheDir: string | null = null;
let activeWhisperPipeline: AutomaticSpeechRecognitionPipeline | null = null;

let activeLlmId: CleanupLlmModelId | null = null;
let activeLlmCacheDir: string | null = null;
let activeLlmPipeline: TextGenerationPipeline | null = null;

let translator: TranslationPipeline | undefined;
async function loadTranslator(root: string, report?: (evt: DownloadProgressEvent) => void) {
  if (translator && !report) return translator;
  const previous = env.allowRemoteModels;
  env.allowRemoteModels = !!report;
  try {
    await translator?.dispose();
    translator = undefined;
    const model = await pipeline('translation', TRANSLATOR, {
      local_files_only: !report,
      cache_dir: root,
      device: 'cpu',
      dtype: 'q8',
      session_options: {
        intraOpNumThreads: Math.min(4, availableParallelism()),
        interOpNumThreads: 1,
      },
      progress_callback: report
        ? (event) => report({ ...event, modelId: TRANSLATOR } as DownloadProgressEvent)
        : undefined,
    });
    translator = model;
    return model;
  } finally {
    env.allowRemoteModels = previous;
  }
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

async function disposeWhisper(): Promise<void> {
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

async function ensureWhisperLoaded(
  modelId: WhisperModelId,
  allowDownload: boolean,
  targetCacheDir = cacheDir,
  onProgress?: (event: DownloadProgressEvent) => void,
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
    const load = () =>
      pipeline('automatic-speech-recognition', modelId, {
        local_files_only: !allowDownload,
        cache_dir: targetCacheDir,
        dtype: spec.dtype as never,
        device,
        session_options: {
          ...(device === 'dml'
            ? { enableMemPattern: false, executionMode: 'sequential' as const }
            : {}),
          intraOpNumThreads: Math.min(8, availableParallelism()),
          interOpNumThreads: 1,
        },
        progress_callback: onProgress
          ? (info: {
              status?: string;
              file?: string;
              progress?: number;
              loaded?: number;
              total?: number;
            }) => {
              onProgress({
                modelId,
                status: (info.status as DownloadProgressEvent['status']) ?? 'progress',
                file: info.file,
                progress: info.progress,
                loaded: info.loaded,
                total: info.total,
              });
            }
          : undefined,
      });
    let asr;
    try {
      asr = await load();
    } catch (error) {
      if (device === 'cpu') throw error;
      device = 'cpu';
      asr = await load();
    }
    port.postMessage({ type: 'backend', name: device });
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
  onProgress?: (event: DownloadProgressEvent) => void,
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
      progress_callback: onProgress
        ? (info: {
            status?: string;
            file?: string;
            progress?: number;
            loaded?: number;
            total?: number;
          }) => {
            onProgress({
              modelId,
              status: (info.status as DownloadProgressEvent['status']) ?? 'progress',
              file: info.file,
              progress: info.progress,
              loaded: info.loaded,
              total: info.total,
            });
          }
        : undefined,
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
    const result = validateCleanedOutputWithMeta(reply, draftText);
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

  const validated = validateCleanedOutputWithMeta(reply, draftText);
  return {
    text: validated.text,
    usedLlm: validated.accepted,
  };
}

function createThrottledReporter(modelId: ModelId) {
  let lastSentAt = 0;
  let lastProgress = -1;
  return (evt: DownloadProgressEvent) => {
    const now = Date.now();
    const rounded = typeof evt.progress === 'number' ? Math.floor(evt.progress) : -1;
    if (evt.status === 'progress' && now - lastSentAt < 100 && rounded === lastProgress) {
      return;
    }
    lastSentAt = now;
    lastProgress = rounded;
    port.postMessage({ type: 'download-progress', event: evt });
  };
}

async function handleRequest(msg: WorkerRequest): Promise<unknown> {
  switch (msg.type) {
    case 'check-detector': {
      const silence = await detector.speech(new Float32Array(16000));
      if (silence.length) throw new Error('Invalid speech detector');
      return { ok: true };
    }
    case 'ping': {
      return { ok: true, cacheDir: env.cacheDir, bundledModelsDir: env.localModelPath };
    }

    case 'download-model': {
      const report = createThrottledReporter(msg.modelId);
      try {
        if (msg.modelId === TRANSLATOR) await loadTranslator(cacheDir, report);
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
      if (msg.modelId === TRANSLATOR) await loadTranslator(targetDir);
      else if (isWhisperModel(msg.modelId)) {
        await ensureWhisperLoaded(msg.modelId, false, targetDir);
      } else {
        await ensureLlmLoaded(msg.modelId, false, targetDir);
      }
      return { loaded: true };
    }

    case 'unload-model': {
      if (msg.modelId === TRANSLATOR) {
        await translator?.dispose();
        translator = undefined;
      }
      if (activeWhisperId === msg.modelId) {
        await disposeWhisper();
      }
      if (activeLlmId === msg.modelId) {
        await disposeLlm();
      }
      return { unloaded: true };
    }

    case 'test-cleanup':
    case 'transcribe-and-clean': {
      const startedAt = Date.now();
      const info: TranslationInfo = {};
      const fromAudio = msg.type === 'transcribe-and-clean';
      const useSource =
        msg.mode === 'tr-to-en' && msg.translation === 'source' && !!msg.translationCacheDir;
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
          samples = await detector.speech(samples);
        } catch {
          /* Keep energy-gated PCM if Silero cannot initialize. */
        }
      }
      const recognize = async (transcribeTurkish: boolean) => {
        if (msg.type === 'test-cleanup') return msg.text;
        if (!samples.length) return '';
        const load = () =>
          ensureWhisperLoaded(msg.whisperModel, false, msg.whisperCacheDir || cacheDir);
        const language = msg.mode === 'tr-to-en' ? 'turkish' : msg.sameLanguageSource;
        const opts: Record<string, unknown> = {
          chunk_length_s: 30,
          stride_length_s: 5,
          task: msg.mode === 'tr-to-en' && !transcribeTurkish ? 'translate' : 'transcribe',
        };
        if (language !== 'auto') opts.language = language;
        const run = async () => (await load())(samples, opts);
        let output;
        try {
          output = await run();
        } catch (error) {
          if (device === 'cpu') throw error;
          device = 'cpu';
          await disposeWhisper();
          output = await run();
        }
        const raw = ((Array.isArray(output) ? output[0] : output)?.text ?? '').trim();
        return isKnownWhisperSilenceHallucination(raw, msg.lowEnergy) ? '' : raw;
      };
      let rawWhisperText = [fromAudio ? msg.prefix : '', await recognize(useSource)]
        .filter(Boolean)
        .join(' ');
      let draft = rawWhisperText;
      if (draft && useSource && msg.translationCacheDir) {
        const source = processText
          ? vocabulary(
              deterministicSmartCleanup(draft, {
                targetLanguage: 'turkish',
                selfCorrections: msg.selfCorrections,
              }),
              msg.terms,
              msg.technical,
            )
          : draft;
        try {
          const model = await loadTranslator(msg.translationCacheDir);
          draft = await translateSource(
            source,
            (part) =>
              protectTranslation(
                part,
                async (input) => {
                  const result = await model(input, { max_new_tokens: 300, do_sample: false });
                  const output = (result[0] as { translation_text: string }).translation_text;
                  return processText ? vocabulary(output, [], msg.technical) : output;
                },
                msg.terms,
              ),
            () => {
              info.needsReview = true;
            },
          );
          info.correctedSource = source;
        } catch (error) {
          if (!fromAudio) throw error;
          // A missing or damaged optional model must never paste Turkish into an English prompt.
          info.directFallback = true;
          rawWhisperText = draft = await recognize(false);
        }
      }
      const stage1Text = processText
        ? deterministicSmartCleanup(draft, {
            targetLanguage,
            tone: msg.tone,
            selfCorrections: msg.selfCorrections,
          })
        : draft;
      let finalText = vocabulary(
        stage1Text,
        info.correctedSource ? [] : msg.terms,
        processText && msg.technical !== false,
      );
      if (info.correctedSource && lostNames(info.correctedSource, finalText, msg.terms))
        info.needsReview = true;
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
        stage1Text,
        finalText,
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
