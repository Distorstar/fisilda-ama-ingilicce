import { ACCURATE_WHISPER, OLD_TRANSLATOR, TRANSLATOR } from './types';
import type { CleanupLlmModelId, ModelId, ModelSpec, TranslatorId, WhisperModelId } from './types';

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
    description:
      'Kurulumla gelir. Ek indirme olmadan Türkçe konuşmayı doğrudan İngilizceye çevirir.',
    descriptionEn: 'Comes with the app. Turns Turkish speech into English with no extra download.',
  },
  {
    id: ACCURATE_WHISPER,
    kind: 'whisper',
    name: 'Whisper Large v3 Turbo',
    subtitle: 'ONNX · q8 nicemlenmiş',
    approxSizeMb: 1090,
    recommended: false,
    sourceOnly: true,
    revision: '360ebcde2559d60bb474678be3c1de9ef347d01a',
    dtype: {
      encoder_model: 'q8',
      decoder_model_merged: 'q8',
    },
    description:
      'Daha büyük bir tanıma modeli. Gürültülü ortamda veya hızlı konuşurken deneyin. Daha yavaş olabilir. İngilizce için Hy-MT3 gerekir.',
    descriptionEn:
      'A larger recognition model. Try it in noisy rooms or if you speak fast. It can be slower, and needs Hy-MT3 for English.',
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
    name: 'Hy-MT3 · TR → EN',
    subtitle: 'ONNX · q4f16 nicemlenmiş',
    approxSizeMb: 1085,
    recommended: true,
    dtype: 'q4f16',
    // Published by a volunteer, so the exact reviewed version is pinned.
    revision: 'bbd5b9b1774028a4da4a780fffc3826b069f8227',
    description:
      'Türkçe metni İngilizceye çevirir. Teknik terimleri ve ürün adlarını korur, ne istediğinizi değiştirmez.',
    descriptionEn:
      'Translates the Turkish text into English. Keeps technical terms and product names, and keeps your request intact.',
  },
  {
    id: OLD_TRANSLATOR,
    kind: 'translation',
    name: 'OPUS-MT · TR → EN',
    subtitle: 'Marian · ONNX q8',
    approxSizeMb: 112,
    recommended: false,
    retired: true,
    dtype: 'q8',
    description: 'Eski çeviri modeli. Yazılım konularında sık sık yanlış çevirir; Hy-MT3 kullanın.',
    descriptionEn: 'The previous translator. Often wrong on software topics; use Hy-MT3 instead.',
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

export function isTranslator(modelId: ModelId): modelId is TranslatorId {
  return getModelSpec(modelId).kind === 'translation';
}

/** Turbo only writes down what it hears; the English has to come from a translation model. */
export function needsTranslator(modelId: ModelId): boolean {
  return !!getModelSpec(modelId).sourceOnly;
}
