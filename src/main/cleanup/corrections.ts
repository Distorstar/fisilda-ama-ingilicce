// A bare "no" or "değil" can be a real negation. Only resolve short cues
// between values from the same category. Prefer leaving an ambiguous edit visible.
const trWord =
  'sıfır|bir|[iİ]ki|üç|dört|beş|altı|yedi|sekiz|dokuz|on|yirmi|otuz|kırk|elli|altmış|yetmiş|seksen|doksan|yüz|bin|milyon|milyar';
const enWord =
  'zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion';
const trScale = 'yüz|bin|milyon|milyar';
const enScale = 'hundred|thousand|million|billion';
const digits = '\\d+(?:[.:,]\\d+)*';
const trNumber =
  '(?:' +
  digits +
  '(?:\\s+(?:' +
  trScale +
  '))*|(?:' +
  trWord +
  ')(?:\\s+(?:' +
  trWord +
  '))*)(?:\\s+buçuk(?:\\s+(?:' +
  trScale +
  '))*)?';
const trCase = '(?:[’\\x27]?(?:den|dan|ten|tan|de|da|te|ta|ye|ya|e|a))?';
const trCount =
  'tane|adet|kez|kere|defa|kat|buçuk|saat|dakika|saniye|gün|hafta|ay|yıl|kişi|sayfa|satır|kelime';
// "and" joins only after a scale word, so "two and three" stays two list items.
const enJoin = '(?:[ -]|(?<=' + enScale + ')\\s+and\\s+)';
const edge = '(?<![\\p{L}\\p{N}_])';
const end = '(?![\\p{L}\\p{N}_])';
// "5 bin" is one value: never start a match at the scale word after the digits.
const scaleAfterDigits = (scale: string) => '(?!(?<=\\d\\s+)(?:' + scale + ')' + end + ')';
// "milyon" and "million" alone are never a number: "yarım milyon", "a million", "sorry billion".
const trBare = '(?!milyon|milyar)';
const enBare = '(?!(?:' + enScale + ')' + end + ')';
const values: [string, string, string?, string?][] = [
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
  ['yüzde\\s+' + trNumber + '|%\\s?' + digits, trCase],
  [
    trNumber,
    trCase,
    // A match must not start inside a longer number ("yüz elli", "bir buçuk milyon").
    // "bu yüzden", "birden", "ondan" and "sıfırdan" are words, not the retracted number.
    '(?<!' +
      edge +
      '(?:' +
      trWord +
      '|buçuk|küsur|birkaç)\\s+)' +
      scaleAfterDigits(trScale) +
      trBare +
      '(?!(?:yüzden|birden|ondan|sıfırdan)' +
      end +
      ')',
    // "değil bir yönlendirme sorunu" uses the article, "değil bir saat" the number one.
    trBare + '(?!bir\\s+(?!(?:' + trCount + '|' + trWord + ')' + end + ')\\p{L})',
  ],
  [
    digits + '(?:\\s+(?:' + enScale + '))*|(?:' + enWord + ')(?:' + enJoin + '(?:' + enWord + '))*',
    '(?:\\s+(?:a\\.?m\\.?|p\\.?m\\.?))?',
    '(?<!' + edge + '(?:' + enWord + ')' + enJoin + ')' + enBare,
    enBare,
  ],
];
const edits = values.map(([word, suffix, notBefore = '', notAfter = '']) => {
  const value = '(?:' + word + ')' + suffix + '(?![\\p{L}\\p{N}_])';
  return new RegExp(
    edge +
      notBefore +
      value +
      '[,.;:–—-]?\\s+(?:(?:hayır|yok|no)[, ]+)?(?:pardon|hayır|değil|daha doğrusu|sorry|no(?!\\s+one(?![\\p{L}\\p{N}_]))|i mean|make that|or rather|rather|actually)[,;:]?\\s+' +
      notAfter +
      '(?=' +
      value +
      ')',
    'giu',
  );
});

export function correctValues(text: string) {
  for (const edit of edits) text = text.replace(edit, '');
  return text;
}
