import fs from 'node:fs/promises';
import path from 'node:path';
import type { Llama, LlamaModel } from 'node-llama-cpp';
import type { ChatMessage } from '../cleanup/smartCleanup';
import type { GraphicsInfo } from '../../shared/types';

/** Drivers that only imitate a graphics card. They are slower than using the CPU directly. */
const SOFTWARE = /llvmpipe|softpipe|swiftshader|basic render/iu;

export interface Runtime {
  llama: Llama;
  gpu?: GraphicsInfo;
}

let opened: Promise<Runtime> | undefined;

/**
 * llama.cpp likes to rearrange a model for the CPU in one block of memory, 1.2 GB for the
 * translator. On Linux that request reaches Electron's allocator, which rounds it up to 2 GB and
 * then ends the process. Emptying llama.cpp's list of such buffers makes it read the model file
 * in place. Windows and macOS use the system's allocator here and are not affected.
 */
async function readModelsInPlace(): Promise<void> {
  if (process.platform !== 'linux' || !process.versions.electron) return;
  const { default: koffi } = await import('koffi');
  const maps = await fs.readFile('/proc/self/maps', 'utf-8');
  // Without a usable card both the Vulkan and the CPU build are loaded, each with its own list.
  const builds = new Map<string, Set<string>>();
  for (const line of maps.split('\n')) {
    const file = line.slice(line.indexOf('/'));
    if (!/\/libggml(?:-base)?[\w.]*\.so[\w.]*$/u.test(file)) continue;
    const folder = path.dirname(file);
    builds.set(folder, (builds.get(folder) ?? new Set()).add(file));
  }
  for (const files of builds.values()) {
    const libraries = [...files].map((file) => koffi.load(file));
    const find = (declaration: string) => {
      for (const library of libraries) {
        try {
          return library.func(declaration);
        } catch {
          // It is in the other one.
        }
      }
      throw new Error('Missing ' + declaration);
    };
    const cpu = find('void *ggml_backend_dev_by_type(int type)')(0);
    if (!cpu) continue;
    const registry = find('void *ggml_backend_dev_backend_reg(void *device)')(cpu);
    const extra = find('void *ggml_backend_reg_get_proc_address(void *registry, str name)')(
      registry,
      'ggml_backend_dev_get_extra_bufts',
    );
    const list = extra && koffi.call(extra, koffi.proto('void *(void *device)'), cpu);
    if (list) koffi.encode(list, 'void *', null);
  }
}

async function open(allowGpu: boolean): Promise<Runtime> {
  const { getLlama, LlamaLogLevel } = await import('node-llama-cpp');
  const start = (gpu: false | { type: 'auto'; exclude: 'cuda'[] }) =>
    getLlama({
      gpu,
      build: 'never',
      progressLogs: false,
      logLevel: LlamaLogLevel.error,
      logger: () => {},
    });
  if (allowGpu) {
    try {
      // Vulkan covers NVIDIA, AMD and Intel with nothing but the graphics driver; Metal covers
      // Macs. CUDA would need NVIDIA's toolkit and its current releases dropped older cards.
      const llama = await start({ type: 'auto', exclude: ['cuda'] });
      const names = llama.gpu ? await llama.getGpuDeviceNames() : [];
      const name = names.find((n) => !SOFTWARE.test(n) || process.env.SOZYAZ_SOFTWARE_GPU === '1');
      if (llama.gpu && name)
        return {
          llama,
          gpu: { name: name.trim(), api: llama.gpu === 'metal' ? 'Metal' : 'Vulkan' },
        };
      if (!llama.gpu) return { llama };
      await llama.dispose();
    } catch {
      // No usable driver: the CPU build below always works.
    }
  }
  return { llama: await start(false) };
}

export function runtime(allowGpu: boolean): Promise<Runtime> {
  opened ??= open(allowGpu)
    .then(async (result) => {
      await readModelsInPlace();
      return result;
    })
    .catch((error) => {
      opened = undefined;
      throw error;
    });
  return opened;
}

export interface TextModel {
  /** Continues a prompt that already contains the model's own markers. */
  complete(prompt: string, maxTokens: number): Promise<string>;
  chat(messages: ChatMessage[], maxTokens: number): Promise<string>;
  dispose(): Promise<void>;
}

/** A GGUF model on the graphics card, or on the CPU when there is none. */
export async function loadText(
  file: string,
  allowGpu: boolean,
  contextSize: number,
  onCard = true,
): Promise<TextModel> {
  const { llama } = await runtime(allowGpu);
  const { LlamaCompletion, LlamaChat, QwenChatWrapper, readGgufFileInfo } =
    await import('node-llama-cpp');
  // These models allow for a quarter of a million words. Loading sizes its buffers for that
  // unless told otherwise, which wastes memory and exceeds what some drivers accept.
  const { metadata } = await readGgufFileInfo(file, { readTensorInfo: false });
  const model: LlamaModel = await llama.loadModel({
    modelPath: file,
    ...(onCard ? {} : { gpuLayers: 0 }),
    metadataOverrides: { [metadata.general.architecture]: { context_length: contextSize } },
  });
  const context = await model.createContext({ contextSize }).catch(async (error) => {
    await model.dispose();
    throw error;
  });
  const sequence = context.getSequence();
  const completion = new LlamaCompletion({ contextSequence: sequence });
  return {
    complete: (prompt, maxTokens) =>
      // The unchanged start of the prompt stays in memory, so only the new words are read.
      completion.generateCompletion(model.tokenize(prompt, true), { maxTokens, temperature: 0 }),
    async chat(messages, maxTokens) {
      const chat = new LlamaChat({
        contextSequence: sequence,
        chatWrapper: new QwenChatWrapper({ thoughts: 'discourage' }),
      });
      try {
        const history = messages.map(({ role, content }) =>
          role === 'assistant'
            ? { type: 'model' as const, response: [content] }
            : { type: role, text: content },
        );
        const { response } = await chat.generateResponse(
          [...history, { type: 'model' as const, response: [] }],
          { maxTokens, temperature: 0 },
        );
        return response;
      } finally {
        chat.dispose({ disposeSequence: false });
      }
    },
    async dispose() {
      await context.dispose();
      await model.dispose();
    },
  };
}
