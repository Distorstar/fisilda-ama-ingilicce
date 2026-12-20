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
| İptal | Esc veya göstergedeki × düğmesi. Tamamlanmış yapıştırmayı geri almaz. |
| Çeviri veya aynı dil | Ctrl + Alt + M ya da stüdyodaki mod seçimi. Aynı dil modunda Türkçe, İngilizce veya otomatik algılama kullanılabilir. |
| Arayüz dili | Sol alttaki TR ve EN düğmeleri yalnızca arayüz dilini değiştirir. |
| Teknik terimler | Ayarlar → Yazım ve pano → Kişisel sözlük. Örneğin “super base” ifadesini “Supabase” olarak düzeltin. Önce Türkçe modunda düzeltmeler çeviriden önce uygulanır. |
| Önceki metinler | Geçmiş’te arayın, kopyalayın veya isteme ekleyin. |
| Sekmeler | Ctrl veya Cmd ile birlikte 1–5 tuşlarını kullanın. |

## Uygulamaya göre dikte

1. **Stüdyo → Çeviri** bölümünden **Önce Türkçe · OPUS-MT** seçeneğini indirin. Yaklaşık 112 MB’lık bu model isteğe bağlıdır. Varsayılan doğrudan çeviride Whisper tek başına çalışır.
2. **Profiller** bölümünde ChatGPT, Claude, VS Code, Cursor, Outlook veya Slack şablonunu seçin. Başka bir program için **Yeni profil → Uygulamayı algıla** düğmesine basın ve dört saniye içinde hedef pencereye geçin.
3. Dikte dilini, üslubu, temizlemeyi, sözlü düzeltmeleri ve yapıştırma davranışını seçin. İsterseniz bu profilde geçmiş kaydını kapatın. **Profili kaydet** düğmesine basın.
4. **Uygulamaya göre** seçiliyken kısayola bastığınız anda etkin uygulamanın ayarları kullanılır. Eşleşme yoksa veya stüdyoda kayıt yapıyorsanız genel ayarlar geçerlidir. Belirli bir profili her yerde kullanmak için stüdyodan veya sistem tepsisinden adıyla seçin. Bu durumda stüdyoda değiştirdiğiniz üslup ve mod seçili profile kaydedilir.

![ChatGPT masaüstü uygulaması için Türkçe konuşmadan İngilizce isteme geçiş ayarları](docs/profiles.png)

**Önce Türkçe** modunda Whisper önce Türkçe metni çıkarır. Akıllı kurallar açıkken “Bu raporu üç değil beş maddede özetle” cümlesi çevrilmeden önce “Bu raporu beş maddede özetle” olur. **AI istemi** üslubu doğrudan talimatlara öncelik verir. **Resmî**, **Samimi** ve **Doğal** seçenekleri de vardır. Kurallar tanıdık kalıpları düzenler. Qwen isteğe bağlıdır. Temizlemeyi kapatırsanız üslup ve düzeltme kuralları uygulanmaz.

**Son dikte → Türkçeyi düzenle ve yeniden çevir** ile son Türkçe metni değiştirin. Çeviriyi kopyalayabilir veya stüdyodaki son kayıt hâlâ yerindeyse değiştirebilirsiniz. Geri alma yalnızca taslağı etkiler. Bu işlem daha önce başka bir uygulamaya yapıştırdığınız metni değiştirmez.

![Türkçe metni düzeltip tekrar kayıt yapmadan İngilizceye çevirme](docs/retranslate.png)

## Konuşarak istem hazırlama

**Ayarlar → Kısayollar** bölümünde ham dikte, Türkçeden İngilizceye çeviri, yapılandırılmış İngilizce istem ve son dikteyi tekrar yapıştırma için ayrı tuşlar atayın. Başlatmak ve bitirmek için aynı kısayola birer kez basın. Bu dört kısayol başlangıçta boştur. Ham dikte, aynı dil ayarını kullanır ve sözlüğü atlar. Tekrar yapıştırma hedef uygulamanın yalnızca kopyalama tercihini korur. İncelemeye ayrılan bir sonucu göndermez.

Düzeltmeler açıkken “Son cümleyi sil” ve “Baştan başla” komutlarını ayrı birer cümle olarak söyleyin. “Yeni paragraf” yeni bir metin bloğu açar. Bu komutlar yalnızca o anki kaydı düzenler. İngilizcede “Delete the last sentence”, “Start over” ve “New paragraph” ifadelerini kullanabilirsiniz. Türkçe komutlar için **Önce Türkçe** yolunu öneririz. Doğrudan çeviride yalnızca İngilizce sonuç işlenebilir.

**Profiller → İstem düzeni, talimatlar ve yapıştırma** bölümünde AI istemi üslubunda en az üç cümlelik tek paragraflı istemleri bölümlere ayırabilirsiniz. İlk cümle amaç olur. Kalan cümleler gereksinimlere ve kısıtlara ayrılır. Yeni AI istemi şablonlarında bu seçenek açıktır. “Kodu incele. Testleri çalıştır. Kodu değiştirme.” gibi bir istemi deneyin.

![İstem, uygulamaya özel talimat ve yapıştırma seçenekleri](docs/prompt-settings.png)

**Ayarlar → Yazım ve pano** altında Qwen, Ollama veya LM Studio’yu seçin. Stüdyoda ya da ilgili profilde temizlemeyi **Kurallar + seçili düzenleyici** olarak ayarlayın. Yalnızca kurallar açıkken ek talimatlar kullanılmaz. Ollama ve LM Studio için bilgisayarınızdaki sunucuyu başlatın, kurulu yerel modelin adını kaydedin ve Stüdyo’da önizlemeyi deneyin. Sözyaz bu sunuculara ses göndermez. Düzenleme metnini ve talimatlarını yerel sunucuya iletir. Sunucunun kayıt ve bulut ayarlarını kontrol edin. Yanıt alınamazsa veya korunan bir ayrıntı değişirse kuralların sonucu kullanılır.

**Ayarlar → Ses ve hız** altında mikrofonu açık tutma ve kayıt sesleri isteğe bağlıdır. Dinleme göstergesi ilk ses paketiyle etkinleşir. Silero konuşma algılama ve duraklamalarda yazıya çevirme başlangıçta açıktır. Sessiz konuşma atlanırsa algılamayı kapatmayı deneyin. Model beş dakika boşta kaldığında bellekten çıkar. Windows’ta DirectML, macOS’te Core ML ve desteklenen Linux sistemlerinde CUDA denenir. Desteklenmeyen işlemler CPU’da çalışabilir. **Gizlilik ve sistem** bölümünden arka planda başlatmayı ve kurulu uygulamanın oturum açılışında çalışmasını ayarlayın.

![Ses ve hız ayarları](docs/audio-settings.png)

## Gizlilik ve modeller

- Program eşleştirmesi Windows’ta işlem adına, macOS’te uygulama kimliğine, X11’de ise xprop üzerinden WM_CLASS değerine dayanır. Pencere başlıkları ve adresler okunmaz. Aynı tarayıcıdaki sekmeler birbirinden ayırt edilmez. Wayland’da veya siteye özel kullanımda profili elle seçin.
- Hedef değişikliği algılanırsa sonuç stüdyoya gider. Otomatik seçimde uygulamaya bağlı profiller varken hedef hiç algılanamazsa geçmişe de yazılmaz. Aynı uygulamadaki alan değişiklikleri algılanamayabilir. Hassas metinleri stüdyoda gözden geçirin.
- Stüdyoda başlatılan dikte metni doğrudan taslağa gider. Taslak uygulamadan çıkınca silinir. Geçmişte tek tek dikteler tutulabilir.
- Otomatik yapıştırmayı kapatırsanız başka uygulamalarda başlattığınız dikte yalnızca panoya kopyalanır. Pano yöneticileri ve hedef uygulama metni saklayabilir. Önceki pano içeriğini geri yükleme seçeneği düz metinle sınırlıdır.
- Geçmiş varsayılan olarak açıktır. En fazla 200 metin yerel diskte şifrelenmeden saklanır. Kapatmak yeni kayıtları durdurur. Mevcut kayıtları silmek için **Geçmiş → Tümünü sil** seçeneğini kullanın. Ses dosyası oluşturulmaz.
- Kurulum paketleri Whisper Medium q8 modelini içerir. Daha küçük Whisper modelleri ve isteğe bağlı Qwen düzenleyicileri **Modeller** bölümünden indirilir. İndirme için internet gerekir. Whisper otomatik hızlandırmayı dener. Diğer gömülü modeller CPU kullanır.
- Uygulama ilk açılışta Türkçe arayüzle ve Türkçe → İngilizce çeviriyle başlar. Fısılda’dan yükseltmelerde mevcut tercihler ve model klasörü korunur.

## Kurulum ve izinler

[GitHub Releases](https://github.com/Distorstar/fisilda-ama-ingilicce/releases) sayfasında seçtiğiniz sürümün dosyalarını kullanın. Eski sürümler Fısılda adıyla yayımlandı.

| Sistem | Paket | Gerektiğinde |
| --- | --- | --- |
| Windows x64 | .exe veya .zip | Mikrofon erişimini açın. |
| macOS | .dmg veya .zip | Mikrofon ve Erişilebilirlik izinlerini kontrol edin. |
| Linux | .AppImage veya .deb | X11 için xdotool, Wayland için wtype veya ydotool gerekebilir. Yalnızca değiştirici tuşlar çalışmazsa Ctrl + Alt + Space deneyin. |

## English

Sözyaz turns spoken Turkish into English prompts on your device. Choose **EN** in the lower left to switch the interface. **Ctrl + Alt + M** switches between translation and same-language dictation independently of the interface.

Hold **Ctrl + Alt** (Control + Option on macOS) while speaking, then release to translate. Tap once to start hands-free and again to finish. Keep the target field focused until the text appears. Sözyaz does not press Enter. Disable **Paste into other apps** to copy only. Each take ends automatically after five minutes.

For longer prompts, use the studio microphone. Combine takes into paragraphs, review the original Whisper output and copy the edited prompt. The draft is temporary. The optional local history keeps up to 200 transcripts in plain text and is on by default. Turn it off in Settings and clear existing entries in History. Audio is processed locally. Downloads need internet access.

### Set up AI prompting

1. In **Studio → Translation**, download **Turkish first · OPUS-MT** once (about 112 MB). The default direct route uses Whisper alone. Turkish first transcribes spoken Turkish, applies your corrections and translates each sentence locally.
2. Open **Profiles** and save the **ChatGPT** template. Choose **AI prompt**, **Smart rules**, **Resolve corrections** and **Turkish first**. Try “Bana üç, pardon, beş farklı öneri ver.” In a synthetic speech test this produced “Give me five different suggestions.”
3. Leave **By application** selected to match the desktop app when you start dictation. For other programs choose **Detect app** and switch to the target within four seconds. Pick a named profile in Studio or the tray to use it everywhere, including Studio itself. Select **Global settings** to bypass automatic matching.

Matching uses the Windows executable name, macOS bundle ID or X11 window class via xprop. A browser profile applies to all tabs. Use manual selection on Wayland and for specific websites. If the detected target changes or a translation check flags a possible omission, review the text in Studio. Keep the same field focused because an app identity cannot distinguish individual fields.

**Last dictation → Edit Turkish and translate again** lets you correct the Turkish transcript and preview an English revision without recording again. Copy it or replace the last intact Studio take. This leaves earlier pastes and history untouched. The source editor accepts up to 4,000 characters. Tone and spoken correction rules require cleanup to be enabled. A profile can opt out of history even when global history is on.

### Faster daily use

- In **Settings → Shortcuts**, assign the four optional actions. Press once to start and again to finish. Raw dictation skips editing and glossary rules. Translation uses natural tone. Structured English prompt turns corrections and section headings on for that take. Paste last dictation respects the current destination’s copy-only preference and holds flagged translations for review.
- With corrections enabled, dictate “Son cümleyi sil”, “Baştan başla” or “Yeni paragraf”. The English equivalents are “Delete the last sentence”, “Start over” and “New paragraph”. Speak destructive edits as separate sentences. They apply only to the current take. Use **Turkish first** for source-language edits, glossary matching and checks for changed quantities, dropped instructions and lost names. These checks cannot catch every change in meaning.
- Under **Profiles → Prompt structure, instructions and paste keys**, choose standard paste, Ctrl/Cmd + Shift + V or Shift + Insert on supported platforms. Enable clipboard restoration under **Privacy & system** before changing the delay. Only plain text is restored. Structured AI prompts use the first sentence as the objective, then group remaining sentences as requirements and constraints. Short prompts and existing paragraphs keep their layout.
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
npm audit --omit=dev
```

Linux başsız açılış testi yalnızca test sürecinde tarayıcı korumalı alanını devre dışı bırakır. Normal çalıştırmada bu seçenek kullanılmaz.

Hedef işletim sisteminde `npm run package:win`, `npm run package:mac` veya `npm run package:linux` çalıştırın. Paketler `release/` dizinine yazılır. Yayımlama iş akışı paket sürümüyle eşleşen bir Git etiketi gerektirir.
