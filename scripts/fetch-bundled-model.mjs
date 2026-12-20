import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const MODEL_ID = 'onnx-community/whisper-medium-ONNX';
const TARGET_DIR = path.resolve(process.cwd(), 'bundled-models', ...MODEL_ID.split('/'));
const REVISION = 'd3978248a6b5de6df7ec29ddfbde3993845fa806';

const DIGESTS = {
  'config.json': '6f05735b8279a8eaadf51b276909151687cb94dc6d1eb2a32e6e9bfd36ea1c49',
  'generation_config.json': '060a0ba092ee90ee7124d00c00376ded564e6e4edf3f2c4a19a1a35076a1b91c',
  'preprocessor_config.json': 'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d',
  'tokenizer_config.json': '21a4fc0483c14b87f4e0bbc177a9a357479bfa7c95aaf21ad53d71e9c5afafb9',
  'tokenizer.json': '7b469ff15eb7816315aa45eec391f5943d639b9d73d110f5c003df5192fd54e3',
  'onnx/encoder_model_quantized.onnx':
    '2507d090bf9f1d468f4c1cef274aa34eda025894118f5476e24a0d80308a5315',
  'onnx/decoder_model_merged_quantized.onnx':
    'a524f9f1759143e1a8ec3ca3559594ced7282e2061e23ef2fd602bf1813bbde1',
};

async function verified(file, expected) {
  try {
    if (!(await fs.lstat(file)).isFile()) return false;
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    return hash.digest('hex') === expected;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function fetchModelFile(relPath) {
  const dest = path.join(TARGET_DIR, relPath);
  const expected = DIGESTS[relPath];
  if (await verified(dest, expected)) return;
  await fs.mkdir(path.dirname(dest), { recursive: true });
  const url = `https://huggingface.co/${MODEL_ID}/resolve/${REVISION}/${relPath}`;
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`${relPath}: HTTP ${res.status}`);
  const tmp = dest + '.' + randomUUID() + '.part';
  try {
    await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp, { flags: 'wx' }));
    if (!(await verified(tmp, expected))) throw new Error(`SHA-256 mismatch: ${relPath}`);
    await fs.rename(tmp, dest);
  } finally {
    await fs.rm(tmp, { force: true });
  }
}

async function main() {
  console.log(`Preparing pre-bundled offline model: ${MODEL_ID}`);
  await fs.rm(path.join(TARGET_DIR, '.fisilda-ready.json'), { force: true });
  for (const file of Object.keys(DIGESTS)) {
    await fetchModelFile(file);
  }

  const markerPath = path.join(TARGET_DIR, '.fisilda-ready.json');
  await fs.writeFile(
    markerPath,
    JSON.stringify(
      {
        modelId: MODEL_ID,
        bundled: true,
        revision: REVISION,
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
