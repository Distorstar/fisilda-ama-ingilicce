import { TRANSLATOR } from './types';
import type { CleanupLlmModelId, ModelId, ModelSpec, WhisperModelId } from './types';

export const MODEL_SPECS: ModelSpec[] = [
  {
    id: 'onnx-community/whisper-medium-ONNX',
    kind: 'whisper',
    name: 'Whisper Medium',
    subtitle: 'ONNX · q8 nicemlenmiş',
    approxSizeMb: 945,
    recommended: true,
    dtype: {
      encoder_model: 'q8',
      decoder_model_merged: 'q8',
    },
    description: 'Türkçe konuşmayı İngilizceye çevirmek için önerilen model.',
    descriptionEn: 'Recommended for translating Turkish speech into English.',
  },
  {
    id: 'onnx-community/whisper-small',
    kind: 'whisper',
    name: 'Whisper Small',
    subtitle: 'ONNX · fp32 kodlayıcı + q8 çözücü',
    approxSizeMb: 485,
    recommended: false,
    dtype: {
      encoder_model: 'fp32',
      decoder_model_merged: 'q8',
    },
    description: 'Daha az bellek kullanan, çok dilli bir seçenek.',
    descriptionEn: 'A multilingual option that uses less memory.',
  },
  {
    id: 'onnx-community/whisper-base',
    kind: 'whisper',
    name: 'Whisper Base',
    subtitle: 'ONNX · fp32 kodlayıcı + q8 çözücü',
    approxSizeMb: 130,
    recommended: false,
    dtype: {
      encoder_model: 'fp32',
      decoder_model_merged: 'q8',
    },
    description: 'Hız öncelikliyse deneyin. Teknik terimlerde doğruluk düşebilir.',
    descriptionEn: 'Best for speed. Accuracy may drop on technical terms.',
  },
  {
    id: TRANSLATOR,
    kind: 'translation',
    name: 'OPUS-MT · TR → EN',
    subtitle: 'Marian · ONNX q8',
    approxSizeMb: 112,
    recommended: true,
    dtype: 'q8',
    description:
      'Önce Türkçe metni düzeltir, sonra İngilizceye çevirir. Sayıları ve tarihleri düzeltirken deneyin.',
    descriptionEn:
      'Clean up the Turkish transcript before translating. Try this when correcting dates or numbers as you speak.',
  },
  {
    id: 'onnx-community/Qwen2.5-0.5B-Instruct',
    kind: 'llm',
    name: 'Qwen 2.5 · 0.5B',
    subtitle: 'ONNX · q4 nicemlenmiş',
    approxSizeMb: 750,
    recommended: true,
    dtype: 'q4',
    description: 'Kurallardan sonra kısa metinleri düzenler. İşlem süresi uzayabilir.',
    descriptionEn: 'Polishes short texts after rule-based cleanup. May increase processing time.',
  },
  {
    id: 'onnx-community/Qwen2.5-1.5B-Instruct',
    kind: 'llm',
    name: 'Qwen 2.5 · 1.5B',
    subtitle: 'ONNX · q4 nicemlenmiş',
    approxSizeMb: 1705,
    recommended: false,
    dtype: 'q4',
    description: 'Daha fazla bellek kullanır. Düzenlenen metnin anlamını kontrol edin.',
    descriptionEn: 'Uses more memory. Review edits to make sure the meaning is intact.',
  },
];

export function getModelSpec(modelId: ModelId): ModelSpec {
  const found = MODEL_SPECS.find((m) => m.id === modelId);
  if (!found) {
    throw new Error(`Bilinmeyen model kimliği: ${modelId}`);
  }
  return found;
}

export function isWhisperModel(modelId: ModelId): modelId is WhisperModelId {
  return getModelSpec(modelId).kind === 'whisper';
}

export function isCleanupLlmModel(modelId: ModelId): modelId is CleanupLlmModelId {
  return getModelSpec(modelId).kind === 'llm';
}
