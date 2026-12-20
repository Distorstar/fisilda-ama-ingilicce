# Sözyaz 0.5.0 · Denetim notları

20 Aralık 2026 · Başlangıç sürümü [d6f5ae2](https://github.com/Distorstar/fisilda-ama-ingilicce/commit/d6f5ae20fb06327443fe34f208aba4b311f38c40)

| Alan | Değişiklik ve doğrulama |
| --- | --- |
| Süreç yalıtımı | Ses motoru ayrı bir Electron sürecinde çalışır. Model yüklenirken iptal ve çıkışla tekrarlanan kapanma hatası için üç deneme temiz sonuçlandı. Yükleme sırasında süreç sonlandırıldığında yeni süreç CPU’da yüklemeyi tamamladı. İndirmeler ve iptal edilen işler yeniden başlatılmaz. |
| Mikrofon | Hazır sinyali ilk ses paketine bağlıdır. İsteğe bağlı bekleme modu cihazı açık tutar. Boşta ses biriktirmez. Silero v5 ağ bağlantısı gerektirmez. Sessizlik ve sürekli ton testleri gerçek modelle yapılır. Model çalışamazsa enerji eşiği kullanılır. |
| Ara döküm | Kayıt kimliği, üst süre sınırı, paket boyutu ve örneklerin son kayıtla uyumu denetlenir. Kısmi sonuç dış uygulamaya yapıştırılmaz. Yaklaşık 20 saniyelik sanal mikrofon denemesinde dört talimat ve iki sayı düzeltmesi korundu. |
| Çeviri | OPUS-MT, Next.js ve API ifadelerini bozduğunda yalnızca ilgili cümle geçici sayısal yer tutucularla tekrar çevrilir. Yer tutucuların kaybı, fazlası veya sıra değişimi durumunda ikinci yanıt reddedilir. Asıl sayılar ve adlar yeniden denetlenir. Şüpheli sonuçlar otomatik olarak yapıştırılmaz. |
| Yerel düzenleyici | Yalnızca kullanıcının seçtiği Ollama ve LM Studio için 127.0.0.1 üzerinde 11434 ve 1234 numaralı sabit bağlantı noktaları kullanılır. Yönlendirme izlenmez. Zaman aşımı 20 saniye, yanıt sınırı 64 KiB’dir. Sunucunun kendisi güvenilir olmalıdır. Testlerde sunucu yanıtları taklit edilmiştir. |
| İşletim sistemi | Oturum açılışında başlatma ve arka planda çalışma varsayılan olarak kapalıdır. Linux başlangıç girdisi yalnızca paketlenmiş uygulamada, kullanıcının ayarıyla değişir. Yapıştırma seçenekleri önceden tanımlı tuşlarla sınırlıdır. |
| Kapsam | Linux x64 üzerinde 128 test, tür denetimi, üretim derlemesi, Electron açılışı ve paketli uygulama denendi. Üretim bağımlılıklarının npm denetiminde bilinen açık bildirilmedi. GPU hızlandırması, fiziksel mikrofon, Windows ve macOS’te oturum açılışı ve uygulamalar arası yapıştırma donanım üzerinde doğrulanmadı. |

[Silero VAD lisansı](docs/SILERO-LICENSE.txt) · Model sabitlenmiş @ricky0123/vad-web paketinden alınır.

## Sözyaz 0.4.0 · Önceki denetim

20 Aralık 2026 · Başlangıç sürümü [476fd0d](https://github.com/Distorstar/fisilda-ama-ingilicce/commit/476fd0d8a42c577876b48d10f58d3640ae07c410)

## Dikte, çeviri ve uygulama profilleri

- Uygulama kimliği yalnızca dikte, mod kısayolu ve kullanıcının başlattığı algılama işlemlerinde sorgulanır. Sürekli izleme yapılmaz. Eşleştirme adları ve tercihler ayar dosyasındadır. Pencere veya işlem numaraları geçmişe yazılmaz.
- Otomatik eşleştirme tam kimlik kullanır. Aynı programa iki profil bağlanamaz. Liste 40 profille sınırlıdır. Profil, genel geçmiş yasağını kaldıramaz. Stüdyoda başlatılan kayıt dış uygulamaya gönderilmez.
- Tanınan hedef, pano yazılmadan ve yapıştırma tuşu gönderilmeden önce yeniden kontrol edilir. Windows ve X11’de pencere, macOS’te uygulama süreci karşılaştırılır. Sekme veya imleç değişimleri ve son denetimden hemen sonraki odak değişimleri her zaman saptanamaz.
- OPUS-MT yalnızca kullanıcının indirme işlemi ile edinilir. Modelin dosyaları diğer isteğe bağlı modeller gibi yerel önbellekte tutulur. Çeviri sırasında uzaktan model yüklenmez. Türkçe döküm, geçmiş açıksa ham Whisper çıktısı olarak kaydedilir.
- Sayı, olumsuzluk veya bazı teknik ifadelerde fark saptanırsa otomatik yapıştırma yerine stüdyoda inceleme sunulur. Kurallar tüm anlam kaymalarını yakalamaz. Örneğin “tablo” kelimesi bağlama göre İngilizceye “painting” olarak çevrilebilir. OPUS-MT yüklenemezse sesli dikte doğrudan Whisper çevirisine döner.
- Linux’ta sanal mikrofonla ve yerel Whisper Medium ile OPUS-MT kullanılarak düzeltme, tekrar çeviri ve geri alma denendi. Hedef değişimi testinde uygulama kimliği taklit edildi. Windows ve macOS’te gerçek pencere seçimi ve tuş gönderimi ayrıca sınanmalı.

## Sözyaz 0.3.0 · Önceki denetim

20 Aralık 2026 · Başlangıç sürümü [894bb74](https://github.com/Distorstar/fisilda-ama-ingilicce/commit/894bb74aabedb2db22209dd603f09f5f398cd10a)

İnceleme, Türkçe konuşmadan İngilizce istem oluşturma yolunu, Electron izinlerini, yerel dosyaları, pano işlemlerini ve paketlemeyi kapsar.

## Bulgular ve değişiklikler

| Alan | Önceki davranış | Yapılan değişiklik |
| --- | --- | --- |
| Kayıt iptali | Eski bir işlem yeni kayıt başladıktan sonra sonuç gönderebiliyordu. | Her kaydın kimliği, kaynağı ve ayarları ayrı tutuluyor. İptal edilen işlemden dönen sonuç atılıyor. Aynı kayıt iki kez işlenmiyor. |
| Mikrofon | Medya izni tüm sayfalara veriliyordu. Seçilen mikrofon bulunamazsa sessizce başka girişe geçilebiliyordu. | Yalnızca uygulamanın ana çerçevelerine ses izni veriliyor. Seçili giriş açılamazsa hata gösteriliyor. Ses örnekleri ve kayıt süresi beş dakika ile sınırlı. |
| Electron | İki pencere aynı işlevlere erişebiliyor, yeni pencere isteği işletim sistemine aktarılıyordu. | Pencereler ayrı yetkilere sahip. Ana süreç göndereni, ana çerçeveyi ve tam URL’yi denetliyor. Yeni pencere ve sayfa geçişleri engelleniyor. Üretim derlemesinde içerik güvenlik ilkesi ve yerel ses işleyicisi kullanılıyor. |
| Model yönetimi | Dosya yoluna katılan model kimliği yalnızca TypeScript türüyle kısıtlıydı. | Katalog denetimi, silmeden önce gerçek dizinin doğrulanması, eşzamanlı işlemlerin sınırlandırılması ve dahili modeli silmeye karşı koruma uygulanıyor. |
| Pano | Stüdyoda bile pano değişiyor, eski pano metni daha yeni bir kopyalama işleminin üzerine yazılabiliyordu. | Stüdyo taslağı ile pano ayrıldı. Kısayol işlemlerinde metin yapıştırma ve geri yükleme öncesinde tekrar okunuyor. Basılı kalan değiştirici tuşlarda yalnızca kopyalama yapılıyor. |
| Yerel kayıt | Geçersiz ayarlar doğrudan kabul ediliyor, diske yazma hatasında bellek ile dosya farklı kalabiliyordu. | Geçerli ayarlar korunuyor. Yazmalar sırayla tamamlanıyor. Yeni dosyalar POSIX sistemlerde 0600 izniyle oluşturuluyor. Sistem tepsisinde metin önizlemesi kaldırıldı. |
| İstem doğruluğu | İsteğe bağlı model sayıları veya kod parçalarını değiştirebiliyordu. | Qwen aşamasında sayılar, URL’ler ya da ters tırnak içindeki kod değişirse önceki metne dönülüyor. Kişisel sözlük son aşamada uygulanıyor. |
| Paketleme | Model dosyaları sürüm sabitlenmeden indiriliyor, geçici bir klasördeki dosyalara güveniliyordu. | Whisper Medium sürümü sabitlendi. Yedi dosya SHA-256 ile kontrol ediliyor. Paketleme işleri salt okunur çalışıyor. Yayın yetkisi yalnızca son işte kullanılıyor. |

## Doğrulama

- Tür denetimi, 51 otomatik test, üretim derlemesi ve başsız Electron açılış testi geçti.
- Linux x64 paket dizini açıldı. Dahili model işareti, iki pencerenin farklı yetkileri ve eski profil dizininin kullanımı kontrol edildi.
- Yapay Türkçe ses, Electron’un sanal mikrofonundan geçirilerek gerçek Whisper Medium modeliyle İngilizceye çevrildi. Aynı örnekte ilk çalıştırmadaki işlem süresi yaklaşık 14,6 saniyeden 6,3–6,6 saniyeye indi. Model kayıt sırasında hazırlanmaya başlıyor. Bu değerler tek test ortamına aittir.
- Arayüz dili, dikte modu, metni temizleme ve geri alma, geçmişten ekleme, kişisel sözlük ve işlem sürerken iptal senaryoları denendi. 1080 × 740 ve 780 × 580 boyutlarında ekranlar kontrol edildi.
- `npm audit --omit=dev` sıfır bulgu verdi. Tüm bağımlılıklar için başlangıçta bir yüksek ve 12 orta düzey bulgu vardı. Güncelleme sonrası yüksek veya kritik bulgu kalmadı. Electron paketleme zincirinde `glob` ve `minimatch` ile ilişkili 11 orta düzey bulgu kaldı. Sürüm geçişlerinde paketleme uyumluluğu yeniden sınanmalı.

## Sınırlar

- Daha düşük kaliteli ikinci bir yapay ses örneğinde model ilgisiz bir İngilizce cümle üretti. Gerçek kullanıcı sesleriyle doğruluk oranı ölçülmedi. Çeviriyi ve teknik ayrıntıları göndermeden önce gözden geçirin.
- Kısayolla başlatılan dikte işlem sonunda odakta olan dış uygulamayı kullanır. Uygulamalar arasında geçiş yapacaksanız stüdyoyu kullanın veya otomatik yapıştırmayı kapatın. İptal işlemi işletim sistemine zaten iletilmiş bir tuşu geri alamaz.
- Yerel metin geçmişi şifrelenmez. Pano geçmişi ve hedef uygulamalar ayrıca kopya saklayabilir. İsteğe bağlı indirilen modeller, paketle gelen Whisper Medium için uygulanan sabit dosya özetleri kapsamına girmez.
- Windows ve macOS kurulumları, fiziksel mikrofon, gerçek masaüstü kısayolları, diğer uygulamalara yapıştırma ve isteğe bağlı Qwen modelleri bu Linux ortamında uçtan uca doğrulanmadı.
