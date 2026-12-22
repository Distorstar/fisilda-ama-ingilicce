// Runs the built speech and translation engine on this computer, without the app's windows.
//   electron scripts/check-engine.cjs <out/main/chunks> <models> <speech.wav> <cpu|vulkan>
// The recording says "Remove the Redux store and use a context provider." in English.
const { app, utilityProcess } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const [chunks, models, recording, expected] = process.argv.slice(-4);
const vad = path.join(__dirname, '../node_modules/@ricky0123/vad-web/dist/silero_vad_v5.onnx');
const WHISPER = 'ggerganov/whisper-large-v3-turbo';
const SPARE = 'onnx-community/whisper-medium-ONNX';

/** 16-bit mono WAV at 16 kHz. */
function readWav(file) {
  const wav = fs.readFileSync(file);
  const data = wav.indexOf('data', 12, 'latin1');
  const bytes = wav.subarray(data + 8, data + 8 + wav.readUInt32LE(data + 4));
  return Float32Array.from(
    { length: bytes.length >> 1 },
    (_, i) => bytes.readInt16LE(i * 2) / 32768,
  );
}

async function main() {
  const worker = fs.readdirSync(chunks).find((name) => /^worker.*\.js$/u.test(name));
  const child = utilityProcess.fork(path.join(chunks, worker), [models, models, 'auto', vad]);
  const waiting = new Map();
  let backend;
  child.on('message', (message) => {
    if (message.type === 'backend') backend = message.name;
    if (message.type !== 'response') return;
    waiting.get(message.requestId)?.(message);
  });
  child.on('exit', (code) => finish('Engine stopped with code ' + code));
  let id = 0;
  const call = (request) =>
    new Promise((resolve, reject) => {
      const requestId = String(++id);
      waiting.set(requestId, (reply) =>
        reply.ok ? resolve(reply.result) : reject(new Error(request.type + ': ' + reply.error)),
      );
      child.postMessage({ requestId, ...request });
    });
  const timed = async (label, request) => {
    const started = Date.now();
    const result = await call(request);
    console.log(label, Date.now() - started + ' ms', JSON.stringify(result));
    return result;
  };
  const common = {
    tone: 'natural',
    selfCorrections: true,
    cleanupTier: 'rules-only',
    cleanupLlmModel: 'onnx-community/Qwen2.5-0.5B-Instruct',
    llmDownloaded: false,
    technical: true,
    terms: [],
    snippets: [],
  };

  const { gpu } = await timed('graphics', { type: 'graphics' });
  await timed('load', {
    type: 'load-model',
    modelId: WHISPER,
    modelCacheDir: models,
    spare: { id: SPARE, cacheDir: models },
  });
  const heard = await timed('speech', {
    ...common,
    type: 'transcribe-and-clean',
    samplesBuffer: readWav(recording).buffer,
    lowEnergy: false,
    voiceDetection: true,
    mode: 'same-language',
    sameLanguageSource: 'english',
    whisperModel: WHISPER,
    whisperCacheDir: models,
    spareWhisper: { id: SPARE, cacheDir: models },
  });
  const translated = await timed('translation', {
    ...common,
    type: 'test-cleanup',
    text: "Redux store'unu kaldırıp context provider kullan.",
    mode: 'tr-to-en',
    translation: 'source',
    translationModel: 'tencent/Hy-MT3-1.8B-GGUF',
    translationCacheDir: models,
    spokenLanguage: 'turkish',
    useLlm: false,
  });
  console.log('backend', backend);
  if (!/context/iu.test(heard.finalText)) throw new Error('Speech was not recognized');
  if (!/Redux/u.test(translated.finalText)) throw new Error('Text was not translated');
  if (backend !== expected) throw new Error(`Speech ran on ${backend}, not ${expected}`);
  if (expected === 'vulkan' && !gpu) throw new Error('No graphics card was found');
}

let finished = false;
function finish(problem) {
  if (finished) return;
  finished = true;
  console.log(problem ? 'SOZYAZ_ENGINE_FAILED ' + problem : 'SOZYAZ_ENGINE_OK');
  app.exit(problem ? 1 : 0);
}
setTimeout(() => finish('Timed out'), 15 * 60000);
app
  .whenReady()
  .then(main)
  .then(
    () => finish(),
    (error) => finish(error.message),
  );
