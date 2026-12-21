import type { Snippet } from '../../shared/types';

const key = (text: string) =>
  text
    .toLocaleLowerCase('tr')
    .replace(/ı/gu, 'i')
    .replace(/['’]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** A take that is nothing but a trigger becomes the saved text, exactly as it was written. */
export function wholeSnippet(text: string, snippets: Snippet[]): string | undefined {
  const said = key(text);
  return said ? snippets.find((snippet) => key(snippet.trigger) === said)?.text : undefined;
}

// Capitals read as an acronym, so cleanup, translation and the editor all carry it unchanged.
const token = (i: number) =>
  'SNP' + String.fromCharCode(65 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26));

/**
 * Swaps triggers inside a sentence for a token that survives editing and translation. The saved
 * text goes in at the very end, so nobody's address gets translated or "corrected".
 */
export function holdSnippets(text: string, snippets: Snippet[]) {
  const ordered = snippets
    .map((snippet) => ({ ...snippet, words: key(snippet.trigger).split(' ').filter(Boolean) }))
    .filter((snippet) => snippet.words.length)
    .sort((a, b) => b.words.join(' ').length - a.words.join(' ').length);
  const used: string[] = [];
  let held = text;
  for (const { words, text: saved } of ordered) {
    const pattern = new RegExp(
      '(?<![\\p{L}\\p{N}_])' +
        words
          // Whisper likes to set an ending off: "link'im" for "linkim".
          .map((word) => [...word].map((c) => (c === 'i' ? '[iıİI]' : c)).join("['’]?"))
          .join('[^\\p{L}\\p{N}]+') +
        '(?![\\p{L}\\p{N}_])',
      'giu',
    );
    held = held.replace(pattern, () => token(used.push(saved) - 1));
  }
  return {
    held,
    release: (output: string) =>
      used.reduce(
        (result, saved, i) =>
          // The saved text brings its own punctuation.
          result.replace(
            new RegExp(token(i) + (/[.!?…]$/u.test(saved) ? '\\.?' : ''), 'g'),
            () => saved,
          ),
        output,
      ),
  };
}
