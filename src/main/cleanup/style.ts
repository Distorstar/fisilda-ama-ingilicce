import type { Tone } from '../../shared/types';

// Limit rules to recognizable requests. A statement about a request is still a statement.
const actions =
  /^(?:add|examine|return|analy[sz]e|audit|build|change|check|compare|correct|create|debug|describe|design|draft|edit|explain|find|fix|generate|give|help|implement|improve|keep|list|make|open|outline|prepare|provide|read|refactor|remove|review|rewrite|run|send|show|summari[sz]e|test|translate|update|use|write)\b/i;
// "Build failed." and "Test coverage is low." open with a verb but report a fact.
// A past participle reports a fact only when nothing but an adverbial follows it:
// "Build failed last night." but not "Fix failed tests." or "Add seed data."
const linkingVerb =
  /^\w+((?:\s+[\w-]+){0,2}?)\s+(?:is|are|was|were|has|have|had|will|would|should|can|could|must|may|might|does|did|isn't|aren't|doesn't|won't|can't|cannot|(?!(?:speed|seed|need|feed|weed|red|bed|shed|embed|bleed|breed)\b)\w+ed(?=[.!?]?$|\s+(?:last|again|yesterday|today|tonight|this|on|in|at|after|before|because|due|twice|once)\b))\b/i;
// "Build failed with errors." and "Test passed locally." report a result too.
// Case-sensitive: "Help Ahmed with" and "Add Fred to" name a person, not a result.
const pastResult =
  /^\w+\s+(?!(?:speed|seed|need|feed|weed|red|bed|shed|embed|bleed|breed)\b)[a-z]+ed\s+(?:with|for|to|during|when|while|but|without|by|from|since|until|as|\w+ly(?=[.!?]?$|\s+(?:on|in|at|with|for|to|by|from|after|before|during)\b))\b/;
const requestWords =
  /\b(?:the|a|an|this|that|these|those|my|your|our|its|it|me|us|them|him|her|you|we|they|everything|something|anything|everyone|all|each|every|if|whether|what|why|how|when|where|which|who|sure|to|and|or)\b/i;

function statement(body: string) {
  if (/^\w+:/u.test(body) || pastResult.test(body)) return true;
  const match = linkingVerb.exec(body);
  return !!match && !requestWords.test(match[1]);
}

const TR_STEMS = [
  'yaz',
  'incele',
  'düzelt',
  'özetle',
  'açıkla',
  'gönder',
  'hazırla',
  'ver',
  'oluştur',
  'çevir',
  'et',
  'yap',
  'çalıştır',
  'sil',
  'ekle',
  'kaldır',
  'değiştir',
  'güncelle',
  'kaydet',
  'göster',
  'listele',
  'anlat',
  'bul',
  'kullan',
  'karşılaştır',
  'öner',
  'tamamla',
  'kısalt',
  'bak',
  'söyle',
  'aç',
  'kapat',
  'dene',
  'seç',
  'oku',
  'getir',
  'belirt',
  'uygula',
  'sırala',
  'planla',
  'al',
  'indir',
  'yükle',
  'kur',
  'kopyala',
  'yapıştır',
  'başlat',
  'durdur',
  'bitir',
  'düzenle',
  'bekle',
  'ayarla',
  'paylaş',
  'onayla',
  'ilet',
  'yanıtla',
  'cevapla',
  'taşı',
  'doğrula',
  'geliştir',
  'yayınla',
  'derle',
  'temizle',
  'birleştir',
  'dönüştür',
  'araştır',
  'hesapla',
  'tasarla',
  'geçir',
];
const HARMONY: Record<string, string> = {
  a: 'ı',
  ı: 'ı',
  e: 'i',
  i: 'i',
  o: 'u',
  u: 'u',
  ö: 'ü',
  ü: 'ü',
};

export function polite(stem: string) {
  if (stem === 'et' || stem === 'kaydet') return stem.slice(0, -1) + 'din';
  const vowel = HARMONY[stem.match(/[aeıioöuü]/gu)?.at(-1) ?? 'e'];
  return stem + (/[aeıioöuü]$/u.test(stem) ? 'y' : '') + vowel + 'n';
}

const TR_PLAIN = new Map(TR_STEMS.map((stem) => [polite(stem), stem]));
const TR_POLITE = new Map(TR_STEMS.map((stem) => [stem, polite(stem)]));
// "bu yaz" is this summer, not "write this"; "senin iletin" is your message.
const TR_NOT_VERB = new Set(['bu', 'şu', 'o', 'her', 'geçen', 'gelecek', 'senin']);
// "yaz ve gönder", "kopyala veya sil" and "taşı ya da sil" join two requests.
const TR_AND = /^(?:ve|veya|ya da)(?: |$)/u;
const TR_LANGUAGE =
  /^(?:Türkçe|İngilizce|Almanca|Fransızca|İspanyolca|İtalyanca|Rusça|Arapça|Japonca|Çince|Korece)/u;

// "öneride bulun" and "bilgi edin" are bulunmak / edinmek, not polite bul / et.
const TR_EDINMEK = new Set(['bilgi', 'fikir', 'izlenim', 'deneyim', 'alışkanlık']);
// Single-capital product names that normalizeTechTerms already capitalised.
const TR_NAMES = new Set(['docker', 'kubernetes', 'react', 'electron', 'next.js', 'node.js']);
const TR_SEQUENCE = new Set(['önce', 'sonra', 'ardından', 'ayrıca', 'şimdi', 'tamam', 'evet']);

function listedVerb(word: string, before = '', after = '') {
  const lower = word.toLocaleLowerCase('tr');
  const prev = before.toLocaleLowerCase('tr');
  // A capitalised word inside a sentence is a name or an abbreviation: "3 pm ET", "Al", "Öner".
  if (before && word !== lower) return false;
  // "3 p.m. ET." and "Mr. Al." leave the abbreviation or name alone after the split.
  if (!before && !after && (lower === 'et' || lower === 'al')) return false;
  if (lower === 'al' && prev === 'et') return false;
  if (lower === 'bulun' && (/(?:d|t)[ae]$/u.test(prev) || prev === 'hazır')) return false;
  if (lower === 'edin' && TR_EDINMEK.has(prev)) return false;
  // "Yaz ve kış", "Et ve süt", "tavuk ve et" are nouns.
  if (!before && TR_AND.test(after) && (lower === 'yaz' || lower === 'et')) return false;
  if (lower === 'et' && (/^(?:ve|veya)$/u.test(prev) || before.endsWith(','))) return false;
  return (TR_PLAIN.has(lower) || TR_POLITE.has(lower)) && !TR_NOT_VERB.has(prev);
}

function turkishRequest(sentence: string, tone: Tone) {
  const parts = /^(.+?)([.!]?)$/u.exec(sentence);
  if (!parts) return sentence;
  const words = parts[1].replace(/^lütfen[ ,]+/iu, '').split(' ');
  const last = words.length - 1;
  if (!listedVerb(words[last], words[last - 1])) return sentence;
  // "Smith et. al." splits after "et.": Latin after a name, not "et" after a noun.
  if (last > 1 && /^et$/iu.test(words[last]) && /^\p{Lu}/u.test(words[last - 1])) return sentence;
  const forms = tone === 'formal' ? TR_POLITE : TR_PLAIN;
  words.forEach((word, i) => {
    const bare = word.replace(/,$/u, '');
    const after = words.slice(i + 1, i + 3).join(' ');
    const joined = i === last || bare !== word || TR_AND.test(after);
    if (joined && listedVerb(bare, words[i - 1], after))
      words[i] = (forms.get(bare.toLocaleLowerCase('tr')) ?? bare) + word.slice(bare.length);
  });
  if (tone !== 'formal') return words.join(' ') + parts[2];
  const first = words[0];
  const second = words[1] ?? '';
  // Keep names: "Ali'ye", "API", "GitHub", "Ahmet Bey'e", a vocative "Ahmet," and "Docker".
  const name =
    /['’\d]/u.test(first) ||
    /^.\P{Lu}*\p{Lu}/u.test(first) ||
    TR_NAMES.has(first.toLocaleLowerCase('tr')) ||
    TR_LANGUAGE.test(first) ||
    (/,$/u.test(first) && !TR_SEQUENCE.has(first.slice(0, -1).toLocaleLowerCase('tr'))) ||
    /^(?:[Bb]ey|[Hh]anım)(?:['’]\p{L}+)?,?$/u.test(second);
  if (!name) words[0] = first.slice(0, 1).toLocaleLowerCase('tr') + first.slice(1);
  return 'Lütfen ' + words.join(' ') + parts[2];
}

function request(sentence: string, tone: Tone) {
  const body = sentence.replace(
    /^(?:(?:can|could|would|will) you |i (?:would like|want|need) you to )?(?:please[ ,]+)?/i,
    '',
  );
  if (
    actions.test(body) &&
    // "Test et." is Turkish with an English verb; "by Smith et." is Latin after a name.
    !/(?<!\s\p{Lu}\S*)\s(?:et|edin)[.!]?$/u.test(body) &&
    (tone === 'prompt' || !statement(body)) &&
    !/^(?:test results?|review comments?|build logs?|open issues?|use cases?|code reviews?)\b/i.test(
      body,
    )
  ) {
    const verb = body.slice(0, 1).toLowerCase() + body.slice(1);
    if (tone === 'prompt') return verb.replace(/\?$/, '.');
    if (tone === 'formal') return 'Please ' + verb.replace(/[!?]$/, '.');
    if (tone === 'casual') return 'Can you ' + verb.replace(/[!?.]?$/, '?');
  }
  return turkishRequest(sentence, tone);
}

export function applyTone(text: string, tone: Tone = 'natural') {
  if (tone === 'natural') return text;
  return text
    .split(/(?<=[.!?])\s+/u)
    .map((sentence) => request(sentence, tone))
    .join(' ');
}

export const tonePrompt: Record<Tone, string> = {
  natural: 'Retain the original tone.',
  prompt:
    'Use direct, concise instructions for an AI prompt. Preserve every requirement and question.',
  formal: 'Use courteous, professional wording without adding greetings or a signature.',
  casual: 'Use a friendly, conversational tone. Do not add greetings or emojis.',
};
