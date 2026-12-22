import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ModelFile } from '../../shared/types';

type Report = (info: { status: 'progress'; file: string; loaded: number; total: number }) => void;

const sizeOf = (file: string) =>
  fs.stat(file).then(
    (stat) => stat.size,
    () => 0,
  );

async function digest(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

/**
 * Fetches one model file. A broken connection leaves the finished part on disk, so trying again
 * continues where it stopped. The file only gets its real name once its checksum matches.
 */
export async function downloadFile(
  file: ModelFile,
  dir: string,
  report: Report,
  get: typeof fetch = fetch,
): Promise<string> {
  const target = path.join(dir, file.name);
  const part = target + '.part';
  if ((await sizeOf(target)) === file.bytes) return target;
  await fs.mkdir(dir, { recursive: true });

  let have = await sizeOf(part);
  if (have > file.bytes) {
    await fs.rm(part, { force: true });
    have = 0;
  }
  if (have < file.bytes) {
    const response = await get(file.url, have ? { headers: { Range: `bytes=${have}-` } } : {});
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
    // A server that ignores the range starts over from the first byte.
    if (have && response.status !== 206) have = 0;
    const handle = await fs.open(part, have ? 'a' : 'w');
    try {
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        await handle.write(chunk);
        have += chunk.length;
        report({ status: 'progress', file: file.name, loaded: have, total: file.bytes });
      }
    } finally {
      await handle.close();
    }
    if (have !== file.bytes) throw new Error('Incomplete download');
  }
  if ((await digest(part)) !== file.sha256) {
    await fs.rm(part, { force: true });
    throw new Error('Checksum mismatch');
  }
  await fs.rename(part, target);
  return target;
}
