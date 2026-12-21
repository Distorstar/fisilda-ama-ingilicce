/**
 * Formatting a speaker asks for out loud: file names, identifiers, punctuation marks, line
 * breaks and numbered lists. Every rule needs an unmistakable cue. When a cue could also be
 * ordinary speech ("önemli bir nokta", "the trial period"), the words stay as they were said.
 */

const EXTENSIONS =
  'tsx?|jsx?|mjs|cjs|json|css|scss|html?|mdx?|py|rs|go|java|kt|swift|rb|php|sql|sh|ya?ml|toml|env|lock|txt|csv|png|jpe?g|svg|pdf|vue|svelte|prisma|cpp|cs|xml|ini|log';
// How Whisper writes an extension that was spelled out in Turkish.
const SPOKEN_EXTENSIONS: Record<string, string> = {
  jeyson: 'json',
  ceyson: 'json',
  'te es': 'ts',
  'ti es': 'ts',
  'te se iks': 'tsx',
  'ti es eks': 'tsx',
  'cey es': 'js',
  'je se': 'js',
  'cey es eks': 'jsx',
  'si es es': 'css',
  'ce se se': 'css',
  'em di': 'md',
  'me de': 'md',
  pay: 'py',
  'pe ye': 'py',
};
const spelled = Object.keys(SPOKEN_EXTENSIONS)
  .sort((a, b) => b.length - a.length)
  .join('|');
const edge = '(?<![\\p{L}\\p{N}_])';
const end = '(?![\\p{L}\\p{N}_])';
const DOT = '\\s+(?:nokta|dot|\\.)\\s+';

const FILE = new RegExp(
  `((?:[\\w-]+(?:\\s*/\\s*|\\s+(?:slash|sleş)\\s+))*[\\w.-]+)${DOT}(${EXTENSIONS}|${spelled})${end}`,
  'giu',
);
const DOT_ENV = new RegExp(`${edge}(?:nokta|dot)\\s+env${end}`, 'giu');
const DOMAIN = new RegExp(
  `${edge}((?:[\\w-]+\\s+(?:et|at|@)\\s+)?)([\\w-]+)${DOT}(com|net|org|io|dev|app|ai|co|edu|gov)(?:${DOT}(tr|uk))?${end}`,
  'giu',
);
const FLAG = new RegExp(`${edge}(?:dash dash|tire tire|çift tire)\\s+([a-z][\\w-]*)`, 'giu');
const SLASH = new RegExp(`(?<=[\\w-])\\s+(?:slash|sleş)\\s+(?=[\\w-])`, 'giu');

const STOP = new Set(
  (
    'and or the a an to for in on of with as is are be from into that this it then ' +
    've veya ile için olarak adlı isimli diye yap yaz kullan ekle sil kaldır değiştir olsun da de'
  ).split(' '),
);
const CASES: Record<string, (words: string[]) => string> = {
  camel: ([head, ...rest]) => head.toLowerCase() + rest.map(title).join(''),
  pascal: (words) => words.map(title).join(''),
  snake: (words) => words.join('_').toLowerCase(),
  kebab: (words) => words.join('-').toLowerCase(),
  constant: (words) => words.join('_').toUpperCase(),
};
const title = (word: string) => word[0].toUpperCase() + word.slice(1).toLowerCase();
const CASE_COMMAND =
  /(?<![\p{L}\p{N}_])(camel|kemıl|kamel|pascal|paskal|snake|sneyk|kebab|kebap|constant|screaming snake)[\s-]?(?:case|keys|keyz)\s+((?:[a-z][a-z0-9]*(?:\s+|(?![\p{L}\p{N}_'’]))){1,5})/giu;
const CASE_NAMES: Record<string, string> = {
  kemıl: 'camel',
  kamel: 'camel',
  paskal: 'pascal',
  sneyk: 'snake',
  kebap: 'kebab',
  'screaming snake': 'constant',
};

/** "src slash app nokta tsx" → "src/app.tsx", "camel case user id" → "userId". */
export function spokenCode(text: string): string {
  return text
    .replace(CASE_COMMAND, (whole, kind: string, tail: string) => {
      const words = tail.trim().split(/\s+/);
      const stop = words.findIndex((word) => STOP.has(word.toLowerCase()));
      const taken = stop === -1 ? words : words.slice(0, stop);
      if (!taken.length) return whole;
      const key = kind.toLocaleLowerCase('tr');
      const rest = words.slice(taken.length).join(' ');
      return (
        CASES[CASE_NAMES[key] ?? key](taken) +
        (rest ? ' ' + rest : '') +
        (/\s$/.test(tail) ? ' ' : '')
      );
    })
    .replace(FILE, (_, name: string, ext: string) => {
      const path = name.replace(/\s*\/\s*|\s+(?:slash|sleş)\s+/giu, '/');
      const lower = ext.toLowerCase();
      return path + '.' + (SPOKEN_EXTENSIONS[lower] ?? lower);
    })
    .replace(DOT_ENV, '.env')
    .replace(DOMAIN, (_, user: string, host: string, tld: string, country?: string) => {
      const address = user.trim().split(/\s+/)[0];
      return (
        (address ? address + '@' : '') +
        host +
        '.' +
        tld.toLowerCase() +
        (country ? '.' + country.toLowerCase() : '')
      );
    })
    .replace(FLAG, '--$1')
    .replace(SLASH, '/');
}

// A word before or after that shows the mark is being talked about rather than dictated.
const ABOUT_BEFORE =
  /(?:^|\s)(?:bir|bu|şu|o|her|hiç|hangi|ilk|son|tek|fazla|the|a|an|this|that|each|every|one|no|any|extra|missing)$/iu;
const ABOUT_AFTER =
  /^\s+(?:koy|ekle|sil|kaldır|kullan|yok|var|yerine|işareti|olsun|olmasın|karakteri|character|sign|is|are|key|separated|after|before|at)(?![\p{L}])/iu;

// [spoken, mark, needs a pause after it]
const MARKS: [string, string, boolean][] = [
  ['noktalı virgül|semicolon', ';', false],
  ['iki nokta üst üste|iki nokta', ':', false],
  ['üç nokta', '…', false],
  ['soru işareti|question mark', '?', false],
  ['ünlem işareti|ünlem|exclamation (?:point|mark)', '!', false],
  ['full stop', '.', false],
  ['virgül|comma', ',', false],
  ['nokta', '.', true],
  ['colon', ':', true],
];
const PAIRS: [string, string, string][] = [
  ['tırnak aç|open quotes?', 'tırnak(?:ı)? kapat|(?:close|end) quotes?', '"'],
  ['parantez aç|open paren(?:thesis)?', 'parantez(?:i)? kapat|close paren(?:thesis)?', '('],
];
const BREAK =
  /[,;:]?\s*(?<![\p{L}\p{N}_])(?:yeni satır(?:a geç)?|alt satır(?:a geç|a in)?|satır başı(?: yap)?|new line|next line|line break|skip a line)(?![\p{L}\p{N}_])[.,;:]?\s*/giu;

/** Punctuation and line breaks said by name. */
export function spokenPunctuation(text: string): string {
  let out = text;
  for (const [open, close, mark] of PAIRS) {
    out = out.replace(
      new RegExp(`${edge}(?:${open})${end}[,.]?\\s*(.+?)[\\s,.]*${edge}(?:${close})${end}`, 'giu'),
      (_, inside: string) => mark + inside.trim() + (mark === '(' ? ')' : mark),
    );
  }
  for (const [spoken, mark, pause] of MARKS) {
    out = out.replace(
      new RegExp(`(\\s*[,.]?\\s*)${edge}(?:${spoken})${end}([.,;:!?]*)`, 'giu'),
      (whole, _lead: string, trail: string, at: number, all: string) => {
        const before = all.slice(0, at);
        const after = all.slice(at + whole.length);
        if (!/[\p{L}\p{N}"')\]]$/u.test(before)) return whole;
        if (ABOUT_BEFORE.test(before) || ABOUT_AFTER.test(after)) return whole;
        // "En önemli nokta güvenlik" is a sentence; "bitti nokta. Sonra" is a command.
        if (pause && !trail && !/^\s*(?:$|\p{Lu}|\n)/u.test(after)) return whole;
        return mark;
      },
    );
  }
  return out.replace(BREAK, (whole, at: number, all: string) => {
    const before = all.slice(0, at);
    const after = all.slice(at + whole.length);
    if (ABOUT_BEFORE.test(before) || ABOUT_AFTER.test(' ' + after)) return whole;
    return before.trim() && after.trim() ? '\n' : '';
  });
}

const ORDINALS: string[][] = [
  ['first', 'firstly', 'number one', 'birincisi', 'birinci olarak', 'ilk olarak', 'madde bir'],
  ['second', 'secondly', 'number two', 'ikincisi', 'ikinci olarak', 'madde iki'],
  ['third', 'thirdly', 'number three', 'üçüncüsü', 'üçüncü olarak', 'madde üç'],
  ['fourth', 'fourthly', 'number four', 'dördüncüsü', 'dördüncü olarak', 'madde dört'],
  ['fifth', 'fifthly', 'number five', 'beşincisi', 'beşinci olarak', 'madde beş'],
  ['sixth', 'number six', 'altıncısı', 'altıncı olarak', 'madde altı'],
  ['seventh', 'number seven', 'yedincisi', 'yedinci olarak', 'madde yedi'],
];
const CARDINALS: string[][] = [
  ['one', 'bir', '1'],
  ['two', 'iki', '2'],
  ['three', 'üç', '3'],
  ['four', 'dört', '4'],
  ['five', 'beş', '5'],
  ['six', 'altı', '6'],
  ['seven', 'yedi', '7'],
];

function markers(text: string, words: string[][], comma: boolean, loose = false) {
  const found: { at: number; end: number }[] = [];
  let from = 0;
  for (const forms of words) {
    const pattern = new RegExp(
      `(?:^|${loose ? '' : '[.!?:;,]'}\\s+|\\s(?:and|ve)\\s+)((?:(?:and|then|ve|sonra)\\s+)?(?:${forms.join('|')})(?![\\p{L}\\p{N}_])${comma ? '\\s*[,:.)]' : '(?:\\s*[,:])?'}\\s+)`,
      'iu',
    );
    const match = pattern.exec(text.slice(from));
    if (!match) break;
    const start = from + match.index + match[0].length - match[1].length;
    found.push({ at: start, end: start + match[1].length });
    from = start + match[1].length;
  }
  return found;
}

/** "First, … Second, …" and "one, … two, … three, …" become a numbered list. */
export function spokenList(text: string): string {
  if (text.includes('\n')) return text.split('\n').map(spokenList).join('\n');
  const turkish = markers(text, ORDINALS, false);
  // English ordinals are everyday adjectives ("first time"), so they need a pause after them.
  const english = markers(text, ORDINALS, true);
  const isTurkish =
    /(?<!\p{L})(?:birincisi|ikincisi|\p{L}+ olarak|madde (?:bir|iki))(?!\p{L})/iu.test(
      turkish[1] ? text.slice(turkish[1].at, turkish[1].end) : '',
    );
  const ordinal = isTurkish ? turkish : english;
  const cardinal = markers(text, CARDINALS, true, true);
  const cuts = ordinal.length >= 2 ? ordinal : cardinal.length >= 3 ? cardinal : [];
  if (!cuts.length) return text;

  const intro = text.slice(0, cuts[0].at).trim().replace(/[,;]$/u, '');
  const items = cuts.map((cut, i) => text.slice(cut.end, cuts[i + 1]?.at ?? text.length).trim());
  // Only the first sentence of the last item belongs to the list.
  const last = /^(.+?[.!?])\s+(?=\p{Lu})(.+)$/su.exec(items[items.length - 1]);
  const rest = last?.[2].trim() ?? '';
  if (last) items[items.length - 1] = last[1];
  const clean = items.map((item) =>
    item.replace(/[\s,;]*(?:\s(?:and|ve|then|sonra))?[\s,;]*$/iu, '').replace(/\.$/u, ''),
  );
  if (clean.some((item) => !item)) return text;
  const list = clean
    .map(
      (item, i) =>
        `${i + 1}. ${item[0].toLocaleUpperCase(isTurkish ? 'tr' : 'en')}${item.slice(1)}`,
    )
    .join('\n');
  return (
    [intro.replace(/[.]$/u, ':'), list].filter(Boolean).join('\n') + (rest ? '\n\n' + rest : '')
  );
}

const PRESS_ENTER =
  /[\s,.]*(?<![\p{L}\p{N}_])(?:(?:press|hit) enter|ent[eı]r['’]?\s?(?:y?[ae])? ba[szş])[.!]*\s*$/iu;

/** A closing "press enter" sends the message instead of being typed. */
export function pressEnter(text: string): { text: string; enter: boolean } {
  const kept = text.replace(PRESS_ENTER, '');
  return kept === text
    ? { text, enter: false }
    : { text: /[\p{L}\p{N}]$/u.test(kept) ? kept + '.' : kept, enter: true };
}
