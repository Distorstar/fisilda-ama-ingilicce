import { availableParallelism } from 'node:os';
import { parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  env,
  pipeline,
  type AutomaticSpeechRecognitionPipeline,
  type TextGenerationPipeline,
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

type WorkerRequest =
  | { requestId: string; type: 'ping' }
  | { requestId: string; type: 'download-model'; modelId: ModelId }
  | { requestId: string; type: 'load-model'; modelId: ModelId; modelCacheDir?: string }
  | { requestId: string; type: 'unload-model'; modelId: ModelId }
  | {
      requestId: string;
      type: 'transcribe-and-clean';
      samplesBuffer: ArrayBuffer;
      lowEnergy: boolean;
      mode: DictationMode;
      tone: WritingStyle['tone'];
      selfCorrections: boolean;
      sameLanguageSource: SpokenLanguage;
      cleanupTier: CleanupTier;
      whisperModel: WhisperModelId;
      whisperCacheDir?: string;
      cleanupLlmModel: CleanupLlmModelId;
      llmCacheDir?: string;
      llmDownloaded: boolean;
    }
  | {
      requestId: string;
      type: 'test-cleanup';
      text: string;
      mode: DictationMode;
      tone: WritingStyle['tone'];
      selfCorrections: boolean;
      spokenLanguage?: SpokenLanguage;
      cleanupTier: CleanupTier;
      useLlm: boolean;
      cleanupLlmModel: CleanupLlmModelId;
      llmCacheDir?: string;
      llmDownloaded: boolean;
    };

if (!parentPort) {
  throw new Error('ML worker must be run inside a worker_threads Worker');
}

const port = parentPort;
const { cacheDir, bundledModelsDir } = (workerData ?? {}) as WorkerInitData;
if (!cacheDir) {
  throw new Error('ML worker requires cacheDir in workerData');
}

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
    const asr = await pipeline('automatic-speech-recognition', modelId, {
      local_files_only: !allowDownload,
      cache_dir: targetCacheDir,
      dtype: spec.dtype as never,
      device: 'cpu',
      session_options: {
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
  style: WritingStyle,
  llmCacheDir = cacheDir,
): Promise<{ text: string; usedLlm: boolean }> {
  const wordCount = draftText.split(/\s+/).filter(Boolean).length;
  if (wordCount < 2 || draftText.length > 700) {
    return { text: draftText, usedLlm: false };
  }

  const generator = await ensureLlmLoaded(modelId, false, llmCacheDir);
  const messages = buildCleanupChatMessages(draftText, mode, style);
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
    case 'ping': {
      return { ok: true, cacheDir: env.cacheDir, bundledModelsDir: env.localModelPath };
    }

    case 'download-model': {
      const report = createThrottledReporter(msg.modelId);
      try {
        if (isWhisperModel(msg.modelId)) {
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
      if (isWhisperModel(msg.modelId)) {
        await ensureWhisperLoaded(msg.modelId, false, targetDir);
      } else {
        await ensureLlmLoaded(msg.modelId, false, targetDir);
      }
      return { loaded: true };
    }

    case 'unload-model': {
      if (activeWhisperId === msg.modelId) {
        await disposeWhisper();
      }
      if (activeLlmId === msg.modelId) {
        await disposeLlm();
      }
      return { unloaded: true };
    }

    case 'transcribe-and-clean': {
      const startedAt = Date.now();
      const samples = new Float32Array(msg.samplesBuffer);
      const asr = await ensureWhisperLoaded(
        msg.whisperModel,
        false,
        msg.whisperCacheDir || cacheDir,
      );

      const whisperOptions: Record<string, unknown> = {
        chunk_length_s: 30,
        stride_length_s: 5,
      };

      if (msg.mode === 'tr-to-en') {
        whisperOptions.language = 'turkish';
        whisperOptions.task = 'translate';
      } else {
        whisperOptions.task = 'transcribe';
        if (msg.sameLanguageSource !== 'auto') {
          whisperOptions.language = msg.sameLanguageSource;
        }
      }

      const rawOutput = (await asr(samples, whisperOptions)) as
        { text?: string } | Array<{ text?: string }>;
      const rawText = Array.isArray(rawOutput)
        ? (rawOutput[0]?.text ?? '')
        : (rawOutput?.text ?? '');
      const rawWhisperText = rawText.trim();

      if (!rawWhisperText || isKnownWhisperSilenceHallucination(rawWhisperText, msg.lowEnergy)) {
        return {
          empty: true,
          rawWhisperText,
          stage1Text: '',
          finalText: '',
          usedLlm: false,
          durationMs: Date.now() - startedAt,
        };
      }

      if (msg.cleanupTier === 'off') {
        return {
          empty: false,
          rawWhisperText,
          stage1Text: rawWhisperText,
          finalText: rawWhisperText,
          usedLlm: false,
          durationMs: Date.now() - startedAt,
        };
      }

      const targetLanguage = msg.mode === 'tr-to-en' ? 'english' : msg.sameLanguageSource;
      const stage1Text = deterministicSmartCleanup(rawWhisperText, {
        targetLanguage,
        tone: msg.tone,
        selfCorrections: msg.selfCorrections,
      });

      let finalText = stage1Text;
      let usedLlm = false;

      if (msg.cleanupTier === 'rules-and-llm' && msg.llmDownloaded && stage1Text) {
        try {
          const polished = await runLlmPolish(
            stage1Text,
            msg.mode,
            msg.cleanupLlmModel,
            msg,
            msg.llmCacheDir || cacheDir,
          );
          finalText = polished.text;
          usedLlm = polished.usedLlm;
        } catch {
          // Graceful fallback to Stage 1 deterministic cleanup
          finalText = stage1Text;
          usedLlm = false;
        }
      }

      return {
        empty: !finalText.trim(),
        rawWhisperText,
        stage1Text,
        finalText,
        usedLlm,
        durationMs: Date.now() - startedAt,
      };
    }

    case 'test-cleanup': {
      const startedAt = Date.now();
      const targetLanguage = msg.mode === 'tr-to-en' ? 'english' : (msg.spokenLanguage ?? 'auto');
      const stage1Text =
        msg.cleanupTier === 'off'
          ? msg.text
          : deterministicSmartCleanup(msg.text, {
              targetLanguage,
              tone: msg.tone,
              selfCorrections: msg.selfCorrections,
            });
      let finalText = stage1Text;
      let usedLlm = false;

      if (msg.cleanupTier !== 'off' && msg.useLlm && msg.llmDownloaded && stage1Text) {
        try {
          const polished = await runLlmPolish(
            stage1Text,
            msg.mode,
            msg.cleanupLlmModel,
            msg,
            msg.llmCacheDir || cacheDir,
          );
          finalText = polished.text;
          usedLlm = polished.usedLlm;
        } catch {
          finalText = stage1Text;
          usedLlm = false;
        }
      }

      return {
        rawInput: msg.text,
        stage1Text,
        finalText,
        usedLlm,
        durationMs: Date.now() - startedAt,
      };
    }
  }
}

port.on('message', (msg: WorkerRequest) => {
  void enqueue(() => handleRequest(msg))
    .then((result) => {
      port.postMessage({ type: 'response', requestId: msg.requestId, ok: true, result });
    })
    .catch((err) => {
      const error = err instanceof Error ? err.message : String(err);
      port.postMessage({ type: 'response', requestId: msg.requestId, ok: false, error });
    });
});
