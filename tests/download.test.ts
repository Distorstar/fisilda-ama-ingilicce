import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { downloadFile } from '../src/main/ml/download';

const body = Buffer.from(Array.from({ length: 200000 }, (_, i) => i % 251));
const sha256 = createHash('sha256').update(body).digest('hex');
let dir: string;
let server: Server;
let ranges: (string | undefined)[];
let cutAfter: number | undefined;
let ignoreRange: boolean;

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sozyaz-dl-'));
  ranges = [];
  cutAfter = undefined;
  ignoreRange = false;
  server = createServer((req, res) => {
    ranges.push(req.headers.range);
    const from = ignoreRange ? 0 : Number(/bytes=(\d+)-/.exec(req.headers.range ?? '')?.[1] ?? 0);
    res.writeHead(from ? 206 : 200, { 'content-length': body.length - from });
    if (cutAfter === undefined) return res.end(body.subarray(from));
    res.write(body.subarray(from, cutAfter), () => res.destroy());
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
});
afterEach(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
const file = (extra = {}) => ({
  url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/model.gguf`,
  name: 'model.gguf',
  bytes: body.length,
  sha256,
  ...extra,
});

describe('model download', () => {
  it('saves a file whose checksum matches and reports progress', async () => {
    const seen: number[] = [];
    const saved = await downloadFile(file(), dir, (info) => seen.push(info.loaded));
    expect(fs.readFileSync(saved).equals(body)).toBe(true);
    expect(seen.at(-1)).toBe(body.length);
    await downloadFile(file(), dir, () => {});
    expect(ranges).toHaveLength(1);
  });
  it('continues a broken download instead of starting over', async () => {
    cutAfter = 80000;
    await expect(downloadFile(file(), dir, () => {})).rejects.toThrow();
    expect(fs.existsSync(path.join(dir, 'model.gguf'))).toBe(false);
    const have = fs.statSync(path.join(dir, 'model.gguf.part')).size;
    expect(have).toBeGreaterThan(0);
    cutAfter = undefined;
    const saved = await downloadFile(file(), dir, () => {});
    expect(ranges[1]).toBe(`bytes=${have}-`);
    expect(fs.readFileSync(saved).equals(body)).toBe(true);
  });
  it('starts over when the server ignores the range', async () => {
    fs.writeFileSync(path.join(dir, 'model.gguf.part'), body.subarray(0, 5000));
    ignoreRange = true;
    const saved = await downloadFile(file(), dir, () => {});
    expect(fs.readFileSync(saved).equals(body)).toBe(true);
  });
  it('never keeps a file with the wrong contents', async () => {
    await expect(downloadFile(file({ sha256: 'x' }), dir, () => {})).rejects.toThrow('Checksum');
    expect(fs.readdirSync(dir)).toEqual([]);
  });
});
