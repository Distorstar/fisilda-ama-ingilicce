// A bare "no" or "değil" can be a real negation. Only resolve short cues
// between values from the same category. Prefer leaving an ambiguous edit visible.
const values = [
  [
    '(?:pazartesi|salı|çarşamba|perşembe|cuma|cumartesi|pazar)(?:ya|ye|a|e)?|bugün|yarın|dün',
    '(?:\\s+günü)?',
  ],
  ['monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tomorrow|yesterday', ''],
  [
    '(?:\\d+(?:[.:,]\\d+)*|bir|iki|üç|dört|beş|altı|yedi|sekiz|dokuz|on|yirmi|otuz|kırk|elli|altmış|yetmiş|seksen|doksan|yüz|bin)(?:[’\\x27]?(?:de|da|te|ta|e|a|ye|ya))?',
    '(?:\\s+(?:yüz|bin|milyon))?',
  ],
  [
    '\\d+(?:[.:,]\\d+)*|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|hundred|thousand',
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
