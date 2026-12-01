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
  const reference = {title:'Atlas Saten Abiye Lacivert',brand:'Atlas',model:'A38',category:'clothing',price:1700,currency:'TRY',
    sourceSite:'Trendyol',productUrl:'https://www.trendyol.com/atlas/abiye-p-123',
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
  assert.match(nodes['#notice'].textContent,/Hepsiburada: erişim reddedildi/);
});

for (const kind of ['phone','nearby','care','general','clothing']) test(kind === 'clothing' ? 'Abiye için üç pazaryeri sorgulanır ve en ucuz beş teklif listelenir' : kind === 'general' ? 'Genel kategoride üç pazaryeri taranır ve teklifler sıralanır' : kind === 'care' ? 'Şampuanda üç pazaryerinin teklifleri tek listede sıralanır' : kind === 'nearby' ? 'Ucuz farklı renk sonuç listesine girmez' : 'Panel en düşük beş kesin teklifi gösterir', async () => {
  const nearby = kind === 'nearby', care = kind === 'care', general = kind === 'general', clothing = kind === 'clothing';
  const allMarkets = care || general || clothing;
  const sources = {
    'www.n11.com': '/urun/atlas-m1-123',
    'www.hepsiburada.com': '/atlas-m1-p-HB123',
    'www.trendyol.com': '/atlas-m1-p-123'
  };
  const payload = {'@type':'Product',size:clothing ? '38' : undefined,name:clothing ? 'Atlas M1 Saten Abiye Lacivert' : care ? 'Atlas Klasik Bakım Şampuan 400 ml 1 adet' : general ? 'Atlas M1 Su Isıtıcısı 2200 W Siyah' : 'Atlas Telefon M1 128 GB Siyah',brand:'Atlas',mpn:'M1',image:'https://images.example.invalid/atlas.png',
    aggregateRating:{ratingValue:4.7,ratingCount:21},offers:{'@type':'Offer',price:1100,priceCurrency:'TRY'}};
  const reference = {title:payload.name,brand:'Atlas',model:'M1',mpn:'M1',category:clothing ? 'clothing' : care ? 'care' : general ? 'general' : 'phone',price:1200,currency:'TRY',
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
    assert.ok(requests.some(url => url.pathname === sources[hostname]));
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
  if (clothing) {
    assert.equal(nodes['#recommendation'].hidden,false);
    await nodes['#recommend'].onclick();
    assert.equal(sent.length,5);
    assert.match(nodes['#recommendation-message'].textContent,/Yapay zekâ önerisi/);
    tampered = true;
    await nodes['#recommend'].onclick();
    assert.match(nodes['#recommendation-message'].textContent,/doğrulanamadı/);
  }
});
