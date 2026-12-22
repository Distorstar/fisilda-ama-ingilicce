import {
  DEFAULT_SETTINGS,
  OLD_TRANSLATOR,
  TRANSLATOR,
  type GraphicsInfo,
  type TranslationInfo,
} from '../../shared/types';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { app, utilityProcess } from 'electron';
import workerPath from './worker?modulePath';
import { Supervisor } from './supervisor';
import { getModelSpec, isTranslator, MODEL_SPECS, needsTranslator } from '../../shared/models';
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
  private readonly spawn = (acceleration: AppSettings['acceleration']) =>
    utilityProcess.fork(
      workerPath,
      [
        this.cacheDir,
        this.bundledModelsDir,
        acceleration,
        app.isPackaged
          ? path.join(process.resourcesPath, 'silero_vad_v5.onnx')
          : path.resolve(
              __dirname,
              '../../node_modules/@ricky0123/vad-web/dist/silero_vad_v5.onnx',
            ),
      ],
      { serviceName: 'Sözyaz ML' },
    );
  private readonly report = (event: DownloadProgressEvent) => this.emit('download-progress', event);
  readonly engine = new Supervisor(this.spawn, this.report);
  // A gigabyte takes a while. A second process fetches it so dictation keeps working.
  private readonly downloads = new Supervisor(this.spawn, this.report);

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

  public async ping(): Promise<{ ok: boolean; cacheDir: string; bundledModelsDir?: string }> {
    await fs.mkdir(this.cacheDir, { recursive: true });
    return this.engine.call({ type: 'ping' });
  }

  public async terminate(): Promise<void> {
    this.engine.shutdown();
    this.downloads.shutdown();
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
    const translator = (await this.translator())?.id;
    const listed = await Promise.all(
      MODEL_SPECS.map(async (spec) => {
        const loc = await this.resolveModelLocation(spec.id);
        const sizeBytesOnDisk =
          loc.downloaded && loc.modelDir ? await this.getDirectorySizeBytes(loc.modelDir) : 0;
        const active =
          spec.kind === 'whisper'
            ? settings.whisperModel === spec.id
            : isTranslator(spec.id)
              ? spec.id === translator && settings.translation === 'source'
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
    return listed.filter((model) => !model.retired || model.downloaded);
  }

  /** The best translation model on disk. */
  private async translator() {
    for (const id of [TRANSLATOR, OLD_TRANSLATOR] as const) {
      const { cacheRootDir } = await this.resolveModelLocation(id);
      if (cacheRootDir) return { id, cacheRootDir };
    }
  }

  public async downloadModel(modelId: ModelId): Promise<void> {
    const loc = await this.resolveModelLocation(modelId);
    if (loc.downloaded) {
      return;
    }
    await fs.mkdir(this.cacheDir, { recursive: true });
    try {
      await this.downloads.call({ type: 'download-model', modelId });
    } finally {
      this.downloads.release();
    }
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
    await this.engine.call({ type: 'unload-model', modelId });
    await fs.rm(target, { recursive: true, force: true });
  }

  // Start loading local weights while the user speaks. The worker serializes
  // requests and reuses the pipeline when it receives the recorded audio.
  public async prepareWhisper(id: AppSettings['whisperModel']): Promise<boolean> {
    const loc = await this.resolveModelLocation(id);
    if (!loc.downloaded || !loc.cacheRootDir) return false;
    await this.engine.call({
      type: 'load-model',
      modelId: id,
      modelCacheDir: loc.cacheRootDir,
      spare: await this.spareWhisper(id),
    });
    return true;
  }

  /** The model that ships with the app stands in when the graphics card cannot be used. */
  private async spareWhisper(id: AppSettings['whisperModel']) {
    if (!getModelSpec(id).gpu) return undefined;
    const spare = DEFAULT_SETTINGS.whisperModel;
    const { cacheRootDir } = await this.resolveModelLocation(spare);
    return cacheRootDir ? { id: spare, cacheDir: cacheRootDir } : undefined;
  }

  /** Which card the engine can use. Asked once; starting the engine takes a moment. */
  public graphics: GraphicsInfo | null | undefined;
  public async findGraphics(): Promise<GraphicsInfo | null> {
    const { gpu } = await this.engine.call<{ gpu: GraphicsInfo | null }>({ type: 'graphics' });
    return (this.graphics = gpu);
  }

  // Loads the translator and works through finished sentences while the user is still talking.
  // Nothing depends on the outcome: the take itself translates whatever is missing.
  public async translateAhead(settings: AppSettings, text = ''): Promise<void> {
    const options = await this.translationOptions(settings);
    if (!options.translationModel) return;
    await this.engine.call({
      type: 'translate-ahead',
      ...this.editingOptions(settings),
      ...options,
      selfCorrections: settings.selfCorrections,
      cleanupTier: settings.cleanupTier,
      text,
    });
  }

  /** Command mode and AI cleanup need an editor: a downloaded model, or a server the user runs. */
  public async editorReady(settings: AppSettings): Promise<boolean> {
    return (
      settings.editor !== 'qwen' ||
      (await this.resolveModelLocation(settings.cleanupLlmModel)).downloaded
    );
  }

  public async runCommand(
    instruction: string,
    selection: string,
    settings: AppSettings,
  ): Promise<string> {
    const loc = await this.resolveModelLocation(settings.cleanupLlmModel);
    const { text } = await this.engine.call<{ text: string }>({
      type: 'command',
      ...this.editingOptions(settings),
      instruction,
      selection,
      cleanupLlmModel: settings.cleanupLlmModel,
      llmCacheDir: loc.cacheRootDir,
    });
    return text;
  }

  /** Turkish is written down first when the user chose that, or when the model can do nothing else. */
  public writesTurkishFirst(settings: AppSettings): boolean {
    return (
      settings.mode === 'tr-to-en' &&
      (settings.translation === 'source' || needsTranslator(settings.whisperModel))
    );
  }

  private editingOptions(s: AppSettings) {
    return {
      editor: s.editor,
      editorModel: s.editorModel,
      instructions: s.instructions,
      structure: s.structure,
      terms: s.terms,
      snippets: s.snippets,
      technical: s.technical,
    };
  }
  private async translationOptions(settings: AppSettings) {
    if (!this.writesTurkishFirst(settings)) return {};
    const found = await this.translator();
    return {
      translation: 'source' as const,
      translationModel: found?.id,
      translationCacheDir: found?.cacheRootDir,
    };
  }

  public async transcribeAndClean(
    rawSamples: Float32Array,
    settings: AppSettings,
    prefix?: { text: string; offset: number },
  ): Promise<TranscribeAndCleanResult> {
    const whisperLoc = await this.resolveModelLocation(settings.whisperModel);
    if (!whisperLoc.downloaded || !whisperLoc.cacheRootDir) {
      throw new Error(
        `Aktif Whisper modeli (${settings.whisperModel}) henüz indirilmemiş. %100 çevrimdışı kullanım için Yerel Modeller sekmesinden bir kez indirin.`,
      );
    }

    const trimmed = trimSilence(rawSamples.subarray(prefix?.offset ?? 0));
    if (!prefix && isAudioSilent(trimmed)) {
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

    const transferBuffer = isAudioSilent(trimmed) ? new ArrayBuffer(0) : trimmed.slice().buffer;

    const result = await this.engine.call<Omit<TranscribeAndCleanResult, 'trimmedDurationMs'>>({
      type: 'transcribe-and-clean',
      ...this.editingOptions(settings),
      ...(await this.translationOptions(settings)),
      samplesBuffer: transferBuffer,
      prefix: prefix?.text,
      voiceDetection: settings.voiceDetection,
      lowEnergy,
      mode: settings.mode,
      sameLanguageSource: settings.sameLanguageSource,
      cleanupTier: settings.cleanupTier,
      tone: settings.tone,
      selfCorrections: settings.selfCorrections,
      whisperModel: settings.whisperModel,
      whisperCacheDir: whisperLoc.cacheRootDir,
      spareWhisper: await this.spareWhisper(settings.whisperModel),
      cleanupLlmModel: settings.cleanupLlmModel,
      llmCacheDir: llmLoc.cacheRootDir,
      llmDownloaded: llmLoc.downloaded,
    });

    if (prefix && result.directFallback) {
      // A Turkish prefix cannot be reused by direct English decoding.
      const full = await this.transcribeAndClean(rawSamples, {
        ...settings,
        translation: 'direct',
      });
      return { ...full, directFallback: true };
    }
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
    return this.engine.call<CleanupPreviewResult>({
      type: 'test-cleanup',
      ...this.editingOptions(settings),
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
