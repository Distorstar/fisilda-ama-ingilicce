# Fısılda (`fisilda-ama-ingilicce`)

**%100 çevrimdışı, platformlar arası Wispr tarzı sesli dikte — Türkçe konuş, tertemiz İngilizce yaz.**

Fısılda tamamen kendi bilgisayarınızda, özel bir arka plan iş parçacığında (`@huggingface/transformers` + `onnxruntime-node`) yerel ONNX modelleriyle çalışır. Bulut API anahtarı yok, ses yüklemesi yok, telemetri yok.

---

## Kuruluma Hazır İndirmeler

Hazır kurulum paketleri **Whisper Medium (`onnx-community/whisper-medium-ONNX`, `q8`) modeli içine gömülü olarak** gelir (~945 MB model ağırlığı, toplam ~1.05 GB paket). Ek hiçbir model indirmeye gerek kalmadan kurulumun hemen ardından internetsiz Türkçe → İngilizce dikte çalışır.

- **Son Sürümler:** [GitHub Releases](https://github.com/Distorstar/fisilda-ama-ingilicce/releases)
  - **Windows (x64):** `.exe` (NSIS kurulum sihirbazı) veya `.zip` (taşınabilir arşiv)
  - **macOS:** `.dmg` veya `.zip`
  - **Linux:** `.AppImage` (taşınabilir çalıştırılabilir dosya) veya `.deb` (Debian/Ubuntu paketi)

> **Neden Whisper Medium (`onnx-community/whisper-medium-ONNX`)?**
> Gerçek Türkçe konuşma kayıtları üzerinde Whisper Small, Whisper Medium (`q8`), Lite-Whisper Large v3 ve Opus-MT TR→EN modellerini karşılaştırdık. `whisper-medium-ONNX` (`q8`), işlemci (CPU) üzerinde hızlı kalırken deyimleri ve teknik terimleri doğal İngilizceye en doğru çeviren ve tek bir kurulum paketine (<2 GiB) temiz şekilde sığan model oldu.

---

## Temel Özellikler

1. **Türkçe Konuş → İngilizce Yaz (`TR → EN`)**
   - Doğal bir şekilde Türkçe konuşun — araya İngilizce yazılım ve iş terimleri (`pull request`, `backend`, `deploy`, `sprint`, `API`) karıştırsanız bile Fısılda odaktaki uygulamaya doğrudan akıcı **İngilizce** yazar.
   - İşlemci (CPU) üzerinde Whisper’ın yerleşik `{ language: 'turkish', task: 'translate' }` çeviri hattını yerel olarak çalıştırır.
2. **Aynı Dil Modu (`TR / EN / Otomatik`)**
   - `Ctrl+Alt+M` kısayoluyla (veya Stüdyo kenar çubuğundan / sistem tepsisi menüsünden) anında geçiş yaparak doğrudan Türkçe, İngilizce veya otomatik algılanan dilde dikte yapın.
3. **İki Aşamalı Akıllı Metin Temizleme**
   - **1. Aşama — Anlık Akıllı Kurallar (<1 ms, varsayılan ve her zaman hazır):** Türkçe dolgu kelimeleri (`şey`, `yani`, `ııı`, `eee`, `hani` — `bir şey`, `her şey`, `hiçbir şey`, `er ya da geç` gibi gerçek Türkçe ifadeleri koruyarak) ve İngilizce dolgu ifadeleri (`uh`, `um`, `you know`, `, I mean,`) temizler, kelime tekrarlarını birleştirir ve cümle içi düzeltmeleri çözer (`"Salı günü, yok hayır çarşamba günü"` → `"Çarşamba günü"`, `"Tuesday, no sorry Wednesday"` → `"Wednesday"`).
   - **2. Aşama — İsteğe Bağlı Yerel Qwen 2.5 Instruct Düzenleyici:** Daha uzun ve çok cümleli paragrafları yerel olarak akıcılaştırmak için **Yerel Modeller** bölümünden `Qwen2.5-0.5B-Instruct` veya `Qwen2.5-1.5B-Instruct` (`q4` ONNX) modellerini indirebilirsiniz.
4. **Wispr Tarzı Genel Kısayol (`Ctrl+Alt`) ve Odak Çalmayan Yüzen Gösterge (HUD)**
   - **Hibrit tetikleyici (varsayılan):** Bas-konuş için `Ctrl+Alt` (`⌃ ⌥` macOS) tuşlarını basılı tutun veya eller serbest kilitlemek için kısa basın (<260 ms); iptal etmek için `Esc` tuşuna basın. `Ctrl+Alt+T`, `Ctrl+Alt+M` veya Türkçe Q klavyedeki `AltGr` karakter kombinasyonları dikteyi yanlışlıkla tetiklemeden normal şekilde çalışır.
   - Odak çalmayan şeffaf HUD kapsülü (`showInactive()`), aktif editörünüzden veya sohbet uygulamanızdan klavye odağını hiç almadan canlı 24 çubuklu ses dalgası, **Bitti** ve **İptal (`✕`)** kontrollerini gösterir.
   - **Windows**, **macOS** ve **Linux** üzerinde aktif metin alanına otomatik olarak kopyalayıp yapıştırır (`Ctrl+V` / `Cmd+V`).

---

## Çevrimdışı ONNX Modelleri

`onnx-community/whisper-medium-ONNX` (`q8`) doğrudan uygulamanın kaynak dizinine (`resources/bundled-models`) gömülüdür. İsteğe bağlı ek modeller **yalnızca** uygulama içindeki **Yerel Modeller** ekranında **İndir** düğmesine tıkladığınızda indirilir ve tüm modeller her zaman `local_files_only: true` ile çevrimdışı yüklenir.

| Model | Amaç | Nicemleme | Yaklaşık Boyut |
| :--- | :--- | :--- | :--- |
| `onnx-community/whisper-medium-ONNX` *(Gömülü Varsayılan)* | En iyi yerel Türkçe → İngilizce ve Türkçe/İngilizce konuşma tanıma | `q8` kodlayıcı + `q8` çözücü | ~945 MB |
| `onnx-community/whisper-small` *(İsteğe Bağlı)* | Düşük RAM’li cihazlar için hafif ve hızlı Whisper | `fp32` kodlayıcı + `q8` çözücü | ~485 MB |
| `onnx-community/whisper-base` *(İsteğe Bağlı)* | Eski dizüstü bilgisayarlar için çok hızlı dikte | `fp32` kodlayıcı + `q8` çözücü | ~130 MB |
| `onnx-community/Qwen2.5-0.5B-Instruct` *(İsteğe Bağlı)* | 2. Aşama Akıllı Düzenleme LLM | `q4` | ~750 MB |
| `onnx-community/Qwen2.5-1.5B-Instruct` *(İsteğe Bağlı)* | Uzun paragraflar için gelişmiş akıcılık | `q4` | ~1.7 GB |

---

## Kaynak Koddan Geliştirme ve Paketleme

```bash
# 1. Bağımlılıkları yükleyin
npm install

# 2. Gömülü Whisper Medium modelini hazırlayın ve uygulama ikonunu üretin
npm run prepare-bundle

# 3. Geliştirme modunda çalıştırın
npm run dev

# 4. Tip kontrolü, birim testler, derleme ve başsız (headless) Electron duman testi
npm run typecheck
npm test
npm run build
npm run smoke-test

# 5. Tek dosya kurulum paketlerini oluşturun (gömülü Whisper Medium dahil)
npm run package:linux  # release/Fisilda-*.AppImage & .deb üretir
npm run package:win    # release/Fisilda-*.exe & .zip üretir
npm run package:mac    # release/Fisilda-*.dmg & .zip üretir
```

---

## İşletim Sistemi İzinleri ve Notlar

- **macOS:** Fısılda’nın ses kaydedebilmesi ve genel `Cmd+V` otomatik yapıştırma yapabilmesi için **Mikrofon** ve **Erişilebilirlik** izinlerini verin (Sistem Ayarları → Gizlilik ve Güvenlik). Hızlı izin düğmeleri **Kısayollar ve Sistem** sekmesinde mevcuttur.
- **Linux (X11):** Genel basılı tutma / hibrit kısayollar ve otomatik yapıştırma için `uIOhook` kullanır; gerekirse `xdotool` yedek olarak devreye girer.
- **Linux (Wayland):** Genel kısayollar Electron `globalShortcut` altyapısına (Aç/Kapat modu) geçer. Wayland otomatik yapıştırma için `wtype` veya `ydotool` kurun (aksi halde metin yapıştırmaya hazır şekilde panonuza kopyalanır).
- **Windows:** `uIOhook` genel kısayolları ve `Ctrl+V` / PowerShell `SendKeys` yedeğiyle kutudan çıktığı gibi çalışır.
