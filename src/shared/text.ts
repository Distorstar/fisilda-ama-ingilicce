import type { AppSettings, UiLanguage, Term } from './types';

export const textFor = (language: UiLanguage) => (tr: string, en: string) =>
  language === 'en' ? en : tr;

export function modeLabel(
  settings: Pick<AppSettings, 'mode' | 'sameLanguageSource' | 'uiLanguage'>,
) {
  const t = textFor(settings.uiLanguage);
  if (settings.mode === 'tr-to-en') return t('Türkçe → İngilizce', 'Turkish → English');
  return {
    turkish: t('Türkçe', 'Turkish'),
    english: t('İngilizce', 'English'),
    auto: t('Otomatik', 'Auto-detect'),
  }[settings.sameLanguageSource];
}

// One literal pass. A replacement can never trigger another rule.
export function applyTerms(text: string, terms: Term[]): string {
  if (!terms.length || !text) return text;
  const ordered = [...terms].sort((a, b) => b.heard.length - a.heard.length);
  const phrases = ordered.map((term) => term.heard.replace(/[.*+?^$()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp(
    '(?<![\\p{L}\\p{N}_])(?:' + phrases.join('|') + ')(?![\\p{L}\\p{N}_])',
    'giu',
  );
  return text.replace(
    pattern,
    (match) =>
      ordered.find((term) => term.heard.toLowerCase() === match.toLowerCase())?.written ?? match,
  );
}

export function appendTake(draft: string, text: string, paragraph: boolean) {
  if (!draft.trim()) return text;
  if (paragraph) return draft.trimEnd() + '\n\n' + text;
  return draft + (/\s$/u.test(draft) ? '' : ' ') + text;
}
