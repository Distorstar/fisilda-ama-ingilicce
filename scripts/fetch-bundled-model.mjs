import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const MODEL_ID = 'onnx-community/whisper-medium-ONNX';
const TARGET_DIR = path.resolve(process.cwd(), 'bundled-models', ...MODEL_ID.split('/'));
const BENCH_CACHE_DIR = path.resolve('/tmp/fisilda-bench', ...MODEL_ID.split('/'));

const REQUIRED_FILES = [
  'config.json',
  'generation_config.json',
  'preprocessor_config.json',
  'tokenizer_config.json',
  'tokenizer.json',
  'onnx/encoder_model_quantized.onnx',
  'onnx/decoder_model_merged_quantized.onnx',
];

async function fileReady(filePath) {
  try {
    const stat = await fs.stat(filePath);
    return stat.isFile() && stat.size > 0;
  } catch {
    return false;
  }
}

async function fetchModelFile(relPath) {
  const destPath = path.join(TARGET_DIR, relPath);
  if (await fileReady(destPath)) {
    console.log(`[bundle] Already present: ${relPath}`);
    return;
  }

  await fs.mkdir(path.dirname(destPath), { recursive: true });

  const localBenchPath = path.join(BENCH_CACHE_DIR, relPath);
  if (await fileReady(localBenchPath)) {
    console.log(`[bundle] Copying verified local file: ${relPath}`);
    await fs.copyFile(localBenchPath, destPath);
    return;
  }

  const url = `https://huggingface.co/${MODEL_ID}/resolve/main/${relPath}`;
  console.log(`[bundle] Downloading ${url}...`);
  const res = await fetch(url);
  if (!res.ok || !res.body) {
    throw new Error(`Failed to fetch ${url}: HTTP ${res.status} ${res.statusText}`);
  }

  const tmpPath = `${destPath}.part`;
  await pipeline(Readable.fromWeb(res.body), createWriteStream(tmpPath));
  await fs.rename(tmpPath, destPath);
  const stat = await fs.stat(destPath);
  console.log(`[bundle] Saved ${relPath} (${(stat.size / (1024 * 1024)).toFixed(1)} MB)`);
}

async function main() {
  console.log(`Preparing pre-bundled offline model: ${MODEL_ID}`);
  for (const file of REQUIRED_FILES) {
    await fetchModelFile(file);
  }

  const markerPath = path.join(TARGET_DIR, '.fisilda-ready.json');
  await fs.writeFile(
    markerPath,
    JSON.stringify(
      {
        modelId: MODEL_ID,
        bundled: true,
        quantization: 'q8',
        downloadedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
    'utf-8',
  );
  console.log(`[bundle] Ready marker written: ${markerPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
