# TÜBİTAK 2209 A prototip teknik denetimi

Sürüm 2.1.0 · 24 Kasım 2026

Temel gereksinim belgesi, Tuğçe Bülbül ve Şulenur Koca'nın **E-Ticaret Siteleri İçin Ürün ve Fiyat Karşılaştırma Tarayıcı Eklentisi** başlıklı araştırma önerisinin `SON-TUBITAK2209A_ArastirmaOnerisi_SulenurKoca-TugceBulbul.docx` dosyasıdır. Denetim, belgede önerilen yöntemi konuşmadaki satıcı, teşhis ve teslim gereksinimleriyle birlikte ele alır. Canlı uçtan uca kabul ve bilimsel saha değerlendirmesi açık olduğundan proje tamamlanmış sayılmamıştır.

## Sorunlar ve değişiklikler

| Aşama | Bulgu | Değişiklik |
|---|---|---|
| Arama | Aktif pazaryeri zaten paralel döngüye giriyordu. Tam başlık ve bir yedek sorguyla başlayan önceki akış, model kodu ve barkodu çoğu kategoride denemiyordu. Adaylar 60 kayıtla kesiliyordu. | Üç pazaryerinde ayrı paralel işlem. Her sitede mevcut barkod, üretici kodu, marka ve model, ürün adı ve kategori sorgusu. Tekrarlı sorgu ve aday URL'leri ayıklanır. Sorgu başına altı sayfa ve bekleme süresi korunur, teklif sıralamasında platform kotası yoktur. |
| Veri çıkarma | Özet AggregateOffer kaydıyla birlikte alt satıcı teklifleri de atlanıyordu. Açık Trendyol sayfasında satıcı parametresi bulunmayan alternatifler topluca eleniyordu. | Yapılandırılmış yaprak teklifler ayrı ayrı okunur. Fiyat aralığı ve stok dışı teklif sıralamaya girmez. Ürün veya varyant URL'si çelişen alt teklifler elenir. Kaynakta doğrudan satıcı bağlantısı bulunmadığında kartta satıcının ürün sayfasında seçilmesi istenir. |
| Tekilleştirme | Aynı bağlantı ve fiyat iki farklı satıcıyı silebiliyordu. Platform ve satıcıya göre genel tekilleştirme, ilan ve varyant ayrımını yok ediyordu. | Platform, ilan yolu, varyant, satıcı kimliği veya adı ve varsa kaynak teklif kimliğinden teklif kimliği üretilir. Açık sekmedeki aynı teklif önceliklidir. Alternatif satıcının fiyat ve puan kaynağı referanstan taşınmaz. |
| Eşleştirme | Mantıksal kararın nedeni görünmüyordu. Levenshtein ve Jaccard ağırlığı ile bazı eşikler kod içindeki sayılardı. | Yapılandırılabilir metin ağırlığı ve eşikler. Teşhiste başlık benzerliği, varyant çelişkisi, eksik varyant, eşleşmeyen kimlik veya fiyat gerekçesi yer alır. Aynı marka, model ve varyanta ait alternatiflerde satıcı farkı engel oluşturmaz. |
| Arayüz | Referans teklif için ayrı alan yoktu. Mağaza erişim sonucu ve veri eksikleri yeterince görünür değildi. | Ayrı referans kartı, mağaza durumları, varyant, para birimi, kargo ve kişisel indirim açıklaması. Fiyatı teyit edilen en ucuz beş teklif ortak listede gösterilir. |
| Öneri | Önceki sürüm yalnızca tam beş teklifte çağrıya izin veriyordu. | Bir ila beş doğrulanmış teklif HTTPS servisine aktarılabilir. Tarayıcı ve servis, oturum içi teklif kimliğini ve gerekçedeki sayısal kanıtları doğrular. Anahtar yoksa panel bildirim verir. |
| Araştırma | Eşleştirme yürütücüsünde doğruluk ve JSON çıktısı yoktu. Veri doğruluğu, öneri ve SUS yalnızca yazılı prosedürde yer alıyordu. | JSON dışa aktarma, doğruluk, veri okuma ve öneri ölçüleri, SUS hesaplama ve 90 kayıtlık boş saha şablonu eklendi. |

Değiştirilen kod `extension/core.js`, `extension/sites.js`, `extension/results.js`, `extension/results.html`, `extension/manifest.json`, `server/server.mjs`, `research/core.test.mjs`, `research/results.test.mjs` ve `research/evaluate.mjs` dosyalarındadır. `server/.env.example`, `research/measure.mjs`, `research/sahaya-hazirla.mjs` eklendi. README ve Firefox dağıtımı güncellendi. Üç mağaza adaptörü, arka plan işçisi, popup, Shadow DOM ve MutationObserver mevcut mimaride yerinde durur.

## Canlı ve kayıtlı kanıt

Tarayıcı dışı HTTPS istekleri gerçek mağaza sayfalarına gönderildi. Hepsiburada için 200 dönen iki yanıt daha sonra Chrome ve Edge'de kayıtlı HTML olarak eklentinin ayrıştırıcısıyla okundu. Çalışma sırasında canlı Chrome üzerinden açılan Hepsiburada URL'si ise güvenlik ekranı gösterdi. Bu akışta ürün düğmesine ulaşılamadı.

| Pazaryeri ve kaynak | Canlı HTTP | Ayrıştırma ve teklifler |
|---|---|---|
| [Hepsiburada araması](https://www.hepsiburada.com/ara?q=iphone+15+128+gb+siyah) | 200 | Kayıtlı ilk sayfadan 9 aday bağlantısı çıkarıldı. Dokuz adayın ayrı satıcı ve varyant doğrulaması tamamlanmadı. |
| [Hepsiburada iPhone 15 128 GB siyah](https://www.hepsiburada.com/apple-iphone-15-128-gb-siyah-p-HBCV00004X9ZCH) | 200 | Kayıtlı ürün yanıtında 128 GB, siyah ve 54.499 TL okundu. Rakam test anındaki kayda aittir. Chrome tam akışta güvenlik ekranında durdu. |
| [Trendyol araması](https://www.trendyol.com/sr?q=iphone+15+128+gb+siyah) ve [örnek abiye](https://www.trendyol.com/moolisa/bera-abiye-gul-kurusu-p-944724735) | 403 ve 403 | Aday, satıcı veya teklif sayısı ölçülemedi. |
| [n11 araması](https://www.n11.com/arama?q=iphone+15+128+gb+siyah) | 403 | Aday, satıcı veya teklif sayısı ölçülemedi. |

Canlı üç mağaza akışında doğrulanmış bir ortak sıralama elde edilmedi. Engellenen kaynaklar için sıfır aday bulunduğu varsayılmadı. Eklentideki teşhis kayıtları URL, HTTP durumu, süre, aday puanı ve eleme gerekçesini gösterir. Sayaçlar oluşturulan kayıtlar üzerinden hesaplanır. Fiyatı doğrulayamayan, eşleşmeyen ve tekrar eden teklifler aynı kategoriye yazılmaz.

## Otomatik test ve sentetik araştırma kontrolü

30 otomatik test geçti. Aynı platformdan beş satıcı, aynı bağlantıyı ve fiyatı paylaşan farklı satıcılar, tekrarlı ilan, farklı renk veya beden, alternatif mağazada daha düşük fiyat, erişim hatası ve eksik puan senaryoları test edildi. Chrome 158 ve Edge 158 yerel testlerde paneli açtı, sıralamada beş teklif gösterdi ve paneli kapattı. Referans kartı sıralama dışında ayrı sayılır. Bu tarayıcı testleri, kontrollü HTML kullandı.

| Sentetik yöntem | TP | TN | FP | FN | Accuracy | Precision | Recall | F1 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| A · Başlık | 45 | 10 | 35 | 0 | 0,6111 | 0,5625 | 1,0000 | 0,7200 |
| B · Çok ölçütlü | 39 | 45 | 0 | 6 | 0,9333 | 1,0000 | 0,8667 | 0,9286 |

Sentetik gelişim kümesi her öncelikli kategoriden 30 çift içerir. B yönteminin her bir kategoride 13 TP, 15 TN, 0 FP ve 2 FN ürettiği görüldü. Saha hipotezi için gerçek 90 çift ve bağımsız değerlendirici kararları gerekir. Veri okuma doğruluğu, kapsama, gerçek öneri başarı oranı ve SUS için henüz ölçülmüş saha sonucu yoktur.

## Gereksinim ve çalışma takvimi durumu

| Gereksinim veya öneri takvimi | Durum | Kanıt veya açık iş |
|---|---|---|
| 14 Eylül–5 Ekim · Literatür ve MV3/WebExtensions tasarımı | Kısmen tamamlandı | Araştırma önerisi literatürü içeriyor. Prototipte Chrome ve Firefox manifestleri, polyfill, HTML/CSS/JS ve bağımsız mağaza adaptörleri mevcut. Ayrı literatür teslimi bu denetimde üretilmedi. |
| 6–26 Ekim · Aktif sayfa, yapılandırılmış veri, DOM, Sepete Ekle yakınında düğme | Kısmen tamamlandı | Yerel tarayıcı akışı ve kayıtlı bir gerçek Hepsiburada ilanı doğrulandı. Üç mağaza ve çoklu varyantların canlı doğrulaması açık. |
| 27 Ekim–16 Kasım · JSON model, kimlik, metin benzerliği, puanlar ve LLM | Kısmen tamamlandı | Teklif kimliği, ayrı puanlar, Levenshtein/Jaccard, HTTPS servisi ve sayısal neden denetimi otomatik testte. Modelin canlı yanıtı için anahtar ve güvenilen yerel TLS gerekir. |
| 17 Kasım–7 Aralık · Kategori filtreleri, sıralama ve uçtan uca entegrasyon | Kısmen tamamlandı | Telefon, ayakkabı ve kişisel bakım sentetik testlerde. Abiye ve genel ürünler otomatik senaryolarda. Tüm kategoriler için canlı doğruluk ölçülmedi. |
| Aktif platform dahil üç mağazayı arama, aynı platformdan birden çok teklif | Tamamlandı ve doğrulandı | Otomatik ağ akışında üç ana makine adı ve ürün detay istekleri denetlendi. Tarayıcı örneğinde aynı platformda beş ayrı satıcı teklifinin sıralanması görüldü. |
| Gerçek üç mağaza karşılaştırması ve alternatif gerçek teklifler | Teknik engel nedeniyle tamamlanamadı | Trendyol ve n11 403. Chrome Hepsiburada güvenlik ekranında kaldı. Erişilebilir gerçek kayıtların uçtan uca örneklemi açık. |
| Veri teşhisi | Kısmen tamamlandı | HTTP, ağ ve zaman aşımı kaydı ile karar nedenleri var. İzin hatasının ağ hatasından kesin ayrımı ve tüm kimlik kararlarının ayrıntılı dökümü açık. |
| Bilimsel veri ve puanlama altyapısı | Tamamlandı ve doğrulandı | 90 boş saha kaydı üretildi. A/B değerlendirme ve veri, öneri ve SUS hesaplayıcıları çalıştırıldı. Boş gözlem kümesi oran uydurmaz. |
| Bağımsız 90 çift ve üç kategoride canlı saha sonuçları | Test edilmedi | İnsan değerlendiriciler, danışman ve kaynak kayıtları gerekiyor. |
| 8–28 Aralık · Çapraz tarayıcı, performans ve SUS | Kısmen tamamlandı | Chrome/Edge yerel senaryosu ve Firefox yapısı hazır. Firefox, Opera, Brave, canlı performans ve gönüllü çalışma test edilmedi. |
| 29 Aralık–8 Ocak · Sonuç raporu ve teslim | Kısmen tamamlandı | Bu dosya teknik denetimdir. Nihai bilimsel sonuç, kurum teslimi ve saha kanıtı açık. |

## Kalan doğrulama

Üç pazaryerinden gerçek telefon, ayakkabı ve bakım senaryoları için ayrı tarayıcı teşhis çıktısı ve insan tarafından doğrulanan teklif listeleri gerekir. Her mağaza için aday, satıcı, teklif, reddedilen kayıt ve doğrulanmış kayıt sayıları ancak bu çalışmalarla raporlanabilir. Sonrasında gerçek öneri yanıtları, eşleştirme test kümesi, tarayıcı uyumluluğu ve gönüllü SUS kayıtları değerlendirilmelidir.
