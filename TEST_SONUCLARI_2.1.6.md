# 2.1.6 fiyat ve satıcı doğrulama sonuçları

25 Kasım 2026

## Temel sürüm ve yedek

Kaynak olarak mevcut 2.1.6 kaynak yedeği kullanıldı. 54 dosyanın SHA-256 özetleri mevcut 2.1.6 dağıtımıyla, yeni yedek klasörüyle ve yeni ZIP içindeki karşılıklarıyla eşleşti. Yeni yedek ayrı Chrome test profilinde yüklendi. Canlı kullanıcı profilinin yüklediği klasör bu testte incelenmedi. Ayrı Git deposunda başlangıç kaydı `ae2b277` olarak oluşturuldu.

## Tespitler ve değişiklikler

| Dosya ve fonksiyon | Tespit ve yapılan düzeltme |
|---|---|
| `extension/content-script.js` · `open()` | Aynı URL ve varyantla yeniden karşılaştırmada önceki panel tutuluyordu. Aynı sekmede fiyat veya satıcı değişse de eski sonuç gösterilebiliyordu. Yeniden karşılaştırma güncel sayfayı okur ve yeni panel açar. |
| `extension/sites.js` · `activePurchase()`, Trendyol adaptörü | Genel fiyat seçicileri farklı bir fiyat alanını ilk eşleşme olarak alabiliyordu. Ana alan için daha özgül seçicilere öncelik verildi. Koşullu ve eski fiyat alanları elenir. Aynı öncelikte iki farklı tutar kalırsa fiyat belirsiz kabul edilir. |
| `extension/sites.js` · `extract()` | Aynı başlıktaki başka URL'nin yapılandırılmış kaydı fiyat ve satıcı olarak kullanılabiliyordu. Açıkça farklı ürün, satıcı veya varyant adresi reddedilir. Görünür fiyat ve JSON-LD farklıysa fark mevcut teşhise yazılır. Satıcısı bağlanamayan farklı fiyat aday sıralamasına girmez. |
| `extension/sites.js` · `sellerQuotes()`, `hepsiburadaState()` | Serbest metindeki TL tutarını veya metni satıcı teklifi sayan yedek kural kaldırıldı. Hepsiburada satıcı fiyatları, ürün SKU'suyla doğrulanmış satıcı kayıtlarından alınır. Canlı HTTP testinde iki satıcı parametreli bağlantı da varsayılan satıcıyı açtı. İki teklif gerçek kimlikleriyle korunur ve bağlantı genel ürün sayfası olarak belirtilir. |
| `extension/results.js` · `addRecord()`, `diagnostics()` | Bağlantısı farklı ürün veya mağazaya ait alt teklif birleştirilmez. Kaynak sayfası, fiyat seçicisi ve ham fiyat mevcut teşhiste görünür. Aynı satırda ürün puanı ve satıcı puanı ayrı kalır. |

Arama sorgusu oluşturma, aday toplama, HTML erişim yöntemi, kategori kuralları, fiyat sıralaması, arayüz, yapay zekâ servisi ve backend mimarisi için yeni yöntem eklenmedi.

## Canlı HTTP ve Chrome deneyleri

[iPhone 15 128 GB Siyah](https://www.hepsiburada.com/apple-iphone-15-128-gb-siyah-p-HBCV00004X9ZCH) kullanıldı. İzole Chrome'da, arama isteklerini canlı ölçmek için daha önce kayıtlı aynı ürün belgesi referans olarak açıldı. Üç pazaryerinde önce ve sonra aynı sorgu gönderildi. Trendyol, Hepsiburada ve n11 aramalarının her biri iki denemede de HTTP 403 döndürdü. Mağaza aramasından sıralamaya yeni teklif ulaşmadı. Kayıtlı referans belgesindeki iki aynı sayfa satıcısı önce ve sonra panelde yer aldı. Bu deneyde referans fiyatı görünür satın alma alanından okunamadı.

Ayrı canlı Node.js ölçümünde Hepsiburada arama ve ürün HTML'si HTTP 200 döndürdü. Trendyol ve n11 arama ile ürün istekleri 403 döndürdü. Hepsiburada'nın gerçek yanıtından iki satıcı bağlantısı izlendi. Her ikisi HTTP 200 döndürdü, ancak **MASİTECH 54.344,68 TL** teklifiyle açıldı. Bu iki adres satıcıya doğrudan yönlendirme olarak kullanılmadı. Node.js ölçümü, Chrome'daki erişim kısıtını aşmak için uzantıya entegre edilmedi.

## Aynı kayıtlı gerçek HTML ile önce ve sonra

Yeni indirilen Hepsiburada arama ve ürün yanıtları iki sürümün Chrome panelinde yeniden oynatıldı. Her iki sürüm aynı iki sorguyu kullandı, aynı dört aday URL'sini çıkardı ve kaydı bulunan ilgili iPhone detayını okudu. Aşağıdaki üç fiyat iki sürümde de aynı sırayla bulundu. Bu fiyatlar kayıt anına aittir.

| Satıcı | Kayıttaki fiyat | Düzeltilmiş bağlantının davranışı |
|---|---:|---|
| MASİTECH | 54.344,68 TL | Açılan kayıttaki ana satıcı |
| Hepsiburada | 54.499,00 TL | Genel ürün bağlantısı. Satıcı sayfadan seçilir. |
| MARTEKNOLOJİ | 54.884,00 TL | Genel ürün bağlantısı. Satıcı sayfadan seçilir. |

Kontrollü Chrome testlerinde Hepsiburada şampuan ve Trendyol abiye referans fiyatı doğrulandı. 34 otomatik test geçti. Üç mağazadan canlı alternatif ve diğer kategorilerde canlı uçtan uca kabul henüz açık.

## Kullanıcı Chrome kontrolü

1. Önceki uzantıyı devre dışı bırak. `chrome://extensions` sayfasında **Paketlenmemiş öğe yükle** ile düzeltilmiş klasörün `extension` dizinini seç.
2. Aynı iPhone ilanını tek sekmede açıp yenile. Fiyatları Karşılaştır düğmesine bas. Referans fiyat, seçili renk ve kapasite ile satıcının ana satın alma alanına uyduğunu kontrol et.
3. Alternatif kartları açıp satıcı, varyant ve fiyatı karşılaştır. Genel bağlantı uyarısı varsa karttaki satıcıyı ürün sayfasından seç.
4. Sonuç uyuşmazsa ürün bağlantısı ile **Geliştirici teşhisi** içindeki `reference`, `markets`, `candidates` ve `errors` alanlarını kaydet. `priceComparison` varsa görünür fiyat ve JSON-LD farkını gösterir.
5. Geri dönüş için düzeltilmiş kopyayı devre dışı bırak ve orijinal yedeğin `extension` dizinini aynı yöntemle yükle.
