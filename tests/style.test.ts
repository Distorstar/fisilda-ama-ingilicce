import { describe, it, expect } from 'vitest';
import {
  deterministicSmartCleanup as clean,
  validateCleanedOutput,
} from '../src/main/cleanup/smartCleanup';
import { polite } from '../src/main/cleanup/style';
const tr = { targetLanguage: 'turkish' } as const;
const en = { targetLanguage: 'english' } as const;
describe('Spoken corrections', () => {
  it.each([
    ['Bana 3 pardon 5 farklı öneri ver.', 'Bana 5 farklı öneri ver.'],
    ["Toplantıyı salı değil çarşamba günü saat 3'e al.", "Toplantıyı çarşamba günü saat 3'e al."],
    ['Bu raporu üç değil beş maddede özetle.', 'Bu raporu beş maddede özetle.'],
    ['Toplantıyı 12 Mayıs değil 14 Mayıs olarak ayarla.', 'Toplantıyı 14 Mayıs olarak ayarla.'],
    ['Yirmi üç değil otuz beş kayıt göster.', 'Otuz beş kayıt göster.'],
    ['İki pardon dört kayıt göster.', 'Dört kayıt göster.'],
    ['Rengi kırmızı değil mavi yap.', 'Rengi mavi yap.'],
    [
      'Testleri yaz. Hepsini kaldır. Son cümleyi sil, testleri çalıştır.',
      'Testleri yaz. Testleri çalıştır.',
    ],
    ['ııı iki yüz, pardon üç yüz satır yaz', 'Üç yüz satır yaz.'],
    ['Saat ikide hayır üçte görüşelim', 'Saat üçte görüşelim.'],
    ['Bu doğru değil, kodu silme.', 'Bu doğru değil, kodu silme.'],
    ['tek tek açıkla ve 2 2 yaz', 'Tek tek açıkla ve 2 2 yaz.'],
    ['yüz elli değil iki yüz satır', 'İki yüz satır.'],
    ['İki yüz elli pardon üç yüz elli kayıt', 'Üç yüz elli kayıt.'],
    ['bin beş yüz değil iki bin kelime yaz', 'İki bin kelime yaz.'],
    ['üç yüz elli bin değil dört yüz bin', 'Dört yüz bin.'],
    ['yüzde yirmi değil yüzde otuz indirim yap', 'Yüzde otuz indirim yap.'],
    ['Saat üç buçuk değil dört buçuk olsun', 'Saat dört buçuk olsun.'],
    ['Hata 404 değil bir yönlendirme sorunu', 'Hata 404 değil bir yönlendirme sorunu.'],
    ['Üç değil bir tane yaz', 'Bir tane yaz.'],
    ['Bu bir hata değil bir özellik', 'Bu bir hata değil bir özellik.'],
    ['5 bin değil 6 bin kelime yaz', '6 bin kelime yaz.'],
    ['2 milyon değil 3 milyon kullanıcı', '3 milyon kullanıcı.'],
    ['Fiyat 100 bin değil 150 bin lira olsun', 'Fiyat 150 bin lira olsun.'],
    ['1.5 milyar değil 2 milyar dolar', '2 milyar dolar.'],
    ['iki milyon değil bir milyon kullanıcı', 'Bir milyon kullanıcı.'],
    ['Yirmi değil bir milyar dolar', 'Bir milyar dolar.'],
    ['üç değil bir iki tane yaz', 'Bir iki tane yaz.'],
    ['Sorun bu yüzden değil ondan kaynaklanıyor', 'Sorun bu yüzden değil ondan kaynaklanıyor.'],
    ['Bu yüzden değil birden oldu', 'Bu yüzden değil birden oldu.'],
    ["5'ten değil 6'dan başla", "6'dan başla."],
    ['beşten değil ondan başla', 'Ondan başla.'],
    ['bir buçuk milyon değil iki milyon kullanıcı', 'İki milyon kullanıcı.'],
    ['Bütçe bir buçuk milyon değil iki milyon lira olsun', 'Bütçe iki milyon lira olsun.'],
    ['Bütçe üç buçuk milyar pardon dört milyar dolar', 'Bütçe dört milyar dolar.'],
    ['2 buçuk milyon değil 3 milyon', '3 milyon.'],
    ['iki küsur milyon değil üç milyon', 'İki küsur milyon değil üç milyon.'],
    ['yarım milyon değil bir milyon kullanıcı', 'Yarım milyon değil bir milyon kullanıcı.'],
    ['birkaç yüz değil iki yüz satır', 'Birkaç yüz değil iki yüz satır.'],
    ['iki milyon değil milyar dolar', 'İki milyon değil milyar dolar.'],
    ['iki yüz değil bin satır', 'Bin satır.'],
    [
      'Bilgi ondan değil, iki farklı kaynaktan geldi',
      'Bilgi ondan değil, iki farklı kaynaktan geldi.',
    ],
    ['Bunu ondan değil, iki kişiden öğrendim', 'Bunu ondan değil, iki kişiden öğrendim.'],
    [
      'Sıfırdan değil, iki hafta önceki sürümden başla',
      'Sıfırdan değil, iki hafta önceki sürümden başla.',
    ],
    ['Beş değil bir saat sonra ara', 'Bir saat sonra ara.'],
    ['İki değil bir gün bekle', 'Bir gün bekle.'],
    ['Toplantı iki değil bir saat sürecek', 'Toplantı bir saat sürecek.'],
  ])('%s', (a, b) => expect(clean(a, tr)).toBe(b));
  it.each([
    ['Give me 3, sorry 5 different suggestions.', 'Give me 5 different suggestions.'],
    ['Use 2, I mean 3, make that 4 examples', 'Use 4 examples.'],
    ['Run tests. Delete the output. Scratch that, keep it.', 'Run tests. Keep it.'],
    ['Do you know the answer?', 'Do you know the answer?'],
    ['There are no errors.', 'There are no errors.'],
    ['Write one hundred and fifty, sorry two hundred lines.', 'Write two hundred lines.'],
    ['After version 2 no one could log in.', 'After version 2 no one could log in.'],
    ['At five no one was in the office.', 'At five no one was in the office.'],
    ['We have 3 no 4 servers.', 'We have 4 servers.'],
    ['5 million, sorry 6 million users.', '6 million users.'],
    ['We need 3 thousand, I mean 4 thousand rows.', 'We need 4 thousand rows.'],
    ['Pages two and three, sorry four.', 'Pages two and four.'],
    ['Use options one and two, I mean three.', 'Use options one and three.'],
    ['Items three and four, no, five are broken.', 'Items three and five are broken.'],
    ['two thousand and five, sorry two thousand and six', 'Two thousand and six.'],
    ['a million, sorry two million', 'A million, sorry two million.'],
    [
      'two and a half million, sorry three million users',
      'Two and a half million, sorry three million users.',
    ],
    ['half a million, sorry one million', 'Half a million, sorry one million.'],
    ['a few hundred, sorry two hundred lines', 'A few hundred, sorry two hundred lines.'],
    ['two million, sorry billion users', 'Two million, sorry billion users.'],
    ['I have a two, sorry three bedroom flat.', 'I have a three bedroom flat.'],
  ])('%s', (a, b) => expect(clean(a, en)).toBe(b));
  it('preserves correction cues and spoken alternatives when disabled', () => {
    expect(clean('Use three, I mean, five.', { ...en, selfCorrections: false })).toBe(
      'Use three, I mean, five.',
    );
  });
  it('allows disabling correction resolution', () =>
    expect(clean('3 pardon 5 örnek ver', { ...tr, selfCorrections: false })).toBe(
      '3 pardon 5 örnek ver.',
    ));
});
describe('Style and fidelity', () => {
  it.each([
    ['prompt', 'Review the API.'],
    ['formal', 'Please review the API.'],
    ['casual', 'Can you review the API?'],
    ['natural', 'Could you please review the API?'],
  ] as const)('%s', (tone, want) =>
    expect(clean('Could you please review the api?', { ...en, tone })).toBe(want),
  );
  it('preserves questions and constraints', () =>
    expect(clean('Can you tell if this works? Do not delete it.', { ...en, tone: 'prompt' })).toBe(
      'Can you tell if this works? Do not delete it.',
    ));
  it('uses Turkish imperatives', () =>
    expect(clean('Lütfen bu kodu inceleyin.', { ...tr, tone: 'prompt' })).toBe('Bu kodu incele.'));
  it.each([
    'Test coverage is low.',
    'Build times are too slow.',
    'Design review is tomorrow.',
    'Update: the server is down.',
    'Build failed last night.',
    'Build failed with errors.',
    'Test failed during deployment.',
    'Test passed locally.',
    'Build failed with exit code 1.',
    'Build failed to compile.',
    'Build completed without errors.',
  ])('keeps the statement %s', (text) => {
    expect(clean(text, { ...en, tone: 'formal' })).toBe(text);
    expect(clean(text, { ...en, tone: 'casual' })).toBe(text);
  });
  it.each([
    ['Check if it is working.', 'Please check if it is working.'],
    ['Make sure it is correct.', 'Please make sure it is correct.'],
    ['Explain what is wrong.', 'Please explain what is wrong.'],
    ['Remove unused imports.', 'Please remove unused imports.'],
    ['Add seed data.', 'Please add seed data.'],
    ['Fix failed tests.', 'Please fix failed tests.'],
    ['Write detailed documentation.', 'Please write detailed documentation.'],
    ['Update outdated dependencies.', 'Please update outdated dependencies.'],
    ['Use red buttons.', 'Please use red buttons.'],
    ['Write tests for failed cases.', 'Please write tests for failed cases.'],
    ['Write detailed weekly reports.', 'Please write detailed weekly reports.'],
    ['Help Ahmed with the report.', 'Please help Ahmed with the report.'],
    ['Add Fred to the list.', 'Please add Fred to the list.'],
  ])('formal request %s', (text, want) =>
    expect(clean(text, { ...en, tone: 'formal' })).toBe(want),
  );
  it.each([
    ['Could you please remove unused imports?', 'Remove unused imports.'],
    [
      'Could you remove unused imports and fix failed tests?',
      'Remove unused imports and fix failed tests.',
    ],
    ['Can you add seed data?', 'Add seed data.'],
    ['Can you improve speed?', 'Improve speed.'],
    ['Can you check everything is working?', 'Check everything is working.'],
    ['Could you list files changed in this PR?', 'List files changed in this PR.'],
    ['Could you show files changed in the last commit?', 'Show files changed in the last commit.'],
  ])('prompt request %s', (text, want) =>
    expect(clean(text, { ...en, tone: 'prompt' })).toBe(want),
  );
  it.each([
    ['formal', 'Um, fix the login bug.', 'Please fix the login bug.'],
    ['formal', 'Uh, review the API.', 'Please review the API.'],
    ['formal', 'Er, fix the login bug.', 'Please fix the login bug.'],
    ['formal', 'Um, uh, fix the login bug.', 'Please fix the login bug.'],
    ['formal', 'Um... fix the login bug.', 'Please fix the login bug.'],
    [
      'formal',
      'Review the code. Er, fix the login bug.',
      'Please review the code. Please fix the login bug.',
    ],
    ['formal', 'Um, build failed.', 'Build failed.'],
    ['formal', 'ER, ICU and OR beds are full.', 'ER, ICU and OR beds are full.'],
    ['casual', 'Um, fix the login bug.', 'Can you fix the login bug?'],
    ['prompt', 'Uh, could you review the API?', 'Review the API.'],
  ] as const)('%s tone after a leading filler: %s', (tone, text, want) =>
    expect(clean(text, { ...en, tone })).toBe(want),
  );
  it.each([
    ['Iıı, testleri çalıştır.', 'Lütfen testleri çalıştırın.'],
    ['Eee, kodu incele.', 'Lütfen kodu inceleyin.'],
    ['Er, komutanına rapor verdi.', 'Er, komutanına rapor verdi.'],
  ])('formal Turkish after a leading filler: %s', (text, want) =>
    expect(clean(text, { ...tr, tone: 'formal' })).toBe(want),
  );
  it('tells short statements from requests', () => {
    expect(clean('Build failed.', { ...en, tone: 'formal' })).toBe('Build failed.');
    expect(clean('Test passed.', { ...en, tone: 'casual' })).toBe('Test passed.');
    expect(clean('Remove unused imports.', { ...en, tone: 'casual' })).toBe(
      'Can you remove unused imports?',
    );
  });
  it.each([
    ['Bana bir örnek ver.', 'Lütfen bana bir örnek verin.'],
    ['Raporu yaz ve gönder.', 'Lütfen raporu yazın ve gönderin.'],
    ["Ali'ye raporu gönder.", "Lütfen Ali'ye raporu gönderin."],
    ['Bu fonksiyonu refactor et.', 'Lütfen bu fonksiyonu refactor edin.'],
    ['Testleri çalıştır.', 'Lütfen testleri çalıştırın.'],
    ['Tatil planı bu yaz.', 'Tatil planı bu yaz.'],
    ["Ahmet Bey'e raporu gönder.", "Lütfen Ahmet Bey'e raporu gönderin."],
    ["Ayşe Hanım'a toplantı notlarını gönder.", "Lütfen Ayşe Hanım'a toplantı notlarını gönderin."],
    ['Ahmet, raporu gönder.', 'Lütfen Ahmet, raporu gönderin.'],
    ['docker imajını oluştur.', 'Lütfen Docker imajını oluşturun.'],
    ['Dosyayı indir ve aç.', 'Lütfen dosyayı indirin ve açın.'],
    ['Paketi kur ve testleri çalıştır.', 'Lütfen paketi kurun ve testleri çalıştırın.'],
    ['Kodu kopyala, yapıştır ve kaydet.', 'Lütfen kodu kopyalayın, yapıştırın ve kaydedin.'],
    ['Önce yedek al, sonra sil.', 'Lütfen önce yedek alın, sonra silin.'],
    ['Yaz ve kış lastiklerini karşılaştır.', 'Lütfen yaz ve kış lastiklerini karşılaştırın.'],
    ['Menüde tavuk ve et.', 'Menüde tavuk ve et.'],
    ['Et ve süt fiyatlarını karşılaştır.', 'Lütfen et ve süt fiyatlarını karşılaştırın.'],
    ["Raporu GitHub'a yükle.", "Lütfen raporu GitHub'a yükleyin."],
    ['Önce, raporu yaz.', 'Lütfen önce, raporu yazın.'],
    ["Raporu Ahmet'e gönder.", "Lütfen raporu Ahmet'e gönderin."],
    ['Bu Excel dosyasını aç.', 'Lütfen bu Excel dosyasını açın.'],
    ['Bu Python kodunu incele.', 'Lütfen bu Python kodunu inceleyin.'],
    ["Bunu Ahmet Bey'e gönder.", "Lütfen bunu Ahmet Bey'e gönderin."],
    ['Teşekkürler Öner.', 'Teşekkürler Öner.'],
    ['Ahmet Bey, raporu gönder.', 'Lütfen Ahmet Bey, raporu gönderin.'],
    ['Ayşe Hanım, raporu gönder.', 'Lütfen Ayşe Hanım, raporu gönderin.'],
    ['Müdür Bey, raporu inceleyin.', 'Lütfen Müdür Bey, raporu inceleyin.'],
    ['Ahmet bey, raporu gönder.', 'Lütfen Ahmet bey, raporu gönderin.'],
    ['Kontrol et.', 'Lütfen kontrol edin.'],
    ['Yedek al.', 'Lütfen yedek alın.'],
    ['Al, oku ve gönder.', 'Lütfen alın, okuyun ve gönderin.'],
    ['Kodu düzenle ve kaydet.', 'Lütfen kodu düzenleyin ve kaydedin.'],
    ['Dosyayı aç, düzenle ve kaydet.', 'Lütfen dosyayı açın, düzenleyin ve kaydedin.'],
    ['Dosyayı kopyala veya sil.', 'Lütfen dosyayı kopyalayın veya silin.'],
    ['Dosyayı taşı ya da sil.', 'Lütfen dosyayı taşıyın ya da silin.'],
    ['Kodu derle ve çalıştır.', 'Lütfen kodu derleyin ve çalıştırın.'],
    ['Bu kodu gözden geçir ve düzelt.', 'Lütfen bu kodu gözden geçirin ve düzeltin.'],
    ['Yaz veya kış lastiklerini karşılaştır.', 'Lütfen yaz veya kış lastiklerini karşılaştırın.'],
    ['Bu senin iletin.', 'Bu senin iletin.'],
    ['İngilizceye çevir.', 'Lütfen İngilizceye çevirin.'],
    ['Türkçe bir özet yaz.', 'Lütfen Türkçe bir özet yazın.'],
    ['Test et.', 'Lütfen test edin.'],
    ['Fix et.', 'Lütfen fix edin.'],
    ['Python ile bir script yaz', 'Python ile bir script yazın.'],
    ['Slack kanalına durum mesajı gönder', 'Slack kanalına durum mesajı gönderin.'],
    ['Ayşe toplantı notlarını gönder', 'Ayşe toplantı notlarını gönderin.'],
    ['Excel dosyasını aç', 'Excel dosyasını açın.'],
    ['Vue ile yaz', 'Vue ile yazın.'],
    ['Jira kaydını güncelle.', 'Jira kaydını güncelleyin.'],
    ['Outlook takvimini aç.', 'Outlook takvimini açın.'],
    ['İstanbul ofisine rapor gönder.', 'İstanbul ofisine rapor gönderin.'],
    ['Ali raporu gönder.', 'Ali raporu gönderin.'],
    ['Aslı raporu gönder.', 'Aslı raporu gönderin.'],
    ['Lütfen Python ile bir script yaz.', 'Lütfen Python ile bir script yazın.'],
    ['Gemini ile karşılaştır.', 'Gemini ile karşılaştırın.'],
    ['Ekibe kısa bir mail gönder.', 'Ekibe kısa bir mail gönderin.'],
    ['Kısa bir özet yaz.', 'Lütfen kısa bir özet yazın.'],
    ['Size bir dosya gönder.', 'Lütfen size bir dosya gönderin.'],
    ['İki örnek ver.', 'Lütfen iki örnek verin.'],
    ['Dosyasını güncelle.', 'Lütfen dosyasını güncelleyin.'],
    ['Testi çalıştır.', 'Lütfen testi çalıştırın.'],
    ['Commit et ve gönder.', 'Lütfen commit edin ve gönderin.'],
    ['Pardon, şunu da ekle', 'Pardon, lütfen şunu da ekleyin.'],
    ['Tamam, testleri çalıştır.', 'Tamam, lütfen testleri çalıştırın.'],
    ['Tamam, lütfen testleri çalıştır.', 'Tamam, lütfen testleri çalıştırın.'],
    ['Merhaba, raporu gönder.', 'Merhaba, lütfen raporu gönderin.'],
    ['Evet, Python ile yaz.', 'Evet, Python ile yazın.'],
    ["Peki, Ali'ye gönder.", "Peki, lütfen Ali'ye gönderin."],
    ['Evet, evet, raporu gönder.', 'Evet, evet, lütfen raporu gönderin.'],
    ['Tamam, tamam, testleri çalıştır.', 'Tamam, tamam, lütfen testleri çalıştırın.'],
    ['Hayır, hayır, Python ile yaz.', 'Hayır, hayır, Python ile yazın.'],
    ['Merhaba, hocam, raporu gönder.', 'Merhaba, hocam, lütfen raporu gönderin.'],
    ['Acilen gönder.', 'Lütfen acilen gönderin.'],
    ['Gerekirse düzelt.', 'Lütfen gerekirse düzeltin.'],
    ['Mümkünse kısa yaz.', 'Lütfen mümkünse kısa yazın.'],
    ['Kısaca açıkla.', 'Lütfen kısaca açıklayın.'],
    ['Hızlıca kontrol et.', 'Lütfen hızlıca kontrol edin.'],
    ['Detaylı bir rapor yaz.', 'Lütfen detaylı bir rapor yazın.'],
    ['Zeki raporu gönder.', 'Zeki raporu gönderin.'],
    ['Ferdi raporu gönder.', 'Ferdi raporu gönderin.'],
    ['Fikri raporu gönder.', 'Fikri raporu gönderin.'],
    ['Hüsnü raporu gönder.', 'Hüsnü raporu gönderin.'],
    ['Necmi raporu gönder.', 'Necmi raporu gönderin.'],
    ['Fehmi raporu gönder.', 'Fehmi raporu gönderin.'],
    ['Raporu Slack kanalına gönder.', 'Lütfen raporu Slack kanalına gönderin.'],
  ])('formal Turkish %s', (text, want) =>
    expect(clean(text, { ...tr, tone: 'formal' })).toBe(want),
  );
  it.each([
    'The meeting is at 3 pm ET.',
    'Please reply by 5 pm ET.',
    'I talked to Al.',
    'Our office is in Mobile, AL.',
    'This was shown by Smith et al.',
    'The meeting is at 3 p.m. ET.',
    'The call starts at 10 a.m. ET.',
    'The deadline is 5 p.m. ET. Please confirm.',
    'It was signed by Mr. Al.',
  ])('leaves English %s alone in formal tone', (text) =>
    expect(clean(text, { ...en, tone: 'formal' })).toBe(text),
  );
  it('leaves a split "et. al." alone in formal tone', () => {
    const text = 'This was shown by Smith et. al.';
    expect(clean(text, { ...en, tone: 'formal' })).toBe(clean(text, en));
  });
  it('turns polite Turkish into a plain imperative', () =>
    expect(clean('Lütfen testleri çalıştırın.', { ...tr, tone: 'prompt' })).toBe(
      'Testleri çalıştır.',
    ));
  it.each([
    ['Bana öneride bulun.', 'Bana öneride bulun.'],
    ['Bu konuda tahminde bulun.', 'Bu konuda tahminde bulun.'],
    ['Projeye katkıda bulun.', 'Projeye katkıda bulun.'],
    ['Bilgi edin.', 'Bilgi edin.'],
    ['Lütfen dosyayı bulun.', 'Dosyayı bul.'],
    ['Lütfen kontrol edin.', 'Kontrol et.'],
    ['Kodu düzenleyin ve kaydedin.', 'Kodu düzenle ve kaydet.'],
    ['Dosyayı kopyalayın veya silin.', 'Dosyayı kopyala veya sil.'],
    ['Bu senin iletin.', 'Bu senin iletin.'],
    ['Toplantıda hazır bulun.', 'Toplantıda hazır bulun.'],
  ])('prompt Turkish %s', (text, want) =>
    expect(clean(text, { ...tr, tone: 'prompt' })).toBe(want),
  );
  it('builds polite Turkish forms', () =>
    expect(
      [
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
      ].map(polite),
    ).toEqual([
      'yazın',
      'inceleyin',
      'düzeltin',
      'özetleyin',
      'açıklayın',
      'gönderin',
      'hazırlayın',
      'verin',
      'oluşturun',
      'çevirin',
      'edin',
    ]));
  it('keeps protected text', () => {
    const draft = 'Review `api api` in api.ts with --dry-run at https://abc.io/api';
    expect(clean(draft, en)).toBe(draft + '.');
    expect(validateCleanedOutput(draft.replace('--dry-run', '--force'), draft)).toBe(draft);
    expect(validateCleanedOutput('Delete this file.', 'Do not delete this file.')).toBe(
      'Do not delete this file.',
    );
  });
});
