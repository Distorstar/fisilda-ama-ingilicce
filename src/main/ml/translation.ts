import type { ReviewNote, ReviewReason } from '../../shared/types';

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

const trUnits = 'sıfır bir iki üç dört beş altı yedi sekiz dokuz'.split(' ');
const enUnits = 'zero one two three four five six seven eight nine'.split(' ');
const trTens = 'on yirmi otuz kırk elli altmış yetmiş seksen doksan'.split(' ');
const enTens = 'ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const enTeens = 'eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
  ' ',
);
const trScales = ['bin', 'milyon', 'milyar'];
const enScales = ['thousand', 'million', 'billion'];
const enOptional: Record<string, number> = { both: 2, twice: 2, couple: 2, dozen: 12 };
// "üçte", "ikiye", "beşini": inflected number words may be times, fractions or
// ordinal-like references, so they can match a number but never require one.
const trInflected =
  /^(iki|üç|dör[td]|beş|yedi|sekiz|dokuz|yirmi|otuz|kırk|elli|altmış|yetmiş|seksen|doksan)(?:y?[ae]|[dt][ae]n?|y?[ıiuü]|n?[ıiuü]n|s[ıiuü](?:n[ıiuü]n?|n[ae]|n[dt][ae]n?)?|[ıiuü]n(?:[ıiuü]|[ae]|[dt][ae]n?)|ş?[ae]r)$/u;
type NumberKind = 'unit' | 'ten' | 'teen' | 'hundred' | 'scale';
type NumberWord = { kind: NumberKind; value: number; inflected?: boolean };

function digitValue(token: string, tr: boolean) {
  if (
    (tr ? /^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d+)?$/ : /^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/).test(token)
  )
    return String(Number(token.replace(tr ? /\./g : /,/g, '').replace(',', '.')));
  const time = /^(\d{1,2}):(\d{2})$/.exec(token);
  if (time) return String(Number(time[1]) % 12 || 12) + (time[2] === '00' ? '' : ':' + time[2]);
  const value = Number(token.replace(',', '.'));
  return Number.isNaN(value) ? token : String(value);
}

function numberWord(token: string, tr: boolean, previous = '', next = ''): NumberWord | undefined {
  // "başlığın altı", "altı çizili": may be below / underline rather than six.
  if (
    tr &&
    token === 'altı' &&
    !trTens.includes(previous) &&
    previous !== 'yüz' &&
    !trScales.includes(previous) &&
    next !== 'yüz' &&
    !trScales.includes(next) &&
    (/(?:ın|in|un|ün)$/u.test(previous) || next.startsWith('çiz'))
  )
    return { kind: 'unit', value: 6, inflected: true };
  if (!tr && token === 'ten') return { kind: 'teen', value: 10 };
  const units = (tr ? trUnits : enUnits).indexOf(token);
  if (units >= 0) return { kind: 'unit', value: units };
  const tens = (tr ? trTens : enTens).indexOf(token);
  if (tens >= 0) return { kind: 'ten', value: (tens + 1) * 10 };
  const teens = tr ? -1 : enTeens.indexOf(token);
  if (teens >= 0) return { kind: 'teen', value: teens + 11 };
  if (token === (tr ? 'yüz' : 'hundred')) return { kind: 'hundred', value: 100 };
  const scale = (tr ? trScales : enScales).indexOf(token);
  if (scale >= 0) return { kind: 'scale', value: 1000 ** (scale + 1) };
  const inflected = tr ? trInflected.exec(token) : null;
  if (!inflected) return undefined;
  const base = inflected[1].startsWith('dör') ? 'dört' : inflected[1];
  const word = numberWord(base, tr);
  return word && { ...word, inflected: true };
}

export function quantities(text: string, lang: 'tr' | 'en') {
  const tr = lang === 'tr';
  const tokens = text.toLocaleLowerCase(lang).match(/\d+(?:[.,:]\d+)*|\p{L}+/gu) ?? [];
  const required: string[] = [];
  const optional: string[] = [];
  let total = 0;
  let current = 0;
  let last: NumberKind | undefined;
  let words: string[] = [];
  let inflected = false;
  const flush = () => {
    if (last) {
      // A lone "yüz" or "bin" is just as often "face" or "get on", and "bir" or
      // "one" often just "a": only a digit can make a 1 required.
      const lone = tr
        ? /^(?:(?:bir )?(?:yüz|bin)|bir)$/u.test(words.join(' '))
        : words.join(' ') === 'one';
      (inflected || lone ? optional : required).push(String(total + current));
    }
    total = current = 0;
    last = undefined;
    words = [];
    inflected = false;
  };
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (/^\d/.test(token)) {
      flush();
      const value = digitValue(token, tr);
      const scale = (tr ? trScales : enScales).indexOf(tokens[i + 1]);
      // Whisper writes "5 bin", "1,5 milyon": one number, not 5 and 1000.
      if (scale >= 0 && /^\d+(?:\.\d+)?$/.test(value)) {
        total = Math.round(Number(value) * 1000 ** (scale + 1));
        last = 'scale';
        words = [token, tokens[++i]];
      } else required.push(value);
      continue;
    }
    if (
      !tr &&
      token === 'and' &&
      (last === 'hundred' || last === 'scale') &&
      tokens[i + 2] !== tokens[i - 1]
    )
      continue;
    if (!tr && Object.hasOwn(enOptional, token)) {
      flush();
      optional.push(String(enOptional[token]));
      continue;
    }
    const word = numberWord(token, tr, tokens[i - 1], tokens[i + 1]);
    if (!word) {
      flush();
      continue;
    }
    const fits =
      word.kind === 'unit'
        ? last !== 'unit' && last !== 'teen'
        : word.kind === 'ten' || word.kind === 'teen'
          ? !last || last === 'hundred' || last === 'scale'
          : word.kind === 'hundred'
            ? last !== 'hundred' && current < 100
            : last !== 'scale';
    if (!fits) flush();
    if (word.kind === 'hundred') current = (current || 1) * 100;
    else if (word.kind === 'scale') {
      total += (current || 1) * word.value;
      current = 0;
    } else current += word.value;
    last = word.kind;
    words.push(token);
    if (word.inflected) {
      inflected = true;
      flush();
    }
  }
  flush();
  return { required, optional };
}

function take(values: string[], value: string) {
  const index = values.indexOf(value);
  if (index >= 0) values.splice(index, 1);
  return index >= 0;
}

const negativeStems =
  /(?:sil|değiştir|kaldır|ekle|gönder|yaz|yap|çalıştır|göster|kullan|boz|dokun|unut|güncelle|oluştur|durdur|kapat|bırak|(?<!\p{L})(?:et|aş|at|aç|geç|koy|kır|ver))m[ae]/u
    .source;
// A verbal noun ("silme işlemi") is followed by its head noun; a prohibition by
// punctuation, a conjunction or a word that cannot head a compound.
const mustNegatePattern = new RegExp(
  '(?<!\\p{L})(?:değil|asla(?!\\p{L})|sakın(?!\\p{L}))|' +
    negativeStems +
    '(?:y[ıi]n(?:[ıi]z)?(?!\\p{L})|(?=\\s*(?:[^\\p{L}\\p{N}\\s]|$))|\\s+(?:ve|ama|fakat|ancak|lütfen|o|bu|şu|onu|bunu|şunu|onları|bunları|ona|buna|de|da|ya|artık|hemen|sadece|yalnızca|tamam|hiç|çünkü|yoksa|ki|yani|bence|önce|sonra|şimdilik|direkt|doğrudan|onun|bunun|sen|siz|kendin|bana)(?!\\p{L}))',
  'u',
);
const mayNegatePattern = new RegExp(
  negativeStems +
    '(?!\\p{L})|' +
    /(?<!\p{L})(?:değil|yok|hiç|hiçbir|asla|sakın|hariç|olmadan)(?!\p{L})|\p{L}{2,}m[ıiuü]yor|\p{L}{2,}m[ae](?:z|zs[ae]\p{L}*|d[ıiuü]\p{L}*|m[ıiuü]ş\p{L}*|y[ae]n\p{L}*|y[ae]c[ae][kğ]\p{L}*|m[ae]l[ıi]\p{L}*|d[ae]n|s[ıi]n(?:l[ae]r)?|y[ıi]n(?:[ıi]z)?)(?!\p{L})|\p{L}{2,}[ae]m[ae]m(?!\p{L})|\p{L}{2,}m[ae](?=\s*(?:[.!?,;:]|$))|\p{L}{2,}s[ıiuü]z(?!\p{L})/u
      .source,
  'u',
);
// "…, değil mi?" asks for agreement, like "…, right?" or "…, didn't you?": the tag
// neither needs nor allows a negation, so both sides are checked without it.
const tagQuestion = /(?<!\p{L})(?:öyle\s+)?değil\s+mi(?=\s*(?:[?.!…]|$))/gu;
const englishTag =
  /,?\s*\b[a-z]+n['’]t\s+(?:i|you|we|they|he|she|it|there|that|this)(?:\s+(?:right|so|true|correct|think|the\s+case))?(?=\s*(?:[?.!…]|$))|^(\s*[a-z]+)n['’]t(?=\s+(?:i|you|we|they|he|she|it|there|that|this|these|those|the)\b)/giu;
// The auxiliary that opens a question ("Isn't Python easier?") asks, it does not negate.
const askingAuxiliary = /(^\s*|[.!?…]\s*|,\s*)[a-z]+n['’]t\b(?=[^.!?…]*\?)/giu;

export function reviewReason(source: string, english: string): ReviewReason | undefined {
  // A number copied verbatim ("5.000" -> "5.000") is right whatever its locale.
  const grouped = /\d+(?:[.,:]\d+)+/g;
  const copies = english.match(grouped) ?? [];
  const same = (source.match(grouped) ?? []).filter((token) => take(copies, token));
  const strip = (text: string) => {
    const left = [...same];
    return text.replace(grouped, (token) => (take(left, token) ? ' ' : token));
  };
  const tr = quantities(strip(source), 'tr');
  const en = quantities(strip(english), 'en');
  const keep = (v: string) => v !== '1' || tr.required.includes('1');
  const trRequired = tr.required.filter(keep);
  const trOptional = tr.optional.filter(keep);
  const enOptional = en.optional.filter(keep);
  for (const value of en.required.filter(keep))
    if (!take(trRequired, value) && !take(trOptional, value)) return 'number';
  if (trRequired.some((value) => !take(enOptional, value))) return 'number';
  const literals = source.match(/`[^`]+`|https?:\/\/[^\s]+|--[\w-]+|\b\w+_\w+\b/gu) ?? [];
  if (literals.some((part) => !english.includes(part))) return 'literal';
  const lower = source.toLocaleLowerCase('tr');
  const negates = (text: string) =>
    mustNegatePattern.test(text) ||
    (/\p{L}+m[ae]d[ae]n(?!\p{L})/u.test(text) && !text.includes('önce'));
  const untagged = lower.replace(tagQuestion, ' ');
  const clause =
    untagged === lower ? english : english.replace(englishTag, (_, aux?: string) => aux ?? '');
  const asked = untagged === lower ? clause : clause.replace(askingAuxiliary, '$1');
  // "Hiç değilse" means "at least": it neither needs nor allows an English negation.
  const plain = untagged.replace(/(?<!\p{L})hiç\s+değilse(?!\p{L})/gu, ' ');
  const mustNegate = negates(plain);
  if (
    mustNegate &&
    !/\b(?:not|no|never|without|avoid|unless|unchanged|intact|cannot|nothing|none|neither|nor|stop|refrain|untouched)\b|n['’]t\b/i.test(
      clause,
    ) &&
    // "otherwise" renders "değilse" itself, not a prohibition elsewhere in the sentence.
    !(
      /\b(?:otherwise|else)\b/i.test(clause) &&
      !negates(plain.replace(/(?<!\p{L})değilse(?!\p{L})/gu, ' '))
    )
  )
    return 'negation-lost';
  if (
    /(?<!\p{L})(?:yalnızca|sadece)(?!\p{L})/u.test(lower) &&
    !/\b(?:only|just|solely|exclusively|simply|merely|alone|nothing but)\b/i.test(english)
  )
    return 'only';
  if (
    !mustNegate &&
    !mayNegatePattern.test(plain) &&
    /\b(?:do not|never|without|cannot)\b|n['’]t\b/i.test(asked)
  )
    return 'negation-added';
  // Check high-impact directions, paired actions and common output constraints.
  for (const [trPattern, enPattern] of [
    [/(?:artır|arttır|yükselt)(?!\p{L})/iu, /\b(?:decrease|lower|reduce|shrink)\b/i],
    [/(?:azalt|düşür)(?!\p{L})/iu, /\b(?:increase|raise|grow)\b/i],
    [/(?<!\p{L})en fazla(?!\p{L})/iu, /\bat least\b/i],
    [/(?<!\p{L})en az(?!\p{L})/iu, /\bat most\b/i],
  ])
    if (trPattern.test(lower) && enPattern.test(english)) return 'reversed';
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
    if (action.test(lower) && !translation.test(english)) return 'step';
  if (source.length > 50 && english.length < source.length * 0.3) return 'short';
}

export function reviewTranslation(source: string, english: string) {
  return reviewReason(source, english) !== undefined;
}

export async function translateSource(
  source: string,
  translate: (part: string) => Promise<string>,
  flag: (note: ReviewNote) => void = () => {},
): Promise<string> {
  if (source.includes('\n')) {
    let out = '';
    for (const line of source.split(/(\n+)/u)) {
      const [, number = '', text] = /^(\d+\. )?(.*)$/su.exec(line)!;
      out += number + (text.trim() ? await translateSource(text, translate, flag) : text);
    }
    return out;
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
    const reason = reviewReason(part, output);
    if (reason) flag({ reason, source: part, output });
    english.push(output);
  }
  return english.join(' ');
}
