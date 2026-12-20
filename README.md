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
| Teknik terimler | Ayarlar → Kişisel sözlük. Örneğin “super base” ifadesini “Supabase” olarak düzeltin. Eşleştirme son metne uygulanır. |
| Önceki metinler | Geçmiş’te arayın, kopyalayın veya isteme ekleyin. |
| Sekmeler | Ctrl veya Cmd ile birlikte 1–4 tuşlarını kullanın. |

## Gizlilik ve modeller

- Stüdyoda başlatılan dikte metni doğrudan taslağa gider. Taslak uygulamadan çıkınca silinir. Geçmişte tek tek dikteler tutulabilir.
- Otomatik yapıştırmayı kapatırsanız başka uygulamalarda başlattığınız dikte yalnızca panoya kopyalanır. Pano yöneticileri ve hedef uygulama metni saklayabilir. Önceki pano içeriğini geri yükleme seçeneği düz metinle sınırlıdır.
- Geçmiş varsayılan olarak açıktır. En fazla 200 metin yerel diskte şifrelenmeden saklanır. Kapatmak yeni kayıtları durdurur. Mevcut kayıtları silmek için **Geçmiş → Tümünü sil** seçeneğini kullanın. Ses dosyası oluşturulmaz.
- Kurulum paketleri Whisper Medium q8 modelini içerir. Daha küçük Whisper modelleri ve isteğe bağlı Qwen düzenleyicileri **Modeller** bölümünden indirilir. İndirme için internet gerekir. Modeller yerel işlemcide çalışır.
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
