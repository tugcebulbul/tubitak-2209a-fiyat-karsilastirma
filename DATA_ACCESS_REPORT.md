# Veri erişimi teknik raporu

24 Kasım 2026 · Sürüm 2.1.5

## Canlı ölçüm ve kök neden

[[Hepsiburada iPhone 15 128 GB Siyah]](https://www.hepsiburada.com/apple-iphone-15-128-gb-siyah-p-HBCV00004X9ZCH) referansıyla yeniden ölçüm yapıldı. Önceki denemede canlı Chrome ürün URL'si güvenlik sayfası gösterdi. Bu nedenle bu ölçümde aynı gerçek ilanın kaydedilmiş HTML'si referans olarak açıldı. Üç arama isteği Chrome'dan canlı olarak gönderildi. Başka ürün sekmesi açılmadı.

| Pazaryeri | Önceki / yeni HTTP | Yeni tür | Bayt | Arama adayı / aramadan doğrulanan |
|---|---|---|---:|---|
| [Trendyol araması](https://www.trendyol.com/sr?q=Apple%20iPhone%2015%20128%20GB%20Siyah) | 403 / 403 | text/html; charset=UTF-8 | 4548 | 0 / 0 |
| [Hepsiburada araması](https://www.hepsiburada.com/ara?q=Apple%20iPhone%2015%20128%20GB%20Siyah) | 403 / 403 | text/html | 1756 | 0 / 0 |
| [n11 araması](https://www.n11.com/arama?q=Apple%20iPhone%2015%20128%20GB%20Siyah) | 403 / 403 | text/html; charset=UTF-8 | 4543 | 0 / 0 |

`getDoc()` her mağazanın HTTP kodunu okuyabildi. Ölçülen hata, yanıt alınamayan bir CORS veya worker mesajlaşma hatası yerine HTTP erişim reddidir. Sunucu tarafındaki özel kural ve reddin nedeni her mağaza için kamuya açık yanıttan kesin olarak belirlenemedi. Hepsiburada'nın canlı ürün URL'sinde ayrıca güvenlik ekranı gözlendi. Arama cevapları aday detaylarına geçmeye izin vermedi.

Kaydedilmiş referans sayfasında Turax Teknoloji 54.895,48 TL ve MARTEKNOLOJİ 55.444 TL olmak üzere iki aynı platform teklifi ayrıştırıldı. Kayıtlı fiyatlar canlı arama sonucu değildir. Önceki dokuz Hepsiburada HTTP sorgusu ve HTML ayrıştırması PRICE_SEARCH_DEBUG_REPORT.md dosyasındadır. Bu turda dokuz ürünün üç platformdan başlatılan canlı uçtan uca denemeleri tamamlanmadı.

## Erişim seçenekleri

| Yöntem | Değerlendirme |
|---|---|
| Manifest V3 worker | İstek hâlihazırda host yetkisine sahip eklenti panelinden atılıyor. Worker referans mesaj ve depolama işini yapıyor. İsteği worker'a taşımak için HTTP 403'ün ortadan kalkacağını gösteren kanıt yok. |
| Normal sekme ve content script | Ürün DOM ve JSON-LD okuması kayıtlı sayfada doğrulandı. Dinamik arama sekmelerini otomatik dolaşmak için izin kapsamı doğrulanmadığından bu erişim yolu eklenmedi. |
| Node.js ve ham mağaza HTML'si | Önceki ayrı ölçümde Hepsiburada arama HTML'si ayrıştırılabildi. Trendyol ve n11 yine 403 verdi. Bu ölçüm, Node.js'i engellenen mağaza isteklerine vekil yapmak için kullanılmadı. |
| Resmî satıcı API'leri | Trendyol mağaza ürününü barkodla sorgular. Hepsiburada satıcının ilan, fiyat ve stoğunu Basic Auth ile sorgular. n11 satıcı ürün listesi için appKey ve appSecret ister. Üç belgedeki kapsam satıcı hesabıyla sınırlıdır. Bütün satıcıları kapsayacak ek yetki ve ücret bilgisi doğrulanmadı. |
| Affiliate ve lisanslı katalog | Trendyol'un kamuya açık affiliate belgesi link paylaşımı ve komisyonu açıklar. Tüm satıcıları arayan bir katalog erişimi doğrulanmadı. Diğer mağazalarda da genel katalog izni, maliyet ve varyant kapsamı için sağlayıcının yazılı yanıtı gerekir. Ücretli hizmet bağlanmadı. |

Resmî başvuru ve kapsam kaynakları: [Trendyol geliştirici portalı](https://developers.trendyol.com/) ve [Affiliate Programı](https://www.trendyol.com/s/trendyol-affiliate-programi), [Hepsiburada geliştirici portalı](https://developers.hepsiburada.com/), [n11 geliştirici portalı](https://developer.n11.com/documentation/n11-marketplace-entegrasyonu/satici-urun-sorgulama/). İzin talebi ürün ve satıcı teklifi araması, varyant, fiyat, stok, güncelleme sıklığı, uygulama içinde gösterim, kapsanan satıcılar ve maliyeti belirtmelidir.

## Belgedeki 15 maddenin karşılığı

1. HTTP reddi üç mağaza için ayrı ölçüldü. İç güvenlik kuralı doğrulanmadı.
2. Worker, sekme, doğrudan HTTP, resmî API ve yetkili katalog seçenekleri değerlendirildi. HTTPS katalog bağlantısı eklendi.
3. İzinli tarayıcı otomasyonu doğrulanmadı. Mevcut açık ürün content script'i korundu.
4. `server/catalog.mjs` içindeki `searchAuthorized()` bağımsız üç kaynak yapılandırmasını paralel okur. Ortak fiyat ve varyant normalizasyonu yeniden kullanılır.
5. Aktif mağaza dahil üç mağazanın bağımsız HTTP istekleri gözlendi. Canlı arama sonucu alınamadı.
6. Katalog bağlantısı kategori bağımsızdır. Mevcut kategori kuralları korundu.
7. Katalog kaydı fiyat, stok, satıcı, ürün bağlantısı ve kaynak zamanı kontrolünden geçer. Eksik alanlar doldurulmaz.
8. Mevcut barkod, model, metin ve varyant eşleştirmesi korunur.
9. Katalog ve erişilebilen mağaza teklifleri mevcut fiyat sıralamasına girer. Aynı satıcının tekrarı teklif kimliğiyle ayıklanır.
10. 403 ayrı hata olarak kaydedilir. Başka bir yetkili kaynağın başarısı korunur.
11. `server/server.mjs` katalog yanıtına kaynak durumlarını ekler. `extension/results.js` kaynak HTTP kodunu ve kabul sayısını teşhiste gösterir. Kaynak URL'si ve token teşhise eklenmez.
12. Aynı iPhone ile yeni Chrome ölçümü yapıldı. Dokuz ürünün canlı uçtan uca doğrulaması açık.
13. İş ortaklığı ve satıcı servislerinin belgelenen kapsamı yukarıda. Genel karşılaştırma için ürün ve satıcı alanlarıyla birlikte yazılı erişim ve gösterim izni gerekli.
14. Canlı alternatif teklif doğrulanmadığı için kabul koşulları karşılanmadı.
15. Bu rapor, kurulum kılavuzu ve güncellenmiş dağıtım hazırlandı.

## Kurulum ve test

1. Yazılı izin verilen HTTPS akışının şemasını ve örnek yanıtını edin. Bağlantı `{offers:[...]}` ortak şemasını kabul eder. Farklı şemada sağlayıcıya özel dönüştürücü gerekir.
2. `server/.env.example` değişkenlerini kullan. Her mağazanın `COMPARE_*_FEED_URL` alanına yetkili HTTPS adresini, varsa token değerini yerelde ekle. Yerel dosya seçeneği de kullanılabilir. TLS ve eklenti kökeni için README'yi izle.
3. Uzantıyı yeniden yükle ve tek ürün sayfasından karşılaştırmayı başlat. Geliştirici teşhisindeki `catalog.sources` ile her sağlayıcının HTTP kodunu ve kabul sayısını kontrol et. Alternatif ürünün bağlantısında varyant, satıcı ve fiyatı karşılaştır.

33 otomatik test geçti. Yeni testte bir sağlayıcı 403 verdiğinde ikinci sağlayıcının uygun teklifi korunuyor. Bu test kontrollü yanıtlar kullandı. Gerçek yetkili veri sağlayıcı bağlantısı henüz doğrulanmadı.
