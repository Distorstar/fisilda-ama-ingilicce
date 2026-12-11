import type { CleanupLlmModelId, ModelId, ModelSpec, WhisperModelId } from './types';

export const MODEL_SPECS: ModelSpec[] = [
  {
    id: 'onnx-community/whisper-medium-ONNX',
    kind: 'whisper',
    name: 'Whisper Medium (Bundled · Best TR → EN)',
    subtitle: 'ONNX · q8 quantized',
    approxSizeMb: 945,
    recommended: true,
    dtype: {
      encoder_model: 'q8',
      decoder_model_merged: 'q8',
    },
    description:
      'Pre-bundled in every Fısılda download for instant offline Turkish-to-English speech translation. Accurately translates Turkish idioms, compounds, and mixed technical vocabulary.',
  },
  {
    id: 'onnx-community/whisper-small',
    kind: 'whisper',
    name: 'Whisper Small (Lightweight)',
    subtitle: 'ONNX · fp32 encoder + q8 decoder',
    approxSizeMb: 485,
    recommended: false,
    dtype: {
      encoder_model: 'fp32',
      decoder_model_merged: 'q8',
    },
    description:
      'Faster, smaller multilingual Whisper model for lower-RAM devices when speed matters more than Turkish-to-English translation nuance.',
  },
  {
    id: 'onnx-community/whisper-base',
    kind: 'whisper',
    name: 'Whisper Base (Fast)',
    subtitle: 'ONNX · fp32 encoder + q8 decoder',
    approxSizeMb: 130,
    recommended: false,
    dtype: {
      encoder_model: 'fp32',
      decoder_model_merged: 'q8',
    },
    description:
      'Ultra-lightweight multilingual Whisper model for instant startup on older laptops. Supports Turkish-to-English speech translation.',
  },
  {
    id: 'onnx-community/Qwen2.5-0.5B-Instruct',
    kind: 'llm',
    name: 'Qwen 2.5 0.5B Instruct (Optional)',
    subtitle: 'ONNX · q4 quantized',
    approxSizeMb: 750,
    recommended: true,
    dtype: 'q4',
    description:
      'Optional local dictation editor for removing fillers, resolving subtle self-corrections, and polishing translated Turkish-to-English sentences.',
  },
  {
    id: 'onnx-community/Qwen2.5-1.5B-Instruct',
    kind: 'llm',
    name: 'Qwen 2.5 1.5B Instruct (Higher Polish)',
    subtitle: 'ONNX · q4 quantized',
    approxSizeMb: 1705,
    recommended: false,
    dtype: 'q4',
    description:
      'Stronger semantic rewriting when cleaning long multi-clause spoken paragraphs and complex self-corrections 100% offline.',
  },
];

export function getModelSpec(modelId: ModelId): ModelSpec {
  const found = MODEL_SPECS.find((m) => m.id === modelId);
  if (!found) {
    throw new Error(`Unknown model id: ${modelId}`);
  }
  return found;
}

export function isWhisperModel(modelId: ModelId): modelId is WhisperModelId {
  return getModelSpec(modelId).kind === 'whisper';
}

export function isCleanupLlmModel(modelId: ModelId): modelId is CleanupLlmModelId {
  return getModelSpec(modelId).kind === 'llm';
}
