import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import '../extension/core.js';
import '../extension/adapters/trendyol.js';
import '../extension/adapters/hepsiburada.js';
import '../extension/adapters/n11.js';
import '../extension/sites.js';
import { pairs } from './fixtures.mjs';
import {normalizeLlmKey} from '../server/llm-key.mjs';
import {buildRecommendation} from '../server/llm-recommendation.mjs';


test('Aynı başlığı taşıyan başka ürünün yapılandırılmış fiyatı ve satıcısı kullanılmaz', () => {
  const url = 'https://www.trendyol.com/atlas/m1-p-123';
  const title = 'Atlas M1 Telefon 128 GB Siyah';
  const foreign = {'@type':'Product',name:title,url:'https://www.trendyol.com/atlas/m1-p-456',
    offers:{'@type':'Offer',seller:{name:'Başka satıcı'},price:1000,priceCurrency:'TRY'}};
  const doc = {querySelector:selector => selector === 'h1' ? {textContent:title,getAttribute:() => null} : null,
    querySelectorAll:selector => selector.startsWith('script') ? [{textContent:JSON.stringify(foreign)}] : []};
  const row = Sites.extract(doc,url);
  assert.equal(row.productUrl,url);
  assert.equal(row.price,null);
  assert.equal(row.sellerName,null);
  assert.deepEqual(row.sellerQuotes,[]);
});

test('Arama adayları bağlantısız JSON-LD ItemList içinden de alınır', () => {
  const url = 'https://www.n11.com/urun/ornek-123';
  const document = {querySelectorAll:selector => selector.startsWith('script') ? [
    {textContent:JSON.stringify({'@graph':[{'@type':'ItemList',itemListElement:[
      {item:{url:url + '?magaza=ornek&utm_source=test'}},{url:'https://example.invalid/urun/ornek-123'}
    ]}]})}
  ] : []};
  assert.deepEqual(Sites.links(document,Sites.siteOf(new URL(url))),[url + '?magaza=ornek']);
});

test('Genel kategorilerde model, başlık ölçüsü ve paket varyantı', () => {
  const item = (brand,title,model,variantAttributes) => ({category:'general',brand,title,model,variantAttributes});
  const kettle = item('Arzum','Arzum AR-3041 Çelik 1,7 L Su Isıtıcı','AR-3041');
  assert.ok(Compare.match(kettle,item('Arzum','Arzum AR3041 Çelik Su Isıtıcı 1700 ml','AR3041')));
  assert.ok(!Compare.match(kettle,item('Arzum','Arzum AR3041 Çelik Su Isıtıcı 1,5 L','AR3041')));
  const monitor = item('AOC','AOC 24G2 24 inç 144 Hz Oyuncu Monitörü','24G2');
  assert.ok(!Compare.match(monitor,item('AOC','AOC 24G2 24 inç 165 Hz Oyuncu Monitörü','24G2')));
  const coffee = item('Atlas','Atlas Tam Yağlı Kavrulmuş Çekirdek Kahve 1 kg',null,{pack:'1'});
  assert.ok(!Compare.match(coffee,{...coffee,variantAttributes:{pack:'2'}}));
  assert.ok(Compare.match(coffee,{...coffee,title:'Atlas Kavrulmuş Çekirdek Kahve Tam Yağlı 1 kg'}));
});

test('Üç pazaryerinden okunan mutfak aleti, monitör ve kahve ilanlarında varyant ayrımı korunur', () => {
  const pages = [
    'https://www.trendyol.com/atlas/ornek-p-123',
    'https://www.hepsiburada.com/ornek-p-HB123',
    'https://www.n11.com/urun/ornek-123'
  ];
  function read(name,mpn,url,additionalProperty = []) {
    const product = {'@type':'Product',name,brand:'Atlas',mpn,additionalProperty};
    return Sites.extract({querySelector:() => null,
      querySelectorAll:selector => selector.startsWith('script') ? [{textContent:JSON.stringify(product)}] : []},url);
  }
  for (const [index,url] of pages.entries()) {
    const other = pages[(index + 1) % pages.length];
    const kettle = read('Atlas KL100 Çelik Su Isıtıcısı 1,7 L 2200 W Siyah','KL100',url);
    const same = read('Atlas KL100 Çelik Su Isıtıcısı 1700 ml 2200 Watt Siyah','KL100',other);
    const smaller = read('Atlas KL100 Çelik Su Isıtıcısı 1,5 L 2200 W Siyah','KL100',other);
    assert.equal(kettle.category,'general');
    assert.equal(kettle.variantAttributes.specifications,'1700ml 2200w');
    assert.ok(Compare.match(kettle,same));
    assert.ok(!Compare.match(kettle,smaller));

    const monitor = read('Atlas AM24 24 inç 144 Hz Monitör 1920x1080','AM24',url);
    const monitorOffer = (name,resolution) => read(name,'AM24',other,[{name:'Ekran Çözünürlüğü',value:resolution}]);
    assert.equal(monitor.variantAttributes.resolution,'1920x1080');
    assert.ok(Compare.match(monitor,monitorOffer('Atlas AM24 24 inc 144 Hz Monitör 1920 x 1080','1920 × 1080')));
    assert.ok(!Compare.match(monitor,monitorOffer('Atlas AM24 24 inç 165 Hz Monitör 1920x1080','1920x1080')));
    assert.ok(!Compare.match(monitor,monitorOffer('Atlas AM24 24 inç 144 Hz Monitör 2560x1440','2560x1440')));

    const coffee = read('Atlas CF500 Kavrulmuş Çekirdek Kahve 2x500g','CF500',url);
    assert.equal(coffee.variantAttributes.pack,'2');
    assert.equal(coffee.variantAttributes.specifications,'500g');
    assert.ok(Compare.match(coffee,read('Atlas CF500 Kavrulmuş Çekirdek Kahve 500g x 2','CF500',other)));
    assert.ok(!Compare.match(coffee,read('Atlas CF500 Kavrulmuş Çekirdek Kahve 1 kg','CF500',other)));
  }
});

test('Perde LED ilanlarında eşdeğer ölçüler tanınır ve farklı askı, renk veya LED sayısı ayrılır', () => {
  const read = (name,url) => Sites.extract({querySelector:() => null,
    querySelectorAll:selector => selector.startsWith('script') ? [{textContent:JSON.stringify(
      {'@type':'Product',name,brand:'Unichrome'}
    )}] : []},url);
  const trendyol = 'https://www.trendyol.com/unichrome/duz-aski-p-1055637550';
  const n11 = 'https://www.n11.com/urun/unichrome-perde-led-123';
  const title = 'Unichrome 300 Ledli 10 Sarkıt Perde Led Işık Yılbaşı Oda Dekorasyon 8 Fonksiyon, Kumandalı, 3x3 Mt, Düz Askı';
  const reordered = 'Unichrome Kumandalı 8 Ayrı Moda Sahip 300x300 cm Perde LED 10 Saçaklı 300 Led Düz Kanca';
  const base = read(title + ' Gün Işığı',trendyol);
  const candidate = name => read(name,n11);
  assert.equal(base.category,'general');
  assert.equal(base.variantAttributes.ledDimensions,'3000x3000 mm');
  assert.ok(Compare.match(base,candidate(reordered + ' Gün Işığı')));
  assert.ok(!Compare.match(base,candidate(reordered.replace('Düz Kanca','Kalp Askı') + ' Gün Işığı')));
  assert.ok(!Compare.match(base,candidate(reordered.replace('300x300','300x200') + ' Gün Işığı')));
  assert.ok(!Compare.match(base,candidate(reordered.replace('300 Led','200 Led') + ' Gün Işığı')));
  assert.ok(!Compare.match(base,candidate(reordered + ' Soğuk Beyaz')));
  assert.ok(!Compare.match(read(title,trendyol),candidate(reordered)));
  assert.equal(Compare.possibleMatch(read(title,trendyol),candidate(reordered)),
    'Işık rengi veya ürün kimliği tam doğrulanamadı');
});

test('Türkçe fiyat ve geçerli GTIN kontrolü', () => {
  assert.equal(Compare.price('1.299,90 TL'),1299.9);
  assert.equal(Compare.price('1.299 TL'),1299);
  assert.equal(Compare.price('1.299 - 1.399 TL'),null);
  assert.equal(Compare.gtin('4006381333931'),'04006381333931');
  assert.equal(Compare.gtin('4006381333932'),null);
});

test('90 sentetik çift, dengeli kategoriler ve varyant çelişkileri', () => {
  assert.equal(pairs.length,90);
  for (const category of ['phone','shoe','care']) {
    assert.equal(pairs.filter(p => p.left.category === category && p.same).length,15);
    assert.equal(pairs.filter(p => p.left.category === category && !p.same).length,15);
  }
  assert.equal(pairs.filter(p => !p.same && Compare.match(p.left,p.right)).length,0);
  assert.ok(pairs.some(p => !p.same && Compare.baseline(p.left,p.right)));
  assert.ok(pairs.some(p => p.same && Compare.match(p.left,p.right)));
  const [same, different] = pairs;
  const gtin = '4006381333931';
  assert.equal(Compare.match({...different.left,gtin},{...different.right,gtin}),false);
  assert.equal(Compare.match(same.left,{...same.right,variantAttributes:{storage:'128gb'}}),false);
});

test('JSON-LD okuma, satıcı puanı ve DOM uyuşmazlığı', () => {
  const p = {'@type':'Product',name:'Atlas Telefon M1 128 GB Siyah',brand:{name:'Atlas'},mpn:'M1',
    offers:{'@type':'Offer',price:'1299.90',priceCurrency:'TRY',seller:{name:'Satıcı',
      aggregateRating:{ratingValue:8.7,bestRating:10}}},aggregateRating:{ratingValue:4.5,reviewCount:12}};
  const doc = {
    querySelectorAll:selector => selector.startsWith('script') ? [{textContent:JSON.stringify({'@graph':[p]})}] : [],
    querySelector:() => null
  };
  const url = 'https://www.trendyol.com/ornek-p-123';
  const result = Sites.extract(doc,url);
  assert.deepEqual(result.productRating,{value:4.5,scale:5});
  assert.deepEqual(result.sellerRating,{value:8.7,scale:10});
  assert.equal(result.variantAttributes.storage,'128gb');
  assert.equal(result.price,1299.9);
  const selected = {...p,name:'Atlas Telefon M1 12 GB 512 GB'};
  const selectedDoc = {...doc,querySelectorAll:selector => selector.startsWith('script') ? [{textContent:JSON.stringify(selected)}] : []};
  const variant = Sites.extract(selectedDoc,'https://www.n11.com/urun/atlas-m1-123?renk=titanyum-siyah');
  assert.deepEqual(variant.variantAttributes,{storage:'512gb',color:'titanyum siyah',ram:'12'});
  doc.querySelector = selector => selector === '.prc-dsc' ? {textContent:'1.300,90 TL',getAttribute:() => null} : null;
  assert.equal(Sites.extract(doc,url).price,null);
});

test('Hepsiburada seçili renk fiyatı ve siteler arası iPhone varyantı', () => {
  const url = 'https://www.hepsiburada.com/apple-iphone-15-128-gb-siyah-p-HBCV00004X9ZCH';
  const h1 = {textContent:'Apple iPhone 15 128 GB Siyah',getAttribute:() => null};
  const selected = {parentElement:{textContent:'54.999,00 TL',querySelectorAll:() => [{}]}};
  const doc = {querySelectorAll:() => [], querySelector:selector => selector === 'h1' ? h1 :
    selector === 'img[alt^="Seçili Renk "]' ? selected : null};
  const opened = Sites.extract(doc,url);
  assert.equal(opened.price,54999);
  assert.equal(Compare.top(opened,[opened]).length,1);
  const candidate = {...opened,title:'Apple iPhone 15 128GB (Apple Türkiye Garantili) Siyah',
    sourceSite:'n11',model:'Yerel ürün kodu',variantAttributes:{...opened.variantAttributes,ram:'6'}};
  assert.equal(Compare.match(opened,candidate),true);
  assert.equal(Compare.match(opened,{...candidate,title:'Apple iPhone 15 Pro 128 GB Siyah'}),false);
  assert.equal(Compare.match(opened,{...candidate,title:'Yenilenmiş Apple iPhone 15 128 GB Siyah'}),false);
  assert.equal(Compare.match(opened,{...candidate,variantAttributes:{storage:'256gb',color:'siyah'}}),false);
  const site = Sites.all.find(item => item.name === 'Trendyol');
  const urls = ['/apple/iphone-16-128-gb-siyah-p-1','/apple/iphone-15-128-gb-siyah-p-2'];
  const search = {querySelectorAll:() => urls.map(path => ({getAttribute:() => path}))};
  assert.ok(Sites.links(search,site,opened)[0].endsWith('-p-2'));
});

test('Üç mağazanın değerlendirme bağlantıları ve görünür puan özeti', () => {
  const pages = [
    ['https://www.n11.com/urun/apple-iphone-15-128-gb-43821353?renk=siyah','-yorumlari'],
    ['https://www.hepsiburada.com/apple-iphone-15-128-gb-siyah-p-HBCV00004X9ZCH','-yorumlari'],
    ['https://www.trendyol.com/apple/iphone-15-128-gb-siyah-p-762254878','/yorumlar']
  ];
  for (const [productUrl,suffix] of pages) {
    const url = new URL(productUrl);
    assert.equal(Sites.reviewPage({productUrl}),url.origin + url.pathname + suffix);
  }
  const aria = {textContent:'',getAttribute:() => 'Ürün puanı 4,8, 13.172 değerlendirme'};
  const summary = {querySelectorAll:() => [aria]};
  assert.deepEqual(Sites.reviewStats(summary),{productRating:{value:4.8,scale:5},reviewCount:13172});
  const count = {textContent:'969 Değerlendirme',previousElementSibling:{textContent:'5.0'}};
  assert.deepEqual(Sites.reviewStats({querySelectorAll:() => [count]}),{productRating:{value:5,scale:5},reviewCount:969});
});

test('Buzul ve Glacier eşleşir, rengi belirsiz n11 başlığı ayrı kalır', () => {
  const base = {'@type':'Product',name:'Apple iPhone 18 Pro Max 512 GB Buzul Rengi',brand:'Apple'};
  const doc = (product,meta) => ({querySelector:selector => meta && selector === 'meta[property="og:title"]'
    ? {getAttribute:() => meta} : null,querySelectorAll:selector => selector.startsWith('script') ? [{textContent:JSON.stringify(product)}] : []});
  const hb = Sites.extract(doc(base),'https://www.hepsiburada.com/apple-iphone-18-pro-max-512-gb-buzul-rengi-p-HB123');
  const tr = Sites.extract(doc({...base,name:'Apple iPhone 18 Pro Max 512GB Glacier'}),'https://www.trendyol.com/apple/iphone-18-pro-max-512gb-glacier-p-1198082359');
  const n11 = Sites.extract(doc({...base,name:'Apple iPhone 18 Pro Max 512 GB (Apple Türkiye Garantili)'},
    'Apple iPhone 18 Pro Max 512 GB Buzul Rengi 512 GB Fiyatları'), 'https://www.n11.com/urun/apple-iphone-18-pro-max-512-gb-138640893');
  assert.ok(Compare.match(hb,tr));
  assert.ok(Compare.match(hb,n11));
  const unknown = {...n11,variantAttributes:{...n11.variantAttributes,color:null}};
  assert.equal(Compare.match(hb,unknown),false);
  assert.equal(Compare.match(hb,{...n11,variantAttributes:{...n11.variantAttributes,color:'gumus'}}),false);
});

test('Abiyede seçilen beden geçerlidir ve farklı beden veya renk elenir', () => {
  const read = (title, selected) => Sites.extract({querySelector:selector => selected && selector.startsWith('select[name=')
    ? {textContent:selected,getAttribute:() => null} : null,querySelectorAll:selector => selector.startsWith('script')
      ? [{textContent:JSON.stringify({'@type':'Product',name:title,brand:'Atlas',mpn:'A38',size:'36'})}] : []},
    'https://www.trendyol.com/atlas/abiye-p-123');
  const base = read('Atlas Saten Bordo Abiye','38 Beden');
  assert.equal(base.category,'clothing');
  assert.deepEqual(base.variantAttributes,{size:'38',color:'bordo'});
  assert.ok(Compare.match(base,read('Atlas Bordo Saten Abiye','38')));
  assert.equal(Compare.match(base,read('Atlas Saten Bordo Abiye','40')),false);
  assert.equal(Compare.match(base,read('Atlas Saten Siyah Abiye','38')),false);
});

test('Hepsiburada satın alma alanındaki Beden: 38 etiketi okunur', () => {
  const cart = {};
  const label = {textContent:'Beden: 38',compareDocumentPosition:() => 4,closest:() => null};
  const scope = {tagName:'DIV',contains:element => element === cart,querySelectorAll:selector => selector.includes('label') ? [label] : []};
  const title = {textContent:'Giza Store Yasemin Saten Abiye Lacivert',parentElement:scope,compareDocumentPosition:() => 4,getAttribute:() => null};
  const doc = {querySelector:selector => selector === 'h1' ? title : null,querySelectorAll:() => []};
  const result = Sites.extract(doc,'https://www.hepsiburada.com/yasemin-saten-abiye-lacivert-p-HBCV00007JWW46',{cart});
  assert.deepEqual(result.variantAttributes,{size:'38',color:'lacivert'});
});

test('Abiye teklifinde yalnızca açıkça belirtilen bedenin fiyatı alınır', () => {
  const name = 'Atlas Bordo Saten Abiye';
  const offer = (price,seller) => ({'@type':'Offer',price,priceCurrency:'TRY',seller:{name:seller},availability:'https://schema.org/InStock'});
  const variant = (size,color,offers) => ({'@type':'Product',size,color,offers});
  const group = {'@type':'ProductGroup',name,brand:'Atlas',mpn:'A38',hasVariant:[
    variant('36','bordo',offer(899,'Küçük beden satıcısı')),
    variant('38','beyaz',offer(999,'Beyaz beden satıcısı')),
    variant('38','bordo',[offer(1299,'İlk satıcı'),offer(1399,'İkinci satıcı')])
  ]};
  const doc = {querySelector:() => null,querySelectorAll:selector => selector.startsWith('script') ? [{textContent:JSON.stringify(group)}] : []};
  const reference = {category:'clothing',title:name,mpn:'A38',model:'A38',brand:'Atlas',variantAttributes:{size:'38',color:'bordo'}};
  const result = Sites.extract(doc,'https://www.trendyol.com/atlas/abiye-p-123',{reference});
  assert.ok(Compare.match(reference,result));
  assert.deepEqual(result.sellerQuotes.map(quote => quote.price),[1299,1399]);
});

test('Kategoriye özel kural yoksa barkod veya üretici kodu kullanılır', () => {
  const read = (name, gtin) => Sites.extract({querySelector:() => null,querySelectorAll:selector => selector.startsWith('script')
    ? [{textContent:JSON.stringify({'@type':'Product',name,brand:'Atlas',mpn:'K20',gtin})}] : []},
    'https://www.hepsiburada.com/isiti-ci-p-HB123');
  const base = read('Atlas K20 Su Isıtıcısı 2200 W Siyah','4006381333931');
  assert.equal(base.category,'general');
  assert.ok(Compare.match(base,read('Atlas Siyah Su Isıtıcısı K20 2200 W','4006381333931')));
  assert.ok(Compare.match(base,read(base.title)));
  assert.equal(Compare.match(base,read('Atlas K20 Su Isıtıcısı 2200 W Beyaz','4006381333931')),false);
  assert.equal(Compare.match(base,read('Atlas K20 Su Isıtıcısı 1200 W Siyah','4006381333931')),false);
  const noIdentifiers = {...base,gtin:null,barcode:null,mpn:null};
  assert.equal(Compare.match(noIdentifiers,noIdentifiers),true);
  assert.equal(Compare.match({...noIdentifiers,brand:null},noIdentifiers),false);
});

test('Şampuan hacmi, paket adedi ve bakım serisi birlikte doğrulanır', () => {
  const read = name => Sites.extract({querySelector:() => null,querySelectorAll:selector => selector.startsWith('script')
    ? [{textContent:JSON.stringify({'@type':'Product',name,brand:'Head & Shoulders'})}] : []},
    'https://www.hepsiburada.com/sampuan-p-HB123');
  const single = read('Head & Shoulders Klasik Bakım Şampuanı 400 ml 1 adet');
  assert.deepEqual(single.variantAttributes,{type:'sampuan',amount:'400ml',pack:'1'});
  assert.ok(Compare.match(single,read('Head&Shoulders Şampuan Klasik Bakım 0,4 l 1 adet')));
  const double = read('Head&Shoulders Şampuan Klasik Bakım 400mlx2');
  assert.ok(Compare.match(double,read('Head & Shoulders Klasik Bakım Şampuan 2 × 400 ml')));
  assert.equal(Compare.match(single,double),false);
  assert.equal(Compare.match(single,read('Head & Shoulders Klasik Bakım Şampuanı 400 ml Refill')),false);
  const reformatted = read('Head & Shoulders Klasik Bakım Şampuanı C Vitamini Keratin Seramid 400 ml 1 adet');
  assert.ok(Compare.match(reformatted,read('Head & Shoulders Şampuan Klasik Bakım Vitamin C Keratin Ceramides 400 ml 1 adet')));
  assert.equal(Compare.match(single,read('Head & Shoulders Derin Temizlik Şampuanı 400 ml')),false);
  assert.equal(Compare.match(single,read('Head & Shoulders Klasik Bakım Şampuan 400 ml + Saç Kremi 200 ml')),false);
});

test('Aynı ürün sayfasındaki ayrı satıcı teklifleri doğrulanır', () => {
  const url = 'https://www.trendyol.com/apple/iphone-15-128-gb-siyah-p-762254878';
  const sellers = Array.from({length:6}, (_,i) => ({'@type':'Offer',price:55000+i*100,priceCurrency:'TRY',
    seller:{name:'Satıcı ' + (i+1),aggregateRating:{ratingValue:9,bestRating:10}},url:url + '?merchantId=' + (i+1)}));
  const product = {'@type':'Product',name:'Apple iPhone 15 128 GB Siyah',brand:'Apple',offers:[...sellers,
    {...sellers[0],url:url.replace('762254878','111111')}, {...sellers[1],priceCurrency:'USD'},
    {...sellers[2],availability:'https://schema.org/OutOfStock'}]};
  const doc = {querySelectorAll:selector => selector.startsWith('script') ? [{textContent:JSON.stringify(product)}] : [],querySelector:() => null};
  const source = Sites.extract(doc,url);
  assert.equal(source.sellerQuotes.length,6);
  assert.equal(source.sellerQuotes[0].sellerRating.value,9);
  assert.equal(Compare.top(source,source.sellerQuotes.map(quote => ({...source,...quote}))).length,5);
});

test('AggregateOffer yalnızca alt satıcıların bağımsız TL fiyatlarını listeler', () => {
  const url = 'https://www.trendyol.com/atlas/atlas-telefon-p-123';
  const product = {'@type':'Product',name:'Atlas Telefon M1 128 GB Siyah',brand:'Atlas',
    offers:{'@type':'AggregateOffer',priceCurrency:'TRY',lowPrice:1,offers:Array.from({length:6},(_,i) =>
      ({'@type':'Offer',price:100+i,seller:{name:'Satıcı '+i},identifier:'offer-'+i}))}};
  const doc = {querySelectorAll:selector => selector.startsWith('script') ?
    [{textContent:JSON.stringify({'@graph':[product]})}] : [],querySelector:() => null};
  const record = Sites.extract(doc,url);
  const quotes = record.sellerQuotes.map(quote => ({...record,...quote}));
  const ranked = Compare.top(record,[record,...quotes,quotes[0]]);
  assert.deepEqual(ranked.map(offer => offer.price),[100,101,102,103,104]);
  assert.equal(new Set(ranked.map(offer => offer.offerId)).size,5);
  assert.ok(ranked.every(offer => offer.directSellerLink === false && offer.sellerRating === null));
});

test('Aynı bağlantı ve fiyatta farklı satıcılar korunur, aynı teklif tekilleştirilir', () => {
  const url = 'https://www.hepsiburada.com/yasemin-saten-abiye-lacivert-p-HBCV00007JWW46';
  const reference = {title:'Yasemin Saten Abiye Lacivert',sourceSite:'Hepsiburada',category:'clothing',brand:'Giza Store',
    model:'Yasemin',price:1799.95,currency:'TRY',productUrl:url,sellerName:'GİZ AGİYİM',variantAttributes:{size:'38',color:'lacivert'}};
  const duplicate = {...reference,productUrl:url + '/?utm_source=liste',price:100};
  const sameUrlSeller = {...reference,sellerName:'Giza Store'};
  const independent = {...reference,productUrl:url + '?magaza=ayri-satici',sellerName:'Ayrı satıcı'};
  const selected = Compare.top(reference,[duplicate,independent,sameUrlSeller,reference]);
  assert.deepEqual(selected.map(item => item.sellerName),['GİZ AGİYİM','Ayrı satıcı','Giza Store']);
  assert.equal(new Set(selected.map(item => item.offerId)).size,3);
  assert.equal(selected[0].isReference,true);
});

test('Aynı abiye farklı marka etiketiyle listelense de model ve aynı satıcı eşleşir', () => {
  const base = {category:'clothing',title:'Giza Store Yasemin Saten Abiye Lacivert',brand:'Giza Store',sellerName:'GİZ AGİYİM',
    variantAttributes:{size:'38',color:'lacivert'}};
  const candidate = {...base,title:'GİZ AGİYİM Yasemin Saten Abiye Lacivert',brand:'GİZ AGİYİM'};
  assert.equal(Compare.match(base,candidate),true);
  assert.equal(Compare.match(base,{...candidate,sellerName:'Başka satıcı'}),false);
  assert.equal(Compare.match(base,{...candidate,variantAttributes:{size:'40',color:'lacivert'}}),false);
});

test('Açık Trendyol ilanının doğrulanmamış fiyatı arama sonucundan geri eklenmez', () => {
  const url = 'https://www.trendyol.com/moolisa/bera-p-944724735';
  const reference = {title:'MOOLİSA Bera Abiye Gül Kurusu',brand:'MOOLİSA',category:'clothing',sourceSite:'Trendyol',
    productUrl:url+'?merchantId=666364',sellerName:'MOOLİSA',liveTrendyol:true,variantAttributes:{size:'36',color:'gul kurusu'}};
  const fetched = {...reference,liveTrendyol:false,price:999,currency:'TRY'};
  const other = {...fetched,productUrl:url+'?merchantId=123456',sellerName:'Başka satıcı',price:1700};
  assert.deepEqual(Compare.top(reference,[reference,fetched,{...fetched,productUrl:url},other]).map(o => o.price),[1700]);
});

test('Hepsiburada sayfa verisi stoklu SKU ve JSON-LD fiyatıyla doğrulanır', () => {
  const url = 'https://www.hepsiburada.com/atlas-tv-p-HB123';
  const p = {'@type':'Product',name:'Atlas TV',sku:'HB123',offers:{price:'54895.48',priceCurrency:'TRY'}};
  const live = {sku:'HB123',isInStock:true,isProductLive:true,merchant:{name:'Atlas Satıcı',lifetimeRating:9.7},
    prices:[{currency:0,value:54895.48,formattedPrice:'54.895,48'}]};
  const state = {textContent:JSON.stringify({productState:{product:live}})};
  const doc = {querySelector:selector => selector === 'script[id="reduxStore"]' ? state : null,
    querySelectorAll:selector => selector.startsWith('script') ? [{textContent:JSON.stringify(p)}] : []};
  const result = Sites.extract(doc,url);
  assert.equal(result.price,54895.48);
  assert.equal(result.sellerName,'Atlas Satıcı');
  assert.deepEqual(result.sellerRating,{value:9.7,scale:10});
  state.textContent = JSON.stringify({productState:{product:{...live,sku:'OTHER'}}});
  assert.notEqual(Sites.extract(doc,url).sellerName,'Atlas Satıcı');
});

test('Dinamik teknik özellik, birim, model ve aksesuar ayrımı', () => {
  const base = {title:'Atlas X2 1 kg ürün',category:'general',brand:'Atlas',gtin:'4006381333931',dynamicAttributes:{agirlik:'1 kg',malzeme:'Çelik'}};
  assert.equal(Compare.match(base,{...base,dynamicAttributes:{agirlik:'1000 g',malzeme:'Çelik'}}),true);
  assert.equal(Compare.match(base,{...base,dynamicAttributes:{agirlik:'900 g',malzeme:'Çelik'}}),false);
  assert.equal(Compare.match(base,{...base,title:'Atlas X2 Pro 1 kg ürün'}),false);
  assert.equal(Compare.match(base,{...base,title:'Atlas X2 1 kg ürün ile uyumlu kapak'}),false);
});

test('Pazaryeri sayfalaması yalnızca aynı aramanın sonraki sayfasını kabul eder', () => {
  const cases = [['Trendyol','pi'],['Hepsiburada','sayfa'],['n11','pg']];
  for (const [name,page] of cases) {
    const site = Sites.all.find(item => item.name === name);
    const base = 'https://' + site.domain + site.path + 'atlas';
    const next = base + '&' + page + '=2';
    const doc = {querySelectorAll:() => [next.replace('atlas','baska'),next].map(url => ({getAttribute:() => url}))};
    assert.equal(Sites.nextPage(doc,base,site),next);
    assert.equal(Sites.nextPage(doc,next,site),null);
  }
});

test('İlk beş teklif, tekilleştirme ve sayısal öneri doğrulaması', () => {
  const left = pairs[0].left;
  const offers = [870,500,300,200,250,600,400].map((price,i) => ({
    ...left,price,currency:'TRY',productRating:{value:4.4,scale:5},sellerRating:null,reviewCount:30,
    sourceSite:'n11', productUrl:'https://www.n11.com/urun/ornek-' + i
  }));
  const ranked = Compare.top(left,[...offers,offers[3],{...offers[0],price:1,currency:'USD'}]);
  assert.deepEqual(ranked.map(o => o.price),[200,250,300,400,500]);
  const payload = Compare.recommendationPayload(ranked);
  assert.equal(Object.hasOwn(payload[0],'productUrl'),false);
  const valid = {id:'T1',facts:[{field:'price',value:200,scale:null},{field:'productRating',value:4.4,scale:5}],missingData:true};
  assert.equal(Compare.recommendation(valid,payload).id,'T1');
  assert.equal(Compare.recommendation({...valid,id:'T6'},payload),null);
  assert.equal(Compare.recommendation({...valid,missingData:false},payload),null);
  assert.equal(Compare.recommendation({...valid,facts:[{field:'price',value:100,scale:null}]},payload),null);
});

test('Öneri fiyat ve satıcı puanını kaynaktan alır, puansız satıcıyı eksik işaretler', () => {
  const offers = [
    {id:'T1',price:150,productRating:{value:4.8,scale:5},reviewCount:15,sellerRating:null},
    {id:'T2',price:159,productRating:null,reviewCount:20,sellerRating:{value:9.2,scale:10}}
  ];
  assert.deepEqual(buildRecommendation({id:'T2',criteria:['price']},offers),{
    id:'T2',facts:[{field:'price',value:159,scale:null},{field:'sellerRating',value:9.2,scale:10}],missingData:true
  });
  assert.deepEqual(buildRecommendation({id:'T1',criteria:['sellerRating']},offers),{
    id:'T1',facts:[{field:'price',value:150,scale:null}],missingData:true
  });
  assert.equal(buildRecommendation({id:'T9',criteria:['price']},offers),null);
  assert.equal(buildRecommendation({id:'T2',criteria:['shipping']},offers),null);
});

test('LLM anahtarında kopyalanan tırnak ve görünmez karakterler düzeltilir', () => {
  assert.equal(normalizeLlmKey(' \uFEFF“Bearer sk-\u200Btest_123”\r\n'),'sk-test_123');
  assert.equal(normalizeLlmKey('AQ.test+/='),'AQ.test+/=');
  for (const invalid of ['', 'sk-iki kelime', 'sk-test\r\nX-Injected: 3', 'sk-anahtarı']) {
    assert.equal(normalizeLlmKey(invalid),null);
  }
});

for (const apiKey of ['', 'sk-geçersiz']) test('Yerel servis geçersiz veya eksik anahtarı doğru bildirir (' + Boolean(apiKey) + ')', {timeout:6000}, async () => {
  const entry = new URL('../server/server.mjs',import.meta.url);
  const service = fork(entry, {silent:true,env:{...process.env,LLM_API_KEY:apiKey,OPENAI_API_KEY:'',COMPARE_PORT:'0',
    PORT:'0',COMPARE_HOSTED:'0',COMPARE_TLS_KEY:'',COMPARE_TLS_CERT:'',COMPARE_EXTENSION_ORIGIN:''}});
  try {
    const start = await new Promise((resolve,reject) => {
      service.once('error',reject);
      service.once('exit',code => reject(new Error('Servis kapandı: ' + code)));
      service.stdout.once('data',resolve);
    });
    const root = String(start).trim().split(' ').at(-1);
    const health = await fetch(root + '/health');
    assert.deepEqual(await health.json(),{configured:false});
    const common = {method:'POST',body:'[]'};
    const blocked = await fetch(root + '/recommend',{...common,headers:{'Content-Type':'application/json'}});
    assert.equal(blocked.status,403);
    const unconfigured = await fetch(root + '/recommend',{...common,headers:{'Content-Type':'application/json',Origin:'chrome-extension://test'}});
    assert.equal(unconfigured.status,503);
    const result = await unconfigured.json();
    assert.match(result.error,apiKey ? /LLM_API_KEY geçersiz/ : /API anahtarı ayarlanmalı/);
    assert.doesNotMatch(result.error,/sk-geçersiz/);
  } finally { service.kill(); }
});

test('Binlik noktalı JSON-LD fiyatı bozulmaz, çelişen DOM veya aynı öncelikli fiyat elenir', () => {
  assert.equal(Compare.price('54.499'),54499);
  assert.equal(Compare.price('1299.000'),1299);
  assert.equal(Compare.price('1,299.90'),1299.9);
  const url = 'https://www.hepsiburada.com/atlas-telefon-m1-128-gb-siyah-p-HB123';
  const product = {'@type':'Product',name:'Atlas Telefon M1 128 GB Siyah',brand:'Atlas',mpn:'M1',
    offers:[
      {'@type':'Offer',price:'54.499',priceCurrency:'TRY',seller:{name:'Satıcı 1'},url:url + '?magaza=s1'},
      {'@type':'Offer',price:'54999.000',priceCurrency:'TRY',seller:{name:'Satıcı 2'},url:url + '?magaza=s2'}
    ]};
  const quoteDoc = {querySelector:() => null,querySelectorAll:selector => selector.startsWith('script') ? [{textContent:JSON.stringify(product)}] : []};
  const extracted = Sites.extract(quoteDoc,url);
  assert.deepEqual(extracted.sellerQuotes.map(quote => quote.price),[54499,54999]);
  const singleProduct = {'@type':'Product',name:'Atlas Telefon M1 128 GB Siyah',brand:'Atlas',mpn:'M1',
    offers:{'@type':'Offer',price:54499,priceCurrency:'TRY',seller:{name:'Satıcı A'}}};
  const conflictDoc = {
    querySelector:selector => selector === '[data-test-id="price-current-price"]' ? {textContent:'1.200,00 TL',getAttribute:() => null} : null,
    querySelectorAll:selector => selector.startsWith('script') ? [{textContent:JSON.stringify(singleProduct)}] : []
  };
  assert.equal(Sites.extract(conflictDoc,url).price,null);
  const reference = {...pairs[0].left,price:55000,currency:'TRY',sourceSite:'Trendyol',productUrl:'https://www.trendyol.com/atlas/m1-p-1'};
  const alt1 = {...reference,sourceSite:'n11',productUrl:'https://www.n11.com/urun/atlas-1',sellerName:'Mağaza X',price:999};
  const alt2 = {...alt1,price:1000};
  const third = {...alt1,productUrl:'https://www.n11.com/urun/atlas-2',sellerName:'Mağaza Y',price:1100};
  assert.deepEqual(Compare.top(reference,[alt1,alt2,third]).map(item => item.price),[1100]);
});

test('n11 başlık uzantılı JSON-LD ve sidebar satıcı alanları okunur', () => {
  const url = 'https://www.n11.com/urun/apple-iphone-15-128-gb-apple-turkiye-garantili-43821353?magaza=classiletisim&renk=siyah';
  const product = {'@type':'Product',name:'Apple iPhone 15 128 GB (Apple Türkiye Garantili) Siyah 128 GB Fiyatları ve Özellikleri',
    brand:{name:'Apple'},offers:{'@type':'Offer',url:'https://www.n11.com/urun/apple-iphone-15-128-gb-apple-turkiye-garantili-43821353',
      price:'56260.00',priceCurrency:'TRY'}};
  const doc = {
    querySelector:selector => selector === 'h1' ? {textContent:'Apple iPhone 15 128 GB (Apple Türkiye Garantili)',getAttribute:() => null}
      : selector.includes('.sidebarSellerArea-top-name') ? {textContent:'CLASSİLETİŞİM',getAttribute:() => null}
      : selector.includes('.sidebarSellerArea-top-point') ? {textContent:'10',getAttribute:() => null} : null,
    querySelectorAll:selector => selector.startsWith('script') ? [{textContent:JSON.stringify(product)}] : []
  };
  const extracted = Sites.extract(doc,url);
  assert.equal(extracted.price,56260);
  assert.equal(extracted.brand,'Apple');
  assert.equal(extracted.sellerName,'CLASSİLETİŞİM');
  assert.deepEqual(extracted.sellerRating,{value:10,scale:10});
  const mobile = {...doc,querySelector:()=>null,querySelectorAll:selector=>selector.startsWith('a[href') ?
    [{getAttribute:()=>'/magaza/baskasatici',textContent:'CLASSİLETİŞİM'},
     {getAttribute:()=>'/magaza/classiletisim',textContent:'CLASSİLETİŞİM'}] : doc.querySelectorAll(selector)};
  assert.equal(Sites.extract(mobile,url).sellerName,'CLASSİLETİŞİM');
  const wrongSellerUrl = url.replace('magaza=classiletisim','magaza=ornek');
  assert.equal(Sites.extract(mobile,wrongSellerUrl).sellerName,null);
  const mainSeller = {parentElement:{querySelector:() => null,querySelectorAll:()=>[
    {getAttribute:()=>'/magaza/classiletisim',textContent:'CLASSİLETİŞİM',nextElementSibling:{textContent:'9,2'}}]}};
  mobile.querySelector = selector => selector === '#ask-to-seller' ? mainSeller : null;
  const opened = Sites.extract(mobile,wrongSellerUrl,{cart:{}});
  assert.equal(opened.sellerName,'CLASSİLETİŞİM');
  assert.deepEqual(opened.sellerRating,{value:9.2,scale:10});
  assert.equal(opened.price,56260);
  assert.equal(new URL(opened.productUrl).searchParams.get('magaza'),'classiletisim');
});

test('Hepsiburada satıcı teklifleri doğrudan ?magaza=SatıcıAdı bağlantısı üretir ve okur', () => {
  const base = 'https://www.hepsiburada.com/apple-iphone-15-128-gb-mavi-p-HBCV00004X9ZCK';
  const p = {'@type':'Product',name:'Apple iPhone 15 128 GB Mavi',sku:'HBCV00004X9ZCK',offers:{price:'56640.60',priceCurrency:'TRY'}};
  const live = {
    sku:'HBCV00004X9ZCK',isInStock:true,isProductLive:true,
    merchant:{id:'1',urlPostfix:'ayfon',name:'AYFON',lifetimeRating:9.5},
    prices:[{currency:0,value:56640.6,formattedPrice:'56.640,60'}],
    listings:[{isSalable:true,isBundle:false,merchantId:'2',listingId:'L2',merchantName:'Gürgençler Apple Yetkili Satıcı',
      merchantInfo:{urlPostfix:'gurgencler-apple-yetkili-satici',ratingSummary:{lifetimeRating:9.8}},
      prices:[{currency:0,value:56227.5,formattedPrice:'56.227,50'}]}]
  };
  const doc = {querySelector:s => s === 'script[id="reduxStore"]' ? {textContent:JSON.stringify({productState:{product:live}})} : null,
    querySelectorAll:s => s.startsWith('script') ? [{textContent:JSON.stringify(p)}] : []};
  const extracted = Sites.extract(doc,base);
  assert.equal(extracted.sellerQuotes.length,1);
  assert.equal(extracted.sellerQuotes[0].productUrl,base + '?magaza=G%C3%BCrgen%C3%A7ler+Apple+Yetkili+Sat%C4%B1c%C4%B1');
  assert.equal(extracted.sellerQuotes[0].directSellerLink,true);
  const direct = Sites.extract({
    querySelector:s => s === 'script[id="reduxStore"]' ? {textContent:JSON.stringify({productState:{product:{...live,
      merchant:{id:'2',urlPostfix:'gurgencler-apple-yetkili-satici',name:'Gürgençler Apple Yetkili Satıcı',lifetimeRating:9.8},
      prices:[{currency:0,value:56227.5,formattedPrice:'56.227,50'}]}}})} : null,
    querySelectorAll:s => s.startsWith('script') ? [{textContent:JSON.stringify({...p,offers:{price:'56227.50',priceCurrency:'TRY'}})}] : []
  }, extracted.sellerQuotes[0].productUrl);
  assert.equal(direct.sellerName,'Gürgençler Apple Yetkili Satıcı');
  assert.equal(direct.price,56227.5);
});

test('Tüm telefon markaları, ayakkabı türleri ve tekli şampuanlar doğru kategorize edilir', () => {
  const extractTitle = (name, brand) => Sites.extract({
    querySelector:() => null,
    querySelectorAll:s => s.startsWith('script') ? [{textContent:JSON.stringify({'@type':'Product',name,brand})}] : []
  },'https://www.hepsiburada.com/ornek-p-HB123');
  const phone = extractTitle('Xiaomi 14T Pro 512 GB 12 GB RAM Siyah','Xiaomi');
  assert.equal(phone.category,'phone');
  assert.deepEqual(phone.variantAttributes,{storage:'512gb',color:'siyah',ram:'12'});
  const shoe = extractTitle('Nike Mercurial Krampon 42.5 Numara Siyah','Nike');
  assert.equal(shoe.category,'shoe');
  assert.deepEqual(shoe.variantAttributes,{size:'42 5',color:'siyah'});
  const shampoo = extractTitle('Kerastase Genesis Shampoo 250 ml','Kerastase');
  assert.equal(shampoo.category,'care');
  assert.deepEqual(shampoo.variantAttributes,{type:'sampuan',amount:'250ml',pack:'1'});
});

test('Galaxy A57 aynı varyantı üç mağazada farklı başlıklarla eşleşir', () => {
  const variantAttributes = {color:'lila',ram:'8',storage:'256gb'};
  const reference = {brand:'Samsung',category:'phone',currency:'TRY',price:31799,variantAttributes,
    title:'Samsung Galaxy A57 8 GB 256 GB (Samsung Türkiye Garantili)',sourceSite:'n11',
    productUrl:'https://www.n11.com/urun/samsung-galaxy-a57-8-gb-256-gb-samsung-turkiye-garantili-123382026?magaza=n11&renk=lila'};
  const hb = {...reference,title:'Samsung Galaxy A57 5G 256 GB 8 GB RAM (Samsung Türkiye Garantili) - Lila',
    sourceSite:'Hepsiburada',price:32033.1,
    productUrl:'https://www.hepsiburada.com/samsung-galaxy-a57-5g-256-gb-8-gb-ram-samsung-turkiye-garantili-lila-p-HBCV0000DU6673'};
  const ty = {...reference,title:'Samsung Galaxy A57 5G 8GB/256GB Lila Cep Telefonu',sourceSite:'Trendyol',price:31999,
    productUrl:'https://www.trendyol.com/samsung/galaxy-a57-5g-8gb-256gb-lila-cep-telefonu-p-1129889928?merchantId=968'};
  assert.deepEqual(Compare.top(reference,[hb,reference,ty]).map(offer => offer.sourceSite),['n11','Trendyol','Hepsiburada']);
  for (const patch of [{color:'gri'}, {color:'renkli'}, {ram:'12'}, {ram:null}, {storage:'128gb'}]) {
    assert.equal(Compare.match(reference,{...hb,variantAttributes:{...variantAttributes,...patch}}),false);
  }
  for (const title of ['Samsung Galaxy A56 5G', 'Samsung Galaxy A57 4G', 'Samsung Galaxy A57 5G Enterprise Edition',
    'Samsung Galaxy A57 5G kılıf', 'Samsung Galaxy A57 5G 4G']) {
    assert.equal(Compare.match(reference,{...hb,title}),false);
  }
  assert.equal(Compare.match({...reference,title:'Samsung Galaxy A14 8 GB 256 GB'},
    {...hb,title:'Samsung Galaxy A14 5G 8 GB 256 GB'}),false);
});

test('Duramo RC teklifinde model kodu ve seçili ayakkabı numarası doğrulanır', () => {
  const n11 = 'https://www.n11.com/urun/adidas-duramo-rc-unisex-ayakkabi-id2702-cok-renkli-44597576?numara=42-5&magaza=sporthink';
  const ty = 'https://www.trendyol.com/adidas/duramo-rc-erkek-beyaz-kosu-ayakkabisi-id2702-p-766897406';
  const page = (name,size) => ({
    querySelector:() => null,
    querySelectorAll:selector => selector.startsWith('script') ? [{textContent:JSON.stringify({
      '@type':'Product',name,size,brand:'Adidas',offers:{'@type':'Offer',price:2500,priceCurrency:'TRY'}
    })}] : []
  });
  const reference = Sites.extract(page('Adidas Duramo RC Unisex Ayakkabı ID2702 Çok Renkli'),n11);
  assert.equal(new URL(reference.productUrl).searchParams.get('numara'),'42-5');
  assert.deepEqual(reference.variantAttributes,{size:'42 5',color:'cok renkli'});
  assert.deepEqual(Sites.links({querySelectorAll:selector => selector === 'a[href]' ?
    [{getAttribute:() => n11 + '&utm_source=x'}] : []},Sites.siteOf(new URL(n11))),[
    'https://www.n11.com/urun/adidas-duramo-rc-unisex-ayakkabi-id2702-cok-renkli-44597576?magaza=sporthink&numara=42-5'
  ]);
  const name = 'adidas Duramo RC Erkek Beyaz Koşu Ayakkabısı (ID2702)';
  const offer = (title,size,url=ty) => Sites.extract(page(title,size),url,{reference});
  assert.equal(Compare.match(reference,offer(name,'42,5')),true);
  assert.equal(Compare.match(reference,offer(name.replace('ID2702','ID2707'),'42,5')),false);
  assert.equal(Compare.match(reference,offer(name,'42 2/3')),false);
  assert.equal(Compare.match(reference,offer(name,'38',ty+'?size=42-5')),false);
  assert.equal(Compare.match(reference,offer(name,null,ty+'?size=42-5')),false);
});

test('Trendyol ayakkabısında yalnız görünen numara ile seçili numara ayrılır', () => {
  const url = 'https://www.trendyol.com/adidas/duramo-rc-beyaz-kosu-ayakkabisi-p-766897406?merchantId=108994';
  const cart = {};
  const label = {textContent:'Beden:',nextElementSibling:{textContent:'42'},compareDocumentPosition:() => 4,closest:() => null};
  const scope = {tagName:'DIV',contains:node => node === cart,querySelectorAll:selector => selector.includes('label') ? [label] : []};
  const heading = {textContent:'adidas Duramo RC Beyaz Koşu Ayakkabısı',parentElement:scope,compareDocumentPosition:() => 4,getAttribute:() => null};
  let selected = null;
  const doc = {querySelector:selector => selector === 'h1' ? heading : selector.includes('.variant-item.selected') ? selected : null,
    querySelectorAll:() => []};
  const read = () => Sites.extract(doc,url,{cart});
  assert.deepEqual(Compare.missingVariantFields(read()),['size']);
  selected = {textContent:'42',getAttribute:() => null};
  assert.deepEqual(read().variantAttributes,{size:'42',color:'beyaz'});
  selected = null;
  label.textContent = 'Beden:\n 42,5';
  assert.equal(read().variantAttributes.size,'42 5');
});

test('Ekrandaki Trendyol v seçimi ve n11 satın alma alanı doğru numarayı verir', () => {
  const ty = 'https://www.trendyol.com/adidas/duramo-rc-beyaz-kosu-ayakkabisi-p-766897406?merchantId=1052758&v=44';
  const n11 = 'https://www.n11.com/urun/adidas-duramo-rc-unisex-ayakkabi-id2702-cok-renkli-44597576?numara=42-5&magaza=sporthink';
  const doc = {querySelector:() => null,querySelectorAll:selector => selector.startsWith('script') ?
    [{textContent:JSON.stringify({'@type':'Product',name:'Adidas Duramo RC Beyaz Koşu Ayakkabısı',description:'ID2702 / Duramo RC',brand:'Adidas'})}] : []};
  const trendyol = Sites.extract(doc,ty);
  assert.equal(trendyol.variantAttributes.size,'44');
  assert.equal(Compare.shoeCode(trendyol),'id2702');
  assert.equal(trendyol.productUrl,ty);
  const cart = {};
  const option = {textContent:'Ürün Seçenekleri\n42\nDeğiştir',compareDocumentPosition:() => 4,closest:() => null};
  const scope = {tagName:'DIV',contains:node => node === cart,querySelectorAll:selector => selector.includes('button,[role') ? [option] : []};
  const heading = {textContent:'Adidas Duramo RC Unisex Ayakkabı ID2702 Çok Renkli',parentElement:scope,compareDocumentPosition:() => 4,getAttribute:() => null};
  const brand = {textContent:'Adidas',getAttribute:() => null};
  const reference = Sites.extract({querySelector:selector => selector === 'h1' ? heading : selector === '[itemprop="brand"]' ? brand : null,
    querySelectorAll:() => []},n11,{cart});
  assert.equal(reference.variantAttributes.size,'42');
  assert.equal(new URL(reference.productUrl).searchParams.has('numara'),false);
  assert.equal(Compare.match(reference,trendyol),false);
  assert.equal(Compare.match(reference,Sites.extract(doc,ty.replace('v=44','v=42'),{reference})),true);
  option.textContent = 'Ürün Seçenekleri\n40 (+5 Seçenek)\nDeğiştir';
  const fetched = Sites.extract({querySelector:selector => selector === 'h1' ? heading :
    selector.includes('#addToBasket') ? cart : selector === '[itemprop="brand"]' ? brand : null,
    querySelectorAll:() => []},n11,{reference,verifySize:true});
  assert.equal(fetched.variantAttributes.size,'40');
});

test('ID2702 38 numara farklı renk etiketleri ve Hepsiburada beden SKU adresiyle doğrulanır', () => {
  const reference = {category:'shoe',title:'Adidas Duramo RC Unisex Spor Ayakkabı ID2702 Beyaz',
    brand:'adidas',model:'ID2702',variantAttributes:{size:'38',color:'beyaz'},dynamicAttributes:{'model no':'ID2702'}};
  const same = {...reference,variantAttributes:{size:'38',color:'Beyaz - Siyah'},dynamicAttributes:{'model no':'MDT18'}};
  assert.equal(Compare.match(reference,same),true);
  assert.equal(Compare.match(reference,{...same,model:'ID2707',title:'Adidas Duramo RC ID2707'}),false);
  assert.equal(Compare.match(reference,{...same,variantAttributes:{size:'38 2/3',color:'beyaz'}}),false);
  assert.equal(Compare.match(same,{...same,variantAttributes:{size:'38',color:'Cloud White / Grey Three / Core Black'}}),false);
  const url = 'https://www.hepsiburada.com/adidas-id2702-pm-HBC123';
  const product = {sku:'HBCV36',priceBaseVariantList:[{name:'Ayakkabı Numarası',
    properties:[{name:'36',sku:'HBCV36'},{name:'38',sku:'HBCV38'},{name:'38 2/3',sku:'HBCV382'}]}]};
  const doc = {querySelector:() => ({textContent:JSON.stringify({productState:{product}})})};
  assert.equal(Sites.hepsiburadaSizeLink(doc,url,'38'),'https://www.hepsiburada.com/adidas-id2702-p-HBCV38');
  assert.equal(Sites.hepsiburadaSizeLink(doc,url,'39'),null);
});

test('Hepsiburada İngilizce ID2702 ilanındaki 42 numara ve satıcı teklifleri okunur', () => {
  const title = 'Adidas Performance ID2702 Duramo RC Shoes';
  const url = 'https://www.hepsiburada.com/adidas-performance-id2702-duramo-rc-shoes-p-HBCV0000516IP2';
  const cart = {};
  const label = {textContent:'Ayakkabı Numarası :42',compareDocumentPosition:() => 4,closest:() => null};
  const scope = {tagName:'DIV',contains:node => node === cart,querySelectorAll:selector => selector.includes('label') ? [label] : []};
  const heading = {textContent:title,parentElement:scope,compareDocumentPosition:() => 4,getAttribute:() => null};
  const offer = (seller,price) => ({'@type':'Offer',price,priceCurrency:'TRY',seller:{name:seller}});
  const structured = {'@type':'Product',name:title,brand:'Adidas',color:'Beyaz - Siyah',offers:[offer('Mağaza A',1791.99),offer('Mağaza B',2400)]};
  const doc = {querySelector:selector => selector === 'h1' ? heading : selector.includes('#addToCart') ? cart : null,
    querySelectorAll:selector => selector.startsWith('script') ? [{textContent:JSON.stringify(structured)}] : []};
  const reference = {category:'shoe',title:'Adidas Duramo RC ID2702 Ayakkabı',brand:'Adidas',model:'ID2702',
    variantAttributes:{size:'42',color:'cok renkli'},dynamicAttributes:{size:'42',color:'cok renkli'}};
  const row = Sites.extract(doc,url,{reference});
  assert.equal(row.category,'shoe');
  assert.equal(row.variantAttributes.size,'42');
  assert.equal(Compare.match(reference,row),true);
  assert.deepEqual(row.sellerQuotes.map(quote => quote.price),[1791.99,2400]);
  const ty = 'https://www.trendyol.com/adidas/duramo-rc-id2702-p-766897406?v=42';
  const noSelection = {querySelector:() => null,querySelectorAll:selector => selector.startsWith('script') ?
    [{textContent:JSON.stringify(structured)}] : []};
  assert.equal(Sites.extract(noSelection,ty,{reference,verifySize:true}).variantAttributes.size,null);
});

test('Hepsiburada satıcı sayfası yeniden karşılaştırıldığında açık fiyatı okur', () => {
  const url = 'https://www.hepsiburada.com/adidas-performance-id2702-duramo-rc-shoes-p-HBCV0000516IP2?magaza=sportive';
  const title = 'Adidas Performance ID2702 Duramo RC Shoes';
  const cart = {};
  const element = textContent => ({textContent,getAttribute:() => null});
  const label = {...element('Ayakkabı Numarası: 42'),compareDocumentPosition:() => 4,closest:() => null};
  const root = {tagName:'DIV',contains:node => node === cart,querySelectorAll:selector => selector.includes('label') ? [label] : []};
  const heading = {...element(title),parentElement:root,compareDocumentPosition:() => 4};
  const current = element('2.249,00 TL');
  const sideHeading = {...element('Diğer satıcılar'),compareDocumentPosition:() => 4};
  const side = {...element('1.791,99 TL'),parentElement:{querySelector:() => null,querySelectorAll:() => [sideHeading]}};
  const selectedColor = {parentElement:{textContent:'2.249,00 TL',querySelectorAll:() => [{}]}};
  const old = {...element('2.400 TL'),closest:selector => selector.includes('line-through') ? {} : null};
  const product = {'@type':'Product',name:title,sku:'HBCV0000516IP2',brand:'Adidas',color:'Beyaz - Siyah',
    offers:{'@type':'Offer',price:2400,priceCurrency:'TRY',seller:{name:'Başka satıcı'}}};
  const fields = {'h1':heading,'[data-testid="merchant-name"]':element('sportive'),'[data-test-id="merchant-rating"]':element('9,1'),
    'img[alt^="Seçili Renk "]':selectedColor};
  const doc = {querySelector:selector => fields[selector] ?? null,querySelectorAll:selector =>
    selector.startsWith('script') ? [element(JSON.stringify(product))] : selector === '[data-test-id="price-current-price"]' ? [old,side] : selector === '[data-testid="price-current-price"]' ? [current] : []};
  const result = Sites.extract(doc,url,{cart});
  assert.equal(result.price,2249);
  assert.equal(result.sellerName,'sportive');
  assert.deepEqual(result.sellerRating,{value:9.1,scale:10});
  assert.equal(result.variantAttributes.size,'42');
  assert.equal(result.priceIssue,null);
});

test('Canlı Trendyol başlığında olmayan marka ve ID2702 açıklamadan tamamlanır', () => {
  const url = 'https://www.trendyol.com/adidas/duramo-rc-beyaz-kosu-ayakkabisi-p-766897406?merchantId=105275&v=44';
  const title = {textContent:'adidas Duramo RC Beyaz Koşu Ayakkabısı',getAttribute:() => null};
  const description = {textContent:'Ürün Açıklaması',nextElementSibling:{textContent:'Adidas Unisex Koşu ve Antreman Ayakkabısı DURAMO RC U ID2702'}};
  const doc = {querySelector:selector => selector === 'h1' ? title : null,
    querySelectorAll:selector => selector === 'h2,h3,h4,[role="heading"]' ? [description] : []};
  const offer = Sites.extract(doc,url);
  assert.equal(offer.brand,'adidas');
  assert.equal(Compare.shoeCode(offer),'id2702');
  assert.equal(offer.variantAttributes.size,'44');
  description.nextElementSibling.textContent += ' ID2707';
  assert.equal(Compare.shoeCode(Sites.extract(doc,url)),null);
});

test('Trendyol aynı satıcı için herkese uygulanan sepet fiyatını seçer', () => {
  const url = 'https://www.trendyol.com/adidas/duramo-rc-ayakkabi-p-760926017?boutiqueId=61&merchantId=1126351&v=38';
  const title = 'adidas Duramo RC Ayakkabı';
  const node = textContent => ({textContent,children:[],getAttribute:() => null,closest:() => null,compareDocumentPosition:() => 4});
  const cart = node('Sepete Ekle');
  const campaign = node('Sepette %15 İndirim\nSepette 2.889,15 TL\n3.399 TL');
  const root = {tagName:'DIV',contains:child => child === cart,querySelectorAll:selector =>
    selector === '.price-wrapper-container .campaign-price--variant-common-price' ? [campaign] : []};
  const heading = {...node(title),parentElement:root};
  const shop = {...node('OneSneakers'),getAttribute:key => key === 'href' ? '/magaza/onesneakers-m-1126351' : null,
    parentElement:{querySelector:selector => selector === '[data-testid="score-badge"]' ? node('8.7') : null}};
  shop.querySelector = () => null;
  const product = {'@type':'Product',name:title,brand:'adidas',color:'Cloud White / Grey Three / Core Black',
    offers:{'@type':'Offer',price:1806.70,priceCurrency:'TRY'}};
  const doc = {querySelector:selector => selector === 'h1' ? heading : null,
    querySelectorAll:selector => selector.startsWith('script') ? [node(JSON.stringify(product))]
      : selector === 'a[href]' ? [shop] : []};
  const offer = Sites.extract(doc,url,{cart});
  assert.equal(offer.price,2889.15);
  assert.equal(offer.sellerName,'OneSneakers');
  assert.equal(offer.offerSellerVerified,true);
  assert.equal(offer.variantAttributes.size,'38');
  assert.equal(offer.productUrl,url);
  const sellerView = url + '&sav=true&utm_source=share';
  assert.equal(Sites.extract(doc,sellerView,{cart}).productUrl,url + '&sav=true');
  const linkedOffers = {querySelectorAll:selector => selector === 'a[href]' ? [{getAttribute:() => sellerView}] : []};
  const [link] = Sites.links(linkedOffers,Sites.siteOf(new URL(url)));
  assert.equal(new URL(link).searchParams.get('sav'),'true');
  assert.equal(new URL(link).searchParams.has('utm_source'),false);
  assert.deepEqual(offer.sellerRating,{value:8.7,scale:10});
  campaign.textContent = 'Plus Üyelerine Özel Sepette %15 İndirim Sepette 2.889,15 TL 3.399 TL';
  assert.notEqual(Sites.extract(doc,url,{cart}).price,2889.15);
});

test('Hepsiburada Kazancımı gör 151 TL etiketini satış fiyatı olarak kullanmaz', () => {
  const url = 'https://www.hepsiburada.com/adidas-performance-id2702-duramo-rc-shoes-p-HBCV0000516IP2?magaza=sportive';
  const node = textContent => ({textContent,children:[],getAttribute:() => null,closest:() => null,compareDocumentPosition:() => 4});
  const cart = {};
  const savings = node('Kazancımı gör 151 TL');
  const discount = {...node('151 TL'),parentElement:savings};
  const original = {...node('2.400 TL'),closest:selector => selector.includes('strike') ? {} : null};
  const current = node('2.249,00 TL');
  let hasCurrent = true;
  const row = {querySelectorAll:() => hasCurrent ? [current,original,discount] : [original,discount]};
  savings.parentElement = row;
  const root = {tagName:'DIV',contains:target => target === cart,querySelectorAll:selector =>
    selector === 'button,span,div' ? [savings] : selector === 'span,div,strong,b,p,ins' ? [discount] : []};
  const title = {...node('Adidas Performance ID2702 Duramo RC Shoes'),parentElement:root};
  const fields = {'h1':title,'[data-testid="merchant-name"]':node('sportive')};
  const doc = {querySelector:selector => fields[selector] ?? null,querySelectorAll:selector =>
    selector === '[data-test-id="price-current-price"]' ? [discount] : []};
  assert.equal(Sites.extract(doc,url,{cart}).price,2249);
  const withoutSellerParameter = new URL(url);
  withoutSellerParameter.search = '';
  const publicPrice = Sites.extract(doc,withoutSellerParameter.href,{cart});
  assert.equal(publicPrice.price,2249);
  assert.equal(publicPrice.sellerName,'sportive');
  row.textContent = 'Premium üyelere özel 2.249,00 TL Kazancımı gör 151 TL';
  assert.equal(Sites.extract(doc,withoutSellerParameter.href,{cart}).price,null);
  row.textContent = '';
  hasCurrent = false;
  assert.equal(Sites.extract(doc,url,{cart}).price,null);
});

test('Trendyol URL parametresi olmadan beden kutusundaki seçili 40 değerini okur', () => {
  const url = 'https://www.trendyol.com/adidas/runblaze-m-kosu-yuruyus-ayakkabisi-p-888117513';
  const cart = {};
  const control = {textContent:'40 \ue9b4',getAttribute:() => null,closest:() => null,compareDocumentPosition:() => 4};
  const scope = {tagName:'DIV',contains:node => node === cart,querySelectorAll:selector => selector.startsWith('select,[role="combobox"]') ? [control] : []};
  const title = {textContent:'adidas RUNBLAZE M Koşu & Yürüyüş Ayakkabısı',parentElement:scope,getAttribute:() => null,compareDocumentPosition:()=>4};
  const color = {textContent:'RN5-Siyah59',getAttribute:() => null};
  const doc = {querySelector:selector => selector === 'h1' ? title : selector.includes('selected-color') ? color : null,querySelectorAll:() => []};
  assert.equal(Sites.extract(doc,url,{cart}).variantAttributes.size,'40');
  control.textContent = '40 41 42';
  assert.equal(Sites.extract(doc,url,{cart}).variantAttributes.size,null);
  control.value = '42,5';
  assert.equal(Sites.extract(doc,url,{cart}).variantAttributes.size,'42 5');
});

test('Trendyol kampanyalı satıcı kartından satış fiyatı yerine doğrulanacak beden bağlantısı çıkarılır', () => {
  const url = 'https://www.trendyol.com/adidas/runblaze-m-kosu-yuruyus-ayakkabisi-p-888117513';
  const card = {getAttribute:() => url+'?boutiqueId=61&merchantId=1024&sav=true',
    querySelectorAll:() => [{getAttribute:() => '/sr?mid=1024',textContent:'FLO'}]};
  const payload = {'@type':'Product',name:'adidas RUNBLAZE M Siyah Ayakkabı',brand:'adidas',size:'40'};
  const doc = {querySelector:() => null,querySelectorAll:selector => selector.startsWith('script') ?
    [{textContent:JSON.stringify(payload)}] : selector === 'a[href*="merchantId="]' ? [card] : []};
  const row = Sites.extract(doc,url);
  assert.doesNotThrow(() => Sites.extract(doc,url+'?merchantId=1024',{expectedSeller:'FLO',reference:row}));
  assert.deepEqual(row.sellerLinks,[{productUrl:url+'?boutiqueId=61&merchantId=1024&sav=true&v=40',sellerName:'FLO',verifySize:true}]);
});

test('Breaknet JQ8253: Trendyol adresindeki başlık değişse de aynı ilan ve seçili numara doğrulanır', () => {
  const alias = 'https://www.trendyol.com/adidas/breaknet-sleek-beyaz-sneaker-p-939053792';
  const canonical = 'https://www.trendyol.com/adidas/breaknet-sleek-kadin-spor-ayakkabi-jq8253-p-939053792';
  assert.equal(Sites.sameProductPage(new URL(alias),new URL(canonical)),true);
  assert.equal(Sites.sameProductPage(new URL(alias),new URL(canonical.replace('939053792','939053793'))),false);
  const reference = {title:'Adidas Breaknet Sleek Kadın Spor Ayakkabı JQ8253',brand:'Adidas',category:'shoe',
    variantAttributes:{size:'38',color:'cok renkli'}};
  const load = size => {
    const product = {'@type':'Product',name:'Adidas Breaknet Sleek JQ8253 Beyaz Sneaker',size,brand:'Adidas',
      url:canonical,offers:{price:1900,priceCurrency:'TRY'}};
    return Sites.extract({querySelector:()=>null,querySelectorAll:selector=>selector.startsWith('script') ?
      [{textContent:JSON.stringify(product)}] : []},alias+'?v=38',{reference,verifySize:true});
  };
  assert.equal(Compare.match(reference,load('38')),true);
  assert.equal(Compare.match(reference,load('36,5')),false);
});

test('Galaxy A37 ve A37 5G aynı depolama, RAM ve Çam Yeşili varyantında eşleşir', () => {
  const phone = (name,url) => Sites.extract({querySelector:()=>null,querySelectorAll:selector=>selector.startsWith('script') ?
    [{textContent:JSON.stringify({'@type':'Product',name,brand:'Samsung'})}] : []},url);
  const n11 = phone('Samsung Galaxy A37 8 GB 256 GB Akıllı Telefon','https://www.n11.com/urun/samsung-galaxy-a37-123382261?renk=cam-yesili');
  const trendyol = phone('Samsung Galaxy A37 5G 8GB/256GB Çam Yeşili Cep Telefonu','https://www.trendyol.com/samsung/galaxy-a37-p-1129889923');
  assert.equal(trendyol.variantAttributes.color,'cam yesili');
  assert.equal(Compare.match(n11,trendyol),true);
  assert.equal(Compare.match(n11,{...trendyol,variantAttributes:{...trendyol.variantAttributes,storage:'128gb'}}),false);
});

test('Görseldeki Renk etiketi ayakkabının başlıktaki açık renk bilgisini maskelemez', () => {
  const title = "Nike Air Force 1 '07 Leather White Hakiki Deri Sneaker Ayakkabı Beyaz Kırmızı Swoosh";
  const url = 'https://www.trendyol.com/nike/air-force-beyaz-kirmizi-p-814803353';
  const page = color => Sites.extract({
    querySelector:()=>null,
    querySelectorAll:selector=>selector.startsWith('script') ?
      [{textContent:JSON.stringify({'@type':'Product',name:title,brand:'Nike',color})}] : []
  },url);
  assert.equal(page('Görseldeki Renk').variantAttributes.color,'beyaz kirmizi');
  assert.equal(page('Siyah').variantAttributes.color,'siyah');
});

test('iPhone Laciverttaş ve Lacivert aynı kapasitede iki yönde eşleşir', () => {
  const page = (name,color) => ({querySelector:()=>null,querySelectorAll:selector=>selector.startsWith('script') ?
    [{textContent:JSON.stringify({'@type':'Product',name,brand:'Apple',color})}] : []});
  const hb = Sites.extract(page('Apple iPhone 16 128GB Lacivert Taş','Laciverttaş'),'https://www.hepsiburada.com/apple-iphone-16-p-HBCV00006Y4HFN');
  const n11 = Sites.extract(page('Apple iPhone 16 128 GB Lacivert','Lacivert'),'https://www.n11.com/urun/apple-iphone-16-59257801');
  assert.equal(hb.variantAttributes.color,'lacivert');
  assert.equal(Compare.match(hb,n11),true);
  assert.equal(Compare.match(n11,hb),true);
  assert.equal(Compare.match(hb,{...n11,variantAttributes:{...n11.variantAttributes,storage:'256gb'}}),false);
});

test('Varyant değerleri birim ve alan adı farklarıyla karşılaştırılır', () => {
  const phone = {category:'phone',title:'Atlas Z10 Telefon',brand:'Atlas',model:'Z10',
    variantAttributes:{storage:'1 TB',ram:'8 GB RAM',color:'Black'}};
  const equivalent = {...phone,variantAttributes:{storage:'1024gb',ram:'8',color:'siyah'}};
  assert.equal(Compare.match(phone,equivalent),true);
  assert.equal(Compare.match(phone,{...equivalent,variantAttributes:{...equivalent.variantAttributes,ram:'12'}}),false);
  const shoe = {category:'shoe',title:'Adidas Atlas Ayakkabı JQ8253',brand:'Adidas',model:'JQ8253',
    variantAttributes:{size:'42,5',color:'White'}};
  assert.equal(Compare.match(shoe,{...shoe,variantAttributes:{size:'42-5',color:'beyaz'}}),true);
  assert.equal(Compare.match(shoe,{...shoe,variantAttributes:{size:'42 2/3',color:'beyaz'}}),false);
  assert.equal(Compare.match(shoe,{...shoe,variantAttributes:{size:'42,5',color:'siyah'}}),false);
  const care = {category:'care',title:'Atlas Klasik Şampuan',brand:'Atlas',
    variantAttributes:{type:'shampoo',amount:'0,4 L',pack:'1 adet'},dynamicAttributes:{'sac tipi':'Kuru saç'}};
  const same = {...care,variantAttributes:{type:'sampuan',amount:'400ml',pack:'1'},dynamicAttributes:{'sac turu':'Kuru saç'}};
  assert.equal(Compare.match(care,same),true);
  assert.equal(Compare.match(care,{...same,dynamicAttributes:{'sac turu':'Yağlı saç'}}),false);
  assert.equal(Compare.match(care,{...same,title:'Atlas Klasik Kuru Şampuan'}),false);
  assert.equal(Compare.match(care,{...same,variantAttributes:{...same.variantAttributes,pack:'2'}}),false);
});

test('Telefon RAM ve kapasite değerleri başlıkta olmasa da özelliklerden okunur', () => {
  const data = {'@type':'Product',name:'Atlas Z10 Telefon Siyah',brand:'Atlas',additionalProperty:[
    {name:'Dahili Depolama',value:'256 GB'},{name:'RAM Kapasitesi',value:'8 GB'},{name:'Üretici Model Kodu',value:'Z10-TR'}]};
  const doc = {querySelector:() => null,querySelectorAll:selector => selector.startsWith('script') ? [{textContent:JSON.stringify(data)}] : []};
  const offer = Sites.extract(doc,'https://www.trendyol.com/atlas/z10-p-123');
  assert.deepEqual(offer.variantAttributes,{storage:'256gb',ram:'8',color:'siyah'});
  assert.equal(offer.mpn,'Z10-TR');
});

test('Arama adayları sonuç ızgarasıyla sınırlanır ve çelişen ayakkabı kodu elenir', () => {
  const site = Sites.all.find(item => item.name === 'Trendyol');
  const anchor = url => ({getAttribute:() => url});
  const same = '/adidas/duramo-rc-id2707-p-760926017';
  const unknown = '/adidas/duramo-rc-beyaz-kosu-ayakkabisi-p-123';
  const other = '/adidas/duramo-rc-id2702-p-124';
  const recommended = '/adidas/duramo-rc-id2707-p-125';
  const backpack = '/nike/elemental-sirt-cantasi-p-126';
  const grid = {querySelectorAll:() => [same,unknown,other,backpack].map(anchor)};
  const doc = {querySelectorAll:selector => selector === site.searchGrid ? [grid] :
    selector === 'a[href]' ? [same,unknown,other,recommended].map(anchor) : []};
  const reference = {category:'shoe',title:'Adidas Duramo RC ID2707 Ayakkabı',model:'ID2707'};
  assert.deepEqual(Sites.links(doc,site,reference,{searchResults:true}),[same,unknown].map(path=>'https://www.trendyol.com'+path));
  assert.equal(Sites.links(doc,site,reference).length,4);
});

test('Arama sırasında açık telefon kapasitesi ve şampuan paketi uyuşmazlıkları elenir', () => {
  const site = Sites.all.find(item => item.name === 'n11');
  const find = (reference,paths) => Sites.links({querySelectorAll:selector =>
    selector === 'a[href]' ? paths.map(path=>({getAttribute:()=>path})) : []},site,reference,{searchResults:true});
  const phone = {category:'phone',title:'Apple iPhone 16 128 GB',variantAttributes:{storage:'128gb'}};
  assert.deepEqual(find(phone,['/urun/apple-iphone-16-256gb-11','/urun/apple-iphone-16-128gb-12','/urun/apple-iphone-16-pro-128gb-13']),
    ['https://www.n11.com/urun/apple-iphone-16-128gb-12']);
  const shampoo = {category:'care',title:'Atlas Şampuan',variantAttributes:{amount:'400ml',pack:'1'}};
  assert.deepEqual(find(shampoo,['/urun/atlas-sampuan-500ml-11','/urun/atlas-sampuan-400ml-2-adet-12','/urun/atlas-sampuan-400ml-13']),
    ['https://www.n11.com/urun/atlas-sampuan-400ml-13']);
});

test('Duramo serisi aynıysa eksik model olası kalır, çelişen model veya numara elenir', () => {
  const a = {category:'shoe',title:'Adidas Duramo RC Ayakkabı',brand:'Adidas',model:'ID2707',
    variantAttributes:{size:'38',color:'beyaz'}};
  const b = {...a,title:'Adidas Duramo RC Erkek Ayakkabı 001',model:null};
  assert.equal(Compare.possibleMatch(a,b),'Üretici kodu doğrulanamadı');
  assert.equal(Compare.possibleMatch(b,a),'Üretici kodu doğrulanamadı');
  assert.equal(Compare.match(a,b),false);
  assert.equal(Compare.possibleMatch(a,{...b,model:'ID2702'}),null);
  assert.equal(Compare.possibleMatch(a,{...b,variantAttributes:{...b.variantAttributes,size:'39'}}),null);
  assert.equal(Compare.possibleMatch(a,{...b,variantAttributes:{...b.variantAttributes,color:'siyah'}}),null);
  assert.equal(Compare.possibleMatch(a,{...b,brand:'Nike'}),null);
});

test('Olası eşleşmede diğer kategoriler de varyant çelişkisi taşıyamaz', () => {
  const phone = {category:'phone',brand:'Samsung',title:'Samsung Galaxy A37 5G',model:'SM-A376',
    variantAttributes:{storage:'256gb',ram:'8',color:'cam yesili'}};
  const uncertain = {...phone,model:null,variantAttributes:{...phone.variantAttributes,ram:null}};
  assert.ok(Compare.possibleMatch(phone,uncertain));
  assert.equal(Compare.possibleMatch(phone,{...uncertain,variantAttributes:{...uncertain.variantAttributes,storage:'128gb'}}),null);
  const shampoo = {category:'care',brand:'Atlas',title:'Atlas Klasik Şampuan',variantAttributes:{amount:'400ml',pack:'1',type:'sampuan'}};
  assert.equal(Compare.possibleMatch(shampoo,{...shampoo,title:'Atlas Klasik Kuru Şampuan'}),null);
  const general = {category:'general',brand:'Atlas',title:'Atlas Nova Max Isıtıcı',model:'AX121',variantAttributes:{color:'siyah',capacity:'2000w'}};
  assert.equal(Compare.possibleMatch(general,{...general,model:null,variantAttributes:{color:'siyah',capacity:'2200w'}}),null);
});
