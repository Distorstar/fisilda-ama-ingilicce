import { dayKey } from './history';

export interface UsageDay {
  words: number;
  ms: number;
}
/** Counts only: no text, no app names. */
export interface UsageStats {
  words: number;
  ms: number;
  takes: number;
  days: Record<string, UsageDay>;
}

export const NO_USAGE: UsageStats = { words: 0, ms: 0, takes: 0, days: {} };
const KEEP_DAYS = 400;

const count = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

export const wordCount = (text: string) => text.trim().split(/\s+/u).filter(Boolean).length;

export function readUsage(input: unknown): UsageStats {
  const raw = input as Partial<UsageStats> | null;
  if (!raw || typeof raw !== 'object' || !count(raw.words) || !count(raw.ms) || !count(raw.takes))
    return NO_USAGE;
  const days = Object.entries(raw.days && typeof raw.days === 'object' ? raw.days : {}).filter(
    ([key, day]) => /^\d{4}-\d{2}-\d{2}$/.test(key) && count(day?.words) && count(day?.ms),
  );
  return {
    words: raw.words,
    ms: raw.ms,
    takes: raw.takes,
    days: Object.fromEntries(days.map(([key, { words, ms }]) => [key, { words, ms }])),
  };
}

export function addUsage(stats: UsageStats, words: number, ms: number, at: Date): UsageStats {
  const key = dayKey(at);
  const day = stats.days[key] ?? { words: 0, ms: 0 };
  const days = { ...stats.days, [key]: { words: day.words + words, ms: day.ms + ms } };
  return {
    words: stats.words + words,
    ms: stats.ms + ms,
    takes: stats.takes + 1,
    days: Object.fromEntries(Object.entries(days).sort().slice(-KEEP_DAYS)),
  };
}

/** Days in a row with a dictation. A streak is still alive until the end of the next day. */
export function streak(stats: UsageStats, now: Date): number {
  const day = (back: number) =>
    dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back));
  let back = stats.days[day(0)] ? 0 : 1;
  const start = back;
  while (stats.days[day(back)]) back++;
  return back - start;
}

/** Speaking pace, from recent days so an old headset does not count against you. */
export function wordsPerMinute(stats: UsageStats): number {
  const recent = Object.entries(stats.days)
    .sort()
    .slice(-14)
    .map(([, day]) => day);
  const words = recent.reduce((sum, day) => sum + day.words, 0);
  const minutes = recent.reduce((sum, day) => sum + day.ms, 0) / 60000;
  return minutes ? Math.round(words / minutes) : 0;
}
