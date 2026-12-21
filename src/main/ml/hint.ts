import type { Snippet, Term } from '../../shared/types';

/**
 * Whisper reads a prompt as the text just before the recording and keeps to its spelling. These
 * sentences show it how Turkish developers mix the two languages. They have to read like speech:
 * a bare list of terms makes Whisper continue the list instead of listening.
 */
const DEVELOPER =
  "GitHub'da commit'ten sonra pull request aç, frontend'i Vercel'e deploy et. " +
  "React component'i useState ve useEffect kullanıyor, Next.js API endpoint'i Supabase ve " +
  "Postgres'ten okuyor. TypeScript type'larını ekle, npm test çalıştır, backend loglarına bak, " +
  "async function'ı refactor et. Docker container'ını, Redis cache'ini, JWT token'ını ve CSS " +
  "padding'ini düzelt.";

const MAX_WORDS_LENGTH = 260;

export function speechHint(
  terms: Term[],
  technical: boolean,
  snippets: Pick<Snippet, 'trigger'>[] = [],
): string {
  const words: string[] = [];
  let length = 0;
  // The newest entries are the ones the user just noticed were wrong.
  const spoken = [...snippets.map((s) => s.trigger), ...terms.map((term) => term.written)];
  for (const entry of spoken.reverse()) {
    const word = entry.replace(/\s+/gu, ' ').trim();
    if (word.length > 40 || words.includes(word)) continue;
    if ((length += word.length + 2) > MAX_WORDS_LENGTH) break;
    words.push(word);
  }
  const own =
    words.length > 1
      ? `Bugün ${words.slice(0, -1).join(', ')} ve ${words[words.length - 1]} hakkında konuşuyoruz.`
      : words.length
        ? `Bugün ${words[0]} hakkında konuşuyoruz.`
        : '';
  return [technical ? DEVELOPER : '', own].filter(Boolean).join(' ');
}

const plain = (text: string) =>
  text
    .toLocaleLowerCase('tr')
    .replace(/['’]/gu, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** On unclear audio Whisper can read the prompt back. Five words in a row are no coincidence. */
export function echoesHint(text: string, hint: string): boolean {
  const heard = plain(text);
  const known = ' ' + plain(hint).join(' ') + ' ';
  for (let i = 0; i + 5 <= heard.length; i++)
    if (known.includes(' ' + heard.slice(i, i + 5).join(' ') + ' ')) return true;
  return false;
}
