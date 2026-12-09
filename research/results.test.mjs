import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import '../extension/core.js';
import '../extension/adapters/trendyol.js';
import '../extension/adapters/hepsiburada.js';
import '../extension/adapters/n11.js';
import '../extension/sites.js';
import '../extension/catalog-html.js';

class Element {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.dataset = {};
    this.classes = new Set();
    this.classList = {add:name => this.classes.add(name),remove:name => this.classes.delete(name)};
  }
  addEventListener(type,callback) { this['on' + type] = callback; }
  get lastElementChild() { return this.children.at(-1); }
  querySelector(selector) { return this.children.find(node => node.className === selector.slice(1)); }
  append(node) { this.children.push(node); node.parentNode = this; }
  remove() { this.parentNode.children = this.parentNode.children.filter(node => node !== this); }
  replaceChildren() { this.children = []; }
}
const script = readFileSync(new URL('../extension/results.js',import.meta.url),'utf8');
const page = readFileSync(new URL('../extension/results.html',import.meta.url),'utf8');
function view(overrides = {}) {
  const nodes = Object.fromEntries([...page.matchAll(/<\w+\b[^>]*\bid="([^"]+)"[^>]*>/g)].map(([tag,id]) => {
    const node = new Element(id);
    node.hidden = /\shidden(?=\s|>)/.test(tag);
    return ['#' + id,node];
  }));
  const context = createContext({
    document:{visibilityState:overrides.requestAnimationFrame ? 'visible' : 'hidden',
      querySelector:selector => nodes[selector],createElement:tag => new Element(tag),
      implementation:{createHTMLDocument:() => ({createElement:() => ({set innerHTML(html) { this.content = overrides.parseHtml(html); }})})}},
    CatalogHtml,
    location:{search:''}, Compare, Sites, URL, URLSearchParams, AbortSignal, TextEncoder, JSON, Intl, setTimeout,
    fetch:() => {throw new Error('Beklenmeyen ağ isteği.');}, ...overrides
  });
  runInContext(script,context);
  return nodes;
}
test('Panel kapanırken geçersiz Chrome bağlamı hata üretmez', async () => {
  let listener, keydown, removed = false, price = 100;
  const preparedPrices = [];
  const url = 'https://www.n11.com/urun/ornek-123';
  const runtime = {id:'installed',getURL:page => 'chrome-extension://installed/' + page,
    onMessage:{addListener:callback => {listener = callback;}},sendMessage:message => {
      if (message.type === 'prepareComparison') {
        preparedPrices.push(message.product.price);
        return Promise.resolve('comparison-key');
      }
      throw new Error('Extension context invalidated.');
    }};
  const site = Sites.siteOf(new URL(url));
  const document = {querySelector:() => null,querySelectorAll:() => [],body:{},documentElement:{append() {}},
    addEventListener:(type,callback) => {if (type === 'keydown') keydown = callback;},
    createElement:tag => ({style:{},focus() {},attachShadow:() => ({append() {}}),remove() { if (tag === 'div') removed = true; }})};
  const context = createContext({chrome:{runtime},Compare,Sites:{siteOf:() => site,extract:() => ({productUrl:url,variantAttributes:{},price})},
    document,location:{href:url,pathname:new URL(url).pathname},URL,window:{addEventListener() {}},
    MutationObserver:class {observe() {}},setTimeout});
  const source = readFileSync(new URL('../extension/content-script.js',import.meta.url),'utf8');
  runInContext(source,context);
  const diagnostic = await new Promise(resolve => listener({type:'inspectPageDom'},null,resolve));
  assert.equal(diagnostic.state,'Ürün okundu');
  assert.equal(diagnostic.record.productUrl,url);
  assert.equal(await new Promise(resolve => listener({type:'showComparison'},null,resolve)),true);
  price = 95;
  assert.equal(await new Promise(resolve => listener({type:'showComparison'},null,resolve)),true);
  assert.deepEqual(preparedPrices,[100,95]);
  assert.doesNotThrow(() => keydown({key:'Escape'}));
  assert.equal(removed,true);
});

test('Mağaza HTML içindeki olay kodları ve aktif görsel istekleri ayrıştırmadan önce çıkarılır', () => {
  const html = '<meta property="og:image" content="https://example.invalid/photo.png">' +
    '<!-- <script type="application/ld+json">{"name":"Ignored"}</script> -->' +
    '<img src="https://example.invalid/photo.png" OnError="return false">' +
    '<a href="/urun/ornek-123" onclick="return false">Ürün</a>' +
    '<script type="application/ld+json">{"@type":"Product","name":"Atlas"}</script>';
  const parsed = CatalogHtml.sanitize(html);
  assert.doesNotMatch(parsed,/onerror|onclick|Ignored/i);
  assert.match(parsed,/data-catalog-src="https:\/\/example\.invalid\/photo\.png"/);
  assert.match(parsed,/<meta property="og:image"/);
  assert.match(parsed,/<a href="\/urun\/ornek-123">Ürün<\/a>/);
  assert.match(parsed,/<script type="application\/ld\+json">\{"@type":"Product","name":"Atlas"\}<\/script>/);
});

test('Hepsiburada herkese açık sepet fiyatını yalnız aynı SKU ve satıcı teklifinde sıralar', () => {
  const url = 'https://www.hepsiburada.com/nike-air-force-p-HBCV00006T1DO2';
  const title = 'Nike Air Force 1 Spor Ayakkabı Beyaz Kırmızı';
  const source = {'@type':'Product',name:title,brand:'Nike',sku:'HBCV00006T1DO2',
    offers:{price:'7886.72',priceCurrency:'TRY',seller:{name:'Fullstar'}}};
  const product = {sku:source.sku,listingId:'listing-1',isInStock:true,merchant:{name:'Fullstar'},
    prices:[{currency:0,value:7886.72,formattedPrice:'7.886,72'}],
    priceBaseVariantList:[{name:'Ayakkabı Numarası',selectedValue:'39',properties:[
      {name:'39',sku:source.sku,isSelected:true},{name:'40',sku:'OTHER',isSelected:false}]}]};
  const listing = {listingId:product.listingId,merchantName:'Fullstar',procurable:true,
    finalPriceOnSale:7886.72,minimumPrices:[{name:'30',value:3200},{name:'non-segmented-price',value:4692.6}]};
  function read(variant) {
    const fragment = '<script>window.HERMES.YORUMLAR = Object.assign({}, {a:{\'STATE\': ' +
      JSON.stringify({data:{selectedVariant:variant}}) + '}})</script>';
    const raw = JSON.stringify({productState:{product},voltranState:{fragmentsMap:{a:{html:fragment}}}})
      .replaceAll('<','\\u003c');
    const clean = CatalogHtml.sanitize('<script id="reduxStore" type="mime/invalid">' + raw + '</script>');
    assert.doesNotMatch(clean,/HERMES|fragmentsMap/);
    const textContent = clean.match(/id="reduxStore">([^]*?)<\/script>/)[1];
    return Sites.extract({querySelector:selector=>selector==='script[id="reduxStore"]' ? {textContent} : null,
      querySelectorAll:selector=>selector.startsWith('script') ? [{textContent:JSON.stringify(source)}] : []},url);
  }
  const selected = {sku:source.sku,variantListing:[listing]};
  const discounted = read(selected);
  assert.equal(discounted.price,4692.6);
  assert.equal(discounted.sellerName,'Fullstar');
  assert.equal(discounted.variantAttributes.size,'39');
  assert.equal(discounted.fieldSource.price,'Hepsiburada · genel sepet fiyatı');
  const alternative = {...discounted,price:4871.21,sourceSite:'n11',productUrl:'https://www.n11.com/urun/nike-air-force-123'};
  assert.deepEqual(Compare.top(discounted,[alternative,discounted]).map(offer=>offer.price),[4692.6,4871.21]);
  assert.equal(read({...selected,sku:'OTHER'}).price,7886.72);
  for (const invalidListing of [
    {...listing,listingId:'listing-2'},{...listing,merchantName:'Başka satıcı'},{...listing,procurable:false},
    {...listing,minimumPurchasableQuantity:2},{...listing,finalPriceOnSale:7999},
    {...listing,minimumPrices:[{name:'30',value:3200},{name:'premium',value:3000}]},
    {...listing,minimumPrices:[...listing.minimumPrices,{name:'non-segmented-price',value:4500}]}
  ]) assert.equal(read({...selected,variantListing:[invalidListing]}).price,7886.72);
});

test('Trendyol satıcı HTML verisi eksikse açılan sayfada doğru satıcı ve beden aranır', async () => {
  const key = 'comparison-aabb';
  const base = 'https://www.trendyol.com/adidas/duramo-rc-ayakkabi-p-760926017?boutiqueId=61';
  const target = base + '&merchantId=106971&v=38';
  const wrongSize = base + '&merchantId=395432&v=38';
  const reference = {title:'Adidas Duramo RC Ayakkabı',brand:'Adidas',category:'shoe',
    variantAttributes:{size:'38',color:'beyaz'},price:2889.15,currency:'TRY',sellerName:'OneSneakers',
    productUrl:base + '&merchantId=1126351&v=38',sourceSite:'Trendyol',
    sellerLinks:[{productUrl:target,sellerName:'Samuraysport',verifySize:true},
      {productUrl:wrongSize,sellerName:'Doğan Sport',verifySize:true}]};
  const attempted = [];
  const nodes = view({location:{search:'?id=' + key},setTimeout:callback => callback(),
    chrome:{storage:{local:{get:async () => ({[key]:reference}),remove:async () => {}}},
      runtime:{sendMessage:async message => {
        assert.equal(message.type,'readRenderedTrendyolSeller');
        attempted.push(message.url);
        return {...reference,sellerLinks:[],offerSellerVerified:true,
          ...(message.url === target ? {productUrl:target,price:2474.25,sellerName:'Samuraysport'} :
            {productUrl:wrongSize,price:1800,sellerName:'Doğan Sport',variantAttributes:{size:'40',color:'beyaz'}})};
      }}},
    fetch:async input => ({ok:true,text:async () => input}),
    parseHtml:() => ({querySelector:() => null,querySelectorAll:() => []})});
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(attempted,[target,wrongSize]);
  const prices = nodes['#offers'].children.map(row => row.children[1].children.find(node => node.tagName === 'strong').textContent.replace(/\D/g,''));
  assert.deepEqual(prices,['247425','288915']);
});

test('İncelenen ürün ve en ucuz teklif kendi satıcı ve değerlendirme bilgilerini gösterir', async () => {
  const key = 'comparison-aabb';
  const reference = {title:'Atlas Klasik Bakım Şampuanı 400 ml',brand:'Atlas',category:'care',price:170,currency:'TRY',
    sourceSite:'n11',productUrl:'https://www.n11.com/urun/atlas-123?magaza=atlas',
    variantAttributes:{type:'sampuan',amount:'400ml',pack:'1'}};
  const cheaper = {...reference,price:140,sourceSite:'Trendyol',productUrl:'https://www.trendyol.com/atlas/atlas-p-321?merchantId=1'};
  const alternate = {...cheaper,price:150,sellerName:'Başka satıcı',sellerRating:{value:9.9,scale:10},
    productUrl:cheaper.productUrl.replace('merchantId=1','merchantId=2')};
  const nodes = view({location:{search:'?id=' + key},
    setTimeout:callback => callback(),
    chrome:{storage:{local:{get:async () => ({[key]:reference}),remove:async () => {}}},
      tabs:{query:async () => [{id:1,url:cheaper.productUrl},{id:2,url:alternate.productUrl}],
        sendMessage:async id => id === 1 ? cheaper : alternate}},
    fetch:async input => ({ok:true,text:async () => input}),
    parseHtml(input) {
      const url = new URL(input);
      const open = url.hostname === 'www.n11.com';
      const current = open ? reference : cheaper;
      const item = {'@type':'Product',name:current.title,brand:current.brand,url:current.productUrl,
        offers:{price:current.price,priceCurrency:'TRY',seller:{name:open ? 'Atlas' : 'Uygun satıcı',
          aggregateRating:{ratingValue:open ? 9.1 : 8.4,bestRating:10}}}};
      return {querySelector:() => null,querySelectorAll:selector => {
        if (selector === '[aria-label*="değerlendirme" i],button,a,span,[role="tab"]' && /yorumlar/.test(url.pathname)) {
          return [{textContent:open ? '4,6 18 değerlendirme' : '4,7 22 değerlendirme'}];
        }
        return selector.startsWith('script') && input === current.productUrl ? [{textContent:JSON.stringify(item)}] : [];
      }};
    }});
  await new Promise(resolve => setImmediate(resolve));
  const rows = list => nodes[list].children[0].lastElementChild.children.map(part => part.textContent);
  assert.ok(rows('#reference-offer').includes('Satıcı puanı · 9.1/10'),rows('#reference-offer').join(' | '));
  assert.ok(rows('#reference-offer').includes('Ürün puanı · 4.6/5'));
  assert.ok(rows('#offers').includes('Satıcı · Uygun satıcı'));
  assert.ok(rows('#offers').includes('Satıcı puanı · 8.4/10'));
  assert.ok(rows('#offers').includes('Değerlendirme sayısı · 22'));
});

test('Pazaryeri aramaları engellendiğinde açık eşleşen sekme fiyatı listelenir', async () => {
  const key = 'comparison-aabb';
  const reference = {title:'Atlas M1 Ayakkabı Lacivert',brand:'Atlas',model:'A38',category:'shoe',price:1700,currency:'TRY',
    sourceSite:'Trendyol',productUrl:'https://www.trendyol.com/atlas/ayakkabi-p-123',
    variantAttributes:{size:'38',color:'lacivert'}};
  const matching = {...reference,price:1400,sourceSite:'n11',productUrl:'https://www.n11.com/urun/atlas-123'};
  const wrongSize = {...matching,price:800,productUrl:'https://www.n11.com/urun/atlas-124',variantAttributes:{size:'40',color:'lacivert'}};
  const nodes = view({
    location:{search:'?id=' + key},
    chrome:{storage:{local:{get:async () => ({[key]:reference}),remove:async () => {}}},
      tabs:{query:async () => [{id:1,url:matching.productUrl},{id:2,url:wrongSize.productUrl}],
        sendMessage:async id => id === 1 ? matching : wrongSize}},
    fetch:async () => ({ok:false,status:403,text:async () => 'Forbidden'})
  });
  await new Promise(resolve => setImmediate(resolve));
  const prices = nodes['#offers'].children.map(row => row.children[1].children.find(node => node.tagName === 'strong').textContent.replace(/\D/g,''));
  assert.deepEqual(prices,['140000','170000']);
  assert.match(nodes['#notice'].textContent,/Hepsiburada · 0 aday okundu · erişim reddedildi/);
});

for (const kind of ['phone','nearby','care','general','clothing']) test(kind === 'clothing' ? 'Abiye varyantı üç pazaryerinde karşılaştırılır' : kind === 'general' ? 'Genel kategori üç pazaryerinde karşılaştırılır' : kind === 'care' ? 'Şampuanda üç pazaryerinin teklifleri tek listede sıralanır' : kind === 'nearby' ? 'Ucuz farklı renk sonuç listesine girmez' : 'Panel en düşük beş kesin teklifi gösterir', async () => {
  const nearby = kind === 'nearby', care = kind === 'care', general = kind === 'general', clothing = kind === 'clothing';
  const allMarkets = care || general || clothing;
  const sources = {
    'www.n11.com': '/urun/atlas-m1-123',
    'www.hepsiburada.com': '/atlas-m1-p-HB123',
    'www.trendyol.com': '/atlas-m1-p-123'
  };
  const payload = {'@type':'Product',size:clothing ? '38' : undefined,name:clothing ? 'Atlas M1 Saten Abiye Lacivert' : care ? 'Atlas Klasik Bakım Şampuan 400 ml 1 adet' : general ? 'Atlas M1 Su Isıtıcısı 2200 W Siyah' : 'Atlas Telefon M1 128 GB Siyah',brand:'Atlas',mpn:'M1',image:'https://images.example.invalid/atlas.png',
    aggregateRating:{ratingValue:4.7,ratingCount:21},offers:{'@type':'Offer',price:1100,priceCurrency:'TRY'}};
  const reference = {title:payload.name,brand:'Atlas',model:'M1',mpn:'M1',barcode:'4006381333931',category:clothing ? 'clothing' : care ? 'care' : general ? 'general' : 'phone',price:1200,currency:'TRY',
    sellerQuotes:[{sellerName:'Satıcı A',price:1050,currency:'TRY',productUrl:'https://www.hepsiburada.com/atlas-m1-p-HB987'},
      {sellerName:'Satıcı B',price:1080,currency:'TRY',productUrl:'https://www.hepsiburada.com/atlas-m1-p-HB987'}].slice(nearby ? 1 : 0),
    productUrl:'https://www.hepsiburada.com/atlas-m1-p-HB987',sourceSite:'Hepsiburada',
    collectedAt:new Date().toISOString(),variantAttributes:clothing ? {size:'38',color:'lacivert'} : care ? {type:'sampuan',amount:'400ml',pack:'1'} : general ? {color:'siyah',specifications:'2200w'} : {storage:'128gb',color:'siyah',ram:null}};
  if (care) {
    for (let i = 0; i < 5; i++) reference.sellerQuotes.push({sellerName:'Hepsiburada Satıcısı '+i,price:1101+i,currency:'TRY',productUrl:reference.productUrl});
  }
  const fetches = [];
  let sent, tampered = false;
  const key = 'comparison-aabb';
  const nodes = view({
    location:{search:'?id=' + key},
    chrome:{storage:{local:{get:async () => ({[key]:reference}),remove:async () => {}}}},
    setTimeout:callback => callback(),
    fetch:async (input,options) => {
      const url = new URL(input);
      if (url.pathname === '/recommend') {
        assert.equal(url.protocol,'https:');
        sent = JSON.parse(options.body);
        return {ok:true,json:async () => ({id:'T1',facts:[{field:'price',value:tampered ? 1 : sent[0].price,scale:null}],missingData:true})};
      }
      assert.equal(options.credentials,'omit');
      fetches.push(url.href);
      return {ok:true,text:async () => url.href};
    },
    parseHtml(input) {
        const url = new URL(input);
        return {
          title:'Örnek ürün',
          querySelector:() => null,
          querySelectorAll:selector => selector === 'a[href]'
            ? [{getAttribute:() => sources[url.hostname]}]
            : selector.startsWith('script') ? [{textContent:JSON.stringify(url.hostname === 'www.n11.com' ? {...payload,name:nearby ? 'Atlas Telefon M1 128 GB Beyaz' : payload.name,
                offers:nearby || allMarkets ? {...payload.offers,price:999} : null} :
                care && url.hostname === 'www.trendyol.com' ? {...payload,offers:{...payload.offers,price:1020}} : payload)}] : []
        };
    }
  });
  await new Promise(resolve => setImmediate(resolve));
  for (const hostname of Object.keys(sources)) {
    const requests = fetches.map(input => new URL(input)).filter(url => url.hostname === hostname);
    assert.ok(requests.some(url => url.searchParams.get('q') === reference.mpn));
    assert.ok(requests.some(url => url.searchParams.get('q') === reference.title));
    const firstDetail = requests.findIndex(url => url.pathname === sources[hostname]);
    const titleSearch = requests.findIndex(url => url.searchParams.get('q') === reference.title);
    const modelSearch = requests.findIndex(url => url.searchParams.get('q') === reference.mpn);
    const featureSearch = requests.findIndex(url => (care ? /400 ml 1 adet$/i : /128 gb siyah$/i).test(url.searchParams.get('q') ?? '') && url.searchParams.get('q') !== reference.title);
    assert.equal(requests.find(url => url.searchParams.has('q')).searchParams.get('q'),reference.barcode);
    assert.ok(firstDetail > 0 && firstDetail < titleSearch);
    if (!general && !clothing) assert.ok(modelSearch > 0 && featureSearch > modelSearch && featureSearch < titleSearch);
    assert.equal(requests.filter(url => url.pathname === sources[hostname]).length,1);
  }
  assert.equal(nodes['#sources'],undefined);
  assert.equal(nodes['#market-reviews'],undefined);
  assert.equal(nodes['#offers'].children.length,nearby ? 4 : 5);
  const prices = nodes['#offers'].children.map(row => row.children[1].children.find(node => node.tagName === 'strong').textContent.replace(/\D/g,''));
  const expectedPrices = care ? ['99900','102000','105000','108000','110000'] :
    allMarkets ? ['99900','105000','108000','110000','110000'] :
    nearby ? ['108000','110000','110000','120000'] : ['105000','108000','110000','110000','120000'];
  assert.deepEqual(prices,expectedPrices);
  if (nearby) assert.ok(nodes['#offers'].children.every(row => row.children[1].children.every(node => !node.textContent.includes('Beyaz'))));
  const [image, information] = nodes['#offers'].children[allMarkets ? 0 : 2].children;
  if (allMarkets) assert.ok(['n11','Hepsiburada','Trendyol'].every(site => nodes['#offers'].children.some(row => row.children[1].children[0].textContent.startsWith(site))));
  assert.equal(image.children[0].src,payload.image);
  const labels = information.children.map(node => node.textContent);
  for (const label of ['Satıcı puanı','Ürün puanı','Değerlendirme sayısı']) {
    assert.ok(labels.some(text => text.startsWith(label)));
  }
  assert.equal(nodes['#notice'].textContent,nearby ? 'Aynı varyant için 4 fiyat doğrulandı.' : '');
  if (care) {
    assert.deepEqual(nodes['#offers'].children.slice(0,2).map(row => row.dataset.site),['n11','Trendyol']);
    assert.equal(sent.length,5);
    assert.ok(sent.every(offer => Object.hasOwn(offer,'productRating') && Object.hasOwn(offer,'sellerRating') && Object.hasOwn(offer,'reviewCount')));
    assert.equal(nodes['#recommendation-message'].textContent,'');
    assert.equal(nodes['#recommend'].hidden,true);
    const picked = nodes['#offers'].children.filter(row => row.classes.has('ai-picked'));
    assert.equal(picked.length,1);
    assert.equal(picked[0].dataset.site,'n11');
    assert.match(picked[0].lastElementChild.querySelector('.ai-reason').textContent,/999 TL/);
    const badges = () => nodes['#offers'].children.map(row => row.lastElementChild.querySelector('.eyeline').querySelector('.ai-badge')).filter(Boolean);
    assert.deepEqual(badges().map(badge => badge.textContent),['AI Önerisi']);
    tampered = true;
    await nodes['#recommend'].onclick();
    assert.match(nodes['#recommendation-message'].textContent,/doğrulanamadı/);
    assert.equal(nodes['#recommend'].hidden,false);
    assert.equal(badges().length,0);
  }
});

test('Ayakkabı paneli doğrulanan farklı mağaza ve satıcıları listeler', async () => {
  const key = 'comparison-aabb';
  const trend = 'https://www.trendyol.com/adidas/duramo-rc-id2702-p-766897406';
  const hb = 'https://www.hepsiburada.com/adidas-duramo-rc-id2702-p-HBCV000001';
  const first = trend + '?merchantId=100&v=42';
  const alternate = trend + '?merchantId=200&v=42';
  const otherSize = trend + '?merchantId=300&v=44';
  const reference = {category:'shoe',title:'Adidas Duramo RC ID2702 Çok Renkli Ayakkabı',brand:'Adidas',model:'ID2702',
    variantAttributes:{size:'42',color:'cok renkli'},currency:'TRY',price:2300,sourceSite:'n11',
    productUrl:'https://www.n11.com/urun/adidas-duramo-rc-id2702-44597576?numara=42'};
  const requests = [];
  const nodes = view({location:{search:'?id='+key},setTimeout:callback => callback(),
    chrome:{storage:{local:{get:async () => ({[key]:reference}),remove:async () => {}}}},
    fetch:async input => {requests.push(input); return {ok:true,text:async () => input};},
    parseHtml(input) {
      const url = new URL(input);
      const market = url.hostname === 'www.trendyol.com' ? first : url.hostname === 'www.hepsiburada.com' ? hb : null;
      const links = url.searchParams.has('q') ? (market ? [market] : []) : input === first ? [alternate,otherSize] : [];
      const price = input === alternate ? 1900 : input === first ? 2100 : 2000;
      const product = {'@type':'Product',name:'Adidas Duramo RC ID2702 Beyaz Ayakkabı',brand:'Adidas',
        size:url.hostname === 'www.hepsiburada.com' ? '42' : undefined,offers:{'@type':'Offer',price,priceCurrency:'TRY'}};
      return {querySelector:() => null,querySelectorAll:selector => selector === 'a[href]' ?
        links.map(link => ({getAttribute:() => link})) : selector.startsWith('script') && !url.searchParams.has('q') ?
        [{textContent:JSON.stringify(product)}] : []};
    }});
  await new Promise(resolve => setImmediate(resolve));
  const markets = nodes['#offers'].children.map(row => row.dataset.site);
  assert.deepEqual(markets,['Trendyol','Hepsiburada','Trendyol','n11']);
  const shoeQueries = requests.map(input => new URL(input).searchParams.get('q')).filter(Boolean);
  assert.ok(shoeQueries.some(term => /id2702 42 cok renkli/i.test(term)));
  assert.ok(requests.includes(alternate));
  assert.ok(!requests.includes(otherSize));
});

for (const [category,title,variantAttributes] of [
  ['shoe','Adidas Duramo RC ID2702 Beyaz Ayakkabı',{size:'42',color:'beyaz'}],
  ['phone','Atlas M1 Telefon 128 GB Siyah',{storage:'128gb',color:'siyah'}],
  ['care','Atlas Bakım Şampuanı 400 ml',{amount:'400ml',pack:'1',type:'sampuan'}]
]) test(category + ' için diğer satıcının liste fiyatı güncel satış fiyatıyla değiştirilir', async () => {
  const key = 'comparison-aabb';
  const brand = category === 'shoe' ? 'Adidas' : 'Atlas';
  const model = category === 'shoe' ? 'ID2702' : 'M1';
  const main = 'https://www.hepsiburada.com/urun-p-HBCV0000516IP2';
  const reference = {category,title,brand,model,price:2600,currency:'TRY',variantAttributes,sourceSite:'n11',
    productUrl:'https://www.n11.com/urun/ornek-123'};
  const requests = [];
  const nodes = view({location:{search:'?id='+key},setTimeout:callback => callback(),
    chrome:{storage:{local:{get:async () => ({[key]:reference}),remove:async () => {}}}},
    fetch:async input => {requests.push(input); return {ok:true,text:async () => input};},
    parseHtml(input) {
      const url = new URL(input);
      const merchant = url.searchParams.get('magaza');
      const product = {'@type':'Product',name:title,brand,mpn:model,sku:'HBCV0000516IP2',size:variantAttributes.size,
        offers:{'@type':'Offer',price:merchant ? 2400 : 2500,priceCurrency:'TRY'}};
      const listing = (name,slug,price) => ({listingId:slug,merchantName:name,merchantInfo:{urlPostfix:slug,ratingSummary:{lifetimeRating:9.2}},
        isSalable:true,prices:[{currency:0,value:price,formattedPrice:price.toLocaleString('tr-TR')}]});
      const state = {productState:{product:{sku:product.sku,isInStock:true,merchant:{name:'Ana mağaza'},
        prices:[{currency:0,value:2500,formattedPrice:'2.500'}],listings:[listing('sportive','sportive',2400),listing('başka','baska',2399)]}}};
      const node = value => ({textContent:value,getAttribute:() => null});
      return {querySelector:selector => {
        if (selector === 'script[id="reduxStore"]' && input === main) return node(JSON.stringify(state));
        if (selector === '[data-test-id="merchant-name"]' && merchant) return node(merchant === 'sportive' ? 'sportive' : 'Yanlış satıcı');
        if (selector === '[data-test-id="price-current-price"]' && merchant) return node('2.249 TL');
        return null;
      },querySelectorAll:selector => {
        if (selector === 'a[href]' && url.searchParams.has('q') && url.hostname === 'www.hepsiburada.com') return [{getAttribute:() => main}];
        if (selector.startsWith('script') && url.pathname === '/urun-p-HBCV0000516IP2') return [node(JSON.stringify(product))];
        return [];
      }};
    }});
  await new Promise(resolve => setImmediate(resolve));
  const prices = nodes['#offers'].children.map(row => row.children[1].children.find(part => part.tagName === 'strong').textContent.replace(/\D/g,''));
  assert.ok(requests.includes(main+'?magaza=sportive'));
  assert.deepEqual(prices,['224900','250000','260000']);
  assert.ok(nodes['#offers'].children[0].lastElementChild.children.some(part => part.textContent === 'Satıcı puanı · 9.2/10'));
});

test('Dördüncü sayfadaki on üçüncü aday daha ucuzsa ilk beşe girer', async () => {
  const key = 'comparison-aabb';
  const title = 'Atlas Isıtıcı 2200 W Siyah';
  const variantAttributes = {color:'siyah',specifications:'2200w'};
  const reference = {category:'general',title,brand:'Atlas',mpn:'AT100',model:'AT100',variantAttributes,price:2000,currency:'TRY',
    sourceSite:'n11',productUrl:'https://www.n11.com/urun/atlas-900'};
  const requests = [];
  const nodes = view({location:{search:'?id='+key},setTimeout:callback => callback(),
    chrome:{storage:{local:{get:async () => ({[key]:reference}),remove:async () => {}}}},
    fetch:async input => {requests.push(input); return {ok:true,text:async () => input};},
    parseHtml(input) {
      const url = new URL(input);
      const page = Number(url.searchParams.get('pi') || 1);
      const links = [];
      const market = url.hostname === 'www.trendyol.com';
      if (market && url.searchParams.get('q') === 'AT100') {
        for (let i = (page-1)*4+1; i <= Math.min(page*4,13); i++) links.push('/atlas/isitici-p-'+i);
        if (page < 4) {url.searchParams.set('pi',page+1);links.push(url.href);}
      }
      const id = Number(url.pathname.match(/-p-(\d+)$/)?.[1]);
      const item = {'@type':'Product',name:title,brand:'Atlas',mpn:'AT100',offers:{'@type':'Offer',price:id === 13 ? 950 : 1500+id,priceCurrency:'TRY'}};
      return {querySelector:() => null,querySelectorAll:selector => selector.startsWith('a[') ?
        links.map(link => ({getAttribute:() => link})) : selector.startsWith('script') && id ? [{textContent:JSON.stringify(item)}] : []};
    }});
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(requests.some(url => url.endsWith('-p-13')));
  assert.equal(nodes['#offers'].children.length,5);
  const first = nodes['#offers'].children[0].children[1].children.find(node => node.tagName === 'strong');
  assert.equal(first.textContent.replace(/\D/g,''),'95000');
});

test('Açık ürün ve doğrulanan teklif tarama ve önbellek temizliği bitmeden görünür', async () => {
  const key = 'comparison-aabb';
  const reference = {title:'Atlas Isıtıcı 2200 W Siyah',brand:'Atlas',category:'general',price:1200,currency:'TRY',
    sourceSite:'n11',productUrl:'https://www.n11.com/urun/atlas-123',variantAttributes:{color:'siyah',specifications:'2200w'}};
  const controller = new AbortController();
  const matching = {...reference,price:1050,sourceSite:'Trendyol',productUrl:'https://www.trendyol.com/atlas/isitici-p-123'};
  let openTab, firstFrame;
  let requests = 0;
  const nodes = view({location:{search:'?id='+key},
    requestAnimationFrame:callback => { firstFrame = callback; },
    setTimeout:(callback,ms) => ms === 0 ? setImmediate(callback) : undefined,clearTimeout,
    chrome:{storage:{local:{get:async () => ({[key]:reference}),remove:() => new Promise(() => {})}},
      tabs:{query:async () => [{id:1,url:reference.productUrl},{id:2,url:matching.productUrl}],
        sendMessage:id => id === 1 ? new Promise(() => {}) : new Promise(resolve => { openTab = resolve; })}},
    AbortSignal:{timeout:ms => ms === 55000 ? controller.signal : AbortSignal.timeout(ms)},
    fetch:input => {
      requests++;
      return new URL(input).hostname === '127.0.0.1' ? Promise.resolve({ok:false,status:503}) : new Promise(() => {});
    },
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.match(nodes['#notice'].textContent,/inceleniyor/);
  assert.equal(nodes['#reference-offer'].children[0].dataset.site,'n11');
  assert.equal(nodes['#offers-section'].hidden,true);
  assert.equal(nodes['#offers'].children.length,0);
  assert.equal(requests,0);
  firstFrame();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(requests > 0);
  assert.equal(nodes['#offers-section'].hidden,true);
  openTab(matching);
  await new Promise(resolve => setImmediate(resolve));
  assert.match(nodes['#notice'].textContent,/1 alternatif teklif doğrulandı. Arama sürüyor/);
  assert.equal(nodes['#offers-section'].hidden,false);
  assert.equal(nodes['#offers'].children[0].dataset.site,'Trendyol');
  controller.abort();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(nodes['#notice'].textContent,/Trendyol · 0 aday okundu · süre doldu/);
  assert.match(nodes['#notice'].textContent,/Aynı varyant için 2 fiyat doğrulandı/);
});

for (const available of [true,false]) test('n11 renk bağlantısı ürün verisiyle doğrulanır (' + available + ')',async () => {
  const key = 'comparison-aabb';
  const candidate = 'https://www.n11.com/urun/apple-iphone-16-128-gb-59257801';
  const requested = candidate + '?renk=lacivert';
  const reference = {title:'Apple iPhone 16 128 GB Lacivert Taş',category:'phone',brand:'Apple',
    variantAttributes:{storage:'128gb',color:'lacivert'},sourceSite:'Hepsiburada',
    productUrl:'https://www.hepsiburada.com/apple-iphone-16-p-HBCV00006Y4HFN',price:75102.06,currency:'TRY'};
  const calls = [];
  const nodes = view({location:{search:'?id='+key},setTimeout:callback=>callback(),
    chrome:{storage:{local:{get:async()=>({[key]:reference}),remove:async()=>{}}}},
    fetch:async input => { calls.push(input); return {ok:true,text:async()=>input}; },
    parseHtml(input) {
      const url = new URL(input);
      const isCandidate = input === candidate || input === requested;
      const listing = {'@type':'Product',name:'Apple iPhone 16 128 GB',brand:'Apple',
        ...(input === candidate ? {color:'Siyah'} : available ? {color:'Lacivert'} : {}),
        offers:{price:'73321.76',priceCurrency:'TRY'}};
      return {querySelector:()=>null,querySelectorAll:selector=>
        selector==='a[href]' && url.hostname==='www.n11.com' && url.searchParams.has('q') ? [{getAttribute:()=>candidate}] :
        selector.startsWith('script') && isCandidate ? [{textContent:JSON.stringify(listing)}] : []};
    }
  });
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(calls.includes(requested));
  assert.equal(nodes['#offers'].children.some(node=>node.dataset.site==='n11'),available);
});

test('Olası Duramo eşleşmesi ayrı bağlantı olarak görünür ve doğrulanmış sıralamaya girmez', async () => {
  const key = 'comparison-aabb';
  const title = 'Adidas Duramo RC Beyaz Ayakkabı';
  const reference = {title,category:'shoe',brand:'Adidas',model:'ID2707',variantAttributes:{size:'38',color:'beyaz'},
    currency:'TRY',price:2000,sourceSite:'Trendyol',productUrl:'https://www.trendyol.com/adidas/duramo-rc-p-760926017?v=38'};
  const candidate = 'https://www.n11.com/urun/adidas-duramo-rc-erkek-ayakkabi-001-44213473';
  const requests = [];
  const nodes = view({location:{search:'?id='+key},setTimeout:callback => callback(),
    chrome:{storage:{local:{get:async () => ({[key]:reference}),remove:async () => {}}}},
    fetch:async input => {requests.push(input); return {ok:true,text:async()=>input};},
    parseHtml(input) {
      const url = new URL(input);
      const item = {'@type':'Product',name:'Adidas Duramo RC Erkek Ayakkabı 001',brand:'Adidas',color:'beyaz',size:'38',
        offers:{'@type':'Offer',price:1000,priceCurrency:'TRY'}};
      return {querySelector:()=>null,querySelectorAll:selector =>
        selector === 'a[href]' && url.hostname === 'www.n11.com' && url.searchParams.has('q') ? [{getAttribute:()=>candidate}] :
        selector.startsWith('script') && input === candidate ? [{textContent:JSON.stringify(item)}] : []};
    }});
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(requests.map(url=>new URL(url).searchParams.get('q')).includes('Adidas duramo rc 38 beyaz'));
  assert.equal(nodes['#possible-section'].hidden,false);
  assert.equal(nodes['#possible-offers'].children.length,1);
  const card = nodes['#possible-offers'].children[0];
  const [thumbnail,details] = card.children;
  assert.equal(card.dataset.site,'n11');
  assert.equal(thumbnail.className,'thumb');
  assert.equal(details.className,'card-body');
  assert.equal(details.children.find(node=>node.tagName==='a').href,candidate);
  assert.ok(details.children.some(node=>/Üretici kodu doğrulanamadı/.test(node.textContent)));
  assert.ok(!details.children.some(node=>node.className==='price'));
  assert.equal(nodes['#offers'].children.some(node=>node.dataset.site === 'n11'),false);
});

for (const site of ['Trendyol','n11']) for (const available of [true,false]) {
  test(site + ' 40 numara doğrulandığında fiyat, doğrulanmadığında ilan bağlantısı gösterir (' + available + ')', async () => {
  const key = 'comparison-aabb';
  const title = "Nike Air Force 1 '07 Leather White Hakiki Deri Unisex Sneaker Ayakkabı Beyaz Kırmızı Swoosh";
  const url = site === 'Trendyol' ? 'https://www.trendyol.com/nike/air-force-beyaz-kirmizi-p-814803353' :
    'https://www.n11.com/urun/nike-air-force-beyaz-kirmizi-123';
  const requested = url + (site === 'Trendyol' ? '?v=40' : '?numara=40');
  const unreadable = site === 'Trendyol' ? 'https://www.trendyol.com/nike/air-force-p-814803355' :
    'https://www.n11.com/urun/nike-air-force-456';
  const reference = {category:'shoe',title,brand:'Nike',gtin:'4006381333931',variantAttributes:{size:'40',color:'beyaz kirmizi'},
    currency:'TRY',price:7886.72,sourceSite:'Hepsiburada',productUrl:'https://www.hepsiburada.com/nike-air-force-p-HBCV00006R2WY9'};
  const requests = [];
  const nodes = view({location:{search:'?id='+key},setTimeout:callback=>callback(),
    chrome:{storage:{local:{get:async()=>({[key]:reference}),remove:async()=>{}}}},
    fetch:async input=>{
      requests.push(input);
      return input===unreadable ? {ok:false,status:403} : {ok:true,text:async()=>input};
    },
    parseHtml(input) {
      const address = new URL(input);
      const match = available && input===requested;
      const product = {'@type':'Product',name:title,brand:'Nike',size:match?'40':'38',gtin13:match?'4006381333931':'4006381333948',
        offers:{'@type':'Offer',price:input===requested?6100:5000,priceCurrency:'TRY'}};
      return {querySelector:()=>null,querySelectorAll:selector=>
        selector==='a[href]' && address.hostname===new URL(url).hostname && address.searchParams.has('q') ?
          ([title,'4006381333931'].includes(address.searchParams.get('q')) ? [unreadable] : [url]).map(href => ({getAttribute:()=>href})) :
        selector.startsWith('script') && (input===url || input===requested) ? [{textContent:JSON.stringify(product)}] : []};
    }});
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(requests.indexOf(unreadable) >= 0 && requests.indexOf(unreadable) < requests.indexOf(requested));
  const first = nodes['#offers'].children[0];
  if (available) {
    assert.equal(first.dataset.site,site);
    assert.equal(first.children[1].children.find(child=>child.tagName==='strong').textContent.replace(/\D/g,''),'610000');
  } else {
    assert.equal(first.dataset.site,undefined);
    const entry = nodes['#possible-offers'].children[0].children[1];
    assert.equal(entry.children.find(node=>node.tagName==='a').href,url);
    assert.ok(entry.children.some(node=>/40 numaranın fiyatı doğrulanamadı/.test(node.textContent)));
    assert.ok(!entry.children.some(node=>node.className==='price'));
  }
  });
}

test('Aday sayfası okunup ürün kaydı çıkarılamadığında tarama kısmi olarak bildirilir', async () => {
  const key = 'comparison-aabb';
  const reference = {title:'Atlas M1 Telefon 128 GB Siyah',brand:'Atlas',category:'phone',
    productUrl:'https://www.n11.com/urun/atlas-123',sourceSite:'n11',price:1200,currency:'TRY',
    variantAttributes:{storage:'128gb',color:'siyah'}};
  const candidate = 'https://www.trendyol.com/atlas/atlas-m1-p-123';
  const nodes = view({
    location:{search:'?id='+key},setTimeout:callback=>callback(),
    chrome:{storage:{local:{get:async()=>({[key]:reference}),remove:async()=>{}}}},
    fetch:async input=>({ok:true,text:async()=>input}),
    parseHtml(input) {
      const url = new URL(input);
      return {querySelector:()=>null,querySelectorAll:selector=>
        selector==='a[href]' && url.hostname==='www.trendyol.com' && url.searchParams.has('q') ?
          [{getAttribute:()=>candidate}] : []};
    }
  });
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(nodes['#notice'].textContent,/Trendyol · 0 aday okundu · bazı sayfalar okunamadı/);
  assert.equal(nodes['#reference-offer'].children[0].dataset.site,'n11');
});

test('n11 Elidor ilanından doğru Hepsiburada katalog ürünü bulunur', async () => {
  const key = 'comparison-aabb';
  const base = 'https://www.hepsiburada.com/elidor-400-ml-';
  const catalog = base + 'pm-HBC000018QHEQ';
  const product = {'@type':'Product',name:'Elidor Superblend Saç Bakım Şampuanı Anında Onarıcı Bakım C Vitamini Keratin Seramid 400 ml',
    brand:'Elidor',sku:'HBCV000018QHER',url:base+'p-HBCV000018QHER',
    offers:{'@type':'Offer',url:base+'p-HBCV000018QHER',price:119.9,priceCurrency:'TRY'}};
  const reference = {title:'Elidor Superblend Anında Onarıcı Şampuan 400 Ml C Vitamini Keratin Seramid Tarı',
    brand:'Diğer',category:'care',sourceSite:'n11',productUrl:'https://www.n11.com/urun/elidor-tari-141176086?magaza=tarin',
    price:1094.95,currency:'TRY',variantAttributes:{type:'sampuan',amount:'400ml',pack:'1'}};
  const state = {productState:{product:{productId:'HBC000018QHEQ',sku:product.sku,brand:'Elidor',isInStock:true,
    merchant:{name:'Hepsiburada'},prices:[{value:119.9,formattedPrice:'119,90',currency:0}]}}};
  const detail = {querySelector:selector=>selector==='script[id="reduxStore"]' ? {textContent:JSON.stringify(state)} : null,
    querySelectorAll:selector=>selector.startsWith('script') ? [{textContent:JSON.stringify(product)}] : []};
  const nodes = view({location:{search:'?id='+key},setTimeout:callback=>callback(),
    chrome:{storage:{local:{get:async()=>({[key]:reference}),remove:async()=>{}}}},
    fetch:async input=>({ok:true,text:async()=>input}),
    parseHtml(input) {
      if (input === catalog) return detail;
      const query = new URL(input).searchParams.get('q');
      return {querySelector:()=>null,querySelectorAll:selector=>
        selector==='a[href]' && input.startsWith(base.split('/elidor')[0]) &&
        Compare.clean(query)==='elidor superblend aninda onarici sampuan 400 ml' ? [{getAttribute:()=>catalog}] : []};
    }
  });
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(nodes['#offers'].children.map(row=>row.dataset.site),['Hepsiburada','n11']);
  const hb = Sites.extract(detail,catalog);
  assert.equal(hb.sellerName,'Hepsiburada');
  assert.equal(Compare.match(hb,reference),true);
  assert.equal(Compare.match(reference,hb),true);
  assert.equal(Compare.match(hb,{...reference,brand:'Başka marka'}),false);
  assert.equal(Compare.match(hb,{...reference,variantAttributes:{...reference.variantAttributes,pack:'2'}}),false);
  assert.equal(Sites.extract(detail,base+'pm-HBC000099999'),null);
});

test('Elidor Happycomtr ürün ve katalog adresleri tek satıcı teklifi olarak sıralanır', () => {
  const base = 'https://www.hepsiburada.com/elidor-400-ml-';
  const direct = base + 'p-HBCV000018QHER?magaza=Happycomtr';
  const catalog = base + 'pm-HBC000018QHEQ?magaza=happycomtr';
  const product = {'@type':'Product',name:'Elidor Superblend Anında Onarıcı Bakım Şampuanı 400 ml',
    brand:'Elidor',sku:'HBCV000018QHER',url:direct.split('?')[0],offers:{price:129.9,priceCurrency:'TRY'}};
  const state = {productState:{product:{productId:'HBC000018QHEQ',sku:product.sku,isInStock:true,
    merchant:{name:'Happycomtr'},prices:[{value:129.9,formattedPrice:'129,90',currency:0}]}}};
  const doc = {querySelector:selector=>selector==='script[id="reduxStore"]' ? {textContent:JSON.stringify(state)} : null,
    querySelectorAll:selector=>selector.startsWith('script') ? [{textContent:JSON.stringify(product)}] : []};
  const primary = Sites.extract(doc,direct);
  const alias = Sites.extract(doc,catalog);
  const other = {...primary,sellerName:'Başka mağaza',productUrl:direct.replace('Happycomtr','baska-magaza')};
  assert.equal(alias.productUrl,catalog);
  assert.equal(Compare.sameOffer(primary,alias),true);
  assert.equal(Compare.sameOffer(primary,{...alias,verifiedCatalogSku:undefined}),false);
  assert.equal(Compare.sameOffer(primary,{...alias,verifiedCatalogSku:'HBCV000018QHES'}),false);
  assert.equal(Compare.sameOffer(primary,other),false);
  assert.deepEqual(Compare.top(primary,[alias,other,primary]).map(offer=>offer.sellerName),['Happycomtr','Başka mağaza']);
});
