# Sözyaz 0.7.0 · Denetim notları

21 Aralık 2026 · Başlangıç sürümü [0d340bc](https://github.com/Distorstar/fisilda-ama-ingilicce/commit/0d340bc)

| Alan | Değişiklik ve doğrulama |
| --- | --- |
| Terim kaybının nedeni | Whisper’a söz dağarcığı verilmiyordu ve önce Türkçe yolundaki OPUS-MT yazılım cümlelerini bozuyordu. “Next.js projesini Vercel’e deploy et.” doğru yazıya dökülse bile “Make the new world project a mess…” çıkıyordu. |
| Tanıma | Türkçe yazıya dökmede Whisper’a geliştirici cümleleri ve kişisel sözlük ipucu olarak verilir. İpucu geri okunursa kayıt ipucusuz yeniden çözülür. Doğrudan İngilizce çeviride ipucu kullanılmaz: gerçek kayıtlarda “local authorities” ifadesini “local servers” yaptı. |
| Ölçüm | Kurallar yazıldıktan sonra değiştirilmeyen 12 cümlede beklenen 45 terimin 41’i çıktı (%91, Whisper Medium + Hy-MT3). Large v3 Turbo ile 42. Doğrudan Whisper ile 36, ancak anlam birkaç cümlede tersine döndü. Ses sentetiktir (Piper, dfki). |
| Olağan konuşma | FLEURS kümesinden 20 gerçek Türkçe kayıtta kelime hata oranı ipucuyla %10,3, ipucusuz %11,0. Sessizlik, beyaz gürültü ve uğultu boş sonuç verir. |
| Terim sözlüğü | 172 terim, 700’den fazla yazım. 367.832 sözcüklük Türkçe sözlükle karşılaştırıldı; Türkçede anlamı olan yazımlar çıkarıldı. |
| Uçtan uca | Paketlenmemiş Electron uygulamasının mikrofonuna 16 saniyelik üç cümle verildi. Üçü de doğru yazıldı. 4 çekirdekli sunucuda kayıt bittikten 7,6 saniye sonra hazırdı. |
| Komut modu ve Enter | Kısayol boş gelir. Linux X11’de gerçek uygulama ve gerçek modellerle denendi: Chromium’da seçilen metin söylenen talimatla değiştirildi, “enter’a bas” metni yapıştırıp gönderdi. Düzenleyici olarak Ollama yerine sabit yanıt veren bir sunucu kullanıldı. Windows, macOS ve Wayland denenmedi. |
| Boştaki çubuk | 72×34 piksellik ayrı bir pencere boyutudur, altındaki uygulamayı kapatmaz. Wayland’da kapalıdır. Yalnızca Linux’ta denendi. |
| İndirme | Modeller ayrı bir süreçte iner. Hy-MT3 ve Turbo belirli bir sürüme sabitlenmiştir. |
| Kapsam | Linux x64 üzerinde 1.039 test, tür denetimi, derleme, başsız açılış, yaşam döngüsü, arayüz yürüyüşü ve çevrimdışı denetim geçti. Üretim bağımlılıklarının `npm audit --omit=dev` denetiminde bilinen açık yok. GPU hızlandırması denenmedi. |

[Figtree lisansı](docs/FIGTREE-LICENSE.txt) · [EB Garamond lisansı](docs/EB-GARAMOND-LICENSE.txt)

## Sözyaz 0.6.0 · Önceki denetim

21 Aralık 2026 · Başlangıç sürümü [3f0037b](https://github.com/Distorstar/fisilda-ama-ingilicce/commit/3f0037bd48203bd7ea6e0014872ccf6c597cbfd9)

| Alan | Değişiklik ve doğrulama |
| --- | --- |
| Çevrimdışı açılış | Açılışta Chromium yazım denetimi sözlüğü indirilmez. Yazım denetimi dilleri, varsayılan oturum ilk kez kullanılmadan önce boşaltılır. `npm run offline-check` başsız açılışı yeni bir profille ve Chromium ağ günlüğüyle çalıştırır. Ağ günlüğünde hiçbir dış adres yoktur. Bu ayar geçici olarak kaldırıldığında denetim redirector.gvt1.com isteğini yakaladı. Yalın IPv6 adreslerine giden istekler de yakalanır. Denetim CI’da çalışır. Linux sürüm derlemesi de paketlemeden önce bu denetimi ve başsız açılış testini çalıştırır. Model indirmeleri ayrı süreçte Node fetch ile yapılır ve bu günlüğün kapsamı dışındadır. |
| Dikte yaşam döngüsü | Model indirilirken kısayola basılırsa gösterge “Model indiriliyor. Bitince dikte edebilirsiniz.” iletisini gösterir. Konuşma modeli yoksa kayıt hemen durur. Açılmayan mikrofon 10 saniye, durdurulduktan sonra ses gelmeyen kayıt 15 saniye sonra hatayla sonlanır. Başsız yaşam döngüsü denetimi Chromium’un sanal mikrofonuyla indirme sırasında başlatmayı, kaydı, iptali, hızlı bırakmayı, reddedilen ve yanıt vermeyen mikrofonu ve göstergenin yeniden yüklenmesini sınar. Bu ortamda konuşma modeli yoktu. Denetim yazıya çevirmeyi değil, durum geçişlerini doğrular. |
| Metin temizleme | “Actually no”, “no wait”, “make that” ve “düzeltiyorum” yalnızca noktalama ile ayrıldığında ve düzeltme önceki sözlerle hizalandığında düzeltme sayılır. “Pardon”, “yok yok”, “daha doğrusu”, “no no” ve “or rather” ancak düzeltme önceki ifadeyi tekrarladığında uygulanır. Aksi hâlde iki seçenek de metinde kalır. Sayı düzeltmeleri bileşik sayıları, yüzdeleri ve “buçuk” ifadesini kapsar. Örneğin “iki yüz elli pardon üç yüz elli satır yaz” cümlesi “Üç yüz elli satır yaz.” olur. “Madde madde” gibi ikilemeler ve “3.” gibi sıra sayıları korunur. Resmî Türkçe üslupta cümle başındaki adlar küçültülmez. Baştaki “Um,” gibi duraksama sözcükleri İngilizce resmî tonu engellemez. İstemi düzenlemek yerine yanıtlayan düzenleyici çıktısı reddedilir ve kuralların sonucu kullanılır. |
| Sesli komutlar ve sözlük | Silme ve baştan başlama komutları yalnızca ayrı birer cümle olarak söylendiğinde uygulanır. Önlerinde “Tamam,” veya “Hayır hayır,” gibi kısa bir ünlem olabilir. “Değilse,” veya “Otherwise,” gibi koşul sözleri komutu metinde bırakır. “Önceki cümleyi sil” ile “remove” ve “erase” biçimleri eklendi. Önce Türkçe yolunda komutlar yalnızca Türkçe metne uygulanır. “Son cümleyi kaldır.” talimatının İngilizce çevirisi komut sayılmaz. Metnin tamamını silen komutta gösterge “Komut metni sildi” yazar. `{` veya `}` içeren sözlük girdileri dikteyi bozmaz. Whisper’ın uydurduğu altyazı ve teşekkür satırları gerçek bir kaydın başından ve sonundan da ayıklanır. |
| Çeviri denetimi | Stüdyodaki **Kontrol edilecek yerler** listesi incelemeye ayırma nedenlerini, varsa Türkçe cümle ve çevirisiyle gösterir. Nedenler sayı veya saat, kod veya bağlantı, kaybolan veya eklenen olumsuzluk, “yalnızca” sınırı, ters yön, eksik adım, kısa çeviri ve değişen addır. Bu notlar history.json’a yazılmaz. “Çalışmıyor” gibi doğru çevrilmiş olumsuzluklar, isim-fiiller, yazıyla büyük sayılar ve 24 saatlik saatler artık takılmaz. “İki yüz” → “two” gibi büyüklük hataları takılır. “…, değil mi?” onay soruları olumsuzluk sayılmaz. OPUS-MT başarısız olup doğrudan çeviriye dönülen kayıt nedensiz incelemeye ayrılmaz. Uzun notlar sözcük sınırında üç noktayla kısaltılır. Testler yazılı cümle çiftleri ve taklit edilmiş bir çevirmenle yapıldı. |
| Kısayollar | Dikte kısayolu tek başına Sağ Ctrl, macOS’te Sağ ⌥ veya Sağ ⌘ olabilir. Başka bir tuşla birlikte basıldığında yok sayılır. Esc kaydı, fare tıklaması basılı tutmayı iptal eder. Windows ve Linux’ta Sağ Alt, Türkçe klavyede AltGr olduğu için sunulmaz. Basılı tutulan kısayol bir kez tetiklenir. Değiştirici tuş akoru sırasında fare tıklaması kayıt başlatmaz. Ok ve noktalama tuşlu kısayollar artık kaydedilir. Durum makinesi ve kısayol yöneticisi birim testleriyle, Electron taklit edilerek sınandı. |
| Pano ve hedef | **Önceki pano içeriğini geri yükle** metni, HTML ve RTF biçimlendirmesini, adres listelerini ve görselleri geri yükler. Toplam 32 MiB’ı aşan içerikte yalnızca metin geri yüklenir. Önceden boş olan pano yapıştırmadan sonra yeniden boşaltılır. X11’de `_NET_ACTIVE_WINDOW` için iki değer yazdıran pencere yöneticilerinde hedef uygulama tanınır. Testlerde Electron panosu ve xprop çıktısı taklit edildi. |
| Ayar dosyası | Bozuk settings.json, settings.json.corrupt adıyla saklanır. Uygulama varsayılan ayarlarla ve dikte geçmişi kapalı açılır. Geçersiz profil veya sözlük girdileri tek tek atlanır, özgün dosya settings.json.corrupt adıyla kopyalanır ve onarılan ayarlar bir kez kaydedilir. Uyarı sonraki açılışlarda yinelenmez. Okunamayan dosya üç kez yeniden denenir ve o oturumda üzerine yazılmaz. Değişiklikler yalnızca bellekte kalır. **Varsayılana dön** bu dosyayı settings.json.corrupt adıyla ayırır ve yeni bir dosya başlatır. Önceki bir onarımdan kalan settings.json.corrupt varken elle silinen ayar dosyası bozuk sayılmaz, uygulama varsayılan ayarlarla açılır. Yazmalar diske eşitlenir. Artık geçici dosyalar açılışta ve **Tümünü sil** ile silinir. Başsız denetim settings.json bir klasörken de geçti. Sonunda settings.json ile settings.json.corrupt kaldı. |
| Arayüz | Stüdyodaki **Kurulum durumu** kartı eksik macOS izinlerini, kullanılamayan kısayolları ve eksik yapıştırma aracını birer eylem düğmesiyle listeler. İşlem sürerken mikrofon düğmesi devre dışıdır ve 450 ms içindeki ikinci tıklama yok sayılır. Kaydedilmemiş profil taslağı ve Ayarlar’da açık olan bölüm sekme değişiminde korunur. Geçmiş günlere ayrılır ve **Kontrol edilecekler** süzgeci eklendi. Arama sekmeler arasında korunur. Birden çok kayıt art arda isteme eklenebilir. Özet satırı yalnızca görünen kayıtları sayar. Geçmişten ekleme bildirimi listenin altına sabitlenir ve kayıtları itmez. Talimatı veya çerçevesi olan profilde ek seçenekler açık gelir. Profilin boş çerçevesi genel çerçeveyi devre dışı bırakıyorsa bunu bir satır belirtir. Yan menüdeki durum noktalarının iki dilde ekran okuyucu adı vardır. Başsız arayüz yürüyüşü sekmeleri, ayar bölümlerini, profil taslağını, önizlemeyi, talimatların kaydını, ayar uyarısını ve geçmişten eklemeyi sınar. |
| İstem çerçevesi | Profil başına `promptPrefix` ve `promptSuffix` alanları eklendi. Her biri en çok 500 karakterdir. Çerçeve yalnızca kısayolla başka bir uygulamaya giden metne, çeviri ve temizlemeden sonra eklenir. Ham dikte kısayolu, stüdyo taslağı ve incelemeye ayrılan dikteler çerçevesizdir. Tekrar yapıştırma ve tepsiden kopyalama gönderilen metni tekrarlar. Bunun için çerçeveli metin history.json’da `sentText` alanında da saklanır. 0.5.0 ayarları ve profilleri değişmeden yüklenir. |
| Model ve motor | Çözümleme zaman aşımı 3 dakika artı ses süresinin üç katıdır. 5 dakikalık bir kayıt için 18 dakikadır. İndirme ancak 10 dakika boyunca hiç veri gelmezse başarısız sayılır. Başarısız bir indirme konuşma tanımayı oturum boyunca CPU’ya geçirmez. İlerleme, indirilen ve toplam MB ile geri gitmeyen bir yüzde olarak gösterilir. Dosya boyutları önceden okunamazsa yalnızca indirilen MB gösterilir ve “Doğrulanıyor…” ancak dosyalar bitince görünür. Kişisel sözlük, temizleme kapalıyken de Önce Türkçe yolunda uygulanır. Testlerde motor süreci ve model yanıtları taklit edildi. |
| Kapsam | Linux x64 üzerinde 951 test, tür denetimi, üretim derlemesi, başsız açılış, yaşam döngüsü denetimi, arayüz yürüyüşü ve çevrimdışı denetim geçti. Üretim bağımlılıklarının `npm audit --omit=dev` denetimi sıfır bulgu verdi. GPU hızlandırması, fiziksel mikrofon, Linux, Windows ve macOS’te gerçek genel kısayollar ve diğer uygulamalara yapıştırma (Sağ Ctrl, Sağ ⌥ ve Sağ ⌘ tek tuşu dahil), gerçek masaüstünde görsel ve biçimlendirme geri yüklemesi, model indirmeleri ve gerçek Whisper ve OPUS-MT çıktısı donanım üzerinde doğrulanmadı. Metin işleme testleri yazılı cümleler kullanır. |

## Sözyaz 0.5.0 · Önceki denetim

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
