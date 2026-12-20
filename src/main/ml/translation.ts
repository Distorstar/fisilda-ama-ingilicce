// OPUS can silently drop a short instruction after a longer sentence. Give
// each sentence its own decoding budget and bound long, unpunctuated input.
const sentences = new Intl.Segmenter('tr', { granularity: 'sentence' });
export function translationChunks(text: string) {
  const parts: string[] = [];
  for (const { segment } of sentences.segment(text)) {
    let current = '';
    for (const word of segment.trim().split(/\s+/u)) {
      if (word.length > 360) throw new Error('Long token');
      if (current.length + 1 + word.length > 360) {
        parts.push(current);
        current = '';
      }
      current += (current ? ' ' : '') + word;
    }
    if (current) parts.push(current);
  }
  return parts;
}

const trNumbers = 'sıfır bir iki üç dört beş altı yedi sekiz dokuz on'.split(' ');
const enNumbers =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  );
const trTens = 'on yirmi otuz kırk elli altmış yetmiş seksen doksan'.split(' ');
const enTens = 'ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
function quantities(text: string, words: string[]) {
  const tr = words === trNumbers;
  const normalized = text.toLocaleLowerCase(tr ? 'tr' : 'en').replace(/(\d+):00\b/g, '$1');
  const tokens = normalized.match(/\d+(?:[.,:]\d+)*|\p{L}+/gu) ?? [];
  const result: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (/^\d/.test(token)) {
      result.push(token.replace(',', '.'));
      continue;
    }
    const tens = (tr ? trTens : enTens).indexOf(token);
    let n = words.indexOf(token);
    if (tens >= 0) {
      n = (tens + 1) * 10;
      const units = words.indexOf(tokens[i + 1]);
      if (units > 0 && units < 10) {
        n += units;
        i++;
      }
    }
    if (n >= 0) result.push(String(n));
  }
  return result;
}

export function reviewTranslation(source: string, english: string) {
  // "bir" also means "a". Only compare ones when they were given as digits.
  const keep = (v: string) => v !== '1' || /\b1\b/.test(source);
  const tr = quantities(source, trNumbers).filter(keep);
  const en = quantities(english, enNumbers).filter(keep);
  if (tr.join('|') !== en.join('|')) return true;
  const literals = source.match(/`[^`]+`|https?:\/\/[^\s]+|--[\w-]+|\b\w+_\w+\b/gu) ?? [];
  if (literals.some((part) => !english.includes(part))) return true;
  const lower = source.toLocaleLowerCase('tr');
  const without =
    /(?:değil|asla|sakın|(?:sil|değiştir|kaldır|ekle|gönder|yaz|yap|çalıştır|göster|kullan|boz)m[ae])(?:yin|yın)?(?!\p{L})/u.test(
      lower,
    ) ||
    (/\p{L}+m[ae]d[ae]n(?!\p{L})/u.test(lower) && !lower.includes('önce'));
  if (
    without &&
    !/\b(?:not|no|never|without|avoid|unless|unchanged|intact)\b|n['’]t\b/i.test(english)
  )
    return true;
  if (
    /(?<!\p{L})(?:yalnızca|sadece)(?!\p{L})/u.test(lower) &&
    !/\b(?:only|just|solely|exclusively)\b/i.test(english)
  )
    return true;
  if (!without && /\b(?:do not|never|without)\b|n['’]t\b/i.test(english)) return true;
  // Check high-impact directions, paired actions and common output constraints.
  for (const [trPattern, enPattern] of [
    [/(?:artır|arttır|yükselt)(?!\p{L})/iu, /\b(?:decrease|lower|reduce|shrink)\b/i],
    [/(?:azalt|düşür)(?!\p{L})/iu, /\b(?:increase|raise|grow)\b/i],
    [/(?<!\p{L})en fazla(?!\p{L})/iu, /\bat least\b/i],
    [/(?<!\p{L})en az(?!\p{L})/iu, /\bat most\b/i],
  ])
    if (trPattern.test(lower) && enPattern.test(english)) return true;
  for (const [action, translation] of [
    [/(?<!\p{L})testleri çalıştır(?!\p{L})/u, /\b(?:test|tests|testing|suite)\b/i],
    [
      /(?<!\p{L})(?:açıkla|anlat)(?!\p{L})/u,
      /\b(?:explain|describe|tell|explanation|outline|clarify|detail)\b/i,
    ],
    [/(?<!\p{L})özetle(?!\p{L})/u, /\b(?:summari[sz]e|summary|sum up|outline|recap)\b/i],
    [/(?<!\p{L})en az(?!\p{L})/u, /\b(?:at least|minimum|no fewer|or more)\b/i],
    [/(?<!\p{L})en fazla(?!\p{L})/u, /\b(?:at most|maximum|no more|up to|or fewer)\b/i],
  ])
    if (action.test(lower) && !translation.test(english)) return true;
  return source.length > 50 && english.length < source.length * 0.3;
}

export async function translateSource(
  source: string,
  translate: (part: string) => Promise<string>,
  flag: () => void = () => {},
): Promise<string> {
  if (source.includes('\n\n')) {
    const paragraphs = [];
    for (const paragraph of source.split(/\n\n+/u))
      paragraphs.push(await translateSource(paragraph, translate, flag));
    return paragraphs.join('\n\n');
  }
  const english: string[] = [];
  for (const part of translationChunks(source)) {
    // Common format requests are easily mistranslated as physical printouts.
    const format =
      /^(?:(?:çıktıyı|yanıtı|cevabı) )?(?:(sadece|yalnızca) )?(json|csv|yaml|xml|markdown) (?:(?:olarak|formatında|biçiminde) )?(?:ver|döndür|yaz)\.?$/iu.exec(
        part,
      );
    const name = format?.[2].toLowerCase() === 'markdown' ? 'Markdown' : format?.[2].toUpperCase();
    let output = format
      ? format[1]
        ? 'Return only ' + name + '.'
        : 'Return the output as ' + name + '.'
      : (await translate(part)).trim();
    if (!output) throw new Error('Empty translation');
    // In summary requests "madde" denotes a list item, not a newspaper article.
    if (/\bmaddede\b/iu.test(part) && /özetle/iu.test(part)) {
      output = output.replace(
        /\bin (\d+|two|three|four|five|six|seven|eight|nine|ten) (articles|materials|items)\b/gi,
        'in $1 bullet points',
      );
    }
    if (reviewTranslation(part, output)) flag();
    english.push(output);
  }
  return english.join(' ');
}
