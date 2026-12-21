import { describe, expect, it } from 'vitest';
import {
  pressEnter,
  spokenCode,
  spokenList,
  spokenPunctuation,
} from '../src/main/cleanup/formatting';

describe('spoken code', () => {
  it.each([
    ['index nokta tsx dosyasını aç', 'index.tsx dosyasını aç'],
    ['open app dot ts and fix it', 'open app.ts and fix it'],
    ['package nokta jeyson dosyasını sil', 'package.json dosyasını sil'],
    ['src slash components slash button nokta tsx', 'src/components/button.tsx'],
    ['nokta env dosyasını ekle', '.env dosyasını ekle'],
    ['camel case user id değişkenini sil', 'userId değişkenini sil'],
    ['rename it to snake case created at', 'rename it to created_at'],
    ['pascal case user card olarak yaz', 'UserCard olarak yaz'],
    ['use constant case api base url for this', 'use API_BASE_URL for this'],
    ['ege at gmail nokta com adresine yaz', 'ege@gmail.com adresine yaz'],
    ['vercel nokta com adresini aç', 'vercel.com adresini aç'],
    ['npm install dash dash force çalıştır', 'npm install --force çalıştır'],
    ['ve slash veya', 've/veya'],
  ])('%s', (said, written) => expect(spokenCode(said)).toBe(written));

  it.each([
    'Bu noktada durup düşünelim.',
    'En önemli nokta güvenlik.',
    'Her nokta için bir satır ekle.',
    'In this case the user id is missing.',
  ])('leaves ordinary speech alone: %s', (text) => expect(spokenCode(text)).toBe(text));
});

describe('spoken punctuation', () => {
  it.each([
    ['Merhaba virgül nasılsın soru işareti', 'Merhaba, nasılsın?'],
    ['Kod hazır nokta. Testleri çalıştır.', 'Kod hazır. Testleri çalıştır.'],
    ['Şunları al iki nokta süt ve ekmek', 'Şunları al: süt ve ekmek'],
    ['Harika ünlem', 'Harika!'],
    ['It works exclamation point', 'It works!'],
    ['Call him tırnak aç boss tırnak kapat', 'Call him "boss"'],
    ['Listeyi güncelle parantez aç opsiyonel parantez kapat', 'Listeyi güncelle (opsiyonel)'],
    ['İlk satır. Yeni satır. İkinci satır.', 'İlk satır.\nİkinci satır.'],
    ['Dear Ali, new line, the report is ready.', 'Dear Ali\nthe report is ready.'],
  ])('%s', (said, written) => expect(spokenPunctuation(said)).toBe(written));

  it.each([
    'Sondaki soru işaretini kaldır.',
    'Remove the comma from the title.',
    'Bir virgül eksik.',
    'En önemli nokta güvenlik.',
    'Virgül yerine tire kullan.',
    'Bu yeni satır neden boş?',
    'Add a new line after the title.',
  ])('leaves a mark that is being talked about: %s', (text) =>
    expect(spokenPunctuation(text)).toBe(text),
  );
});

describe('spoken lists', () => {
  it.each([
    [
      'Yapılacaklar: birincisi testleri yaz, ikincisi hatayı düzelt, üçüncüsü PR aç.',
      'Yapılacaklar:\n1. Testleri yaz\n2. Hatayı düzelt\n3. PR aç',
    ],
    [
      'First, refactor the hook. Second, add a test. Third, open a pull request.',
      '1. Refactor the hook\n2. Add a test\n3. Open a pull request',
    ],
    ['I need one, milk, two, eggs, and three, bread.', 'I need\n1. Milk\n2. Eggs\n3. Bread'],
    [
      'First, run the tests. Second, fix the bug. Then tell me what changed.',
      '1. Run the tests\n2. Fix the bug\n\nThen tell me what changed.',
    ],
  ])('%s', (said, written) => expect(spokenList(said)).toBe(written));

  it.each([
    'The first time it failed, the second time it passed.',
    'One person came and two left.',
    'First, open the file.',
    'Bir dosya açtım, iki test yazdım.',
    'İlk olarak testleri çalıştır.',
  ])('leaves ordinary counting alone: %s', (text) => expect(spokenList(text)).toBe(text));
});

it('sends the message only when the take ends with press enter', () => {
  expect(pressEnter('Tamam, geliyorum. Press enter.')).toEqual({
    text: 'Tamam, geliyorum.',
    enter: true,
  });
  expect(pressEnter('Geliyorum enter’a bas')).toEqual({ text: 'Geliyorum.', enter: true });
  expect(pressEnter('Testler geçti, entera baz.')).toEqual({
    text: 'Testler geçti.',
    enter: true,
  });
  expect(pressEnter('Press enter to continue.')).toEqual({
    text: 'Press enter to continue.',
    enter: false,
  });
});
