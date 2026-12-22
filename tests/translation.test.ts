import { describe, expect, it } from 'vitest';
import {
  quantities,
  reviewReason,
  reviewTranslation,
  translateSource,
  translationChunks,
} from '../src/main/ml/translation';
import { TRANSLATOR, type ReviewNote } from '../src/shared/types';
import { knownModel, readSettings } from '../src/main/validation';
describe('Turkish-first translation', () => {
  it('separates model roles and validates the setting', () => {
    expect(knownModel(TRANSLATOR)).toBe(true);
    expect(knownModel(TRANSLATOR, 'whisper')).toBe(false);
    expect(knownModel(TRANSLATOR, 'llm')).toBe(false);
    expect(() => readSettings({ translation: 'remote' })).toThrow();
    expect(readSettings({}).translation).toBe('direct');
  });
  it('does not let a short second instruction get swallowed by the first', async () => {
    const calls: string[] = [];
    const result = await translateSource('Kodu silme. İki tane test yaz.', async (part) => {
      calls.push(part);
      return part === 'İki tane test yaz.' ? 'Write two tests.' : "Don't delete the code.";
    });
    expect(calls).toEqual(['Kodu silme.', 'İki tane test yaz.']);
    expect(result).toBe("Don't delete the code. Write two tests.");
  });
  it('keeps output-format constraints separate from the other instructions', async () => {
    expect(
      await translateSource(
        'Çıktıyı yalnızca JSON olarak ver. Açıklama ekleme.',
        async () => "Don't add an explanation.",
      ),
    ).toBe("Return only JSON. Don't add an explanation.");
  });
  it('checks a negation in each sentence independently', async () => {
    let review = false;
    await translateSource(
      'Kodu silme. Dosyayı değiştirme.',
      async (part) => (part === 'Kodu silme.' ? "Don't delete the code." : 'Change the file.'),
      () => {
        review = true;
      },
    );
    expect(review).toBe(true);
    expect(
      reviewTranslation('Kodu değiştirmeden incele.', 'Review the code before changing it.'),
    ).toBe(true);
    expect(reviewTranslation('Sadece hataları listele.', 'List the errors.')).toBe(true);
    expect(reviewTranslation('Yirmi beş öneri hazırla.', 'Prepare 25 suggestions.')).toBe(false);
  });
  it('names the check that held a translation and the sentence pair', async () => {
    expect(reviewReason('Üç örnek ver.', 'Give me five examples.')).toBe('number');
    expect(reviewReason('Testi --dry-run ile başlat.', 'Run the test.')).toBe('literal');
    expect(reviewReason('Asla silme.', 'Delete it.')).toBe('negation-lost');
    expect(reviewReason('Sadece hataları listele.', 'List the errors.')).toBe('only');
    expect(reviewReason('Dosyayı sil.', 'Never delete the file.')).toBe('negation-added');
    expect(reviewReason('Sınırı artır.', 'Decrease the limit.')).toBe('reversed');
    expect(reviewReason('Testleri çalıştır ve açıkla.', 'Run the tests.')).toBe('step');
    const long = 'Bu metni daha kısa ve anlaşılır bir şekilde yeniden düzenle.';
    expect(long).toHaveLength(60);
    expect(reviewReason(long, 'Edit this.')).toBe('short');
    expect(reviewReason('Kodu incele.', 'Review the code.')).toBeUndefined();
    const notes: ReviewNote[] = [];
    await translateSource(
      'Kodu silme. Dosyayı değiştirme.',
      async (part) => (part === 'Kodu silme.' ? "Don't delete the code." : 'Change the file.'),
      (note) => notes.push(note),
    );
    expect(notes).toEqual([
      { reason: 'negation-lost', source: 'Dosyayı değiştirme.', output: 'Change the file.' },
    ]);
  });
  it.each([
    ['LLM cevabını stream et, token limitini aşma.', 'Streaming exceeds the token limit.'],
    ["Main branch'ine push etme.", 'Push to the main branch.'],
    ['Force push etme, önce bana sor.', 'Force push, ask me first.'],
    ['Bu dosyaya dokunma.', 'Touch this file.'],
    ['Testleri eklemeyi unutma.', 'Forget to add the tests.'],
  ])('holds a prohibition that came out as an order: %s', (source, english) => {
    expect(reviewReason(source, english)).toBe('negation-lost');
  });
  it.each([
    ["Main branch'ine push etme.", "Don't push to the main branch."],
    ['Token limitini aşma.', 'Stay within the token limit without exceeding it.'],
    ['Deploy etme işlemi uzun sürüyor.', 'The deployment takes a long time.'],
    ['İşletme sayfasını düzelt.', 'Fix the business page.'],
    ['Yönetme.', 'Managing.'],
  ])('accepts %s', (source, english) => {
    expect(reviewReason(source, english)).toBeUndefined();
  });
  it('reports each flagged sentence of every paragraph', async () => {
    const notes: ReviewNote[] = [];
    await translateSource(
      'Üç örnek ver.\n\nSınırı artır.',
      async (part) => (part === 'Üç örnek ver.' ? 'Give me five examples.' : 'Decrease the limit.'),
      (note) => notes.push(note),
    );
    expect(notes.map((note) => [note.reason, note.source])).toEqual([
      ['number', 'Üç örnek ver.'],
      ['reversed', 'Sınırı artır.'],
    ]);
  });
  it('does not take "else" for a kept prohibition', async () => {
    let review = false;
    await translateSource(
      'Sadece kodu ver. Başka bir şey yazma.',
      async (part) =>
        part === 'Sadece kodu ver.' ? 'Just give the code.' : 'Write something else.',
      () => {
        review = true;
      },
    );
    expect(review).toBe(true);
  });
  it('keeps the whole passage without oversized inputs', () => {
    const text = 'Bu metni kısalt ve yeniden yaz. '.repeat(72).trim();
    const parts = translationChunks(text);
    expect(parts.every((x) => x.length <= 360)).toBe(true);
    expect(parts.join(' ')).toBe(text);
    expect(() => translationChunks('a'.repeat(5000))).toThrow();
  });
  it('recognizes speech equivalents of times and numbers', () => {
    expect(reviewTranslation("Çarşamba saat 3'e al.", 'Move it to Wednesday at 3:00.')).toBe(false);
    expect(reviewTranslation('Bir plan hazırla.', 'Prepare a plan.')).toBe(false);
    expect(reviewTranslation('5 öneri ver.', 'Give me five suggestions.')).toBe(false);
  });
  it('holds suspicious translations for review', () => {
    expect(reviewTranslation("Çarşamba saat 3'e al.", 'Move it to Wednesday.')).toBe(true);
    expect(reviewTranslation('Üç örnek ver.', 'Give me five examples.')).toBe(true);
    expect(reviewTranslation('Asla silme.', 'Delete it.')).toBe(true);
    expect(reviewTranslation('Testi --dry-run ile başlat.', 'Run the test.')).toBe(true);
  });
  it.each([
    ['Bu kod çalışmıyor, düzelt.', "This code doesn't work, fix it."],
    ['Testleri eklemeyi unutma.', "Don't forget to add the tests."],
    ['Anlamadım, tekrar açıkla.', "I didn't understand, explain again."],
    ['Kullanıcı giriş yapamıyor.', "The user can't log in."],
    ['Sayfa açılmıyor.', "The page doesn't open."],
    ['Hata vermesin.', "It shouldn't throw an error."],
    ['Dosyaya dokunma.', "Don't touch the file."],
    ['Kodu commit etme.', "Don't commit the code."],
    ['Bilgi uydurma.', 'Do not make up information.'],
    ['Neden çalışmadığını açıkla.', "Explain why it doesn't work."],
    ['Hata yok.', "There isn't an error."],
    ['Hatasız çalışsın.', 'It should work without errors.'],
    ['Silme işlemini test et.', 'Test the delete operation.'],
    ['Yazma iznini kontrol et.', 'Check the write permission.'],
    ['Kullanma kılavuzunu yaz.', 'Write the user manual.'],
    ['Sadece başlığı değiştir.', 'Simply change the title.'],
    ['3 dosyada 5 hata bul.', 'Find 5 errors in 3 files.'],
    ['İki dosyada üç hata bul.', 'Find three errors in two files.'],
    ["Saat 3'te 20 kişilik toplantı ayarla.", 'Set up a meeting for 20 people at 3.'],
    ['Saat üçte buluşalım.', "Let's meet at three o'clock."],
    ['İlk üçünü listele.', 'List the first three.'],
    ['Metni ikiye böl.', 'Split the text in two.'],
    ['İki yüz satır yaz.', 'Write 200 lines.'],
    ['İki yüz elli kelimeyle yaz.', 'Write in 250 words.'],
    ['Bin kayıt oluştur.', 'Create 1000 records.'],
    ['Bin kelimelik bir yazı yaz.', 'Write a 1000-word article.'],
    ['İki bin beş yüz kelime yaz.', 'Write 2,500 words.'],
    ['5000 kayıt getir.', 'Fetch 5,000 records.'],
    ['5.000 kayıt getir.', 'Fetch 5,000 records.'],
    ['Yüz satır yaz.', 'Write a hundred lines.'],
    ['Saat 15:30 için hatırlatma kur.', 'Set a reminder for 3:30 p.m.'],
    ['Başlığın altı çizili olsun.', 'The title should be underlined.'],
    ['Başlığın altına ekle.', 'Add it under the title.'],
    ['Her iki dosyayı da incele.', 'Review both files.'],
    ['Yüz tanıma özelliği ekle.', 'Add a face recognition feature.'],
    ['Onu sil.', 'Delete it.'],
    ['Bu bir deneme.', 'This is a test.'],
    ['Silme o dosyayı.', "Don't delete that file."],
    ['Yapma bunu.', "Don't do this."],
    ['Bunu yapma artık.', "Don't do this anymore."],
    ['Değiştirme o satırı.', "Don't change that line."],
    ['Yorum ekleme koda.', "Don't add comments to the code."],
    ['Şunu yapma ya.', "Don't do that."],
    ['Kodu silme tamam mı?', "Don't delete the code, okay?"],
    ['Bunun için altı test yaz.', 'Write six tests for this.'],
    ['Bugün altı dosya ekle.', 'Add six files today.'],
    ['Bütün altı dosyayı sil.', 'Delete all six files.'],
    ['Yirmi altı çizgi çiz.', 'Draw 26 lines.'],
    ['Gülen bir yüz ekle.', 'Add a smiling face.'],
    ['Bir yüz tanıma sistemi yaz.', 'Write a face recognition system.'],
    ['Öğrenme oranını 0.001 yap.', 'Set the learning rate to 0.001.'],
    ['Öğrenme oranını 0,001 yap.', 'Set the learning rate to 0,001.'],
    ['Opaklığı 0.125 yap.', 'Set the opacity to 0.125.'],
    ['1.234,56 TL öde.', 'Pay 1,234.56 TL.'],
    ['3 bin kayıt getir.', 'Fetch three thousand records.'],
    ['3 bin kayıt getir.', 'Fetch 3 thousand records.'],
    ['10 bin kayıt getir.', 'Fetch 10,000 records.'],
    ['1 milyon kayıt getir.', 'Fetch one million records.'],
    ['2 milyar parametreli model kullan.', 'Use a model with two billion parameters.'],
    ['Yüz ile iki yüz kelime arasında yaz.', 'Write between one hundred and two hundred words.'],
    ['On tane beş kelimelik cümle yaz.', 'Write ten five-word sentences.'],
    ['Değilse bana haber ver.', 'Otherwise let me know.'],
    ['Silme hata veriyor.', 'Delete is throwing an error.'],
    ['Değilse hata fırlat.', 'Else throw an error.'],
    ['Başka bir şey ekleme.', "Don't add anything else."],
    ['Saat 13:00 için bir hatırlatma kur.', 'Set a reminder for 13:00.'],
    ["Saat 13:00'te bir toplantı ayarla.", 'Set up a meeting at 1 p.m.'],
    ['Yarın saat 13:00 gibi bir e-posta gönder.', 'Send an email tomorrow around 1 p.m.'],
    ['1 dosyada bir hata bul.', 'Find an error in 1 file.'],
    ['5.000 kayıt getir.', 'Fetch 5.000 records.'],
    ['10.000 TL bütçe ayır.', 'Allocate a budget of 10.000 TL.'],
    ['1.234,56 TL öde.', 'Pay 1.234,56 TL.'],
    ['Pi sayısını 3.141 olarak al.', 'Take pi as 3.141.'],
    ['Bunun için altı yüz kelime yaz.', 'Write six hundred words for this.'],
    ['Bunun için altı yüz kelime yaz.', 'Write 600 words for this.'],
    ['Bugün altı bin kayıt ekle.', 'Add 6,000 records today.'],
    ['Kodun altı yüz satırını sil.', 'Delete 600 lines of the code.'],
    ['Doğru değilse düzelt.', 'Otherwise fix it.'],
    ['Değilse silme.', "Otherwise don't delete."],
    [
      'Hata varsa düzelt, değilse bir şey yapma.',
      'Fix it if there is an error, otherwise do nothing.',
    ],
    ['Hiç değilse testleri çalıştır.', 'At least run the tests.'],
    ['Hiç değilse testleri çalıştır.', 'At the very least, run the tests.'],
    ['Hiç değilse bir örnek ver.', 'At least give an example.'],
    ['Hiç değilse README dosyasını güncelle.', 'At least update the README file.'],
    ['Kodu sildin, değil mi?', "You deleted the code, didn't you?"],
    ['Kodu sildin, değil mi?', 'You deleted the code, right?'],
    ['Kodu sildin, değil mi?', "Didn't you delete the code?"],
    ['Kodu sildin değil mi', 'You deleted the code, right?'],
    ['Kodu sildin, öyle değil mi?', 'You deleted the code, right?'],
    ['Kodu sildin, öyle değil mi?', "You deleted the code, isn't that right?"],
    ['Bu kod doğru değil mi?', "Isn't this code correct?"],
    ['Bu kod doğru değil mi?', 'This code is correct, right?'],
    ['Bu doğru değil, değil mi?', "This isn't correct, is it?"],
    ['Kodu silmedin, değil mi?', "You didn't delete the code, did you?"],
    ['Python daha kolay değil mi?', "Isn't Python easier?"],
    ['Senin kodun doğru değil mi?', "Isn't your code correct?"],
    ['Her şey hazır değil mi?', "Isn't everything ready?"],
    ['Bu durumda Python daha kolay değil mi?', "In this case, isn't Python easier?"],
    ['Kodu sildin, değil mi?', "You deleted the code, isn't that the case?"],
    ['Kodu silme, değil mi?', "Don't delete the code, right?"],
  ])('passes the faithful translation of %s', (source, english) => {
    expect(reviewTranslation(source, english)).toBe(false);
  });
  it.each([
    ['İki yüz satır yaz.', 'Write two lines.'],
    ['3 dosyada 5 hata bul.', 'Find 5 errors in 4 files.'],
    ['3 dosyada 5 hata bul.', 'Find 5 errors.'],
    ['İki yüz elli kelimeyle yaz.', 'Write in 215 words.'],
    ['Saat üçte buluşalım.', "Let's meet at five o'clock."],
    ['İki örnek ver.', 'Give examples.'],
    ['Örnek ver.', 'Give two examples.'],
    ['Bin kelime yaz.', 'Write 100 words.'],
    ['5.000 kayıt getir.', 'Fetch 5 records.'],
    ['Kodu incele.', "Don't review the code."],
    ['Kodu çalıştır.', "Don't run the code."],
    ['Bir açıklama ekle.', "Don't add an explanation."],
    ['Dosyayı sil.', 'Never delete the file.'],
    ['Kodu silme ve testleri çalıştır.', 'Delete the code and run the tests.'],
    ['Dosyaları silmeyin.', 'Delete the files.'],
    ['Bu doğru değil.', 'This is correct.'],
    ['Silme o dosyayı.', 'Delete that file.'],
    ['Yapma bunu.', 'Do this.'],
    ['Değiştirme o satırı.', 'Change that line.'],
    ['Kullanma o kütüphaneyi.', 'Use that library.'],
    ['Kodu silme sadece testleri çalıştır.', 'Delete the code, just run the tests.'],
    ['Kodu silme hemen testleri çalıştır.', 'Delete the code and run the tests right away.'],
    ['Dosyayı silme de yedekle.', 'Delete the file and back it up.'],
    ['Kodu silme tamam mı?', 'Delete the code, okay?'],
    ['Kodu silme…', 'Delete the code…'],
    ['Kodu silme - sadece incele.', 'Delete the code - just review it.'],
    ['Kodu silme (lütfen).', 'Delete the code (please).'],
    ['Bunun için altı test yaz.', 'Write seven tests for this.'],
    ["Saat 13:00'te toplantı ayarla.", 'Set up a meeting.'],
    ['Başka bir şey ekleme.', 'Add something else.'],
    ['Sadece kodu ver, başka bir şey yazma.', 'Just give the code, write something else.'],
    ['Başka hiçbir şeyi değiştirme.', 'Change everything else.'],
    ['Kodu silme, yoksa proje bozulur.', 'Delete the code, otherwise the project will break.'],
    ['Asla else kullanma.', 'Always use else.'],
    ['Saat 01:00 için hatırlatma kur.', 'Set a reminder.'],
    ['İki örnek ver.', 'Give one example.'],
    ['Öğrenme oranını 0.001 yap.', 'Set the learning rate to 0.01.'],
    ['Bunun için altı yüz kelime yaz.', 'Write six words for this.'],
    ['Açıklama yazma direkt kodu ver.', 'Write an explanation, give the code directly.'],
    ['Kodu silme çünkü lazım.', 'Delete the code because it is needed.'],
    ['Kodu silme yoksa bozulur.', 'Delete the code or it will break.'],
    ['Dosyayı silme onun yerine taşı.', 'Delete the file, move it instead.'],
    ['Kod yazma önce planla.', 'Write code, plan first.'],
    ['Kütüphane kullanma kendin yaz.', 'Use a library, write it yourself.'],
    ['Değilse silme.', 'Otherwise delete.'],
    [
      'Hata varsa düzelt, değilse bir şey yapma.',
      'Fix it if there is an error, otherwise do something.',
    ],
    [
      'Test geçiyorsa commit et, değilse hiçbir şeyi değiştirme.',
      'If the test passes commit, otherwise change everything.',
    ],
    ['Değilse kodu değiştirmeden açıkla.', 'Otherwise explain by changing the code.'],
    [
      'Hata varsa düzelt, değilse kodu değiştirme.',
      'Fix it if there is an error, or else change the code.',
    ],
    ['Uygun değilse başka bir şey ekleme.', 'If it is unsuitable, add something else.'],
    ['Hiç değilse bunu silme.', 'At least delete this.'],
    ['Hiç değilse testleri çalıştır.', "At least don't run the tests."],
    ['Hiç değilse testleri çalıştır.', "Don't even run the tests."],
    ['Hiç değilse bir örnek ver.', 'Do not give an example at least.'],
    ['Bu doğru değil, değil mi?', 'This is correct, right?'],
    ['Bu doğru değil, değil mi?', "This is correct, isn't it?"],
    ['Bu doğru değil, değil mi?', "Isn't this correct?"],
    ['Kodu sildin, değil mi?', "You didn't delete the code, did you?"],
    ['Dosya boş değil mi kontrol et.', 'Check if the file is empty.'],
    ['Bu doğru değil, değil mi?', "This is correct, isn't that the case?"],
    ['Kodu silme, değil mi?', 'Delete the code, right?'],
    ['Python daha kolay değil mi?', "Isn't Python easier? Don't use it."],
  ])('holds %s -> %s for review', (source, english) => {
    expect(reviewTranslation(source, english)).toBe(true);
  });
  it('names a negation added to "hiç değilse"', () => {
    expect(reviewReason('Hiç değilse testleri çalıştır.', "At least don't run the tests.")).toBe(
      'negation-added',
    );
    expect(reviewReason('Hiç değilse bunu silme.', "At least don't delete this.")).toBeUndefined();
  });
  it('reads "değil mi" as a tag question, not a negation', () => {
    expect(reviewReason('Kodu sildin, değil mi?', 'You deleted the code, right?')).toBeUndefined();
    expect(reviewReason('Bu doğru değil, değil mi?', 'This is correct, right?')).toBe(
      'negation-lost',
    );
    expect(reviewReason('Kodu sildin, değil mi?', "You didn't delete the code, did you?")).toBe(
      'negation-added',
    );
    expect(reviewReason('Python daha kolay değil mi?', "Isn't Python easier?")).toBeUndefined();
    expect(reviewReason('Kodu silme, değil mi?', 'Delete the code, right?')).toBe('negation-lost');
  });
  it('composes spoken numbers into values', () => {
    expect(quantities('iki yüz elli', 'tr').required).toEqual(['250']);
    expect(quantities('two hundred and fifty', 'en').required).toEqual(['250']);
    expect(quantities('one hundred and fifty', 'en').required).toEqual(['150']);
    expect(quantities('iki bin beş yüz', 'tr').required).toEqual(['2500']);
    expect(quantities('iki üç', 'tr').required).toEqual(['2', '3']);
    expect(quantities('yirmi beş', 'tr').required).toEqual(['25']);
    expect(quantities('yüz', 'tr')).toEqual({ required: [], optional: ['100'] });
    expect(quantities('üçte ikiye beşini', 'tr')).toEqual({
      required: [],
      optional: ['3', '2', '5'],
    });
    expect(quantities('onu ona altına yüzde beşinci', 'tr')).toEqual({
      required: [],
      optional: [],
    });
    expect(quantities('2,000', 'en').required).toEqual(['2000']);
    expect(quantities('1.000', 'tr').required).toEqual(['1000']);
    expect(quantities('Bunun için altı test yaz.', 'tr')).toEqual({
      required: [],
      optional: ['6'],
    });
    expect(quantities('yirmi altı çizgi', 'tr').required).toEqual(['26']);
    expect(quantities('Gülen bir yüz ekle.', 'tr')).toEqual({ required: [], optional: ['100'] });
    expect(quantities('Bir yüz elli kelimelik özet yaz.', 'tr').required).toEqual(['150']);
    expect(quantities('0.001', 'tr').required).toEqual(['0.001']);
    expect(quantities('0,125', 'en').required).toEqual(['0.125']);
    expect(quantities('1.234,56', 'tr').required).toEqual(['1234.56']);
    expect(quantities('3 bin', 'tr')).toEqual({ required: ['3000'], optional: [] });
    expect(quantities('1,5 milyon', 'tr').required).toEqual(['1500000']);
    expect(quantities('3 bin beş yüz', 'tr').required).toEqual(['3500']);
    expect(quantities('between one hundred and two hundred', 'en').required).toEqual([
      '100',
      '200',
    ]);
    expect(quantities('one thousand and two thousand', 'en').required).toEqual(['1000', '2000']);
    expect(quantities('two thousand and twenty four', 'en').required).toEqual(['2024']);
    expect(quantities('Write ten five-word sentences.', 'en').required).toEqual(['10', '5']);
    expect(quantities('Call the constructor twice.', 'en')).toEqual({
      required: [],
      optional: ['2'],
    });
  });
  it('uses list items only in the context of a summary', async () => {
    const stub = async () => 'Summarize this report in five articles.';
    expect(await translateSource('Bu raporu 5 maddede özetle.', stub)).toBe(
      'Summarize this report in five bullet points.',
    );
    expect(await translateSource('Beş makale yaz.', stub)).toBe(await stub());
    await expect(translateSource('Merhaba', async () => '')).rejects.toThrow();
  });
});
