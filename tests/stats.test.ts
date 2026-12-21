import { describe, expect, it } from 'vitest';
import { addUsage, NO_USAGE, readUsage, streak, wordsPerMinute } from '../src/shared/stats';

const at = (day: number, hour = 12) => new Date(2026, 11, day, hour);

describe('usage stats', () => {
  it('adds takes up per day and overall', () => {
    let stats = addUsage(NO_USAGE, 20, 10000, at(20));
    stats = addUsage(stats, 40, 20000, at(20, 23));
    stats = addUsage(stats, 60, 30000, at(21));
    expect(stats).toEqual({
      words: 120,
      ms: 60000,
      takes: 3,
      days: { '2026-12-20': { words: 60, ms: 30000 }, '2026-12-21': { words: 60, ms: 30000 } },
    });
    expect(wordsPerMinute(stats)).toBe(120);
    expect(wordsPerMinute(NO_USAGE)).toBe(0);
  });
  it('keeps a streak alive until the end of the next day', () => {
    const stats = [18, 19, 20].reduce((s, day) => addUsage(s, 1, 1000, at(day)), NO_USAGE);
    expect(streak(stats, at(20))).toBe(3);
    expect(streak(stats, at(21))).toBe(3);
    expect(streak(stats, at(22))).toBe(0);
    expect(streak(NO_USAGE, at(22))).toBe(0);
  });
  it('drops anything that is not a count', () => {
    expect(readUsage('x')).toBe(NO_USAGE);
    expect(readUsage({ words: -1, ms: 0, takes: 0, days: {} })).toBe(NO_USAGE);
    expect(
      readUsage({
        words: 5,
        ms: 1,
        takes: 1,
        days: { '2026-12-20': { words: 5, ms: 1 }, nope: 3 },
      }),
    ).toEqual({ words: 5, ms: 1, takes: 1, days: { '2026-12-20': { words: 5, ms: 1 } } });
  });
});
