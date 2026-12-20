// OPUS has a finite input window. Keep short sentences together, splitting long
// passages at whitespace. Reject a single overlong token instead of truncating it.
export function translationChunks(text: string) {
  const parts: string[] = [];
  let current = '';
  for (const word of text.split(/\s+/u)) {
    if (word.length > 360) throw new Error('Long token');
    if (
      current.length + 1 + word.length > 360 ||
      (current.length > 200 && /[.!?]$/.test(current))
    ) {
      parts.push(current);
      current = '';
    }
    current += (current ? ' ' : '') + word;
  }
  if (current) parts.push(current);
  return parts;
}

const trNumbers = 'sıfır bir iki üç dört beş altı yedi sekiz dokuz on'.split(' ');
const enNumbers = 'zero one two three four five six seven eight nine ten'.split(' ');
function quantities(text: string, words: string[]) {
  const normalized = text
    .toLocaleLowerCase(words === trNumbers ? 'tr' : 'en')
    .replace(/(\d+):00\b/g, '$1');
  return (normalized.match(/\d+(?:[.,:]\d+)*|\p{L}+/gu) ?? []).flatMap((token) => {
    if (/^\d/.test(token)) return [token.replace(',', '.')];
    const n = words.indexOf(token);
    return n < 0 ? [] : [String(n)];
  });
}

export function reviewTranslation(source: string, english: string) {
  // "bir" also means "a". Only compare ones when they were given as digits.
  const keep = (v: string) => v !== '1' || /\b1\b/.test(source);
  const tr = quantities(source, trNumbers).filter(keep);
  const en = quantities(english, enNumbers).filter(keep);
  if (tr.join('|') !== en.join('|')) return true;
  const literals = source.match(/`[^`]+`|https?:\/\/[^\s]+|--[\w-]+|\b\w+_\w+\b/gu) ?? [];
  if (literals.some((part) => !english.includes(part))) return true;
  if (
    /(?:değil|asla|sakın|\p{L}+m[ae]d[ae]n)(?!\p{L})/iu.test(source) &&
    !/\b(?:not|no|never|without|avoid|before|unless)\b|n['’]t\b/i.test(english)
  )
    return true;
  return source.length > 50 && english.length < source.length * 0.3;
}

export async function translateSource(
  source: string,
  translate: (part: string) => Promise<string>,
) {
  const english: string[] = [];
  for (const part of translationChunks(source)) {
    let output = (await translate(part)).trim();
    if (!output) throw new Error('Empty translation');
    // In summary requests "madde" denotes a list item, not a newspaper article.
    if (/\bmaddede\b/iu.test(part) && /özetle/iu.test(part)) {
      output = output.replace(
        /\bin (\d+|two|three|four|five|six|seven|eight|nine|ten) (articles|materials|items)\b/gi,
        'in $1 bullet points',
      );
    }
    english.push(output);
  }
  return english.join(' ');
}
