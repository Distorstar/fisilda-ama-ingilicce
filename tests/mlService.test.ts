import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, TRANSLATOR, type AppSettings } from '../src/shared/types';

vi.mock('electron', () => ({ app: { isPackaged: false }, utilityProcess: { fork: vi.fn() } }));
vi.mock('../src/main/ml/worker?modulePath', () => ({ default: 'worker.js' }));

const { MlService } = await import('../src/main/ml/mlService');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sozyaz-ml-'));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));
for (const id of [DEFAULT_SETTINGS.whisperModel, TRANSLATOR]) {
  const dir = path.join(root, 'cache', ...id.split('/'));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '.fisilda-ready.json'), '{}');
}

describe('MlService Turkish-first fallback', () => {
  it('decodes the whole take again when the worker cannot reuse the Turkish prefix', async () => {
    const service = new MlService(path.join(root, 'cache'), path.join(root, 'bundled'));
    const requests: Record<string, unknown>[] = [];
    vi.spyOn(service.engine, 'call').mockImplementation(async (payload) => {
      requests.push(payload);
      return payload.translation
        ? { directFallback: true, empty: true, rawWhisperText: '', stage1Text: '', finalText: '' }
        : {
            empty: false,
            rawWhisperText: 'Review the code first. Run the tests.',
            stage1Text: 'Review the code first. Run the tests.',
            finalText: 'Review the code first. Run the tests.',
          };
    });
    const take = new Float32Array(160000).fill(0.1);
    const settings: AppSettings = { ...DEFAULT_SETTINGS, translation: 'source' };
    const result = await service.transcribeAndClean(take, settings, {
      text: 'Önce kodu incele.',
      offset: 96000,
    });
    expect(requests).toHaveLength(2);
    expect(requests[0]).toMatchObject({ translation: 'source', prefix: 'Önce kodu incele.' });
    expect((requests[0].samplesBuffer as ArrayBuffer).byteLength).toBeLessThan(take.byteLength);
    expect(requests[1]).not.toHaveProperty('translation');
    expect(requests[1].prefix).toBeUndefined();
    expect((requests[1].samplesBuffer as ArrayBuffer).byteLength).toBe(take.byteLength);
    expect(result).toMatchObject({
      directFallback: true,
      finalText: 'Review the code first. Run the tests.',
    });
  });
});
