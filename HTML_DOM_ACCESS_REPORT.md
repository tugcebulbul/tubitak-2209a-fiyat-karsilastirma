# HTML ve DOM veri erişimi

24 Kasım 2026 · 2.1.6

Bu incelemede eklentinin normal Chrome sekmesine mesaj göndermesi test edildi. Chrome ayrı bir test profiliyle açıldı. Önceki fetch deneyi tekrar edilmedi. Ürün ve arama DOM'larını otomatik olarak dolaşan bir toplama mekanizması kurulmadı.

## Canlı arama

Arama sorgusu **Apple iPhone 15 128 GB Siyah** idi. Chrome’un normal belge gezintisi kullanıldı. HTTP kodları Chrome ağ olayından, sekme durumu Tabs API'den, aday listesi mevcut içerik betiğinden ölçüldü. Bilgisayar kontrol aracı kullanılmadı.

| Pazaryeri ve arama adresi | Ana belge HTTP | Sekme ve DOM | İçerik betiği | Aday / detay / doğrulanan teklif |
|---|---:|---|---|---|
| [Trendyol](https://www.trendyol.com/sr?q=Apple%20iPhone%2015%20128%20GB%20Siyah) | 403 | complete / complete | Yanıt verdi | 0 / 0 / 0 |
| [Hepsiburada](https://www.hepsiburada.com/ara?q=Apple%20iPhone%2015%20128%20GB%20Siyah) | 403 | complete / complete. Güvenlik belgesi ayrıca 200 döndü | Erişim ekranını bildirdi | 0 / 0 / 0 |
| [n11](https://www.n11.com/arama?q=Apple%20iPhone%2015%20128%20GB%20Siyah) | 403 | complete / complete | Yanıt verdi | 0 / 0 / 0 |

Sekmenin yüklenmiş olması ürün verisi geldiğini göstermez. Bu ölçümde canlı aday URL'si, satıcı veya fiyat bulunmadı. Genel tarayıcı profillerinde davranışın aynı olacağı ölçülmedi. Başlıktaki güvenlik işaretleri ve tarayıcının belge durum kodu erişilebiliyorsa yeni teşhis çıktısında ayrı belirtilir.

Ayakkabı ve bakım kategorilerindeki [Nike FB2207-005](https://www.hepsiburada.com/nike-revolution-7-erkek-gunluk-spor-ayakkabi-fb2207-005-siyah-p-HBCV00005JD17I) ve [Elidor 400 ml](https://www.hepsiburada.com/elidor-superblend-sac-bakim-sampuani-aninda-onarici-bakim-c-vitamini-keratin-seramid-400-ml-pm-HBC000018QHEQ) bağlantıları önceki kaydedilmiş arama HTML'sinden gelmiştir. Bu kategorilerde yeni canlı Chrome karşılaştırması yapılmadı. Ayrım için PRICE_SEARCH_DEBUG_REPORT.md dosyasına bakılabilir.

## Erişim ve uygulama kararı

- Tarayıcı izinleri ve içerik betiği mesajlaşması canlı testte çalıştı. Üç belgede görülen 403 yanıtı sunucudan geldi. CORS veya Scripting API eksikliğini düzelterek veri alınabileceğine dair kanıt bulunmadı. Manifest zaten eşleşen sayfalara içerik betiğini yükler. Teşhis bu nedenle `tabs.sendMessage` kullanır ve ek Scripting iznine ihtiyaç duymaz. [Chrome içerik betikleri](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts) · [Chrome mesajlaşma](https://developer.chrome.com/docs/extensions/develop/concepts/messaging)
- Trendyol yayımlanan koşullarında materyal kullanımları için izin hükümleri yer alıyor. Hepsiburada testte güvenlik belgesi yükledi. n11 araması da 403 döndürdü. Bu incelemede bu üç platform için arama sekmelerini otomatik açıp toplama yapmaya izin veren bir kapsam doğrulanmadı. Hepsiburada ve n11'in belirli iç güvenlik kuralları 403'ten çıkarılamaz. [Trendyol kullanım koşulları](https://www.trendyol.com/kullanim_kosullari) · [n11 satıcı iş ortaklığı koşulları](https://magazadestek.n11.com/s/kullanim-kosullari)
- Mevcut üç mağaza adaptörü ve ortak JSON-LD, Schema.org ve DOM ayrıştırıcısı korundu. Yeni teşhis, kullanıcının açık sekmesindeki arama bağlantılarını aynı ayrıştırıcı ile okur ve bağlantılar henüz yoksa DOM değişikliklerini üç saniyeye kadar bekler. Ürün sayfasında mevcut fiyat ve satıcı okuyucusunu çağırır. Arama bağlantısı tek başına doğrulanmış ürün sayılmaz. Arama, sonuç ve eşleştirme kuralları ile Node.js altyapısı yerinde durur.
- Yeni teşhis düğmesi `popup.html` ve `popup.js` içindedir. `content-script.js` içindeki `inspectPage()` çağrısı yalnızca seçili sekmeye gönderilir. Varsayılan karşılaştırma sırasında sayfa açma, çerez taşıma ve otomatik geçici sekme eklenmedi.

## Kendi Chrome ortamında kontrol

1. 2.1.6 uzantısını yeniden yükle ve ürün veya arama sekmesini yenile.
2. Araç çubuğundaki uzantıda **Sayfa erişim testi** bölümünü aç ve **Açık sayfanın verisini sınayın** düğmesine bas.
3. Arama sayfasındaysan sonuçta sekme durumu, DOM durumu, varsa HTTP kodu, aday sayısı ve ilk on bağlantı görünür. Liste geç gelirse teşhis üç saniyeye kadar bekler.
4. Bir ürün bağlantısını normal şekilde açıp işlemi tekrarla. Raporda ürün adı, varyant, fiyat, satıcı ve varsa ayrı satıcı tekliflerini mağaza sayfasıyla karşılaştır.

Bu adımlar veri erişimini ve ayrıştırmayı ölçer. Üç mağazada tek tıkla canlı alternatif teklif kabul koşulu henüz karşılanmadı.
