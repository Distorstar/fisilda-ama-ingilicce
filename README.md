# Sözyaz

**Türkçe konuşun, İngilizcesi yazılsın.** Sözyaz imlecin olduğu her uygulamaya konuşarak yazmanızı sağlar. Yazılım terimlerini tanır, dolgu sözlerini atar, son söylediğinizi esas alır. Ses tanıma, çeviri ve düzenleme bilgisayarınızda çalışır; sesiniz bir sunucuya gönderilmez.

[Ege Berk](https://github.com/Distorstar) · [Yayımlanan sürümler](https://github.com/Distorstar/fisilda-ama-ingilicce/releases) · [English](#english) · [Denetim notları](AUDIT.md)

![Sözyaz ana sayfası: gün serisi, kelime sayısı ve dikte geçmişi](docs/home.png)

## Başlarken

1. İmleci bir sohbet kutusuna veya metin alanına koyun. **Ctrl + Alt** tuşlarını basılı tutup konuşun. macOS’te **Control + Option** kullanın.
2. Tuşları bırakın. Metin odaktaki alana yapıştırılır. İşlem bitene kadar aynı alanda kalın.
3. **Ana sayfa**’daki **İndir ve kullan** düğmesine basın. Hy-MT3 çeviri modeli bir kez iner (1,3 GB). Ekran kartınız varsa kart için hazırlanmış Whisper Large v3 Turbo da iner (toplam 1,9 GB). İndirme sürerken dikte edebilirsiniz.

Üçüncü adım isteğe bağlıdır ama teknik konuşmada farkı o yaratır. Model yokken Whisper duyduğunu doğrudan İngilizceye çevirir ve terimler sık sık kaybolur. Model varken Sözyaz önce Türkçenizi yazıya döker, terimleri düzeltir, sonra çevirir.

| Söylenen | Doğrudan Whisper | Önce Türkçe · Hy-MT3 |
| --- | --- | --- |
| Redux store’unu kaldırıp context provider kullan. | Use the Redux store and use the context provider. | Remove the Redux store and use a context provider. |
| CORS hatası alıyorum, header’ları kontrol et. | I take the core error, check the headers. | I’m getting a CORS error; check the headers. |
| AWS Lambda fonksiyonu timeout veriyor. | AWS gives the function Timeout. | The AWS Lambda function is timing out. |

Örnekler sentetik bir Türkçe sesle alındı. Doğruluk konuşmaya ve mikrofona bağlıdır. Sayıları, olumsuz ifadeleri ve komutları kontrol edin. Ölçümler [denetim notlarında](AUDIT.md).

| İşlem | Kullanım |
| --- | --- |
| Eller serbest dikte | Kısayola kısa basın veya ekranın altındaki çubuğa tıklayın. Bitirmek için yeniden basın. Kayıt başına üst sınır 5 dakikadır. |
| Tek tuşla dikte | Ayarlar → Kısayollar bölümünde Sağ Ctrl düğmesini seçin. macOS’te Sağ ⌥ veya Sağ ⌘ seçilebilir. |
| İptal | Esc veya göstergedeki × düğmesi. Tamamlanmış yapıştırmayı geri almaz. |
| Çeviri veya aynı dil | Ctrl + Alt + M ya da ana sayfadaki seçim. Aynı dil modunda Türkçe, İngilizce veya otomatik algılama kullanılabilir. |
| Söylediğim hâli | Geçmişteki bir kaydın altında, düzenlenmeden önceki metin durur. |
| Sekmeler | Ctrl veya Cmd ile birlikte 1–7 tuşları. |

## Ekran kartı

Sözyaz ekran kartınızı kendisi bulur. NVIDIA, AMD ve Intel kartlar **Vulkan**, Mac’ler **Metal** ile çalışır. Ekran kartı sürücüsünden başka bir şey kurmanız gerekmez. CUDA kullanılmaz: NVIDIA’nın ayrı kitaplıklarını ister ve yeni sürümleri GTX 10 serisini desteklemez.

Kart **Ayarlar → Ses ve hız → Donanım hızlandırması** altında adıyla görünür. Kart kullanılamazsa Sözyaz işlemciye geçer ve kurulumla gelen Whisper Medium’u kullanır. **Son dikte** satırı tanıma ve çevirinin kaç saniye sürdüğünü ayrı ayrı gösterir.

## Sözlük ve kısa metinler

![Sözlük sayfası](docs/dictionary.png)

**Sözlük**’e proje, müşteri ve ekip adlarını ekleyin. Whisper konuşmanızı dinlemeden önce bu adları okur ve doğru yazar. Bir ad yine de hep aynı biçimde yanlış çıkıyorsa **Belirli bir yanlışı düzelt** seçeneğini açıp o yazımı girin. 170’ten fazla yazılım terimi Türkçe okunuşlarıyla hazır gelir: “brenç”, “diploy et”, “next cey es”.

**Kısa metinler**’e imzanızı, adresinizi veya sık kullandığınız istemi kaydedin. Dikte ederken kısa adını söylemeniz yeter. Kayıtlı metin çevrilmez ve düzenlenmez.

## Konuşarak biçimlendirme

| Söyleyin | Yazılır |
| --- | --- |
| “index nokta tsx”, “src slash app nokta ts” | index.tsx, src/app.ts |
| “camel case user id”, “snake case created at” | userId, created_at |
| “birincisi testleri yaz, ikincisi hatayı düzelt” | Numaralı liste |
| “virgül”, “soru işareti”, “tırnak aç … tırnak kapat” | , ? "…" |
| “yeni satır”, “yeni paragraf” | Satır ve paragraf |
| “kırmızı yap, pardon mavi yap” | Mavi yap. |
| “bunu sil, boşver” | (hiçbir şey) |
| “son cümleyi sil”, “baştan başla” | Ayrı birer cümle olarak söylenince uygulanır |

İngilizce karşılıkları da çalışır. Bir işaretten söz ediyorsanız (“sondaki virgülü kaldır”) sözleriniz metinde kalır. **Ayarlar → Gizlilik ve sistem** altında **“Enter’a bas” deyince gönder** seçeneğini açarsanız mesajı konuşarak da gönderebilirsiniz.

## Üslup ve uygulamaya göre ayarlar

![Üslup sayfası](docs/style.png)

**Üslup** sayfasında tonu ve otomatik temizleme düzeyini seçin. **Yok** duyduğunu olduğu gibi yazar. **Hafif** kurallarla temizler. **Orta** ek olarak bir yapay zekâ düzenleyicisi kullanır.

ChatGPT, Claude, VS Code, Cursor, Outlook veya Slack için bir şablon seçin ya da **Yeni profil → Uygulamayı algıla** ile başka bir program ekleyin. **Uygulamaya göre** seçiliyken kısayola bastığınız anda etkin uygulamanın ayarları kullanılır. Profil başına dil, ton, geçmiş, yapıştırma tuşu ve istem çerçevesi değişebilir. İstem çerçevesi her isteme sabit bir metin ekler, örneğin sona “Please answer in Turkish.”

Çeviri Türkçe metinle karşılaştırılır. Sayı, olumsuzluk, ad veya eksik bir adım farklıysa metin yapıştırılmaz, **Karalama**’ya eklenir ve neyi kontrol edeceğiniz gösterilir. Bu denetim kurallara dayanır ve her anlam kaymasını yakalamaz.

## Komut modu

**Ayarlar → Kısayollar → Komut modu** için bir kısayol atayın. Herhangi bir uygulamada metni seçin, kısayola basın ve ne yapılacağını söyleyin: “bunu kısalt”, “daha resmi yaz”, “İngilizceye çevir”. Seçili metin sonuçla değişir.

Komut modu ve **Orta** temizleme bir yapay zekâ düzenleyicisi gerektirir. **Modeller**’den Qwen indirin veya **Ayarlar → Yazım ve pano** altında Ollama ya da LM Studio’yu seçin. Küçük Qwen modelleri basit işler içindir; iyi sonuç için Ollama veya LM Studio’da daha büyük bir model çalıştırın. Bu sunuculara ses gönderilmez, yalnızca metin ve talimat yerel olarak iletilir.

## Karalama

![Karalama sayfasında kayıt](docs/scratchpad.png)

Uzun bir istemi parça parça konuşmak için **Karalama**’yı açın. Her kayıt metnin sonuna eklenir. **Son dikte → Türkçeyi düzenle ve yeniden çevir** ile yeniden konuşmadan düzeltme yapabilirsiniz. Karalama uygulamadan çıkınca silinir.

## Gizlilik ve modeller

- Açılışta ağ isteği yapılmaz. Chromium’un yazım denetimi sözlükleri indirilmez. İnternet yalnızca sizin başlattığınız model indirmeleri için kullanılır.
- Program eşleştirmesi Windows’ta işlem adına, macOS’te uygulama kimliğine, X11’de ise xprop üzerinden WM_CLASS değerine dayanır. Pencere başlıkları ve adresler okunmaz. Aynı tarayıcıdaki sekmeler birbirinden ayırt edilmez. Wayland’da veya siteye özel kullanımda profili elle seçin.
- Hedef değişikliği algılanırsa sonuç Karalama’ya gider. Otomatik seçimde uygulamaya bağlı profiller varken hedef hiç algılanamazsa geçmişe de yazılmaz. Aynı uygulamadaki alan değişiklikleri algılanamayabilir. Hassas metinleri Karalama’da gözden geçirin.
- Gün serisi, kelime sayısı ve konuşma hızı stats.json dosyasında yalnızca sayı olarak tutulur. Metin veya uygulama adı içermez.
- Komut modunda seçili metin pano üzerinden okunur ve önceki pano içeriği geri yüklenir.
- Otomatik yapıştırmayı kapatırsanız başka uygulamalarda başlattığınız dikte yalnızca panoya kopyalanır. Pano yöneticileri ve hedef uygulama metni saklayabilir. **Önceki pano içeriğini geri yükle** seçeneği metni, biçimlendirmeyi ve görselleri geri yükler. Kopyalanmış dosyalar geri yüklenmeyebilir. Toplam 32 MiB’ı aşan pano içeriğinde yalnızca metin geri yüklenir.
- Geçmiş varsayılan olarak açıktır. En fazla 200 metin yerel diskte şifrelenmeden saklanır. Kapatmak yeni kayıtları durdurur. Mevcut kayıtları silmek için **Ana sayfa → Tümünü sil** seçeneğini kullanın. Ses dosyası oluşturulmaz. İstem çerçevesi eklenen dikteler, tekrar yapıştırılabilmeleri için gönderilen hâliyle de kaydedilir. Geçmiş ekranı çerçevesiz metni gösterir.
- Ayar dosyası bozulursa Sözyaz varsayılan ayarlarla ve dikte geçmişi kapalı açılır. Dosyanın yalnızca bir bölümü okunamazsa o ayarlar atlanır veya sıfırlanır. İki durumda da özgün dosya settings.json.corrupt adıyla saklanır ve ekranın üstünde bir uyarı görünür. Bu dosyada profilleriniz ve sözlüğünüz bulunabilir.
- Ayar dosyası şu anda okunamıyorsa varsayılan ayarlar yalnızca o oturumda kullanılır, dikte geçmişi kapalıdır ve değişiklikler kaydedilmez. Kayıtlı ayarlarınız silinmez. Sözyaz’ı yeniden başlatın. Sorun sürerse **Ayarlar** sekmesindeki **Varsayılana dön** düğmesi yeni bir ayar dosyası başlatır ve okunamayan dosyayı settings.json.corrupt adıyla saklar.
- Kurulum paketleri Whisper Medium q8 modelini içerir. Hy-MT3 çevirmeni (Apache 2.0, Tencent’in kendi GGUF dosyası), ekran kartı için Whisper Large v3 Turbo (MIT, whisper.cpp projesinin dosyası), diğer Whisper modelleri ve Qwen düzenleyicileri **Modeller** bölümünden indirilir. İlk ikisinin sürümü sabittir ve inen dosyanın SHA-256 özeti denetlenir; yarıda kalan indirme kaldığı yerden sürer. Bu ikisi ekran kartını kullanır, diğer modeller işlemcide çalışır. OPUS-MT yalnızca daha önce indirildiyse listelenir.
- Uygulama ilk açılışta Türkçe arayüzle ve Türkçe → İngilizce çeviriyle başlar. Fısılda’dan yükseltmelerde mevcut tercihler ve model klasörü korunur.

## Kurulum ve izinler

[GitHub Releases](https://github.com/Distorstar/fisilda-ama-ingilicce/releases) sayfasında seçtiğiniz sürümün dosyalarını kullanın. Eski sürümler Fısılda adıyla yayımlandı.

| Sistem | Paket | Gerektiğinde |
| --- | --- | --- |
| Windows x64 | .exe veya .zip | Mikrofon erişimini açın. |
| macOS | .dmg veya .zip | Mikrofon ve Erişilebilirlik izinlerini kontrol edin. |
| Linux | .AppImage veya .deb | X11 için xdotool, Wayland için wtype veya ydotool gerekebilir. Yalnızca değiştirici tuşlar veya Sağ Ctrl çalışmazsa Ctrl + Alt + Space deneyin. |

## English

Sözyaz types what you say, in any app. Speak Turkish and it writes English, or keep the same language. It knows developer terms, drops filler words and keeps your last correction. Recognition, translation and editing all run on your device. Choose **EN** in the lower left to switch the interface.

**Get going.** Put the cursor in a text field, hold **Ctrl + Alt** (Control + Option on macOS), speak, let go. Tap instead of holding for hands-free, or click the bar at the bottom of the screen. Then press **Download and use** on the Home page. The Hy-MT3 translation model (1.3 GB, once; 1.9 GB with the speech model for graphics cards) is optional, but it is what makes technical speech work: Sözyaz writes down your Turkish first, fixes the terms, then translates. You can keep dictating while it downloads.

- **Graphics card.** Found automatically: NVIDIA, AMD and Intel through Vulkan, Macs through Metal. Only the graphics driver is needed. CUDA is not used, because it needs NVIDIA’s own libraries and its current releases dropped the GTX 10 series. If the card cannot be used, the CPU takes over.
- **Dictionary.** Add project and people names. Whisper reads them before it listens. More than 170 developer terms are built in, with the way Turkish speakers say them.
- **Snippets.** Say a short name, get the saved text, untranslated.
- **Spoken formatting.** “index dot tsx”, “camel case user id”, “first… second…”, “new line”, “question mark”, “at two, actually three”, “never mind”.
- **Style.** Pick a tone and a cleanup level, for everything or per app. **None** writes exactly what it hears, **Light** uses rules, **Medium** adds an AI editor.
- **Command mode.** Assign a shortcut under **Settings → Shortcuts**, select text anywhere and say “make this shorter”. Needs an AI editor: a downloaded Qwen model for simple edits, or a larger model in Ollama or LM Studio for good ones.
- **Scratchpad.** Build a long prompt take by take. It is cleared when you quit.
- **Send with “press enter”** is off by default, under **Settings → Privacy & system**.

A translation that changes a number, a negation or a name is held in Scratchpad for review instead of being pasted. The check is rule-based and cannot catch every change in meaning.

History keeps up to 200 transcripts in plain text on your disk and is on by default. Usage counts are stored as numbers only. Sözyaz makes no network requests at startup; only downloads you start need the internet. If the settings file is damaged, the app starts with defaults and history off, and keeps the original as settings.json.corrupt.

## Geliştirme / Development

Node.js 22.12+ ve npm ile proje kökünde çalıştırın. İlk model hazırlığı yaklaşık 945 MiB indirir. Testler için model indirmek gerekmez.

```sh
npm ci
npm run prepare-bundle
npm run dev
```

```sh
npm run typecheck
npm test
npm run build
npm run smoke-test
npm run offline-check
npm audit --omit=dev
```

`npm run smoke-test` derlenmiş uygulamayı başsız açar. Chromium’un sanal mikrofonuyla kayıt başlatma, bitirme, iptal ve mikrofon hatalarını, ardından arayüzde sekmeleri, ayarları, profil taslağını ve geçmişten eklemeyi sınar. `npm run offline-check` aynı testi yeni bir profille ve Chromium ağ günlüğüyle çalıştırır. 127.0.0.1, localhost ve ::1 dışındaki her istekte başarısız olur. İki komut da önce `npm run build` gerektirir. İki komutu CI çalıştırır. Linux sürüm derlemesi de paketlemeden önce çalıştırır. Linux başsız açılış testi yalnızca test sürecinde tarayıcı korumalı alanını devre dışı bırakır. Normal çalıştırmada bu seçenek kullanılmaz.

Hedef işletim sisteminde `npm run package:win`, `npm run package:mac` veya `npm run package:linux` çalıştırın. Paketler `release/` dizinine yazılır. Yayımlama iş akışı paket sürümüyle eşleşen bir Git etiketi gerektirir.
