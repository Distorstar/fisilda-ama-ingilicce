import type { CleanupLlmModelId, ModelId, ModelSpec, WhisperModelId } from './types';

export const MODEL_SPECS: ModelSpec[] = [
  {
    id: 'onnx-community/whisper-medium-ONNX',
    kind: 'whisper',
    name: 'Whisper Medium (Gömülü · En İyi TR → EN)',
    subtitle: 'ONNX · q8 nicemlenmiş',
    approxSizeMb: 945,
    recommended: true,
    dtype: {
      encoder_model: 'q8',
      decoder_model_merged: 'q8',
    },
    description:
      'Her Fısılda kurulumunda gömülü gelir; ek indirme gerektirmeden anında çevrimdışı Türkçe → İngilizce konuşma çevirisi yapar. Deyimleri, birleşik cümleleri ve karışık teknik terimleri yüksek doğrulukla çevirir.',
  },
  {
    id: 'onnx-community/whisper-small',
    kind: 'whisper',
    name: 'Whisper Small (Hafif)',
    subtitle: 'ONNX · fp32 kodlayıcı + q8 çözücü',
    approxSizeMb: 485,
    recommended: false,
    dtype: {
      encoder_model: 'fp32',
      decoder_model_merged: 'q8',
    },
    description:
      'Düşük RAM’li bilgisayarlarda hızın çeviri inceliğinden daha önemli olduğu durumlar için daha küçük ve hızlı çok dilli Whisper modeli.',
  },
  {
    id: 'onnx-community/whisper-base',
    kind: 'whisper',
    name: 'Whisper Base (Çok Hızlı)',
    subtitle: 'ONNX · fp32 kodlayıcı + q8 çözücü',
    approxSizeMb: 130,
    recommended: false,
    dtype: {
      encoder_model: 'fp32',
      decoder_model_merged: 'q8',
    },
    description:
      'Eski dizüstü bilgisayarlarda anında tepki veren ultra hafif çok dilli Whisper modeli. Türkçe → İngilizce konuşma çevirisini destekler.',
  },
  {
    id: 'onnx-community/Qwen2.5-0.5B-Instruct',
    kind: 'llm',
    name: 'Qwen 2.5 0.5B Instruct (İsteğe Bağlı)',
    subtitle: 'ONNX · q4 nicemlenmiş',
    approxSizeMb: 750,
    recommended: true,
    dtype: 'q4',
    description:
      'Dolgu kelimeleri temizlemek, ince düzeltmeleri birleştirmek ve çevrilen Türkçe → İngilizce cümleleri akıcılaştırmak için isteğe bağlı yerel yapay zekâ editörü.',
  },
  {
    id: 'onnx-community/Qwen2.5-1.5B-Instruct',
    kind: 'llm',
    name: 'Qwen 2.5 1.5B Instruct (Gelişmiş Akıcılık)',
    subtitle: 'ONNX · q4 nicemlenmiş',
    approxSizeMb: 1705,
    recommended: false,
    dtype: 'q4',
    description:
      'Uzun paragrafları ve çok cümleli karmaşık konuşma içi düzeltmeleri %100 çevrimdışı olarak yeniden düzenleyen daha güçlü yerel dil modeli.',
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
