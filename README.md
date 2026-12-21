# Sözyaz

**Türkçe konuşun, İngilizce bir istem hazırlayın.** Sözyaz, bilgisayarınızda çalışan bir dikte uygulamasıdır. Çeviri ve metin düzenleme sırasında sesiniz bir sunucuya gönderilmez.

[Ege Berk](https://github.com/Distorstar) · [Yayımlanan sürümler](https://github.com/Distorstar/fisilda-ama-ingilicce/releases) · [English](#english) · [Denetim notları](AUDIT.md)

![Sözyaz stüdyosunda Türkçe ses kaydından oluşturulan İngilizce istem](docs/studio.png)

## İlk isteminiz

1. Bir sohbet kutusuna veya metin alanına tıklayın. **Ctrl + Alt** tuşlarını basılı tutarak Türkçe konuşun. macOS’te **Control + Option** kullanın.
2. Tuşları bırakın. Sözyaz konuşmanızı İngilizceye çevirir ve o anda odakta olan alana yapıştırmayı dener. İşlem tamamlanana kadar aynı alanda kalın. Sözyaz gönder tuşuna basmaz.
3. Daha uzun bir istem için **Stüdyo** ekranındaki mikrofona tıklayın. Her yeni kayıt taslağa eklenir. İsterseniz her kayıt için ayrı paragraf açın. Metni gözden geçirin ve **Kopyala**’ya basın.

Örneğin “Lütfen bu kodu incele ve hataları düzelt. Sonra yaptığın değişiklikleri kısaca açıkla.” ifadesi deneme kaydında “Please review this code and correct the errors. Then briefly explain the changes you made.” olarak çevrildi. Doğruluk konuşmaya, mikrofona ve modele bağlıdır. Özellikle sayıları, olumsuz ifadeleri, komutları ve dosya adlarını kontrol edin.

| İşlem | Kullanım |
| --- | --- |
| Eller serbest dikte | Karma modda kısayola kısa basın. Bitirmek için yeniden basın. Kayıt başına üst sınır 5 dakikadır. |
| Tek tuşla dikte | İsteğe bağlıdır. Ayarlar → Kısayollar bölümünde Sağ Ctrl düğmesini seçin. macOS’te Sağ ⌥ veya Sağ ⌘ seçilebilir. Tuşu tek başına basılı tutarak konuşun. |
| İptal | Esc veya göstergedeki × düğmesi. Tamamlanmış yapıştırmayı geri almaz. |
| Çeviri veya aynı dil | Ctrl + Alt + M ya da stüdyodaki mod seçimi. Aynı dil modunda Türkçe, İngilizce veya otomatik algılama kullanılabilir. |
| Arayüz dili | Sol alttaki TR ve EN düğmeleri yalnızca arayüz dilini değiştirir. |
| Teknik terimler | Ayarlar → Yazım ve pano → Kişisel sözlük. Örneğin “super base” ifadesini “Supabase” olarak düzeltin. Önce Türkçe modunda düzeltmeler çeviriden önce uygulanır. |
| Önceki metinler | Geçmiş sekmesi kayıtları günlere ayırır. Arayın, kopyalayın veya birkaç kaydı art arda isteme ekleyin. Kontrol edilecekler süzgeci incelemeye ayrılan çevirileri listeler. Arama ve süzgeç sekme değiştirince korunur. |
| Kurulum durumu | Stüdyodaki Kurulum durumu kartı eksik macOS izinlerini, kullanılamayan kısayolları ve eksik yapıştırma aracını gösterir. Her sorunun yanında bir eylem düğmesi vardır. Konuşma modeli yoksa başlıkta Model gerekli yazar. |
| Sekmeler | Ctrl veya Cmd ile birlikte 1–5 tuşlarını kullanın. |

## Uygulamaya göre dikte

1. **Stüdyo → Çeviri** bölümünden **Önce Türkçe · OPUS-MT** seçeneğini indirin. Yaklaşık 112 MB’lık bu model isteğe bağlıdır. Varsayılan doğrudan çeviride Whisper tek başına çalışır.
2. **Profiller** bölümünde ChatGPT, Claude, VS Code, Cursor, Outlook veya Slack şablonunu seçin. Başka bir program için **Yeni profil → Uygulamayı algıla** düğmesine basın ve dört saniye içinde hedef pencereye geçin.
3. Dikte dilini, üslubu, temizlemeyi, sözlü düzeltmeleri ve yapıştırma davranışını seçin. İsterseniz bu profilde geçmiş kaydını kapatın. **Profili kaydet** düğmesine basın. Kaydetmeden başka bir sekmeye geçerseniz taslak korunur ve **Profiller** sekmesinde bir uyarı noktası görünür.
4. **Uygulamaya göre** seçiliyken kısayola bastığınız anda etkin uygulamanın ayarları kullanılır. Eşleşme yoksa veya stüdyoda kayıt yapıyorsanız genel ayarlar geçerlidir. Belirli bir profili her yerde kullanmak için stüdyodan veya sistem tepsisinden adıyla seçin. Bu durumda stüdyoda değiştirdiğiniz üslup ve mod seçili profile kaydedilir.

![ChatGPT masaüstü uygulaması için Türkçe konuşmadan İngilizce isteme geçiş ayarları](docs/profiles.png)

**Önce Türkçe** modunda Whisper önce Türkçe metni çıkarır. Akıllı kurallar açıkken “Bu raporu üç değil beş maddede özetle” cümlesi çevrilmeden önce “Bu raporu beş maddede özetle” olur. “Butonu kırmızı yap, pardon mavi yap” da “Butonu mavi yap.” olur. “Pardon”, “yok yok” ve “daha doğrusu” yalnızca düzeltme önceki ifadeyi tekrar ettiğinde uygulanır. Aksi hâlde iki seçenek de metinde kalır. İngilizcedeki “actually no” veya “no wait” gibi sıradan ifadeler yalnızca noktalama ile ayrıldığında düzeltme sayılır.

**AI istemi** üslubu doğrudan talimatlara öncelik verir. **Resmî**, **Samimi** ve **Doğal** seçenekleri de vardır. Kurallar tanıdık kalıpları düzenler. Qwen isteğe bağlıdır. Temizlemeyi kapatırsanız üslup ve düzeltme kuralları uygulanmaz.

**Önce Türkçe** yolunda çeviri, Türkçe metinle karşılaştırılır. Sayı veya saat, olumsuzluk, ad veya terim ya da eksik bir adım gibi bir fark bulunursa metin yapıştırılmaz, stüdyoya eklenir. **Son dikte** bölümündeki **Kontrol edilecek yerler** listesi her nedeni, varsa ilgili Türkçe cümle ve çevirisiyle birlikte gösterir. Bu denetim kurallara dayanır ve her anlam kaymasını yakalamaz.

**Son dikte → Türkçeyi düzenle ve yeniden çevir** ile son Türkçe metni değiştirin. Çeviriyi kopyalayabilir veya stüdyodaki son kayıt hâlâ yerindeyse değiştirebilirsiniz. Geri alma yalnızca taslağı etkiler. Bu işlem daha önce başka bir uygulamaya yapıştırdığınız metni değiştirmez.

![Türkçe metni düzeltip tekrar kayıt yapmadan İngilizceye çevirme](docs/retranslate.png)

## Konuşarak istem hazırlama

**Ayarlar → Kısayollar** bölümünde ham dikte, Türkçeden İngilizceye çeviri, yapılandırılmış İngilizce istem ve son dikteyi tekrar yapıştırma için ayrı tuşlar atayın. Başlatmak ve bitirmek için aynı kısayola birer kez basın. Bu dört kısayol başlangıçta boştur. Ham dikte, aynı dil ayarını kullanır ve sözlüğü atlar. Tekrar yapıştırma hedef uygulamanın yalnızca kopyalama tercihini korur. Gönderilen metni istem çerçevesiyle birlikte aynen tekrarlar. İncelemeye ayrılan bir sonucu göndermez.

Aynı bölümde **Dikteyi başlat veya bitir** satırının altındaki **Sağ Ctrl** düğmesiyle tek tuşla dikte edebilirsiniz. macOS’te **Sağ ⌥** veya **Sağ ⌘** düğmesini seçin. Tuşu tek başına basılı tutarak konuşun ve bırakın. Karma modda kısa basış eller serbest dikteyi başlatır. Tuş başka bir tuşla birlikte basılırsa yok sayılır. Esc kaydı iptal eder. Windows ve Linux’ta Sağ Alt sunulmaz, çünkü Türkçe klavyede AltGr işlevi görür. Bu seçenek isteğe bağlıdır. Ctrl + Alt kısayolu gibi bu tuş da düşük seviyeli klavye kancası gerektirir ve Wayland’da çalışmayabilir.

Düzeltmeler açıkken “Son cümleyi sil”, “Önceki cümleyi sil” ve “Baştan başla” komutlarını ayrı birer cümle olarak söyleyin. Komuttan önce “Tamam,” veya “Hayır,” gibi kısa bir ünlem gelebilir. “Hata olursa, baştan başla.” gibi cümlenin parçası olan bir komut metinde kalır. “Yeni paragraf” yeni bir metin bloğu açar. Bu komutlar yalnızca o anki kaydı düzenler. İngilizcede “Delete the last sentence”, “Remove the last sentence”, “Start over” ve “New paragraph” ifadelerini kullanabilirsiniz. Türkçe komutlar için **Önce Türkçe** yolunu öneririz. Doğrudan çeviride yalnızca İngilizce sonuç işlenebilir.

**Profiller → İstem düzeni, talimatlar, çerçeve ve yapıştırma** bölümünde AI istemi üslubunda en az üç cümlelik tek paragraflı istemleri bölümlere ayırabilirsiniz. İlk cümle amaç olur. Kalan cümleler gereksinimlere ve kısıtlara ayrılır. Yeni AI istemi şablonlarında bu seçenek açıktır. “Kodu incele. Testleri çalıştır. Kodu değiştirme.” gibi bir istemi deneyin.

Aynı bölümdeki **İstem çerçevesi** alanları her isteme sabit bir metin ekler. **Her istemin başına ekle** ve **Her istemin sonuna ekle** alanları en çok 500 karakter alır. Örneğin sona “Please answer in Turkish.” yazarak yanıtı Türkçe isteyebilirsiniz. Aynı satırı **“Please answer in Turkish.” satırını ekle** düğmesi de ekler. Çerçeve yalnızca kısayolla başlatılan dikte başka bir uygulamaya yapıştırılırken veya panoya kopyalanırken eklenir. Çeviriden ve temizlemeden geçmez. Stüdyo taslağına eklenmez ve ham dikte kısayolunda kullanılmaz. Genel çerçeve **Ayarlar → Yazım ve pano** altındadır. Profildeki çerçeve, boş olsa bile genel çerçevenin yerine geçer.

![İstem, uygulamaya özel talimat ve yapıştırma seçenekleri](docs/prompt-settings.png)

**Ayarlar → Yazım ve pano** altında Qwen, Ollama veya LM Studio’yu seçin. Stüdyoda ya da ilgili profilde temizlemeyi **Kurallar + seçili düzenleyici** olarak ayarlayın. Yalnızca kurallar açıkken ek talimatlar kullanılmaz. Ollama ve LM Studio için bilgisayarınızdaki sunucuyu başlatın, kurulu yerel modelin adını kaydedin ve Stüdyo’da önizlemeyi deneyin. Sözyaz bu sunuculara ses göndermez. Düzenleme metnini ve talimatlarını yerel sunucuya iletir. Sunucunun kayıt ve bulut ayarlarını kontrol edin. Yanıt alınamazsa veya korunan bir ayrıntı değişirse kuralların sonucu kullanılır.

**Ayarlar → Ses ve hız** altında mikrofonu açık tutma ve kayıt sesleri isteğe bağlıdır. Dinleme göstergesi ilk ses paketiyle etkinleşir. Silero konuşma algılama ve duraklamalarda yazıya çevirme başlangıçta açıktır. Sessiz konuşma atlanırsa algılamayı kapatmayı deneyin. Model beş dakika boşta kaldığında bellekten çıkar. Windows’ta DirectML, macOS’te Core ML ve desteklenen Linux sistemlerinde CUDA denenir. Desteklenmeyen işlemler CPU’da çalışabilir. **Gizlilik ve sistem** bölümünden arka planda başlatmayı ve kurulu uygulamanın oturum açılışında çalışmasını ayarlayın.

![Ses ve hız ayarları](docs/audio-settings.png)

## Gizlilik ve modeller

- Açılışta ağ isteği yapılmaz. Chromium’un yazım denetimi sözlükleri indirilmez. İnternet yalnızca sizin başlattığınız model indirmeleri için kullanılır.
- Program eşleştirmesi Windows’ta işlem adına, macOS’te uygulama kimliğine, X11’de ise xprop üzerinden WM_CLASS değerine dayanır. Pencere başlıkları ve adresler okunmaz. Aynı tarayıcıdaki sekmeler birbirinden ayırt edilmez. Wayland’da veya siteye özel kullanımda profili elle seçin.
- Hedef değişikliği algılanırsa sonuç stüdyoya gider. Otomatik seçimde uygulamaya bağlı profiller varken hedef hiç algılanamazsa geçmişe de yazılmaz. Aynı uygulamadaki alan değişiklikleri algılanamayabilir. Hassas metinleri stüdyoda gözden geçirin.
- Stüdyoda başlatılan dikte metni doğrudan taslağa gider. Taslak uygulamadan çıkınca silinir. Geçmişte tek tek dikteler tutulabilir.
- Otomatik yapıştırmayı kapatırsanız başka uygulamalarda başlattığınız dikte yalnızca panoya kopyalanır. Pano yöneticileri ve hedef uygulama metni saklayabilir. **Önceki pano içeriğini geri yükle** seçeneği metni, biçimlendirmeyi ve görselleri geri yükler. Kopyalanmış dosyalar geri yüklenmeyebilir. Toplam 32 MiB’ı aşan pano içeriğinde yalnızca metin geri yüklenir.
- Geçmiş varsayılan olarak açıktır. En fazla 200 metin yerel diskte şifrelenmeden saklanır. Kapatmak yeni kayıtları durdurur. Mevcut kayıtları silmek için **Geçmiş → Tümünü sil** seçeneğini kullanın. Ses dosyası oluşturulmaz. İstem çerçevesi eklenen dikteler, tekrar yapıştırılabilmeleri için gönderilen hâliyle de kaydedilir. Geçmiş ekranı çerçevesiz metni gösterir.
- Ayar dosyası bozulursa Sözyaz varsayılan ayarlarla ve dikte geçmişi kapalı açılır. Dosyanın yalnızca bir bölümü okunamazsa o ayarlar atlanır veya sıfırlanır. İki durumda da özgün dosya settings.json.corrupt adıyla saklanır ve ekranın üstünde bir uyarı görünür. Bu dosyada profilleriniz ve sözlüğünüz bulunabilir.
- Ayar dosyası şu anda okunamıyorsa varsayılan ayarlar yalnızca o oturumda kullanılır, dikte geçmişi kapalıdır ve değişiklikler kaydedilmez. Kayıtlı ayarlarınız silinmez. Sözyaz’ı yeniden başlatın. Sorun sürerse **Ayarlar** sekmesindeki **Varsayılana dön** düğmesi yeni bir ayar dosyası başlatır ve okunamayan dosyayı settings.json.corrupt adıyla saklar.
- Kurulum paketleri Whisper Medium q8 modelini içerir. Daha küçük Whisper modelleri ve isteğe bağlı Qwen düzenleyicileri **Modeller** bölümünden indirilir. İndirme için internet gerekir. Model indirilirken kısayola basarsanız gösterge “Model indiriliyor. Bitince dikte edebilirsiniz.” iletisini gösterir. Whisper otomatik hızlandırmayı dener. Diğer gömülü modeller CPU kullanır.
- Uygulama ilk açılışta Türkçe arayüzle ve Türkçe → İngilizce çeviriyle başlar. Fısılda’dan yükseltmelerde mevcut tercihler ve model klasörü korunur.

## Kurulum ve izinler

[GitHub Releases](https://github.com/Distorstar/fisilda-ama-ingilicce/releases) sayfasında seçtiğiniz sürümün dosyalarını kullanın. Eski sürümler Fısılda adıyla yayımlandı.

| Sistem | Paket | Gerektiğinde |
| --- | --- | --- |
| Windows x64 | .exe veya .zip | Mikrofon erişimini açın. |
| macOS | .dmg veya .zip | Mikrofon ve Erişilebilirlik izinlerini kontrol edin. |
| Linux | .AppImage veya .deb | X11 için xdotool, Wayland için wtype veya ydotool gerekebilir. Yalnızca değiştirici tuşlar veya Sağ Ctrl çalışmazsa Ctrl + Alt + Space deneyin. |

## English

Sözyaz turns spoken Turkish into English prompts on your device. Choose **EN** in the lower left to switch the interface. **Ctrl + Alt + M** switches between translation and same-language dictation independently of the interface.

Hold **Ctrl + Alt** (Control + Option on macOS) while speaking, then release to translate. Tap once to start hands-free and again to finish. Keep the target field focused until the text appears. Sözyaz does not press Enter. Disable **Paste into other apps** to copy only. Each take ends automatically after five minutes. To dictate with one key, choose **Right Ctrl** under **Settings → Shortcuts** (**Right ⌥** or **Right ⌘** on macOS).

For longer prompts, use the studio microphone. Combine takes into paragraphs, review the original Whisper output and copy the edited prompt. The draft is temporary. The optional local history keeps up to 200 transcripts in plain text and is on by default. Turn it off in Settings and clear existing entries in History. Audio is processed locally. Sözyaz makes no network requests at startup. Only the model downloads you start need internet access. If you press the shortcut while a model downloads, the indicator says so.

The **Setup status** card in Studio lists missing macOS permissions, unavailable shortcuts and a missing paste tool, each with an action button. Without a speech model, Studio shows **Model required**. History groups entries by day. Search and the filter stay set when you switch tabs. The **Needs review** filter lists translations held for review. You can add several entries to the prompt in one visit.

If the settings file is damaged, Sözyaz starts with defaults and history off. If only part of it cannot be read, those settings are skipped or reset. Either way the original file is kept as settings.json.corrupt and a notice appears. That file may contain your profiles and glossary. If the file cannot be read right now, defaults apply for that session only, history is off and changes are not saved. Your saved settings are not deleted. Restart Sözyaz. If the problem persists, **Restore defaults** in Settings starts a new settings file and keeps the unreadable one as settings.json.corrupt.

### Set up AI prompting

1. In **Studio → Translation**, download **Turkish first · OPUS-MT** once (about 112 MB). The default direct route uses Whisper alone. Turkish first transcribes spoken Turkish, applies your corrections and translates each sentence locally.
2. Open **Profiles** and save the **ChatGPT** template. Choose **AI prompt**, **Smart rules**, **Resolve corrections** and **Turkish first**. Try “Bana üç, pardon, beş farklı öneri ver.” In a synthetic speech test this produced “Give me five different suggestions.”
3. Leave **By application** selected to match the desktop app when you start dictation. For other programs choose **Detect app** and switch to the target within four seconds. Pick a named profile in Studio or the tray to use it everywhere, including Studio itself. Select **Global settings** to bypass automatic matching. An unsaved profile draft is kept when you switch tabs, and **Profiles** shows a warning dot.

Spoken corrections with “pardon”, “yok yok” or “daha doğrusu” apply only when the repair repeats the earlier phrase. “Butonu kırmızı yap, pardon mavi yap” becomes “Butonu mavi yap.” Otherwise both versions stay in the text. Ordinary phrases such as “actually no” or “no wait” count as corrections only when punctuation sets them off.

Matching uses the Windows executable name, macOS bundle ID or X11 window class via xprop. A browser profile applies to all tabs. Use manual selection on Wayland and for specific websites. If the detected target changes, or the Turkish-first translation check finds a difference, the text goes to Studio instead of being pasted. **Last dictation → What to check** names each reason, such as a number or time, a negation, a name or a missing step, with the Turkish sentence and its English translation where available. The check is rule-based and cannot catch every change in meaning. Keep the same field focused because an app identity cannot distinguish individual fields.

**Last dictation → Edit Turkish and translate again** lets you correct the Turkish transcript and preview an English revision without recording again. Copy it or replace the last intact Studio take. This leaves earlier pastes and history untouched. The source editor accepts up to 4,000 characters. Tone and spoken correction rules require cleanup to be enabled. A profile can opt out of history even when global history is on.

### Faster daily use

- In **Settings → Shortcuts**, assign the four optional actions. Press once to start and again to finish. Raw dictation skips editing and glossary rules. Translation uses natural tone. Structured English prompt turns corrections and section headings on for that take. Paste last dictation respects the current destination’s copy-only preference, repeats exactly what was sent, including the prompt frame, and holds flagged translations for review.
- Under **Settings → Shortcuts**, choose **Right Ctrl** below **Start or finish dictation** (**Right ⌥** or **Right ⌘** on macOS). Hold the key on its own while speaking. A short tap starts hands-free dictation in Hybrid mode. The key is ignored when pressed together with another key, and Esc cancels. Right Alt is not offered on Windows and Linux because it acts as AltGr on Turkish keyboards. Using it is optional. Like Ctrl + Alt, it needs the low-level keyboard hook and may not work on Wayland.
- With corrections enabled, dictate “Son cümleyi sil”, “Önceki cümleyi sil”, “Baştan başla” or “Yeni paragraf”. The English equivalents are “Delete the last sentence”, “Remove the last sentence”, “Start over” and “New paragraph”. Speak the delete and start-over commands as separate sentences. A short interjection such as “Tamam,” or “Okay,” may come first. A command inside a sentence, such as “If it fails, start over.”, stays as text. Commands apply only to the current take. Use **Turkish first** for source-language edits, glossary matching and checks for changed quantities, dropped instructions and lost names. These checks cannot catch every change in meaning.
- Under **Profiles → Prompt structure, instructions, frame and paste keys**, choose standard paste, Ctrl/Cmd + Shift + V or Shift + Insert on supported platforms. Enable clipboard restoration under **Privacy & system** before changing the delay. Text, formatting and images are restored. Copied files may not be. Above 32 MiB in total, only the text is restored. Structured AI prompts use the first sentence as the objective, then group remaining sentences as requirements and constraints. Short prompts and existing paragraphs keep their layout.
- **Prompt frame** adds fixed text to every prompt: **Add before every prompt** and **Add after every prompt**, up to 500 characters each. For example, **Add “Please answer in Turkish.”** asks for a reply in Turkish. The frame is added only when a shortcut dictation is pasted into another app or copied to the clipboard. It skips translation and cleanup, the Studio draft and the raw dictation shortcut. Set the global frame under **Settings → Writing & paste**. A profile’s frame replaces it, even when empty. History also stores the framed text as sent, so it can be pasted again. The History view shows it without the frame.
- Under **Writing & paste**, select Qwen, Ollama or LM Studio. Enable **Rules + your editor** in Studio or a profile to apply custom instructions. Run the chosen server and save a locally installed model ID. Only the draft and editing instructions are sent over loopback. Check your server’s logging and cloud settings. The app keeps the rule-based version when the editor fails or changes a protected detail.
- **Audio & speed** offers optional microphone standby and start/stop cues. Standby keeps the OS microphone active without storing idle audio. Speech detection and transcription at pauses are enabled by default. The app tries DirectML on Windows, Core ML on macOS or CUDA on supported Linux hosts, with CPU fallback. Models unload after five idle minutes by default. **Privacy & system** includes background launch and launch at login for packaged builds.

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
