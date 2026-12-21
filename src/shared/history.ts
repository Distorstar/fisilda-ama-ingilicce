import type { HistoryEntry } from './types';

export type HistoryFilter = 'all' | 'tr-to-en' | 'same-language' | 'review';

export interface HistoryDay {
  key: string;
  label: 'today' | 'yesterday' | 'date';
  date: Date;
  entries: HistoryEntry[];
}

export function filterHistory(
  entries: HistoryEntry[],
  query: string,
  filter: HistoryFilter,
): HistoryEntry[] {
  const q = query.trim();
  const locales = ['tr', 'en'];
  const needles = locales.map((locale) => q.toLocaleLowerCase(locale));
  const matches = (value: string) =>
    locales.some((locale) => {
      const lower = value.toLocaleLowerCase(locale);
      return needles.some((needle) => lower.includes(needle));
    });
  return entries.filter(
    (e) =>
      (filter === 'all' || (filter === 'review' ? e.needsReview === true : filter === e.mode)) &&
      (!q || matches(e.finalText) || matches(e.rawWhisperText)),
  );
}

const pad = (n: number) => String(n).padStart(2, '0');

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function groupByDay(entries: HistoryEntry[], now: Date): HistoryDay[] {
  const today = dayKey(now);
  const yesterday = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const groups: HistoryDay[] = [];
  for (const entry of entries) {
    const created = new Date(entry.createdAt);
    const key = dayKey(created);
    const last = groups.at(-1);
    if (last?.key === key) {
      last.entries.push(entry);
      continue;
    }
    groups.push({
      key,
      label: key === today ? 'today' : key === yesterday ? 'yesterday' : 'date',
      date: new Date(created.getFullYear(), created.getMonth(), created.getDate()),
      entries: [entry],
    });
  }
  return groups;
}

export function joinTakes(entries: HistoryEntry[]): string {
  return entries.map((e) => e.finalText).join('\n\n');
}

export function historyTotals(entries: HistoryEntry[]): { words: number; minutes: number } {
  let words = 0;
  let ms = 0;
  for (const e of entries) {
    const text = e.finalText.trim();
    if (text) words += text.split(/\s+/u).length;
    ms += e.audioDurationMs;
  }
  return { words, minutes: ms / 60000 };
}

export const ADDED_MS = 1700;

export function createAddHold(onChange: (ids: ReadonlySet<string>) => void) {
  const held = new Set<string>();
  return (id: string): boolean => {
    if (held.has(id)) return false;
    held.add(id);
    onChange(new Set(held));
    setTimeout(() => {
      held.delete(id);
      onChange(new Set(held));
    }, ADDED_MS);
    return true;
  };
}
