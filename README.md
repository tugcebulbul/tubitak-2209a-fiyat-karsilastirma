# Fiyatları Karşılaştır — TÜBİTAK 2209-A Tarayıcı Eklentisi

**Fiyatları Karşılaştır**, e-ticaret platformlarında (**Trendyol**, **Hepsiburada**, **n11**) aynı ürün ve varyantlara ait güncel teklifleri doğrulayarak karşılaştıran, ürün ve satıcı değerlendirme puanlarını ayrı alanlarda sunan ve isteğe bağlı yerel yapay zekâ öneri servisi içeren **TÜBİTAK 2209-A** araştırma projesi tarayıcı eklentisi prototipidir.

- **Araştırmacılar:** Tuğçe Bülbül, Şulenur Koca
- **Danışman:** Öğr. Gör. Dr. Fatma Neda Topuz
- **Kurum:** Osmaniye Korkut Ata Üniversitesi, Bilgisayar Mühendisliği Bölümü

---

## Temel Özellikler

- **Sayfa İçi Entegrasyon:** Ürün detay sayfasında `MutationObserver` ve Shadow DOM izolasyonu ile **Sepete Ekle** düğmesinin yanında **Fiyatları Karşılaştır** düğmesi ve sağ tarafta kayan karşılaştırma paneli açılır.
- **Standart Veri Çıkarımı:** JSON-LD (`Schema.org/Product` / `Offer`) ve mağazaya özel DOM seçicileri üzerinden ürün adı, marka, model, barkod (`GTIN`/`EAN`), fiyat, para birimi, ürün puanı, değerlendirme sayısı ve satıcı puanı ortak JSON yapısına dönüştürülür.
- **Çok Ölçütlü Ürün ve Varyant Eşleştirme:**
  - Öncelikle barkod (`GTIN`) ve üretici model kodu (`MPN`) kontrol edilir.
  - Bu alanlar yoksa marka, Levenshtein/Jaccard metin benzerliği ve kategoriye özgü zorunlu varyant kuralları (telefonlarda depolama/RAM/renk, ayakkabılarda numara/renk, giyimde beden/renk, kişisel bakımda hacim/paket adedi/ürün tipi) birlikte değerlendirilir.
- **Doğrulanmış Fiyat Sıralaması:** Yalnızca aynı ürün ve varyanta ait, güncel TL fiyatı doğrulanan en düşük fiyatlı ilk **5 teklif** sıralanır. Eksik puanlar tahmin edilmez, **Bilgi mevcut değil** olarak belirtilir.
- **Açıklanabilir Yapay Zekâ Önerisi (İsteğe Bağlı):** Yerel Node.js servisi en ucuz beş doğrulanmış teklifi, fiyat ve satıcı puanı dengesi başta olmak üzere değerlendirmesi için LLM API'sine gönderir. Servis, önerilen teklif kimliğini doğrular ve gerekçedeki değerleri kaynak tekliften alır.

---

## Kurulum ve Kullanım

### Google Chrome, Microsoft Edge, Brave ve Opera (Chromium)

1. Depoyu klonlayın veya ZIP olarak indirin:
   ```bash
   git clone https://github.com/tugcebulbul/tubitak-2209a-fiyat-karsilastirma.git
   ```
2. Tarayıcıda `chrome://extensions` (veya ilgili tarayıcının eklenti yönetimi) sayfasını açın.
3. **Geliştirici modu**nu etkinleştirin ve **Paketlenmemiş öğe yükle** seçeneğiyle proje içindeki `extension/` klasörünü seçin.
4. Trendyol, Hepsiburada veya n11 üzerinde bir ürün sayfası açın (eklenti yeni yüklendiyse sayfayı yenileyin) ve **Fiyatları Karşılaştır** düğmesine veya araç çubuğundaki eklenti simgesine tıklayın.

### Mozilla Firefox

1. Kaynak dosyalarında değişiklik yaptıysanız proje kökünde Firefox paketini güncelleyin:
   ```bash
   node research/build.mjs
   ```
2. Firefox'ta `about:debugging#/runtime/this-firefox` adresini açın.
3. **Geçici Eklenti Yükle (Load Temporary Add-on)** ile `build/firefox/manifest.json` dosyasını seçin.

---

## Yerel Yapay Zekâ Öneri Servisi (İsteğe Bağlı)

Fiyat karşılaştırması Node.js servisi olmadan çalışır. Araştırma prototipinde isteğe bağlı AI önerisi, API anahtarını sunucu tarafında saklayan ve `127.0.0.1:8787` adresinde çalışan yerel HTTPS servisi üzerinden sınanır. Servis Node.js 22 veya üzerini gerektirir.

1. `127.0.0.1` için tarayıcının güvendiği yerel TLS sertifikası ve özel anahtarı hazırlayın.
2. Servisi başlatın (Chrome için uzantı kimliğini, Firefox için `moz-extension://` kökenini yazın):
   ```powershell
   $env:LLM_API_KEY = [Net.NetworkCredential]::new('', (Read-Host 'Gemini veya OpenAI API anahtarı' -AsSecureString)).Password
   $env:COMPARE_TLS_CERT = 'C:\sertifikalar\localhost.pem'
   $env:COMPARE_TLS_KEY = 'C:\sertifikalar\localhost-key.pem'
   $env:COMPARE_EXTENSION_ORIGIN = 'chrome-extension://UZANTI_KIMLIGI'
   node server/server.mjs
   ```
3. Tarama sonunda en az iki teklif doğrulanırsa öneri otomatik istenir. Seçilen teklifin kartı yeşil çerçeve, **AI Önerisi** etiketi ve gerekçesiyle gösterilir. İşiniz bitince servisi `Ctrl+C` ile durdurun ve `Remove-Item Env:LLM_API_KEY` komutunu çalıştırın.

Servis, doluysa `LLM_API_KEY` değişkenine öncelik verir. Anahtar biçimi veya yetki hatasında sağlayıcıdan yalnızca API anahtarını kopyalayın, kullandığınız ortam değişkenini güncelleyin ve Node.js servisini yeniden başlatın.

> Öneri isteği fiyat, para birimi, teklif kimliği, ürün ve satıcı puanları, puan ölçekleri ve değerlendirme sayısı içerir. Model teklif kimliğini ve kullandığı ölçütleri döndürür. Sunucu gerekçeyi doğrulanmış fiyat ve puanlarla oluşturur.

---

## Yetkili Teklif Kataloğu (İsteğe Bağlı)

Yazılı erişim ve gösterim izni verilen yerel JSON veya HTTPS katalog beslemeleri `server/catalog.mjs` üzerinden karşılaştırmaya dahil edilebilir:

1. `server/.env.example` dosyasını referans alarak yerel `server/.env` dosyanızı oluşturun (`.env` dosyaları `.gitignore` ile korunur, depoya eklemeyin).
2. `COMPARE_CATALOG_FILE` veya `COMPARE_<MAĞAZA>_FEED_URL` / `COMPARE_<MAĞAZA>_FEED_TOKEN` değişkenlerini ayarlayıp servisi başlatın:
   ```bash
   node --env-file=server/.env server/server.mjs
   ```
3. Bir saatten eski veya `currency: "TRY"`, `available: true` koşullarını sağlamayan kayıtlar sıralamaya alınmaz.

---

## Proje Yapısı

| Dosya / Klasör | Açıklama |
| --- | --- |
| `extension/manifest.json` | Chrome Manifest V3 yapılandırması ve izinler |
| `extension/adapters/` | Trendyol, Hepsiburada ve n11 için arama yolu, URL ve DOM seçicileri |
| `extension/sites.js` | JSON-LD / Schema.org ve DOM veri çıkarımı, satıcı ve varyant ayrıştırma |
| `extension/core.js` | GTIN/MPN kontrolü, kategori kuralları, Levenshtein/Jaccard eşleştirme ve öneri doğrulama |
| `extension/content-script.js` | `MutationObserver` ile sayfa içi buton yerleşimi ve Shadow DOM yan paneli |
| `extension/catalog-html.js` | İndirilen mağaza HTML'sini ayrıştırmadan önce güvenli biçimde temizleyen modül |
| `extension/results.js` | Paralel aday taraması (55 sn ortak süre, 4,5 sn istek sınırı) ve sonuç kartları |
| `extension/background.js` | Karşılaştırma verisi aktarımı ve gerektiğinde arka plan sekmesiyle satıcı doğrulama |
| `server/server.mjs` | Yerel HTTPS öneri ve yetkili katalog servisi |
| `server/llm-key.mjs`, `server/llm-recommendation.mjs` | API anahtarı biçim kontrolü ve kaynak tekliflerden gerekçe oluşturma |
| `server/catalog.mjs` | Yetkili yerel/HTTPS katalog okuyucu ve şema doğrulayıcı |
| `research/` | Birim/entegrasyon testleri, Firefox derleyici, eşleştirme ve SUS ölçüm araçları |
| `build/firefox/` | `node research/build.mjs` ile üretilen Firefox WebExtensions paketi |

---

## Test ve Araştırma Araçları

- **Otomatik Testler:**
  ```bash
  npm test
  ```
- **Eşleştirme Değerlendirmesi (A: Başlık Benzerliği vs B: Çok Ölçütlü):**
  ```bash
  node research/evaluate.mjs
  node research/evaluate.mjs research/saha.json research/eslestirme-sonuclari.json
  ```
- **90 Çiftlik Boş Saha Şablonu Oluşturma:**
  ```bash
  node research/sahaya-hazirla.mjs research/saha.json
  ```
- **Veri Çıkarımı, Öneri ve SUS Ölçümü:**
  ```bash
  node research/measure.mjs research/olcumler.json research/olcum-sonuclari.json
  ```
  Saha toplama ve değerlendirme protokolü için [`research/SAHA-PLANI.md`](research/SAHA-PLANI.md) dosyasına bakın.

---

## Kaynaklar ve Lisans Notu

- Tarayıcı uyumluluğu için `extension/vendor/browser-polyfill.js` ([`extension/vendor/LICENSE`](extension/vendor/LICENSE)) kullanılmıştır.
- Eklenti mimarisinde [Chrome Extensions Network Requests](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests) ve [MDN WebExtensions Background Scripts](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Background_scripts) belgeleri esas alınmıştır.
- Yapılandırılmış öneri çıktısı [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs) şemasıyla doğrulanmaktadır.
