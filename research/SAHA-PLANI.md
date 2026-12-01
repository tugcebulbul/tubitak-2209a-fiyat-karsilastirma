# Saha çalışması ve sonuç raporu planı

## Ürün eşleştirme

1. Telefon, ayakkabı ve kişisel bakım kategorilerinin her biri için 15 aynı ve 15 farklı ürün çifti seç. Aynı ürün ve varyantı iki farklı pazaryerinden örnekle. Farklı çiftlerde kapasite, renk, numara, miktar veya paket adedi gibi tek bir kritik özelliğin değiştiği zor örnekler de bulundur.
2. İki değerlendirici birbirinin kararını görmeden çiftlere aynı/farklı etiketi versin. Anlaşmazlıkları danışmanla çöz. URL, gözlem tarihi, kritik özellikler, değerlendirici kararları ve nihai etiketi kaydet. Araştırma ekibinin algoritma ayarlamak için baktığı örnekleri bu veri setinden ayrı tut.
3. Çiftleri test komutuna `node research/evaluate.mjs research/saha.json` ile ver. Kayıt biçimi `[{ "id": "...", "left": {...}, "right": {...}, "same": true }]`. left/right kayıtlarında title, brand, model, gtin, category ve variantAttributes alanlarını kullan. Kategori kodları phone, shoe ve care. Örnek şema için `fixtures.mjs` dosyasına bak.
4. Genel ve kategori bazında TP, FP, FN, TN, kesinlik, duyarlılık ve F1 karşılaştır. Hangi alanların bulunabildiğine göre hataları incele. Eşleştirmede yeterli bilgi olmadığı için verilen olumsuz kararları ayrı incele. Aynı çiftler üzerinde iki yöntemin hata farkı için gerekirse eşleştirilmiş McNemar testi uygula.

## Veri çıkarımı ve performans

Her ürün sayfası için elle doğrulanan mevcut alanları, eklentinin okuduğu alanları ve yanlış okunan alanları kaydet. Doğruluk = doğru okunan / okunan. Kapsama = kaynakta mevcut olup okunan / kaynakta mevcut. Sıfır payda varsa ölçüm için “uygulanamaz” yaz. Fiyat ve satıcı aynı teklifi göstermeli. Saat, tarayıcı sürümü, sonuç süresi ve erişim durumu ile kayıt tut. Sonuç raporunda medyan süre ve aralığı ver.

Chrome, Edge, Firefox, Brave ve Opera'da canlı ürün sayfası, sayfa düğmesi, popup, aday arama, sıralama ve kaynak bağlantısını ayrı ayrı kontrol et. Eksik senaryoda demo ile UI kontrolü yap ve sonucu canlı veri testinden ayrı göster.

## Yapay zekâ değerlendirmesi

Her araştırma kategorisi için el ile fiyat, ürün puanı, değerlendirme sayısı ve satıcı puanı kontrol edilmiş teklif senaryoları hazırla. En ucuz doğrulanmış teklifi ve LLM'nin seçtiği teklif kimliğini kaydet. Yapılandırılmış gerekçeyi kaynak kayıttan kontrol et. Teklif kimliği geçerlilik oranı ve gerekçenin kaynakla tutarlılık oranı için paydanın kaç yanıt olduğunu belirt. API hatası ve doğrulamada reddedilen yanıtları da ayrı say. İki bağımsız değerlendirici, önerinin fiyat ve puan dengesi ile eksik bilgi uyarısını incelesin.

## SUS ve ek sorular

Gönüllülerden ürün karşılaştırmasını başlatmalarını, en düşük fiyatı ve satıcı puanını bulmalarını, ardından yapay zekâ gerekçesini kendi cümleleriyle açıklamalarını iste. Katılımcıyı anonim kodla kaydet. Danışmanla belirlenen gönüllü katılım prosedürünü ve standart 10 maddelik Türkçe SUS formunu kullan. Her madde 1–5 puanlanır. Tek sayılı maddelerde yanıttan 1 çıkar. Çift sayılı maddelerde 5'ten yanıtı çıkar. Toplamı 2,5 ile çarp. Ortalama SUS değerini katılımcı sayısıyla birlikte ver. Ek sorular SUS puanına dahil edilmez.

Ek sorular: “Öneri hangi teklif için verildi?”, “Gerekçede hangi bilgiler kullanıldı?” ve “Eksik puan uyarısını nasıl yorumladınız?”

## Sonuç raporu içeriği

1. Amaç ve araştırma hipotezi
2. Veri çıkarımı ve eşleştirme yöntemi
3. Canlı veri kümesi, bağımsız değerlendirme ve tarayıcı kontrolleri
4. Eşleştirme, veri okuma, süre, yapay zekâ ve SUS bulguları
5. Sınırlılıklar, araştırma sorusuna yanıt ve yaygın etki

Sentetik verilerle elde edilen yazılım kontrolünü ayrı başlık altında sun. Prototip uygulamasında yapay zekâ desteği kullanıldığını gerçek kullanım kapsamıyla beyan et.