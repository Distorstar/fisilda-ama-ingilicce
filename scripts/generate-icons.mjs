import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

const SIZE = 512;
const OUTPUT_PATH = path.resolve(process.cwd(), 'build', 'icon.png');

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function roundedRectSdf(x, y, cx, cy, halfW, halfH, r) {
  const dx = Math.max(Math.abs(x - cx) - (halfW - r), 0);
  const dy = Math.max(Math.abs(y - cy) - (halfH - r), 0);
  return Math.sqrt(dx * dx + dy * dy) - r;
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// The ö of the wordmark: a heavy white ring under two record-light dots.
const INK = [27, 26, 23];
const PAPER = [244, 242, 233];
const RED = [229, 72, 77];
const RING = { x: 256, y: 306, rx: 122, ry: 116, hole: 0.47 };
const DOTS = [
  { x: 199, y: 128, r: 37 },
  { x: 313, y: 128, r: 37 },
];

function ellipse(x, y, { x: cx, y: cy, rx, ry }, scale = 1) {
  const reach = Math.hypot((x - cx) / (rx * scale), (y - cy) / (ry * scale));
  return clamp01(0.5 - (reach - 1) * Math.min(rx, ry) * scale);
}

async function main() {
  const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
  const center = (SIZE - 1) / 2;

  for (let y = 0; y < SIZE; y++) {
    const rowStart = y * (SIZE * 4 + 1);
    raw[rowStart] = 0;

    for (let x = 0; x < SIZE; x++) {
      const idx = rowStart + 1 + x * 4;
      const alpha = clamp01(0.5 - roundedRectSdf(x, y, center, center, 224, 224, 100));
      const ring = ellipse(x, y, RING) * (1 - ellipse(x, y, RING, RING.hole));
      const dot = Math.max(...DOTS.map((d) => clamp01(0.5 - (Math.hypot(x - d.x, y - d.y) - d.r))));
      for (let c = 0; c < 3; c++)
        raw[idx + c] = Math.round(
          INK[c] * (1 - ring) * (1 - dot) + PAPER[c] * ring * (1 - dot) + RED[c] * dot,
        );
      raw[idx + 3] = Math.round(alpha * 255);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0);
  ihdr.writeUInt32BE(SIZE, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, png);
  console.log(`Generated ${OUTPUT_PATH} (${png.length} bytes)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
