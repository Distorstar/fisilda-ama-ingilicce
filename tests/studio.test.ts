import { describe, expect, it } from 'vitest';
import { MIC_GUARD_MS, micAction } from '../src/shared/studio';

const base = {
  ready: true,
  downloading: false,
  phase: 'idle' as const,
  sinceChangeMs: 5000,
};

describe('Stüdyo mikrofon düğmesi', () => {
  it('model yoksa koruma süresinde bile modellere gider', () => {
    expect(micAction({ ...base, ready: false, sinceChangeMs: 0 })).toBe('models');
    expect(micAction({ ...base, ready: false, phase: 'processing' })).toBe('models');
  });
  it('işlenirken hiçbir zaman iptal etmez', () => {
    for (const sinceChangeMs of [0, 100, MIC_GUARD_MS, 500, 60_000])
      expect(micAction({ ...base, phase: 'processing', sinceChangeMs })).toBe('none');
  });
  it('dinlerken çift tıklamayı yok sayar, sonra bitirir', () => {
    expect(micAction({ ...base, phase: 'listening', sinceChangeMs: 100 })).toBe('none');
    expect(micAction({ ...base, phase: 'listening', sinceChangeMs: 500 })).toBe('finish');
    expect(
      micAction({
        ...base,
        phase: 'listening',
        downloading: true,
        sinceChangeMs: 500,
      }),
    ).toBe('finish');
  });
  it('boştayken koruma süresinden sonra başlatır', () => {
    expect(micAction({ ...base, sinceChangeMs: 100 })).toBe('none');
    expect(micAction({ ...base, sinceChangeMs: 500 })).toBe('start');
    expect(micAction({ ...base, phase: 'done', sinceChangeMs: 500 })).toBe('start');
  });
  it('indirme sürerken başlatmaz', () => {
    expect(micAction({ ...base, downloading: true, sinceChangeMs: 500 })).toBe('none');
  });
});
