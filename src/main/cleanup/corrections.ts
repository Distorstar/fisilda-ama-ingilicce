// A bare "no" or "değil" can be a real negation. Only resolve short cues
// between values from the same category. Prefer leaving an ambiguous edit visible.
const trUnits = 'bir|[iİ]ki|üç|dört|beş|altı|yedi|sekiz|dokuz';
const trTens = 'on|yirmi|otuz|kırk|elli|altmış|yetmiş|seksen|doksan';
const enUnits = 'one|two|three|four|five|six|seven|eight|nine';
const enTens = 'twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety';
const values = [
  [
    '(?:pazartesi|salı|çarşamba|perşembe|cuma|cumartesi|pazar)(?:ya|ye|a|e)?|bugün|yarın|dün',
    '(?:\\s+günü)?',
  ],
  ['monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tomorrow|yesterday', ''],
  [
    '\\d{1,2}\\s+(?:ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık)',
    '',
  ],
  ['kırmızı|mavi|yeşil|sarı|siyah|beyaz|turuncu|mor|pembe|gri', ''],
  ['red|blue|green|yellow|black|white|orange|purple|pink|gr[ae]y', ''],
  [
    '(?:\\d+(?:[.:,]\\d+)*|(?:' +
      trTens +
      ')(?:\\s+(?:' +
      trUnits +
      '))?|' +
      trUnits +
      '|yüz|bin)(?:[’\\x27]?(?:de|da|te|ta|e|a|ye|ya))?',
    '(?:\\s+(?:yüz|bin|milyon))?',
  ],
  [
    '\\d+(?:[.:,]\\d+)*|(?:' +
      enTens +
      ')(?:[ -](?:' +
      enUnits +
      '))?|' +
      enUnits +
      '|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|hundred|thousand',
    '(?:\\s+(?:hundred|thousand|million|a\\.?m\\.?|p\\.?m\\.?))?',
  ],
];
const edits = values.map(([word, suffix]) => {
  const value = '(?:' + word + ')' + suffix + '(?![\\p{L}\\p{N}_])';
  return new RegExp(
    '(?<![\\p{L}\\p{N}_])' +
      value +
      '[,.;:–—-]?\\s+(?:(?:hayır|yok|no)[, ]+)?(?:pardon|hayır|değil|daha doğrusu|sorry|no|i mean|make that|or rather|rather|actually)[,;:]?\\s+(?=' +
      value +
      ')',
    'giu',
  );
});

export function correctValues(text: string) {
  for (const edit of edits) text = text.replace(edit, '');
  return text;
}
