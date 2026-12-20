import type { Tone } from '../../shared/types';

// Limit rules to recognizable requests. A statement about a request is still a statement.
const actions =
  /^(?:add|examine|return|analy[sz]e|audit|build|change|check|compare|correct|create|debug|describe|design|draft|edit|explain|find|fix|generate|give|help|implement|improve|keep|list|make|open|outline|prepare|provide|read|refactor|remove|review|rewrite|run|send|show|summari[sz]e|test|translate|update|use|write)\b/i;
const TR_VERBS = new Map([
  ['yaz', 'yazın'],
  ['incele', 'inceleyin'],
  ['düzelt', 'düzeltin'],
  ['özetle', 'özetleyin'],
  ['açıkla', 'açıklayın'],
  ['gönder', 'gönderin'],
  ['hazırla', 'hazırlayın'],
  ['ver', 'verin'],
  ['oluştur', 'oluşturun'],
  ['çevir', 'çevirin'],
  ['kontrol et', 'kontrol edin'],
]);

function request(sentence: string, tone: Tone) {
  const body = sentence.replace(
    /^(?:(?:can|could|would|will) you |i (?:would like|want|need) you to )?(?:please[ ,]+)?/i,
    '',
  );
  if (
    actions.test(body) &&
    !/^(?:test results?|review comments?|build logs?|open issues?|use cases?|code reviews?)\b/i.test(
      body,
    )
  ) {
    const verb = body.slice(0, 1).toLowerCase() + body.slice(1);
    if (tone === 'prompt') return verb.replace(/\?$/, '.');
    if (tone === 'formal') return 'Please ' + verb.replace(/[!?]$/, '.');
    if (tone === 'casual') return 'Can you ' + verb.replace(/[!?.]?$/, '?');
  }
  for (const [plain, polite] of TR_VERBS) {
    const parts = /^(.+?)([.!]?)$/u.exec(sentence);
    if (!parts) break;
    const lower = parts[1].toLocaleLowerCase('tr');
    const match = [plain, polite].find((v) => lower === v || lower.endsWith(' ' + v));
    if (!match) continue;
    const base = parts[1].slice(0, -match.length).replace(/^lütfen[ ,]+/iu, '');
    if (tone === 'formal') return 'Lütfen ' + base + polite + parts[2];
    return base + plain + parts[2];
  }
  return sentence;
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
