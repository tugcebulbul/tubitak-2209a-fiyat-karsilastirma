# Prototip doğrulama sonuçları

## Sürüm 2.1.6, 9 Aralık 2026

- 82 otomatik test geçti. Firefox paketi yeniden oluşturuldu ve eklentinin manifest ile HTML dosyalarında başvurulan varlıklar kontrol edildi.
- 90 sentetik ürün çiftinde çok ölçütlü yöntemin doğruluğu %93,33, kesinliği %100, duyarlılığı %86,67 ve F1-skoru %92,86 olarak ölçüldü.
- Yerel HTTPS servisinden Gemini'ye yapılan tek kontrollü çağrı HTTP 200 döndürdü. Model, 1.000 TL ve 6/10 satıcı puanına sahip teklif yerine 1.030 TL ve 9,5/10 puanlı teklifi seçti. Önerinin fiyatı ve satıcı puanı kaynak kayıtla eşleşti.
- Bu kayıttaki web mağazası senaryoları otomatik test verileriyle çalıştırıldı. Güncel mağaza kapsamı ve tarayıcılar arası canlı uyumluluk ayrı saha testleri gerektirir.

## Sürüm 2.0.2

- Chrome test sayfalarında bordo 42 beden abiyenin 2.473,56 TL ana fiyatı ile Hepsiburada tekli şampuanın 93,04 TL ana fiyatı kontrol edildi. Testler yerel HTML kullandı.
- 29 otomatik test geçti. Canlı mağazalarda aynı abiye için beş teklif bulunabildiği doğrulanmadı.

## Sürüm 2.0.1

- Genel kategoriler için model kodu, eşdeğer ölçü birimleri ve varyant çelişkileri eklendi. Su ısıtıcısı, monitör ve kahve kayıtlarıyla regresyon testi yapıldı.
- Toplam 29 otomatik test geçti. Bu sürüm için canlı mağaza kapsamı ölçülmedi.

## Sürüm 2.0.0

- Chrome 157 ve Edge 158 üzerinde yerel uçtan uca testte uzantı yüklendi ve ürün üzerindeki panel açılıp kapandı. Chrome testinde beş sıralı teklif gösterildi. Firefox paketi oluşturuldu. Firefox, Opera ve Brave için uçtan uca sonuç henüz yok.
- Gerçek HTTP yanıtlarından yapılan kontrolde Hepsiburada ürün sayfası 200, Trendyol ve n11 403 döndürdü. İndirilen Hepsiburada iPhone 15 ilanının HTML’sinde SKU ve stokla eşleşen JSON-LD ve sayfa fiyatı 54.895,48 TL olarak okundu. Bu tek örnek, tüm mağazalarda doğruluk ölçümü yerine geçmez.
- 90 sentetik çiftte çok ölçütlü yöntem 39 doğru pozitif, 45 doğru negatif, 6 yanlış negatif ve 0 yanlış pozitif üretti. Kesinlik yüzde 100, duyarlılık yüzde 86,67 ve F1 yüzde 92,86. Bunlar canlı veri veya bağımsız değerlendirici sonuçları değildir.
- Panelin beş teklif gönderdiği ve sahte fiyat içeren öneriyi reddettiği yapay yanıtla sınandı. Canlı LLM değerlendirmesi için API anahtarı ile güvenilen yerel TLS sertifikası gerekir. Gönüllü SUS ve bağımsız saha değerlendirmesi henüz yürütülmedi.
- Tarama, aramanın erişilebilir sayfalarını izler. Sorgu başına altı sayfa ve mağaza başına 60 ürün sınırı bulunur. Sınır veya site erişim engeli varsa panel tarama kapsamının kısmi olduğunu bildirir.

## Önceki sürümler

Yirmi üç otomatik test geçti. Türkçe fiyat biçimi, GTIN kontrol basamağı, varyant ayrımı, alan kaynakları, puan ölçekleri, fiyat uyuşmazlığında teklifin elenmesi, en düşük beş teklif ve öneri değerlerinin kaynakla tutarlılığı kontrol edildi. Yerel servis API anahtarı olmadığında öneri isteğini reddetti. Üç pazaryerinin arama ve ürün sayfası akışı sentetik yanıtlarla tamamlandı. Chrome'un başsız tarayıcı çalıştırmasında yerel demo üç teklif kartı oluşturdu. Edge 158 üzerinde Manifest V3 paketi yüklendi. Sentetik n11 ürün sayfasına eklenen düğme tıklandığında sonuç sekmesi açıldı. Eklentinin demo ekranında üç teklif doğru fiyat sırasıyla gösterildi. Sürüm 1.1.0 ile Edge’de, karşılaştırma düğmesinin ürün sayfasında sağ paneli açtığı, panelin ürün kartını gösterdiği ve kapatma düğmesinin paneli kaldırdığı sentetik bir ürün sayfasında doğrulandı. Panel açılırken tarayıcıda yeni bir sonuç sekmesi oluşmadı. Sürüm 1.1.1, Hepsiburada’nın seçili renk fiyatı ve iPhone varyantı için ek regresyon senaryosuyla sınandı. Sağ panel akışı Chrome 157’de sentetik ürün sayfasıyla tekrar doğrulandı. Sürüm 1.2.0’da her üç pazaryerinin değerlendirme satırları, ürün değerlendirme bağlantıları ve puan özeti sentetik akışta kontrol edildi. Sürüm 1.3.0 ile aynı ürünün altı satıcı teklifinden ilk beşinin sıralanması, farklı ürün yoluna giden ve stok dışı teklifler ile yabancı para biriminin elenmesi kontrol edildi. Sürüm 1.7.6’da aynı model ve satıcıya ait abiye ilanlarında farklı marka etiketleri, beden ayrımı ve üç mağazadan en ucuz beş teklifin sıralanması test edildi. Sürüm 1.7.5’te aynı bağlantı ve fiyatla gelen farklı satıcı etiketlerinin açık sayfa önceliğiyle tek kartta kaldığı sınandı. Sürüm 1.7.4’te Hepsiburada satın alma alanındaki açık beden etiketi ve geçersiz uzantı bağlamında panel kapatma akışı sınandı. Sürüm 1.7.3’te üç farklı beden ve renk seçeneği yayımlayan bir ürün grubundan yalnızca hedef varyantın iki satıcı fiyatı okundu. Sürüm 1.7.2’de abiyenin giyim kategorisinde tanındığı, seçili bedenin varsayılan yapılandırılmış bedene göre öncelikli olduğu, farklı renk ve bedenin elendiği sınandı. Sürüm 1.7.1’de Chrome üzerinde satır içi olay özellikleri içeren mağaza HTML’si işlendi. CSP ihlali oluşmadan ürün bağlantısı ve JSON-LD verisi okundu. Sürüm 1.7.0’da kategoriye özel kuralı olmayan bir su ısıtıcısının üç pazaryerinde taranması, eşleşen tekliflerin sıralanması ve farklı renk veya güç bilgisinin elenmesi test edildi. Sürüm 1.6.5’te şampuan için üç pazaryerinden eşleşen fiyatların toplanması ve en düşük beşinin sıralanması sentetik entegrasyon testiyle doğrulandı. Sürüm 1.6.4’te Chrome üzerinde 93,04 TL ana fiyat ile 199 TL diğer satıcı fiyatı içeren test sayfası kullanıldı. Ana fiyat açık satıcı adıyla ilk sırada gösterildi. Sürüm 1.6.3’te tekli şampuan, eşdeğer hacim birimleri, paket adedi ve farklı bakım serileri için regresyon kontrolü eklendi. Sürüm 1.6.2’de arama kapsamı genişletildi ve sayfada düz metinle etiketlenen diğer satıcıların fiyat ayrıştırması güncellendi. Sürüm 1.6.1’de daha ucuz bir farklı renk ilanının, beşten az eşleşme olsa da listeye girmediği doğrulandı. Sürüm 1.6.0’da beş kartın tek listede fiyat sırasına dizilmesi ve yakın ilanın kart içi etiketi sınandı. Sürüm 1.4.0’da Buzul ve Glacier renk adlarının eşleşmesi ve rengi eksik ilanların kesin eşleşmeye alınmaması sınandı.

## Sentetik eşleştirme tablosu

| Yöntem | Doğru eşleşme | Yanlış eşleşme | Kaçırılan eşleşme | Doğru ret | Kesinlik | Duyarlılık | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Başlık benzerliği | 45 | 35 | 0 | 10 | %56,25 | %100 | %72,00 |
| Çok ölçütlü | 39 | 0 | 6 | 45 | %100 | %86,67 | %92,86 |

Test kümesi telefon, ayakkabı ve kişisel bakım kategorilerinden toplam 90 sentetik çift içerir. Çok ölçütlü yöntemin elediği altı aynı ürün çiftinde kritik alan eksikliği veya muhafazakâr başlık eşiği etkili oldu. Eşikler bu prototip için seçildi. Bağımsız etiketlenmiş saha verisiyle değerlendirilmesi gerekir.

Canlı mağaza kapsamı ve fiyat doğruluğu, tam tarayıcı uyumluluğu, gerçek API ile öneri kalitesi ve gönüllü katılımcıların SUS sonuçları saha çalışmasında ölçülecek. Bu ölçümler için `SAHA-PLANI.md` ve kayıt şablonlarını kullanın.
