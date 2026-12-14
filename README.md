# Fiyatları Karşılaştır

Trendyol, Hepsiburada ve n11’de aynı ürün varyantının fiyatlarını karşılaştıran TÜBİTAK 2209-A tarayıcı eklentisi prototipi. Doğrulanan teklifler fiyat sırasına göre listelenir. Ürün puanı, satıcı puanı ve değerlendirme sayısı ayrı gösterilir.

- **Araştırmacılar** · Tuğçe Bülbül, Şulenur Koca
- **Danışman** · Öğr. Gör. Dr. Fatma Neda Topuz
- **Kurum** · Osmaniye Korkut Ata Üniversitesi, Bilgisayar Mühendisliği Bölümü

## Kurulum

Depoyu GitHub’daki **Code → Download ZIP** seçeneğiyle indirip çıkarın veya aşağıdaki komutla klonlayın.

```sh
git clone https://github.com/tugcebulbul/tubitak-2209a-fiyat-karsilastirma.git
```

| Tarayıcı | Kurulum |
| --- | --- |
| Chrome, Edge, Brave ve Opera | Uzantı yönetimini açın, geliştirici modunu etkinleştirin ve **Paketlenmemiş öğe yükle** seçeneğiyle `extension/` klasörünü yükleyin. |
| Firefox | `about:debugging#/runtime/this-firefox` sayfasını açın ve **Geçici Eklenti Yükle** seçeneğiyle `build/firefox/manifest.json` dosyasını seçin. Firefox’u yeniden başlattığınızda geçici yüklemeyi tekrarlayın. |

## Kullanım

1. Desteklenen sitelerden birinde ürün sayfasını açın. Ürünün birden fazla varyantı varsa beden, renk veya kapasite gibi ilgili seçeneği belirleyin.
2. **Fiyatları Karşılaştır** düğmesine tıklayın. İncelenen ürünün okunabilen bilgileri panelde gösterilir. Üç mağaza paralel taranırken doğrulanan fiyatlar listeye eklenir.
3. **En düşük fiyatlı teklifler** bölümünde en ucuz beş doğrulanmış teklife kadar sonuç görürsünüz. Varyantı veya ürün kimliği tam doğrulanamayan adaylar varsa **Olası eşleşmeler** bölümünde ayrıca gösterilir.

Paneli **−** düğmesiyle veya sayfanın panel dışında kalan alanına tıklayarak küçültebilirsiniz. **Fiyat Listesi** baloncuğuna tıklayarak mevcut sonuçlara geri dönün.

Bazı mağaza sayfaları okunamadığında veya tarama süresi dolduğunda panel mağaza durumunu gösterir. Liste, o taramada doğrulanabilen teklifleri içerir. Kargo, üyelik ve kişiye özel kampanyalar ödeme tutarını değiştirebilir.

## Ürün eşleştirme

Eklenti mevcutsa barkodu (GTIN/EAN) ve üretici kodunu (MPN) kullanır. Bu bilgiler eksikse marka, başlık ve doğrulanabilen ürün özelliklerini birlikte değerlendirir.

| Ürün grubu | Eşleştirmede kullanılan özellik örnekleri |
| --- | --- |
| Telefon | Model, depolama, RAM, renk |
| Ayakkabı ve giyim | Model veya ürün serisi, numara ya da beden, renk |
| Şampuan ve kişisel bakım | Ürün türü, hacim, paket adedi |
| Genel ürünler | Mutfak aletlerinde kapasite ve güç, monitörlerde ekran boyutu ve çözünürlük, paketli gıdada miktar ve adet, perde LED’de ölçü ve askı tipi |

Satıcı veya ürün puanı okunamadığında kartta **Bilgi mevcut değil** yazılır.

## Yapay zekâ önerisi

Depodaki uzantı paketleri barındırılan öneri servisine bağlanacak şekilde yapılandırılmıştır. Kullanıcı kurulumu için API anahtarı veya yerel Node.js servisi gerekmez.

En az iki teklif doğrulandığında uzantı öneriyi otomatik ister. Model, fiyat ve mevcut satıcı puanı gibi bilgilerle tekliflerden birini değerlendirir. Önerilen kartta **AI Önerisi** etiketi ve doğrulanmış verilere dayanan gerekçe görünür. Servise erişilemediğinde fiyat listesi kullanılabilir.

## Geliştirme ve test

Node.js 22 veya üzeriyle proje kökünden çalıştırın.

```sh
npm test
npm run build:chromium
npm run build:firefox
npm run evaluate
```

| Konum | İçerik |
| --- | --- |
| `extension/adapters/`, `extension/sites.js` | Mağaza arama yolları, JSON-LD ve DOM üzerinden veri çıkarımı |
| `extension/core.js` | Ürün kimliği ve varyant karşılaştırması, fiyat sıralaması |
| `extension/content-script.js`, `extension/results.js` | Sayfa içi panel, paralel tarama ve teklif kartları |
| `server/`, `render.yaml` | Öneri servisi ve Render dağıtım yapılandırması |
| `research/` | Otomatik testler, eşleştirme değerlendirmesi ve saha çalışması araçları |

Proje yöneticisi öneri servisini `npm run start:server` ile başlatabilir. Render için `COMPARE_HOSTED=1`, `LLM_MODEL` ve sunucu ortamında gizli `LLM_API_KEY` kullanılır. Servis adresi değişirse paketleri oluşturmadan önce `COMPARE_RECOMMENDATION_ORIGIN` değişkenine yeni HTTPS kökenini yazın.

Saha testi ve kullanılabilirlik ölçümü için [saha planı](research/SAHA-PLANI.md) ve [doğrulama notları](research/DOGRULAMA.md) bulunur.

## Kaynaklar ve lisans notu

- Tarayıcı uyumluluğu için kullanılan WebExtension polyfill’in lisansı depoda yer alır. [Polyfill lisansı](extension/vendor/LICENSE)
- Eklenti ağ istekleri ve arka plan betikleri için tarayıcı belgeleri kullanılmıştır. [Chrome ağ istekleri](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests) · [MDN arka plan betikleri](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Background_scripts)
- Yapılandırılmış model çıktısı için sağlayıcı belgeleri kullanılmıştır. [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs)
