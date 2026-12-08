# TÜBİTAK 2209-A ürün ve fiyat karşılaştırma eklentisi

Tuğçe Bülbül ve Şulenur Koca’nın araştırma önerisi temel alınarak hazırlanan tarayıcı eklentisi prototipi.

## Kur ve dene

1. ZIP'i bir klasöre çıkar. Chrome'da `chrome://extensions` adresine git, **Geliştirici modu**nu aç ve **Paketlenmemiş öğe yükle** ile `extension` klasörünü seç.
2. Canlı akış için n11, Hepsiburada veya Trendyol'da doğrudan bir ürün sayfası aç. Eklenti yeni yüklendiyse sayfayı yenile. Sayfada **Fiyatları Karşılaştır**, araç çubuğunda ise **Bu ürünü karşılaştır** seçeneğini kullan.
3. Sağ panel, n11, Hepsiburada ve Trendyol tekliflerini tek listede fiyat sırasıyla gösterir. Liste aynı ürün ve varyanta ait, fiyatı doğrulanan en fazla beş satıcı teklifi içerir. Beşten az eşleşme varsa bulunan teklifler gösterilir. Puan ve değerlendirme sayısı her kartta ayrı gösterilir. Üç pazaryerinde tüm kategoriler aranır. Kategoriye özgü zorunlu varyant bilgileri kontrol edilir. Diğer kategorilerde barkod, model, marka ve erişilebilen özellikler kullanılır. Doğrulanan teklifler geldikçe listelenir. Tarama, adaylar bittiğinde veya ortak 55 saniyelik süre dolduğunda tamamlanır.

Edge, Brave ve Opera'nın eklenti yönetim ekranlarından aynı Chromium klasörünü geliştirici moduyla yüklemeyi deneyebilirsin. Firefox için paketteki `build/firefox` klasörünü kullan. Kaynakta değişiklik yaptıysan proje kökünde `node research/build.mjs` ile yeniden oluştur. Ardından `about:debugging#/runtime/this-firefox` ekranında **Load Temporary Add-on** ile `build/firefox/manifest.json` dosyasını seç. Tarayıcılara yönelik paketler hazırlanmıştır. Her tarayıcı için saha kontrolü araştırma planında yer alır.

## Yapay zekâ önerisi

1. Node.js 22 veya üstüyle servisi başlatmak için 127.0.0.1 adresi için tarayıcının güvendiği TLS sertifikası ve özel anahtarını hazırla. Chrome için uzantılar sayfasındaki kimliği kullan. Firefox için geçici eklentinin `moz-extension://` kökenini tarayıcının eklenti hata ayıklama sayfasından al.

   ```powershell
   $env:OPENAI_API_KEY = [Net.NetworkCredential]::new('', (Read-Host 'OpenAI API anahtarı' -AsSecureString)).Password
   $env:COMPARE_TLS_CERT = 'C:\sertifikalar\localhost.pem'
   $env:COMPARE_TLS_KEY = 'C:\sertifikalar\localhost-key.pem'
   $env:COMPARE_EXTENSION_ORIGIN = 'chrome-extension://UZANTI_KIMLIGI'
   node server/server.mjs
   ```

2. Panelde en az iki teklif doğrulandığında **Yapay zekâ önerisi al** düğmesini kullan. Eklenti, yerel HTTPS servisine en ucuz beş doğrulanmış teklifin (varsa daha az) fiyat ve puan alanlarını gönderir. Model adı `OPENAI_MODEL` değişkeniyle değiştirilebilir ve API çağrısı hesapta ücret oluşturabilir.
3. İş bitince sunucuyu Ctrl+C ile durdur ve `Remove-Item Env:OPENAI_API_KEY` çalıştır.

Servise yalnızca fiyat, para birimi, teklif kimliği, ürün ve satıcı puanları, puan ölçekleri ve değerlendirme sayısı gider. Boş alanlar JSON'da null olarak temsil edilir. Anahtar Node.js ortam değişkenindedir. Model gerekçeyi alan ve değer çiftleri olarak döndürür. Sunucu her değeri teklif kaydıyla karşılaştırır.

## Kod nasıl çalışıyor

| Dosya | Görev |
| --- | --- |
| extension/adapters/ | Pazaryerine özgü arama adresleri, sayfa parametreleri ve seçiciler |
| extension/sites.js | Pazaryerlerine özel arama ve DOM kuralları, JSON-LD çıkarımı, ortak kayıt, fiyat ve puan kaynakları |
| extension/core.js | GTIN kontrol basamağı, üretici kodu, varyant kuralları, Levenshtein ve Jaccard, sıralama ve öneri doğrulaması |
| extension/content-script.js | Ürün sayfasını okuma, MutationObserver ve Shadow DOM içindeki karşılaştırma düğmesi |
| extension/results.js | İstek zaman aşımı, kısa süreli önbellek, sınırlı aday taraması ve teklif kartları |
| server/server.mjs | Yerel öneri servisi ve yapılandırılmış LLM yanıtı |
| research/ | Sentetik geliştirme verisi, ölçüm komutları, saha ve kullanılabilirlik kayıtları |

Eklenti her arama sorgusunun bağlantı olarak yayımlanan sonraki sayfalarını ortak 55 saniye içinde izler. Arama sayfasına erişim reddedildiğinde veya mağaza HTTP 429 döndürdüğünde ilgili mağaza taraması durur. Tek bir ürün sayfasında diğer türden bir hata olduğunda tarama sonraki adaylarla sürer ve kapsam bildirimi gösterilir. Açık ürün kartı hemen gösterilir. Doğrulanan teklifler tarama sırasında güncellenir. Bazı siteler adayları JavaScript ile yüklediğinden aday listesi boş kalabilir. Sonuç kartında gözlem zamanı ve fiyatın çıkarıldığı alan gösterilir. Yeterli renk, kapasite, seçili numara veya paket bilgisi yoksa eşleşme çıkmayabilir. Kişisel bakımda tekli paket bilgisi de açıkça belirtilmelidir.

## Araştırma ve doğrulama

`npm test` komutuyla birim ve entegrasyon testlerini çalıştır. `node research/evaluate.mjs` komutu, üç kategoride 15 aynı ve 15 farklı örnekten oluşan 90 sentetik çift üzerinde iki yöntemi karşılaştırır. Sentetik veriler geliştirmenin tekrarlanabilir kontrolü içindir. Saha verilerinin nasıl toplanacağı ve sonuçların nasıl raporlanacağı `research/SAHA-PLANI.md` dosyasındadır. `node research/measure.mjs saha-olcumleri.json` komutu veri çıkarımı, öneri ve SUS kayıtlarına ek olarak isteğe bağlı `performance` dizisini işler. Her performans kaydında `browser` (ad ve sürüm), `referenceMs` (tıklamadan ürün kartına), `totalMs` (tıklamadan taramanın sonuna) ve varsa `memoryBytes` bulunur. Tarayıcı bazında örnek sayısı, medyan ve aralık raporlanır.

Tarayıcı mimarisi için [Chrome çapraz kaynak istekleri](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests) ve [MDN arka plan betikleri](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Background_scripts) kullanıldı. Yapılandırılmış model yanıtı [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs) ile uygulanmıştır.
## Teşhis ve ölçümler

### Yetkili teklif kataloğu

Katalog yolu, karşılaştırma ve gösterim izni verilen ürün verisini mevcut sıralamaya dahil eder. Kaynağın ürün ve satıcı tekliflerini kapsaması gerekir. Tek mağazanın satıcı hesabıyla alınan liste yalnızca o hesabın kapsadığı teklifleri sağlar.

1. Sağlayıcıdan veri erişimi, karşılaştırma ve görüntüleme izni ile dosya biçimini iste. Sağlayıcıya özel dönüştürücüyü bu biçim ve izin kapsamına göre kullan.
2. Yetkili kaynaktan gelen kayıtları yerel bir JSON dosyasında `{"offers":[]}` biçimine dönüştür. Her kayıt bir satıcı teklifidir. Zorunlu alanlar `sourceSite`, `productUrl`, `title`, `sellerName`, sayısal `price`, `currency` (TRY), `available` (true), `collectedAt` (kaynağın ISO zaman damgası), `category` ve eşleştirme için gerekli `variantAttributes` alanlarıdır. `brand`, `model`, `mpn`, `gtin`, `sellerId`, `sourceOfferId`, `productRating`, `sellerRating`, `reviewCount` ve `imageUrl` kaynakta varsa eklenir. Puan biçimi `{value,scale}` şeklindedir. `directSellerLink` yalnız bağlantı satıcıyı doğrudan seçiyorsa true olmalıdır.
3. `COMPARE_CATALOG_FILE` değişkenine dosyanın mutlak yolunu ver ve yukarıdaki TLS ve eklenti kökeni ayarlarıyla servisi başlat. Katalog araması LLM anahtarı gerektirmez. Dosyayı sağlayıcıdan gelen son kayıtla yenile. Bir saatten eski fiyatlar sıralamaya alınmaz.
4. Ürün sayfasından karşılaştırma aç. Geliştirici teşhisindeki `catalog` alanında HTTP sonucu ve kabul edilen teklif sayısı görülür.

Bu sürüm ortak JSON biçimindeki yetkili kataloğu okur. Sağlayıcı hesabı, canlı veri aboneliği ve sağlayıcıya özel dönüşüm proje paketine dahil değildir.

Yerel dosyanın yanında, yazılı izin kapsamındaki HTTPS kataloglarını doğrudan bağlayabilirsin. `server/.env.example` içindeki ilgili mağazanın `COMPARE_*_FEED_URL` alanına ortak JSON biçimini döndüren adresi, sağlayıcı Bearer kimlik doğrulaması kullanıyorsa `COMPARE_*_FEED_TOKEN` alanına anahtarı ayarla. Ortam dosyasını depoya ekleme. Servisi TLS ayarlarıyla `node --env-file=server/.env server/server.mjs` komutuyla başlat. Her kaynak paralel okunur ve kendi HTTP durumu ile kabul sayısını gösterir. Bir katalog URL'si için üst sınır 10 MiB'dir. Sağlayıcı başka bir şema veya yetkilendirme kullanıyorsa uyarlama gerekir.

- Paneldeki **Geliştirici teşhisi** alanı HTTP durumunu, adayların karar nedenlerini ve mağaza bazında teklif sayılarını gösterir.
- Node.js servisi için `server/.env.example` değişken şablonunu kullan. Gerçek anahtarı yerel ortamda tut.
- `node research/evaluate.mjs research/saha.json research/eslestirme-sonuclari.json` eşleştirme ölçütlerini dosyaya yazar. Dosyasız çalıştırma sentetik geliştirme örneklerini kullanır.
- `node research/sahaya-hazirla.mjs research/saha.json` doksan boş kayıt açar. Planlanan örnek türü, değerlendirici kararı ve nihai etiket ayrı alanlardadır.
- `node research/measure.mjs research/olcumler.json research/olcum-sonuclari.json` veri okuma, öneri doğrulama ve SUS ölçülerini hesaplar. Girdi alanları `extraction` (expected ve observed nesneleri), `recommendations` (offers ve response nesneleri) ve `sus` (katılımcı başına on tamsayı) dizileridir. Gözlem bulunmayan ölçüler null döner.
- Denetim ve saha doğrulama durumu `PROJECT_AUDIT.md` dosyasındadır.
