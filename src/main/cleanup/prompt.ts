import { applyTerms } from '../../shared/text';
import type { Term } from '../../shared/types';
import { productNames, technicalTerms } from './terms';

const names: Record<string, string[]> = {
  Supabase: ['supa base', 'supa beys', 'supabeys', 'süpa beys', 'supa bays', 'supa bes'],
  PostgreSQL: [
    'postgre sql',
    'postgres sql',
    'postgre es ku el',
    'postgre es kü el',
    'postgre sequel',
    'post gray sql',
    'post gre sql',
    'postgre esküel',
  ],
  'Next.js': ['next js', 'nextjs', 'next cey es', 'nekst cey es', 'next j s', 'next ceyes'],
  Prisma: ['prizma orm', 'prisma'],
  TypeScript: ['type script', 'tayp skript'],
  GitHub: ['git hub', 'git hap'],
  ChatGPT: ['chat gpt', 'çat ci pi ti', 'chat g p t'],
  'Node.js': ['node js', 'nodejs', 'nod cey es'],
  OpenAI: ['open ai', 'open ey ay'],
};
const aliases = Object.entries(names).flatMap(([written, forms]) =>
  [written, ...forms].map((heard) => ({ heard, written })),
);
const fold = (word: string) =>
  word.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i');

// Restrict fuzzy correction to a unique long word, with a shared prefix and
// just one insertion, deletion or substitution. No fuzzy edits in code.
function near(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1 || a.slice(0, 3) !== b.slice(0, 3)) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + Number(a.length >= b.length)) === b.slice(i + Number(a.length <= b.length));
}

const caseSuffix = /^(?:[ıiuü]|y[ıiuü]|[ae]|y[ae]|[dt][ae]n?|n?[ıiuü]n|y?l[ae]|l[ae]r)$/;

export const literalPattern =
  /`[^`]+`|https?:\/\/[^\s]+|[\w.+-]+@[\w.-]+\.\w+|--[\w-]+(?:=\S+)?|(?:[\w.-]+\/)+[\w.-]+|\b[\w-]+\.(?:ts|tsx|js|py|json|md|css|html|rs|jsx)\b|\b\w+_\w+\b/gu;

export function vocabulary(
  text: string,
  terms: Term[] = [],
  technical = true,
  turkish = /[ıİğĞüÜşŞçÇöÖ]/u.test(text),
) {
  const dict = technical ? [...terms, ...aliases] : terms;
  if (!dict.length) return text;
  const candidates = dict
    .filter((t) => /^\p{L}{7,40}$/u.test(t.heard))
    .map((t) => ({ word: fold(t.heard), value: t.written }));
  const literals: string[] = [];
  const masked = text.replace(/[\uE002\uE003]/gu, '').replace(literalPattern, (part) => {
    if (/^next\.js$|^node\.js$/iu.test(part)) return part;
    return '\uE002' + (literals.push(part) - 1) + '\uE003';
  });
  const corrected = applyTerms(masked, dict);
  const normalized = technical
    ? corrected.replace(/(?<![\p{L}\p{N}_])\p{L}{7,40}(?![\p{L}\p{N}_])/gu, (word) => {
        const key = fold(word);
        if (dict.some((t) => t.written === word)) return word;
        const stems = new Set<string>();
        let suffix = '';
        for (const c of candidates) {
          if (!key.startsWith(c.word)) continue;
          const rest = word.slice(c.word.length).toLocaleLowerCase('tr');
          if (!caseSuffix.test(rest)) continue;
          stems.add(c.value);
          suffix = rest;
        }
        if (stems.size === 1) {
          const [written] = stems;
          return written + (/[\p{Lu}\d.]/u.test(written) ? "'" : '') + suffix;
        }
        const matches = new Set(candidates.filter((t) => near(key, t.word)).map((t) => t.value));
        return matches.size === 1 ? [...matches][0] : word;
      })
    : corrected;
  return (technical ? technicalTerms(normalized, turkish) : normalized).replace(
    /\uE002(\d+)\uE003/gu,
    (_, i) => literals[Number(i)],
  );
}

const turkishAcronyms = new Set(['ABD', 'AB', 'KDV', 'BM', 'TC', 'TL', 'TBMM', 'YZ', 'SGK']);
function protectedNames(source: string, terms: Term[]) {
  const namesInSource = [
    ...productNames,
    ...terms.map((t) => t.written),
    ...(source.match(literalPattern) ?? []),
    ...(source.match(/(?<![\p{L}\p{N}_])[A-Z]{2,12}(?![\p{L}\p{N}_])/gu) ?? []).filter(
      (name) => !turkishAcronyms.has(name),
    ),
  ];
  return [...new Set(namesInSource)].filter((name) => name && source.includes(name));
}
export function lostNames(source: string, output: string, terms: Term[] = []) {
  return protectedNames(source, terms).some(
    (name) => output.split(name).length !== source.split(name).length,
  );
}

// OPUS sometimes turns a product name into ordinary prose. Retry just the
// affected sentence using unique numbers that are absent from the input.
// Never commit a retry if a slot was duplicated, altered or dropped.
export async function protectTranslation(
  part: string,
  translate: (s: string, names?: string[]) => Promise<string>,
  terms: Term[] = [],
) {
  const first = await translate(part);
  if (!lostNames(part, first, terms)) return first;
  const protectedParts = protectedNames(part, terms).sort((a, b) => b.length - a.length);
  // A translation model that accepts a glossary usually only needs to be told once.
  const told = await translate(part, protectedParts);
  if (!lostNames(part, told, terms)) return told;
  if (!protectedParts.length || protectedParts.length > 24) return first;
  const pattern = new RegExp(
    protectedParts.map((p) => p.replace(/[.*+?^{}$()|[\]\\]/g, '\\$&')).join('|'),
    'gu',
  );
  let index = 785421;
  const slots = new Map<string, string>();
  const masked = part.replace(pattern, (name) => {
    while (part.includes(String(index))) index++;
    const key = String(index++);
    slots.set(key, name);
    return key;
  });
  try {
    const retry = await translate(masked);
    const numbers = retry.match(/\d+/g) ?? [];
    if (numbers.join('|') !== (masked.match(/\d+/g) ?? []).join('|')) return first;
    const restored = retry.replace(/\d+/g, (n) => slots.get(n) ?? n);
    return lostNames(part, restored, terms) ? first : restored;
  } catch {
    return first;
  }
}

const sentences = new Intl.Segmenter('tr', { granularity: 'sentence' });
const commands =
  /(?:^|[.!?,;]\s*|\s+)(son cümleyi sil|önceki cümleyi sil|baştan başla|yeni paragraf|(?:delete|remove|erase) (?:the )?(?:last|previous) sentence|start (?:over|again)|new paragraph)(?=$|[,.!?:;]|\s)/giu;
// "Tamam, baştan başla." is still a command sentence; the interjection belongs to it.
// A conditional such as "Değilse," or "Otherwise," is not an interjection.
const aside =
  '(?:pardon|tamam|hayır|yok|evet|peki|neyse|dur|bekle|sorry|okay|ok|no|wait|actually|anyway)';
const interjection = new RegExp(
  '(?:^|[.!?]\\s+)(' + aside + '(?:,?\\s+' + aside + ')*\\s*,\\s*)$',
  'iu',
);

// Commands only modify this recording. A quoted example or a command used
// as part of a sentence must not erase earlier dictation.
export function spokenEdits(text: string) {
  const literals: string[] = [];
  const masked = text
    .replace(/[\uE004\uE005]/gu, '')
    .replace(
      /`[^`]+`|"[^"]+"|“[^”]+”/gu,
      (part) => '\uE004' + (literals.push(part) - 1) + '\uE005',
    );
  let result = '',
    at = 0;
  for (const match of masked.matchAll(commands)) {
    const command = match[1].toLowerCase();
    const after = match.index! + match[0].length;
    const paragraph = command === 'yeni paragraf' || command === 'new paragraph';
    const before = match[0].slice(0, -command.length);
    const lead = paragraph
      ? undefined
      : interjection.exec(masked.slice(0, match.index) + before)?.[1];
    const starts = match.index === 0 || (paragraph ? /[.!?,;]/u : /[.!?]/u).test(before) || !!lead;
    const ends = after >= masked.length || /[.!?,;:]/u.test(masked[after]);
    if (!starts || !ends) continue;
    result += masked.slice(at, match.index) + before;
    if (lead) result = result.slice(0, -lead.length);
    result = result.trimEnd().replace(/[,;:]$/, '');
    if (paragraph) result += '\n\n';
    else if (command.startsWith('start') || command === 'baştan başla') result = '';
    else
      result = Array.from(sentences.segment(result))
        .slice(0, -1)
        .map((p) => p.segment)
        .join('');
    at = after + (/^[,.!?;:\s]+/u.exec(masked.slice(after))?.[0].length ?? 0);
    if (result && !/\s$/u.test(result)) result += ' ';
  }
  return (result + masked.slice(at))
    .trim()
    .replace(/\uE004(\d+)\uE005/gu, (_, i) => literals[Number(i)]);
}

export function structurePrompt(text: string, turkish: boolean) {
  const parts = Array.from(sentences.segment(text), (s) => s.segment.trim()).filter(Boolean);
  if (parts.length < 3 || text.includes('\n') || /^(?:objective|amaç)\s*:/iu.test(text))
    return text;
  const [goal, ...steps] = parts;
  const rules: string[] = [],
    tasks: string[] = [];
  for (const step of steps) {
    if (
      /\b(?:only|never|must|without|avoid|except|no|not|at most|at least|limit)\b|n['’]t\b|(?:yalnızca|sadece|en fazla|en az|asla|sakın|hariç|olmasın|değiştirme|ekleme|silme|kullanma)(?!\p{L})/iu.test(
        step,
      )
    )
      rules.push(step);
    else tasks.push(step);
  }
  const group = (label: string, items: string[]) =>
    items.length ? label + '\n' + items.map((x) => '• ' + x).join('\n') : '';
  return [
    (turkish ? 'Amaç' : 'Objective') + '\n' + goal,
    group(turkish ? 'Gereksinimler' : 'Requirements', tasks),
    group(turkish ? 'Kısıtlar' : 'Constraints', rules),
  ]
    .filter(Boolean)
    .join('\n\n');
}
