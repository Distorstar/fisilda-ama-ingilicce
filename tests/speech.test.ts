import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const opened = vi.hoisted(() => [] as { filePath: string; cwd: string }[]);
vi.mock('../src/main/ml/runtime', () => ({
  runtime: async () => ({ gpu: { name: 'Test RTX', api: 'Vulkan' } }),
}));
vi.mock('@fugood/whisper.node', () => ({
  initWhisper: async ({ filePath }: { filePath: string }) => {
    opened.push({ filePath, cwd: process.cwd() });
    if (filePath.includes('missing')) throw new Error('Failed to load model');
    return {
      transcribeData: () => ({ promise: Promise.resolve({ result: ' Merhaba. ' }) }),
      release: async () => {},
    };
  },
}));
import { loadSpeech } from '../src/main/ml/speech';

const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
const start = process.cwd();
let dir: string;
beforeEach(() => {
  opened.length = 0;
  dir = path.join(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'speech-'))), 'Sözyaz');
  fs.mkdirSync(dir);
});
afterEach(() => {
  Object.defineProperty(process, 'platform', platform);
  process.chdir(start);
  fs.rmSync(path.dirname(dir), { recursive: true, force: true });
});

it('opens the model by its plain name on Windows, where whisper.cpp cannot read "ö"', async () => {
  Object.defineProperty(process, 'platform', { value: 'win32' });
  const model = await loadSpeech(path.join(dir, 'model.bin'));
  expect(opened).toEqual([{ filePath: 'model.bin', cwd: dir }]);
  expect(process.cwd()).toBe(start);
  expect(await model?.transcribe(new Float32Array(16000), 'turkish', '')).toBe('Merhaba.');
  await expect(loadSpeech(path.join(dir, 'missing.bin'))).rejects.toThrow('Failed');
  expect(process.cwd()).toBe(start);
});

it('uses the full path elsewhere', async () => {
  Object.defineProperty(process, 'platform', { value: 'linux' });
  await loadSpeech(path.join(dir, 'model.bin'));
  expect(opened).toEqual([{ filePath: path.join(dir, 'model.bin'), cwd: start }]);
});
