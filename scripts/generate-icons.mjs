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

async function main() {
  const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
  const cx = (SIZE - 1) / 2;
  const cy = (SIZE - 1) / 2;

  const bars = [
    { x: 146, halfW: 16, halfH: 52, r: 16 },
    { x: 201, halfW: 16, halfH: 96, r: 16 },
    { x: 256, halfW: 18, halfH: 138, r: 18 },
    { x: 311, halfW: 16, halfH: 96, r: 16 },
    { x: 366, halfW: 16, halfH: 52, r: 16 },
  ];

  for (let y = 0; y < SIZE; y++) {
    const rowStart = y * (SIZE * 4 + 1);
    raw[rowStart] = 0;

    for (let x = 0; x < SIZE; x++) {
      const idx = rowStart + 1 + x * 4;
      const bgDist = roundedRectSdf(x, y, cx, cy, 224, 224, 108);
      const bgAlpha = clamp01(0.5 - bgDist);

      if (bgAlpha <= 0) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      // Subtle warm obsidian gradient & hairline top highlight
      const gradT = y / SIZE;
      let r = Math.round(32 - gradT * 10);
      let g = Math.round(31 - gradT * 9);
      let b = Math.round(28 - gradT * 8);

      // Subtle inner ring accent
      if (bgDist > -3.5 && bgDist <= 0) {
        r = Math.min(255, r + 24);
        g = Math.min(255, g + 23);
        b = Math.min(255, b + 20);
      }

      let fgAlpha = 0;
      for (const bar of bars) {
        const d = roundedRectSdf(x, y, bar.x, cy, bar.halfW, bar.halfH, bar.r);
        fgAlpha = Math.max(fgAlpha, clamp01(0.5 - d));
      }

      if (fgAlpha > 0) {
        const barR = 224;
        const barG = 90;
        const barB = 58;
        r = Math.round(r * (1 - fgAlpha) + barR * fgAlpha);
        g = Math.round(g * (1 - fgAlpha) + barG * fgAlpha);
        b = Math.round(b * (1 - fgAlpha) + barB * fgAlpha);
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = Math.round(bgAlpha * 255);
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
