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
  constructor(tag) { this.tagName = tag; this.children = []; this.dataset = {}; }
  addEventListener(type,callback) { this['on' + type] = callback; }
  get lastElementChild() { return this.children.at(-1); }
  querySelector(selector) { return this.children.find(node => node.className === selector.slice(1)); }
  append(node) { this.children.push(node); }
  replaceChildren() { this.children = []; }
}
const script = readFileSync(new URL('../extension/results.js',import.meta.url),'utf8');
const page = readFileSync(new URL('../extension/results.html',import.meta.url),'utf8');
function view(overrides = {}) {
  const nodes = Object.fromEntries([...page.matchAll(/id="([^"]+)"/g)].map(([, id]) => ['#' + id,new Element(id)]));
  const context = createContext({
    document:{querySelector:selector => nodes[selector],createElement:tag => new Element(tag),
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
                offers:nearby || allMarkets ? {...payload.offers,price:999} : null} : payload)}] : []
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
    assert.equal(requests[0].searchParams.get('q'),reference.barcode);
    assert.ok(firstDetail > 0 && firstDetail < titleSearch);
    if (!general && !clothing) assert.ok(modelSearch > 0 && featureSearch > modelSearch && featureSearch < titleSearch);
    assert.equal(requests.filter(url => url.pathname === sources[hostname]).length,1);
  }
  assert.equal(nodes['#sources'],undefined);
  assert.equal(nodes['#market-reviews'],undefined);
  assert.equal(nodes['#offers'].children.length,nearby ? 4 : 5);
  const prices = nodes['#offers'].children.map(row => row.children[1].children.find(node => node.tagName === 'strong').textContent.replace(/\D/g,''));
  assert.deepEqual(prices,allMarkets ? ['99900','105000','108000','110000','110000'] : nearby ? ['108000','110000','110000','120000'] : ['105000','108000','110000','110000','120000']);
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
    assert.equal(nodes['#recommendation'].hidden,false);
    await nodes['#recommend'].onclick();
    assert.equal(sent.length,5);
    assert.ok(sent.every(offer => Object.hasOwn(offer,'productRating') && Object.hasOwn(offer,'sellerRating') && Object.hasOwn(offer,'reviewCount')));
    assert.match(nodes['#recommendation-message'].textContent,/Yapay zekâ önerisi/);
    tampered = true;
    await nodes['#recommend'].onclick();
    assert.match(nodes['#recommendation-message'].textContent,/doğrulanamadı/);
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
      const listing = (name,slug,price) => ({listingId:slug,merchantName:name,merchantInfo:{urlPostfix:slug},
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

test('Ortak süre dolduğunda takılan mağaza panelin tamamlanmasını engellemez', async () => {
  const key = 'comparison-aabb';
  const reference = {title:'Atlas Isıtıcı 2200 W Siyah',brand:'Atlas',category:'general',price:1200,currency:'TRY',
    sourceSite:'n11',productUrl:'https://www.n11.com/urun/atlas-123',variantAttributes:{color:'siyah',specifications:'2200w'}};
  const controller = new AbortController();
  const nodes = view({location:{search:'?id='+key},
    chrome:{storage:{local:{get:async () => ({[key]:reference}),remove:async () => {}}}},
    AbortSignal:{timeout:ms => ms === 55000 ? controller.signal : AbortSignal.timeout(ms)},
    fetch:input => new URL(input).hostname === '127.0.0.1' ? Promise.resolve({ok:false,status:503}) : new Promise(() => {}),
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.match(nodes['#notice'].textContent,/inceleniyor/);
  controller.abort();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(nodes['#notice'].textContent,/Trendyol · 0 aday okundu · süre doldu/);
  assert.match(nodes['#notice'].textContent,/Yalnızca açık sayfanın fiyatı doğrulandı/);
});
