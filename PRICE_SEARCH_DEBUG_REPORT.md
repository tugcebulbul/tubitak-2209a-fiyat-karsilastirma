# Fiyat arama motoru teknik incelemesi

24 Kasım 2026 · 2.1.3 öncesi ölçüm ve 2.1.4 doğrulaması

## Kök neden

[Hepsiburada iPhone 15 128 GB Siyah](https://www.hepsiburada.com/apple-iphone-15-128-gb-siyah-p-HBCV00004X9ZCH) ilanıyla yapılan Chrome çalıştırmasında üç arama yanıtı HTTP 403 oldu. Sorun, `extension/results.js` içindeki `getDoc()` işlevinin gerçek HTTP yanıtını aldığı aşamada kesin olarak gözlendi. `collectPages()` ilk sayfayı işleyemediği için `search()` mağaza bazında erişim hatası kaydetti. O çalıştırmada fiyat veya varyant filtresinin mağaza adaylarını elediği söylenemez. Aday detaylarına hiç ulaşılamadı.

Chrome'da gerçek ürün URL'si güvenlik sayfası gösterdiği için arama ölçümünde aynı ürünün daha önce kaydedilmiş gerçek HTML'si referans sekmeye yüklendi. Eklentinin üç arama isteği canlıydı. Diğer mağazalar açık değildi. Kontrollü referans sayfasından düğme, content script, service worker, yerel depolama ve panel akışı çalıştı.

## Chrome öncesi ve sonrası

Üç pazaryerine `Apple iPhone 15 128 GB Siyah` gönderildi. Ana fiyat kaydedilmiş referans DOM'unda doğrulanamadı. İlanın kaynak verisinden Turax Teknoloji için 54.895,48 TL ve MARTEKNOLOJİ için 55.444 TL okundu. İki teklif de her iki denemede sıralamaya ulaştı. Bunlar referans sayfasının kayıtlı aynı platform teklifleridir. Canlı alternatif arama teklifi sayısı sıfırdır.

| Pazaryeri ve gerçek arama adresi | Önce | Sonra | Sonra içerik türü | Bayt | Arama adayı / detay / kabul |
|---|---:|---:|---|---:|---|
| [Trendyol](https://www.trendyol.com/sr?q=Apple%20iPhone%2015%20128%20GB%20Siyah) | 403 | 403 | text/html; charset=UTF-8 | 4548 | 0 / 0 / 0 |
| [Hepsiburada](https://www.hepsiburada.com/ara?q=Apple%20iPhone%2015%20128%20GB%20Siyah) | 403 | 403 | text/html | 1756 | 0 / 0 / 0 |
| [n11](https://www.n11.com/arama?q=Apple%20iPhone%2015%20128%20GB%20Siyah) | 403 | 403 | text/html; charset=UTF-8 | 4543 | 0 / 0 / 0 |

Sonuç ekranı başlangıçta açılır. Tamamlanan işleri bekledikten sonra merkezi teklif listesinden tekrar sıralama yapar. Ekrandaki iki kartın aynı satıcıdan tekrar eden ilan olarak silinmediği gözlendi. Chrome aramasında ürün veri gövdesi elde edilemedi. Arama yanıtlarında belirli bir CAPTCHA türü teyit edilmedi.

## Ayrı HTTP ve ayrıştırma kontrolü

Node.js üzerinden yapılan bağımsız ölçümde Trendyol ve n11 ilk sorguya 403 döndürdü. Erişim reddinden sonra o iki sitede başka sorgu gönderilmedi. Hepsiburada dokuz sorguya 200 döndürdü. Bu ayrı araştırma ölçümü eklentinin arama motorunda erişim kısıtlamasına karşı yedek yöntem olarak kullanılmadı. HTML dosyaları daha sonra Chrome'da aynı ayrıştırıcıyla okundu. Sayılar ilk arama yanıtındaki benzersiz ürün bağlantılarıdır. Arama sayfası ilgisiz bağlantılar da içeriyordu.

| Sorgu | Hepsiburada HTTP | Bayt | Ayrıştırılan bağlantı |
|---|---:|---:|---:|
| Apple iPhone 15 128 GB Siyah | 200 | 1071967 | 4 |
| Samsung Galaxy S24 256 GB | 200 | 1914058 | 17 |
| Redmi Note 13 128 GB | 200 | 1405937 | 20 |
| Nike Revolution 7 FB2207-005 | 200 | 845874 | 4 |
| adidas Runfalcon 5 JI0872 | 200 | 1178329 | 10 |
| Puma Anzarun Lite | 200 | 2568362 | 39 |
| Elidor Superblend Anında Onarıcı 400 ml | 200 | 1454526 | 19 |
| Head Shoulders Buzlu Mentol 800 ml | 200 | 910316 | 4 |
| Bioblas Phytokeratin 1000 ml | 200 | 1642543 | 22 |

Ayrıştırılan örnek bağlantılar [Nike FB2207-005](https://www.hepsiburada.com/nike-revolution-7-erkek-gunluk-spor-ayakkabi-fb2207-005-siyah-p-HBCV00005JD17I) ve [Elidor 400 ml](https://www.hepsiburada.com/elidor-superblend-sac-bakim-sampuani-aninda-onarici-bakim-c-vitamini-keratin-seramid-400-ml-pm-HBC000018QHEQ). Bu bağlantılar için canlı fiyat, beden ve satıcı denetimi tamamlanmadı. Kayıtlı iPhone detay HTML'sinin yapılandırılmış fiyatı bağımsız ayrıştırmada 54.499 TL idi. Bu değer, canlı kullanıcı oturumundaki ödeme fiyatı olarak raporlanamaz.

## Kod ve veri erişimi

- `manifest.json` üç mağazaya açık HTTPS ağ yetkisi ve panel erişimi verir. Ağ çağrıları content script içinde çalışmaz. `background.js` referansı saklar. `results.js` eklenti kökenindeki iframe'de ağ erişimi ve ayrıştırma yapar. DOM işlemine service worker bağımlılığı bulunmaz. Alınan HTTP kodları, incelenen örnekte mesajlaşma veya CORS hatasına işaret etmedi.
- Üç ayrı adaptör kendi arama yolu ve ürün URL kuralını kullanır. Mevcut çok aşamalı sorgu, iki dakikalık başarılı yanıt önbelleği, (6) sayfalık üst sınır, aday detay okuma ve satıcı teklifi ayrıştırma incelendi. HTTP hatası önbelleğe alınmaz. İkinci veya daha sonraki arama sayfası erişimi kesilirse yeni sorgular durur. Önceden elde edilen adaylar korunur.
- `results.js` HTTP türü, boyutu ve süreyi, gönderilen sorguları, aday bağlantılarını, okunan detayları ve kaynak kökenini kaydeder. Paralel işler `Promise.allSettled` ile izole edildi. Arama kaydı, açık sekme, referans ve yetkili katalog kaynakları aynı teşhis çıktısında ayırt edilir.
- `core.js` teşhis çıktısına barkod, model, marka, kategori, varyant, Levenshtein ve Jaccard sonuçlarını ekler. Son karar kuralları ve ilk beşin fiyat sırası korunur. Aynı ürünün farklı satıcıları teklif kimliğiyle ayrılır. Bilinmeyen veri için null kullanılır. Mağaza içi SKU evrensel kimlik sayılmaz.
- `server/catalog.mjs` izin verilen güncel katalog dosyasını kullanabilir. Üç pazaryerini kapsayan yetkili akış veya API erişimi bu çalıştırmada sağlanmadı. Üç mağaza adaptörünün canlı Chrome aramasında başarılı olduğu doğrulanmadı. Hepsiburada'nın ayrı HTTP yanıtının ayrıştırılması doğrulandı.

## Kabul durumu ve kullanıcının Chrome testi

32 otomatik test geçti. Chrome kontrollü testinde beş satıcı kartı ve kayıtlı HTML ayrıştırması doğrulandı. Dokuz ürünün her biri için üç ayrı başlangıç mağazasından gerçek ürün detayları, fiyatlar ve satıcılarla uçtan uca test yapılamadı. Bu dokuz sorgu bilimsel 90 çift kümesinden ayrıdır. **Üç mağazada canlı otomatik karşılaştırma tamamlanmadı.**

1. Uzantı klasörünü Chrome'da yeniden yükle ve açacağın tek ürün sekmesini yenile.
2. Fiyatları Karşılaştır düğmesine bas. Mağaza durumları sonuçlandıktan sonra Geliştirici teşhisi bölümünü aç.
3. `requests` HTTP kodu, içerik türü ve boyutu gösterir. `markets.search` gönderilen sorguları, aday URL'lerini ve okunan detay sayısını gösterir. `candidates` her kaydın kaynağını ve kararını verir.
4. Başka mağazadan gelen bir teklif varsa bağlantıyı açıp aynı renk, beden veya kapasite ile satıcı ve fiyatı karşılaştır. Paylaşılacak kayıt için ürün URL'si, üç mağaza durumu ve karar gerekçeleri yeterlidir.
