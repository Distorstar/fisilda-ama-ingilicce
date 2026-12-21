import type { AppSettings } from './types';

export const ANSWER_IN_TURKISH = 'Please answer in Turkish.';

export function framePrompt(
  text: string,
  s: Pick<AppSettings, 'promptPrefix' | 'promptSuffix'>,
): string {
  return [s.promptPrefix.trim(), text, s.promptSuffix.trim()].filter(Boolean).join('\n\n');
}

export function withLine(text: string, line: string): string {
  if (text.toLowerCase().includes(line.toLowerCase().replace(/[.!]+$/, ''))) return text;
  const next = text.trimEnd() ? text.trimEnd() + '\n' + line : line;
  return next.length > 500 ? text : next;
}
