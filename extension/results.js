'use strict';
const api = globalThis.browser ?? globalThis.chrome;
const $ = selector => document.querySelector(selector);
const queryParams = new URLSearchParams(location.search);
const embedded = queryParams.has('panel');
if (embedded) {
  const dismiss = () => window.parent.postMessage({type:'closePriceComparison'}, '*');
  $('#close').hidden = false;
  $('#close').onclick = dismiss;
  document.addEventListener('keydown', event => { if (event.key === 'Escape') dismiss(); });
}
const TRY = new Intl.NumberFormat('tr-TR', {style:'currency', currency:'TRY'});
const offers = [];
const cache = new Map();
const marketStatus = new Map();
const searchRuns = new Map();
const audit = {startedAt:new Date().toISOString(),requests:[],errors:[],recommendation:null};
const accessLimited = error => /HTTP (401|403|429)|Erişim sınırı/.test(String(error));
let reference;
let recommendationShortlist = [];
function add(parent, tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  parent.append(node);
  return node;
}
function status(text) { $('#notice').textContent = text; }
function showMarkets() {
  const node = $('#markets');
  if (node) node.textContent = [...marketStatus].map(([site,state]) => site + ' · ' + state).join(' | ');
}
function diagnostics() {
  const candidates = offers.map(offer => ({
    site:offer.sourceSite,url:offer.productUrl,seller:offer.sellerName,origin:offer.discovery,
    offerId:Compare.offerId(offer),rawPrice:offer.rawPrice ?? null,price:offer.price,
    priceSelector:offer.priceSelector ?? null,priceComparison:offer.priceComparison ?? null,
    sourcePage:offer.sourcePage ?? offer.productUrl,fields:offer.fieldSource ?? {},
    ...Compare.classify(reference,offer)
  }));
  const markets = Sites.all.map(site => {
    const rows = candidates.filter(row => row.site === site.name);
    const confirmed = Compare.top(reference,offers.filter(offer => offer.sourceSite === site.name),Infinity);
    return {site:site.name,status:marketStatus.get(site.name),search:searchRuns.get(site.name),
      products:new Set(rows.map(row => new URL(row.url).pathname)).size,
      sellers:new Set(rows.map(row => Compare.clean(row.seller)).filter(Boolean)).size,total:rows.length,
      rejected:rows.filter(row => row.reason).length,verified:confirmed.length};
  });
  return {...audit, durationMs:Date.now() - Date.parse(audit.startedAt),reference,candidates,markets,shown:recommendationShortlist.length};
}
$('#diagnostics')?.addEventListener?.('toggle',event => {
  if (event.currentTarget.open && reference) $('#diagnostics-data').textContent = JSON.stringify(diagnostics(),null,2);
});
function link(parent, url, label) {
  const a = add(parent, 'a', label);
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}
const rating = score => score ? score.value + '/' + score.scale : 'Bilgi mevcut değil';
function validProductLink(record) {
  try {
    const url = new URL(record.productUrl);
    const site = Sites.siteOf(url);
    return site?.name === record.sourceSite && site.product.test(url.pathname);
  } catch { return false; }
}
function addRecord(record, discovery = 'Mağaza araması', sourcePage = record.productUrl) {
  if (!validProductLink(record)) return 0;
  const before = offers.length;
  record.discovery = discovery;
  record.sourcePage = sourcePage;
  const {sellerQuotes = [], ...fields} = record;
  if (discovery === 'Referans sayfa' || record.offerSellerVerified !== false) offers.push(record);
  for (const quote of sellerQuotes) {
    if (!quote.sellerName || !validProductLink({sourceSite:record.sourceSite,productUrl:quote.productUrl}) ||
        new URL(quote.productUrl).pathname.replace(/\/$/,'') !== new URL(record.productUrl).pathname.replace(/\/$/,'')) continue;
    const fieldSource = {...fields.fieldSource};
    for (const key of ['price','rawPrice','sellerName','sellerRating','currency']) delete fieldSource[key];
    offers.push({...fields,sellerId:null,sourceOfferId:null,rawPrice:null,priceSelector:null,priceComparison:null,sellerRating:null,
      ...quote,priceIssue:null,fieldSource:{...fieldSource,...quote.fieldSource}});
  }
  return offers.length - before;
}
function render() {
  if (reference && $('#reference-offer')) {
    const refPath = (() => { try { return new URL(reference.productUrl).pathname.replace(/\/$/, ''); } catch { return null; } })();
    const matchRef = offers.find(o => o !== reference && Compare.sameOffer(reference, o)) ??
      (reference.price == null ? offers.find(o => {
        if (o === reference || o.sourceSite !== reference.sourceSite || !refPath) return false;
        try { return new URL(o.productUrl).pathname.replace(/\/$/, '') === refPath; } catch { return false; }
      }) : null);
    if (matchRef) {
      for (const k of ['price','rawPrice','currency','sellerName','sellerRating','productRating','reviewCount','brand','imageUrl']) {
        if (reference[k] == null && matchRef[k] != null) reference[k] = matchRef[k];
      }
    }
    $('#reference-offer').replaceChildren();
    renderCard($('#reference-offer'), {...reference, isReference: true});
  }
  const selected = Compare.top(reference,offers);
  recommendationShortlist = selected;
  const list = $('#offers');
  list.replaceChildren();
  for (const offer of selected) renderCard(list,offer);
  if ($('#diagnostics')?.open) $('#diagnostics-data').textContent = JSON.stringify(diagnostics(),null,2);
  return selected.length;
}
function renderCard(list, offer) {
    const row = add(list, 'article', null, 'card');
    if (row.dataset) {
      row.dataset.offerId = offer.id;
      row.dataset.site = offer.sourceSite;
    }
    const thumbnail = add(row, 'div', null, 'thumb');
    thumbnail.textContent = 'Görsel yok';
    const left = add(row, 'div', null, 'card-body');
    if (typeof offer.imageUrl === 'string') {
      try {
        const image = new URL(offer.imageUrl, offer.productUrl);
        if (image.protocol === 'https:') {
          thumbnail.textContent = '';
          const picture = add(thumbnail, 'img');
          picture.referrerPolicy = 'no-referrer';
          picture.src = image.href;
          picture.alt = 'Ürün görseli';
          picture.onerror = () => { picture.remove(); thumbnail.textContent = 'Görsel yüklenemedi'; };
        }
      } catch { /* optional image */ }
    }
    add(left, 'p', offer.sourceSite + (offer.isReference ? ' · Açık sayfa' : ''), 'eyeline');
    const warranty = Compare.clean(offer.title).match(/\b(ithalatci garantili|apple turkiye garantili|distributor garantili)\b/)?.[0];
    if (warranty) add(left,'p',{'ithalatci garantili':'İthalatçı garantili','apple turkiye garantili':'Apple Türkiye garantili','distributor garantili':'Distribütör garantili'}[warranty],'eyeline warranty');
    link(left, offer.productUrl, offer.title);
    add(left, 'strong', offer.currency === 'TRY' && Compare.price(offer.price) ? TRY.format(offer.price) : 'Fiyat · Bilgi mevcut değil', 'price');
    const variant = Object.values(offer.variantAttributes ?? {}).filter(Boolean);
    add(left,'p','Varyant · ' + (variant.join(' / ') || 'Bilgi mevcut değil'), 'variant-line');
    add(left, 'p', 'Satıcı · ' + (offer.sellerName ?? 'Bilgi mevcut değil'), 'seller-line');
    add(left, 'p', 'Satıcı puanı · ' + rating(offer.sellerRating), 'metric-line');
    add(left, 'p', 'Ürün puanı · ' + rating(offer.productRating), 'metric-line');
    add(left, 'p', 'Değerlendirme sayısı · ' + (offer.reviewCount ?? 'Bilgi mevcut değil'), 'metric-line');
    add(left, 'small', 'Fiyat kaynağı ' + (offer.fieldSource?.price ?? 'Bilgi mevcut değil') +
      ' · ' + new Date(offer.collectedAt).toLocaleString('tr-TR'), 'source-meta');

}
async function getDoc(url) {
  if (cache.has(url) && Date.now() - cache.get(url).at < 120000) return cache.get(url).doc;
  const entry = {url,startedAt:Date.now()};
  audit.requests.push(entry);
  let response;
  try { response = await fetch(url,{credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(4500)}); }
  catch (error) {
    entry.error = error.name === 'TimeoutError' ? 'Zaman aşımı' : 'Ağ hatası';
    throw error;
  } finally { entry.durationMs = Date.now() - entry.startedAt; }
  entry.status = response.status;
  entry.contentType = response.headers?.get('content-type') ?? null;
  let html;
  try { html = await response.text(); }
  catch (error) {
    entry.error = 'Yanıt gövdesi okunamadı';
    if (!response.ok) throw new Error('HTTP ' + response.status);
    throw error;
  }
  entry.bytes = new TextEncoder().encode(html).byteLength;
  entry.durationMs = Date.now() - entry.startedAt;
  if (!response.ok) throw new Error('HTTP ' + response.status);
  if (entry.contentType && !/^(text\/html|application\/xhtml\+xml)(;|$)/i.test(entry.contentType)) {
    entry.error = 'Beklenmeyen içerik türü';
    throw new Error(entry.error);
  }
  // A template owned by a detached document keeps markup outside the extension page.
  const detached = document.implementation.createHTMLDocument();
  const template = detached.createElement('template');
  template.innerHTML = CatalogHtml.sanitize(html);
  const doc = template.content;
  const pageTitle = Compare.clean(doc.querySelector('title')?.textContent);
  if (/captcha|access denied|just a moment|\bguvenlik(?: kontrolu)?$/.test(pageTitle)) {
    entry.error = 'Erişim kısıtlaması';
    throw new Error('Erişim sınırı');
  }
  cache.set(url, {at:Date.now(),doc});
  return doc;
}
const delay = () => new Promise(resolve => setTimeout(resolve, 150));
async function completeReview(site) {
  const matches = offers.filter(offer => offer.sourceSite === site.name && (offer === reference || Compare.match(reference,offer)));
  if (matches.some(offer => offer.productRating && offer.reviewCount != null)) return;
  const record = matches.find(offer => offer.productRating || offer.reviewCount != null) ?? matches[0];
  if (!record) return;
  const page = Sites.reviewPage(record);
  if (!page) return;
  try {
    await delay();
    const review = Sites.reviewStats(await getDoc(page));
    for (const key of ['productRating','reviewCount']) {
      if (record[key] == null && review[key] != null) {
        record[key] = review[key];
        if (key === 'productRating') record.ratingScale = review[key].scale;
        record.fieldSource ??= {};
        record.fieldSource[key] = page;
      }
    }
  } catch { /* review page can be unavailable */ }
}
async function collectPages(site, firstUrl, deadline = Infinity) {
  const candidates = new Set();
  const visited = new Set();
  let url = firstUrl;
  for (let page = 0; url && page < 6 && !visited.has(url) && candidates.size < 15 && Date.now() < deadline; page++) {
    visited.add(url);
    if (page) await delay();
    try {
      const doc = await getDoc(url);
      for (const candidate of Sites.links(doc,site,reference)) candidates.add(candidate);
      url = Sites.nextPage(doc,url,site);
    } catch (error) {
      if (!page) throw error;
      return {links:[...candidates],incomplete:true,blocked:accessLimited(error)};
    }
  }
  return {links:[...candidates],incomplete:Boolean(url) && candidates.size < 15};
}
async function search(site, query) {
  const run = {startedAt:Date.now(),queries:[],candidateUrls:[],detailsRead:0};
  searchRuns.set(site.name,run);
  marketStatus.set(site.name,'Aranıyor');
  showMarkets();
  try {
    const model = reference.mpn || reference.model;
    const attributes = reference.variantAttributes ?? {};
    const family = Compare.iphoneFamily(reference.title);
    const categoryQuery = reference.category === 'clothing' ?
      [reference.brand,Compare.clothingName(reference).split(' ').slice(0,5).join(' '),attributes.color].filter(Boolean).join(' ') :
      family && attributes.storage ? [family,attributes.storage.replace(/(gb|tb)$/,' $1'),attributes.color].filter(Boolean).join(' ') :
      [query.split(/\s+/).slice(0,7).join(' '),attributes.amount,attributes.size,attributes.color].filter(Boolean).join(' ');
    const coloredQuery = attributes.color && !Compare.clean(query).includes(Compare.clean(attributes.color))
      ? query + ' ' + attributes.color : null;
    const queries = new Map();
    for (const term of [Compare.gtin(reference.gtin)?.replace(/^0(?=\d{13}$)/,''),reference.mpn,
      model && [reference.brand,model].filter(Boolean).join(' '),coloredQuery,query,categoryQuery]) {
      if (term && !queries.has(Compare.clean(term))) queries.set(Compare.clean(term),term);
    }
    const lists = [];
    let incomplete = false;
    const deadline = Date.now() + 10500;
    for (const term of queries.values()) {
      if (Date.now() > deadline || lists.flat().length >= 8) break;
      run.queries.push(term);
      try {
        if (lists.length) await delay();
        const result = await collectPages(site,'https://' + site.domain + site.path + encodeURIComponent(term), deadline);
        lists.push(result.links);
        incomplete ||= result.incomplete;
        if (result.blocked) break;
      } catch (error) {
        incomplete = true;
        if (accessLimited(error)) {
          if (!lists.length) throw error;
          break;
        }
      }
    }
    const sources = [...new Set(lists.flat())].slice(0, 12);
    run.candidateUrls = sources;

    let count = 0;
    for (let i = 0; i < sources.length; i += 4) {
      if (Date.now() > deadline) { incomplete = true; break; }
      const batch = sources.slice(i, i + 4);
      if (i > 0) await delay();
      await Promise.allSettled(batch.map(async candidate => {
        try {
          const doc = await getDoc(candidate);
          const record = Sites.extract(doc,candidate,{reference});
          if (record) {
            addRecord(record,'Mağaza araması',candidate);
            count++;
            run.detailsRead++;
            if (Compare.match(reference,record)) render();
          } else audit.errors.push({url:candidate,error:'Ürün kaydı çıkarılamadı'});
          const selectedColor = reference.variantAttributes?.color;
          if (site.name === 'n11' && selectedColor && record?.category === 'phone' &&
              !record.variantAttributes.color && Compare.iphoneFamily(record.title) === Compare.iphoneFamily(reference.title)) {
            const option = Sites.links(doc,site,reference).find(input => {
              const variant = new URL(input), original = new URL(candidate);
              return variant.pathname === original.pathname && Compare.colorName(variant.searchParams.get('renk')) === Compare.colorName(selectedColor);
            });
            if (option) {
              await delay();
              const exact = Sites.extract(await getDoc(option),option);
              if (exact) { addRecord(exact,'Mağaza araması',option); count++; run.detailsRead++; }
            }
          }
        } catch (error) {
          audit.errors.push({url:candidate,error:String(error)});
          if (/HTTP (401|429)|Erişim sınırı/.test(String(error))) throw error;
          incomplete = true;
        }
      }));
    }
    const records = offers.filter(offer => offer.sourceSite === site.name && offer.discovery === 'Mağaza araması');
    run.compared = records.length;
    run.accepted = records.filter(offer => !Compare.classify(reference,offer).reason).length;
    marketStatus.set(site.name,incomplete ? 'Tarama kısmi' : run.accepted ? 'Teklif bulundu' :
      count ? 'Doğrulanmış teklif yok' : sources.length ? 'Ürün verisi okunamadı' : 'Aday bağlantısı bulunamadı');
    render();
  } catch (error) {
    audit.errors.push({site:site.name,error:String(error)});
    marketStatus.set(site.name,accessLimited(error) ? 'Veri erişimi sınırlı' : 'Ağ veya veri hatası');
    render();
  } finally { run.durationMs = Date.now() - run.startedAt; showMarkets(); }
}
async function readOpenListings() {
  if (!api.tabs?.query || !api.tabs?.sendMessage) return;
  try {
    const tabs = await api.tabs.query({url:Sites.all.map(site => 'https://*.' + site.domain.slice(4) + '/*')});
    for (const tab of tabs) {
      if (!tab.url || tab.id == null) continue;
      try {
        const url = new URL(tab.url);
        const site = Sites.siteOf(url);
        if (!site?.product.test(url.pathname)) continue;
        const offer = await api.tabs.sendMessage(tab.id,{type:'readProduct'},{frameId:0});
        if (!offer || offer.sourceSite !== site.name || !Compare.match(reference,offer)) continue;
        if (offer.productUrl === reference.productUrl && Compare.clean(offer.sellerName) === Compare.clean(reference.sellerName)) continue;
        const visibleOffer = {...offer,visibleTab:true};

        addRecord(visibleOffer,'Açık sekme');
      } catch { /* tab may have navigated or may need a refresh */ }
    }
  } catch { /* market search remains available */ }
}
async function readAuthorizedCatalog() {
  const keys = ['title','brand','model','mpn','gtin','category','variantAttributes','dynamicAttributes'];
  const identity = Object.fromEntries(keys.map(key => [key,reference[key]]));
  try {
    const response = await fetch('https://127.0.0.1:8787/catalog/search',{
      method:'POST',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{'Content-Type':'application/json'},body:JSON.stringify(identity)
    });
    audit.catalog = {status:response.status,accepted:0};
    if (!response.ok) return;
    const data = await response.json();
    if (!Array.isArray(data.offers)) throw new Error('Katalog yanıtı geçersiz');
    audit.catalog.sources = Array.isArray(data.sources) ? data.sources : [];
    for (const offer of data.offers) {
      const url = new URL(offer.productUrl);
      const site = Sites.siteOf(url);
      if (!site || site.name !== offer.sourceSite || !site.product.test(url.pathname) || Compare.classify(reference,offer).reason) continue;
      addRecord(offer,'Yetkili katalog');
      audit.catalog.accepted++;
    }
    render();
  } catch { audit.catalog = {error:'Yetkili katalog servisine erişilemedi'}; }
}
async function start() {
    const storageKey = queryParams.get('id');
    if (!storageKey || !/^comparison-[a-f0-9-]+$/.test(storageKey)) {
      status('Ürün sayfasından karşılaştırmayı başlatın.');
      return;
    }
    const saved = await api.storage.local.get(storageKey);
    reference = saved[storageKey];
    await api.storage.local.remove(storageKey);
    if (!reference) { status('Ürün sayfasından veya eklenti menüsünden karşılaştırmayı başlatın.'); return; }
  addRecord(reference,'Referans sayfa');
  $('#reference').textContent = reference.title;
  if ($('#reference-offer')) renderCard($('#reference-offer'),{...reference,isReference:true});
  render();

    if (!reference.category) {
      status('Açık ürün gösteriliyor. Siteler arası eşleştirme için ürün bilgileri yetersiz.');
      return;
    }
    const query = reference.title.replace(/\([^)]*(?:garantili|garanti)[^)]*\)/gi,'').trim();
    status('Pazaryerlerindeki adaylar inceleniyor…');
    await Promise.allSettled([...Sites.all.map(async site => {
      await search(site, query.slice(0, 140));
      if (marketStatus.get(site.name) !== 'Veri erişimi sınırlı') await completeReview(site);
      render();
    }), readOpenListings().then(render), readAuthorizedCatalog()]);
    const total = render();
    if (total > 0 && $('#recommendation')) $('#recommendation').hidden = false;
    const unavailable = Sites.all.filter(site => ['Veri erişimi sınırlı','Tarama kısmi','Ağ veya veri hatası'].includes(marketStatus.get(site.name))).map(site => site.name);
    const searchNote = unavailable.length ? ' ' + unavailable.map(name =>
      name + ': ' + ({'Veri erişimi sınırlı':'erişim reddedildi','Tarama kısmi':'arama kısmi',
        'Ağ veya veri hatası':'ağ veya veri hatası'}[marketStatus.get(name)])).join(' · ') + '.' : '';
    status((reference.sourceSite === 'Trendyol' && !Compare.price(reference.price)
      ? 'Açık Trendyol ilanının satın alma fiyatı doğrulanamadı.'
      : reference.category === 'clothing' && (!reference.variantAttributes?.size || !reference.variantAttributes?.color)
      ? 'Beden veya renk doğrulanamadı. Ürün sayfasında seçenekleri belirleyip tekrar karşılaştırın.'
      : total === 5 ? '' : total === 1 && recommendationShortlist[0]?.isReference ? 'Yalnızca açık sayfanın fiyatı doğrulandı. Alternatif teklif bulunamadı.'
      : total ? 'Aynı varyant için ' + total + ' fiyat doğrulandı.' :
      'Aynı ürün ve varyant için fiyatı doğrulanan teklif bulunamadı.') + searchNote);
}
const recommendButton = $('#recommend');
if (recommendButton?.addEventListener) recommendButton.addEventListener('click',async () => {
  if (!recommendationShortlist.length || recommendButton.disabled) return;
  const message = $('#recommendation-message');
  const payload = Compare.recommendationPayload(recommendationShortlist);
  recommendButton.disabled = true;
  for (const row of $('#offers').children) row.lastElementChild?.querySelector('.recommendation-badge')?.remove?.();
  message.textContent = 'Teklifler değerlendiriliyor…';
  try {
    const response = await fetch('https://127.0.0.1:8787/recommend',{
      method:'POST',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(25000),
      headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)
    });
    if (response.status === 503) { message.textContent = 'Öneri API anahtarı yapılandırılmamış.'; audit.recommendation = 'API yapılandırması eksik'; return; }
    if (!response.ok) throw new Error('Öneri servisi kullanılamıyor.');
    const result = Compare.recommendation(await response.json(),payload);
    audit.recommendation = result ? "Doğrulandı" : "Reddedildi";
    if (!result) {
      message.textContent = 'Öneri kaynak tekliflerle doğrulanamadı.';
      return;
    }
    const offer = recommendationShortlist.find(item => item.id === result.id);
    message.textContent = 'Yapay zekâ önerisi · ' + offer.sourceSite + ' · ' + result.detail +
      (result.missing.length ? ' · Eksik bilgiler ' + result.missing.join(', ') : '');
    for (const row of $('#offers').children) {
      if (row.dataset.offerId === result.id) add(row.lastElementChild,'p','Yapay zekâ önerisi','recommendation-badge');
    }
  } catch {
    audit.recommendation = "Servis hatası";
    message.textContent = 'Öneri servisine erişilemedi. Güvenilen yerel HTTPS sertifikasını ve servis ayarlarını kontrol edin.';
  } finally {
    recommendButton.disabled = false;
    if ($('#diagnostics')?.open) $('#diagnostics-data').textContent = JSON.stringify(diagnostics(),null,2);
  }
});
start().catch(() => status('Karşılaştırma başlatılamadı.'));
