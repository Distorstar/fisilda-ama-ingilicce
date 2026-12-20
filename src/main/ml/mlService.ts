import { TRANSLATOR, type TranslationInfo } from '../../shared/types';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Worker } from 'node:worker_threads';
import createMlWorker from './worker?nodeWorker';
import { getModelSpec, MODEL_SPECS } from '../../shared/models';
import type {
  AppSettings,
  CleanupLlmModelId,
  CleanupPreviewResult,
  DictationMode,
  DownloadProgressEvent,
  ModelId,
  ModelStatus,
} from '../../shared/types';
import { computeAudioStats, isAudioSilent, trimSilence } from '../cleanup/hallucinations';

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
}

export interface TranscribeAndCleanResult extends TranslationInfo {
  empty: boolean;
  rawWhisperText: string;
  stage1Text: string;
  finalText: string;
  usedLlm: boolean;
  durationMs: number;
  trimmedDurationMs: number;
}

export interface ModelLocationInfo {
  downloaded: boolean;
  bundled: boolean;
  cacheRootDir?: string;
  modelDir?: string;
  downloadedAt?: string;
}

export class MlService extends EventEmitter {
  private readonly cacheDir: string;
  private readonly bundledModelsDir: string;
  private worker: Worker | null = null;
  private pending = new Map<string, PendingCall>();
  private reqSeq = 0;

  constructor(cacheDir: string, bundledModelsDir: string) {
    super();
    this.cacheDir = cacheDir;
    this.bundledModelsDir = bundledModelsDir;
  }

  public getCacheDir(): string {
    return this.cacheDir;
  }

  public getBundledModelsDir(): string {
    return this.bundledModelsDir;
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;

    const worker = createMlWorker({
      workerData: {
        cacheDir: this.cacheDir,
        bundledModelsDir: this.bundledModelsDir,
      },
    });

    worker.on(
      'message',
      (msg: {
        type: string;
        requestId?: string;
        ok?: boolean;
        result?: unknown;
        error?: string;
        event?: DownloadProgressEvent;
      }) => {
        if (msg.type === 'download-progress' && msg.event) {
          this.emit('download-progress', msg.event);
          return;
        }

        if (msg.type === 'response' && msg.requestId) {
          const entry = this.pending.get(msg.requestId);
          if (!entry) return;
          this.pending.delete(msg.requestId);
          if (msg.ok) {
            entry.resolve(msg.result);
          } else {
            entry.reject(new Error(msg.error || 'Unknown ML worker error'));
          }
        }
      },
    );

    worker.on('error', (err) => {
      for (const [, entry] of this.pending) {
        entry.reject(err instanceof Error ? err : new Error(String(err)));
      }
      this.pending.clear();
      this.worker = null;
    });

    worker.on('exit', (code) => {
      if (code !== 0) {
        for (const [, entry] of this.pending) {
          entry.reject(new Error(`ML worker exited with code ${code}`));
        }
        this.pending.clear();
      }
      this.worker = null;
    });

    this.worker = worker;
    return worker;
  }

  private callWorker<T>(
    payload: Record<string, unknown>,
    transferList?: ArrayBuffer[],
  ): Promise<T> {
    const worker = this.ensureWorker();
    const requestId = `req-${++this.reqSeq}`;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(requestId, {
        resolve: resolve as (v: unknown) => void,
        reject,
      });
      if (transferList && transferList.length > 0) {
        worker.postMessage({ ...payload, requestId }, transferList);
      } else {
        worker.postMessage({ ...payload, requestId });
      }
    });
  }

  public async ping(): Promise<{ ok: boolean; cacheDir: string; bundledModelsDir?: string }> {
    await fs.mkdir(this.cacheDir, { recursive: true });
    return this.callWorker({ type: 'ping' });
  }

  public async terminate(): Promise<void> {
    if (!this.worker) return;
    const w = this.worker;
    this.worker = null;
    await w.terminate();
  }

  private getModelDir(rootDir: string, modelId: ModelId): string {
    return path.join(rootDir, ...getModelSpec(modelId).id.split('/'));
  }

  private async getDirectorySizeBytes(dirPath: string): Promise<number> {
    try {
      const entries = await fs.readdir(dirPath, { withFileTypes: true });
      let total = 0;
      for (const entry of entries) {
        const full = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
          total += await this.getDirectorySizeBytes(full);
        } else if (entry.isFile()) {
          const stat = await fs.stat(full);
          total += stat.size;
        }
      }
      return total;
    } catch {
      return 0;
    }
  }

  public async resolveModelLocation(modelId: ModelId): Promise<ModelLocationInfo> {
    const bundledModelDir = this.getModelDir(this.bundledModelsDir, modelId);
    try {
      const raw = await fs.readFile(path.join(bundledModelDir, '.fisilda-ready.json'), 'utf-8');
      const parsed = JSON.parse(raw) as { downloadedAt?: string };
      return {
        downloaded: true,
        bundled: true,
        cacheRootDir: this.bundledModelsDir,
        modelDir: bundledModelDir,
        downloadedAt: parsed.downloadedAt,
      };
    } catch {
      // Fall back to user-downloaded model cache
    }

    const userModelDir = this.getModelDir(this.cacheDir, modelId);
    try {
      const raw = await fs.readFile(path.join(userModelDir, '.fisilda-ready.json'), 'utf-8');
      const parsed = JSON.parse(raw) as { downloadedAt?: string };
      return {
        downloaded: true,
        bundled: false,
        cacheRootDir: this.cacheDir,
        modelDir: userModelDir,
        downloadedAt: parsed.downloadedAt,
      };
    } catch {
      return { downloaded: false, bundled: false };
    }
  }

  public async isModelDownloaded(
    modelId: ModelId,
  ): Promise<{ downloaded: boolean; downloadedAt?: string }> {
    const loc = await this.resolveModelLocation(modelId);
    return { downloaded: loc.downloaded, downloadedAt: loc.downloadedAt };
  }

  public async listModels(settings: AppSettings): Promise<ModelStatus[]> {
    await fs.mkdir(this.cacheDir, { recursive: true });
    return Promise.all(
      MODEL_SPECS.map(async (spec) => {
        const loc = await this.resolveModelLocation(spec.id);
        const sizeBytesOnDisk =
          loc.downloaded && loc.modelDir ? await this.getDirectorySizeBytes(loc.modelDir) : 0;
        const active =
          spec.kind === 'whisper'
            ? settings.whisperModel === spec.id
            : spec.id === TRANSLATOR
              ? settings.translation === 'source'
              : settings.cleanupLlmModel === spec.id;
        return {
          ...spec,
          downloaded: loc.downloaded,
          bundled: loc.bundled,
          downloadedAt: loc.downloadedAt,
          sizeBytesOnDisk,
          active,
        };
      }),
    );
  }

  public async downloadModel(modelId: ModelId): Promise<void> {
    const loc = await this.resolveModelLocation(modelId);
    if (loc.downloaded) {
      return;
    }
    await fs.mkdir(this.cacheDir, { recursive: true });
    await this.callWorker({ type: 'download-model', modelId });
  }

  public async deleteModel(modelId: ModelId): Promise<void> {
    const loc = await this.resolveModelLocation(modelId);
    if (loc.bundled) {
      throw new Error('Gömülü modeller uygulama paketinin bir parçasıdır ve silinemez.');
    }
    if (!loc.downloaded) return;
    const target = this.getModelDir(this.cacheDir, modelId);
    const root = await fs.realpath(this.cacheDir);
    if ((await fs.realpath(target)) !== this.getModelDir(root, modelId)) {
      throw new Error('Invalid model directory');
    }
    await this.callWorker({ type: 'unload-model', modelId });
    await fs.rm(target, { recursive: true, force: true });
  }

  // Start loading local weights while the user speaks. The worker serializes
  // requests and reuses the pipeline when it receives the recorded audio.
  public async prepareWhisper(id: AppSettings['whisperModel']): Promise<void> {
    const loc = await this.resolveModelLocation(id);
    if (loc.downloaded && loc.cacheRootDir) {
      await this.callWorker({ type: 'load-model', modelId: id, modelCacheDir: loc.cacheRootDir });
    }
  }

  private async translationOptions(settings: AppSettings) {
    if (settings.mode !== 'tr-to-en' || settings.translation === 'direct') return {};
    const loc = await this.resolveModelLocation(TRANSLATOR);
    return { translation: settings.translation, translationCacheDir: loc.cacheRootDir };
  }

  public async transcribeAndClean(
    rawSamples: Float32Array,
    settings: AppSettings,
  ): Promise<TranscribeAndCleanResult> {
    const whisperLoc = await this.resolveModelLocation(settings.whisperModel);
    if (!whisperLoc.downloaded || !whisperLoc.cacheRootDir) {
      throw new Error(
        `Aktif Whisper modeli (${settings.whisperModel}) henüz indirilmemiş. %100 çevrimdışı kullanım için Yerel Modeller sekmesinden bir kez indirin.`,
      );
    }

    const trimmed = trimSilence(rawSamples);
    if (trimmed.length === 0 || isAudioSilent(trimmed)) {
      return {
        empty: true,
        rawWhisperText: '',
        stage1Text: '',
        finalText: '',
        usedLlm: false,
        durationMs: 0,
        trimmedDurationMs: 0,
      };
    }

    const stats = computeAudioStats(trimmed);
    const lowEnergy = stats.rms < 0.008;
    const llmLoc = await this.resolveModelLocation(settings.cleanupLlmModel);

    // Copy into standalone ArrayBuffer so transfer detaches cleanly without mutating caller buffer
    const copy = new Float32Array(trimmed.length);
    copy.set(trimmed);
    const transferBuffer = copy.buffer;

    const result = await this.callWorker<Omit<TranscribeAndCleanResult, 'trimmedDurationMs'>>(
      {
        type: 'transcribe-and-clean',
        ...(await this.translationOptions(settings)),
        samplesBuffer: transferBuffer,
        lowEnergy,
        mode: settings.mode,
        sameLanguageSource: settings.sameLanguageSource,
        cleanupTier: settings.cleanupTier,
        tone: settings.tone,
        selfCorrections: settings.selfCorrections,
        whisperModel: settings.whisperModel,
        whisperCacheDir: whisperLoc.cacheRootDir,
        cleanupLlmModel: settings.cleanupLlmModel,
        llmCacheDir: llmLoc.cacheRootDir,
        llmDownloaded: llmLoc.downloaded,
      },
      [transferBuffer],
    );

    return {
      ...result,
      trimmedDurationMs: stats.durationMs,
    };
  }

  public async testSmartCleanup(
    text: string,
    mode: DictationMode,
    useLlm: boolean,
    cleanupLlmModel: CleanupLlmModelId,
    settings: AppSettings,
    spokenLanguage?: AppSettings['sameLanguageSource'],
  ): Promise<CleanupPreviewResult> {
    const llmLoc = await this.resolveModelLocation(cleanupLlmModel);
    return this.callWorker<CleanupPreviewResult>({
      type: 'test-cleanup',
      ...(await this.translationOptions({ ...settings, mode })),
      tone: settings.tone,
      selfCorrections: settings.selfCorrections,
      cleanupTier: settings.cleanupTier,
      text,
      mode,
      spokenLanguage,
      useLlm,
      cleanupLlmModel,
      llmCacheDir: llmLoc.cacheRootDir,
      llmDownloaded: llmLoc.downloaded,
    });
  }
}
