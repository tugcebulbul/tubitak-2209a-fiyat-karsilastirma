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
const fetchedPages = new WeakMap();
const extractFetched = (doc,url,options) => Sites.extract(doc,fetchedPages.get(doc) ?? url,options);
const sellerPages = new Map();
const checkedSellerPages = new Set();
let comparisonFinished = false;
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
function showMarkets(final = false) {
  if (comparisonFinished && !final) return;
  const node = $('#markets');
  if (node) node.textContent = [...marketStatus].map(([site,state]) => site + ' · ' + state).join(' | ');
}
function diagnostics() {
  const candidates = offers.map(offer => ({
    site:offer.sourceSite,url:offer.productUrl,seller:offer.sellerName,origin:offer.discovery,
    offerId:Compare.offerId(offer),model:offer.mpn ?? offer.model,variant:offer.variantAttributes,
    rawPrice:offer.rawPrice ?? null,price:offer.price,priceIssue:offer.priceIssue ?? null,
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
  if (comparisonFinished || !validProductLink(record)) return 0;
  const before = offers.length;
  record.discovery = discovery;
  record.sourcePage = sourcePage;
  const {sellerQuotes = [], sellerLinks = [], ...fields} = record;
  if (Compare.match(reference,record)) {
    for (const lead of sellerLinks) {
      if (validProductLink({sourceSite:record.sourceSite,productUrl:lead.productUrl}) && !sellerPages.has(lead.productUrl)) {
        sellerPages.set(lead.productUrl,{sourceSite:record.sourceSite,...lead});
      }
    }
  }
  if (discovery === 'Referans sayfa' || record.offerSellerVerified !== false) offers.push(record);
  for (const quote of sellerQuotes) {
    if (!quote.sellerName || !validProductLink({sourceSite:record.sourceSite,productUrl:quote.productUrl}) ||
        new URL(quote.productUrl).pathname.replace(/\/$/,'') !== new URL(record.productUrl).pathname.replace(/\/$/,'')) continue;
    const sellerUrl = new URL(quote.productUrl);
    if (quote.directSellerLink && (sellerUrl.searchParams.has('merchantId') || sellerUrl.searchParams.has('magaza'))) {
      if (Compare.match(reference,record)) sellerPages.set(quote.productUrl,{sourceSite:record.sourceSite,...quote});
      continue;
    }
    const fieldSource = {...fields.fieldSource};
    for (const key of ['price','rawPrice','sellerName','sellerRating','currency']) delete fieldSource[key];
    offers.push({...fields,sellerId:null,sourceOfferId:null,rawPrice:null,priceSelector:null,priceComparison:null,sellerRating:null,
      ...quote,priceIssue:null,fieldSource:{...fieldSource,...quote.fieldSource}});
  }
  return offers.length - before;
}
function render(final = false) {
  if (comparisonFinished && !final) return recommendationShortlist.length;
  if (reference && $('#reference-offer')) {
    $('#reference-offer').replaceChildren();
    renderCard($('#reference-offer'), {...reference, isReference: true});
  }
  const selected = Compare.supportsComparison(reference) && Compare.hasRequiredVariant(reference)
    ? Compare.top(reference,offers) : [];
  recommendationShortlist = selected;
  const list = $('#offers');
  list.replaceChildren();
  if (selected.length === 1 && selected[0].isReference) {
    add(list,'p','Aynı varyant için başka doğrulanmış teklif bulunamadı.');
  } else {
    for (const offer of selected) renderCard(list,offer);
  }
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
async function getDoc(url, deadline = Infinity) {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new Error('Tarama süresi doldu');
  const cached = cache.get(url);
  if (cached && Date.now() - cached.at < 120000) return cached.doc;
  const entry = {url,startedAt:Date.now()};
  audit.requests.push(entry);
  const requested = new URL(url);
  const trendyolProduct = Sites.sameProductPage(requested,requested) && Sites.siteOf(requested).name === 'Trendyol';
  let response;
  try { response = await fetch(url,{credentials:'omit',redirect:trendyolProduct ? 'follow' : 'error',cache:'no-store',signal:AbortSignal.timeout(Math.min(4500,remaining))}); }
  catch (error) {
    entry.error = error.name === 'TimeoutError' ? 'Zaman aşımı' : 'Ağ hatası';
    throw error;
  } finally { entry.durationMs = Date.now() - entry.startedAt; }
  const finalUrl = response.url ? new URL(response.url) : requested;
  if (trendyolProduct && (!Sites.sameProductPage(requested,finalUrl) ||
      ['merchantId','v','beden','size','variant','variantId','renk'].some(key => requested.searchParams.has(key) &&
        requested.searchParams.get(key) !== finalUrl.searchParams.get(key)))) {
    entry.error = 'Yönlendirmede ürün, satıcı veya varyant değişti';
    throw new Error(entry.error);
  }
  if (finalUrl.href !== requested.href) entry.finalUrl = finalUrl.href;
  entry.status = response.status;
  entry.contentType = response.headers?.get('content-type') ?? null;
  if (!response.ok) throw new Error('HTTP ' + response.status);
  let html;
  try { html = await response.text(); }
  catch (error) {
    entry.error = 'Yanıt gövdesi okunamadı';
    throw error;
  }
  entry.bytes = new TextEncoder().encode(html).byteLength;
  entry.durationMs = Date.now() - entry.startedAt;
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
  fetchedPages.set(doc,finalUrl.href);
  cache.set(url, {at:Date.now(),doc});
  return doc;
}
const delay = () => new Promise(resolve => setTimeout(resolve, 150));
async function completeReview(site, deadline) {
  const matches = offers.filter(offer => offer.sourceSite === site.name && (offer === reference || Compare.match(reference,offer)));
  if (matches.some(offer => offer.productRating && offer.reviewCount != null)) return;
  const record = matches.find(offer => offer.productRating || offer.reviewCount != null) ?? matches[0];
  if (!record) return;
  const page = Sites.reviewPage(record);
  if (!page) return;
  try {
    await delay();
    const review = Sites.reviewStats(await getDoc(page,deadline));
    if (comparisonFinished || Date.now() >= deadline) return;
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
function featureQuery(product, title, model) {
  const variant = product.variantAttributes ?? {};
  const label = model ? [product.brand,model].filter(Boolean).join(' ') : title.split(/\s+/).slice(0,7).join(' ');
  if (product.category === 'phone') {
    const family = Compare.iphoneFamily(title);
    const storage = variant.storage?.replace(/(gb|tb)$/i,' $1');
    const ram = variant.ram ? variant.ram + ' GB RAM' : null;
    return [family || label,storage,ram,variant.color].filter(Boolean).join(' ');
  }
  if (product.category === 'shoe') {
    const size = variant.size?.replace(/^(\d+) (\d+)$/,'$1.$2');
    return [label,size,variant.color].filter(Boolean).join(' ');
  }
  if (product.category === 'care') {
    const series = Compare.careIdentity(title).split(' ').slice(0,8).join(' ');
    const amount = variant.amount?.replace(/(ml|g)$/i,' $1');
    const count = variant.pack ? variant.pack + ' adet' : null;
    return [series || label,'şampuan',amount,count].filter(Boolean).join(' ');
  }
  return [label,variant.size,variant.color,variant.capacity,variant.dimensions,variant.specifications,
    variant.pack ? variant.pack + ' adet' : null].filter(Boolean).join(' ').slice(0,160);
}
async function search(site, query, deadline) {
  const run = {startedAt:Date.now(),queries:[],candidateUrls:[],detailsRead:0};
  searchRuns.set(site.name,run);
  marketStatus.set(site.name,'Aranıyor');
  showMarkets();
  try {
    const model = reference.mpn || reference.model;
    const shoeModel = Compare.shoeCode(reference);
    const attributes = reference.variantAttributes ?? {};
    const barcode = Compare.gtin(reference.barcode ?? reference.gtin)?.replace(/^000000(?=\d{8}$)|^00(?=\d{12}$)|^0(?=\d{13}$)/,'');
    const categoryQuery = featureQuery(reference,query,model || shoeModel);
    const coloredQuery = attributes.color && !Compare.clean(query).includes(Compare.clean(attributes.color))
      ? query + ' ' + attributes.color : null;
    const queries = new Map();
    for (const term of [barcode,reference.mpn,shoeModel,model && [reference.brand,model].filter(Boolean).join(' '),
      categoryQuery,coloredQuery,query]) {
      if (term && !queries.has(Compare.clean(term))) queries.set(Compare.clean(term),term);
    }
    const searchUrl = term => 'https://' + site.domain + site.path + encodeURIComponent(term);
    const pages = [...queries.values()].map(term => ({url:searchUrl(term),term,depth:1}));
    const visited = new Set();
    const pending = new Set();
    const checked = new Set();
    let count = 0, incomplete = false, blocked = false;

    async function verifyBatch() {
      if (Date.now() >= deadline) return;
      const batch = [...pending].slice(0,4);
      for (const candidate of batch) {
        pending.delete(candidate);
        checked.add(candidate);
        run.candidateUrls.push(candidate);
      }
      await Promise.all(batch.map(async candidate => {
        try {
          const doc = await getDoc(candidate, deadline);
          const record = extractFetched(doc,candidate,{reference});
          if (record) {
            addRecord(record,'Mağaza araması',candidate);
            count++;
            run.detailsRead++;
            if (Compare.match(reference,record)) render();
          } else audit.errors.push({url:candidate,error:'Ürün kaydı çıkarılamadı'});
          const selectedColor = reference.variantAttributes?.color;
          const shoeSize = shoeModel && shoeModel === Compare.shoeCode(record) ? attributes.size : null;
          const missingPhoneColor = site.name === 'n11' && selectedColor && record?.category === 'phone' &&
            !record.variantAttributes.color && Compare.iphoneFamily(record.title) === Compare.iphoneFamily(reference.title);
          if (shoeSize && Compare.match(reference,record)) {
            const base = new URL(candidate);
            const seller = url => url.searchParams.get('merchantId') ?? url.searchParams.get('magaza');
            const alternates = Sites.links(doc,site,reference).filter(input => {
              const url = new URL(input);
              const size = Sites.sizeParameter(url);
              return url.pathname === base.pathname && seller(url) && seller(url) !== seller(base) &&
                (!size || Compare.clean(size) === Compare.clean(shoeSize)) && !checked.has(input);
            });
            for (const alternate of alternates) pending.add(alternate);
          }
          if (missingPhoneColor || (shoeSize && record.variantAttributes.size !== shoeSize)) {
            const option = Sites.links(doc,site,reference).find(input => {
              const variant = new URL(input), original = new URL(candidate);
              if (!Sites.sameProductPage(variant,original)) return false;
              if (missingPhoneColor) return Compare.colorName(variant.searchParams.get('renk')) === Compare.colorName(selectedColor);
              const size = Sites.sizeParameter(variant);
              return size && Compare.clean(size) === Compare.clean(shoeSize);
            });
            let target = option;
            if (!target && shoeSize && site.name === 'Trendyol' && !Sites.sizeParameter(new URL(candidate))) {
              const url = new URL(candidate);
              url.searchParams.set('v',shoeSize.replace(' ','.'));
              target = url.href;
            }
            if (target && !checked.has(target)) {
              await delay();
              if (blocked || checked.has(target) || Date.now() >= deadline) return;
              checked.add(target);
              pending.delete(target);
              run.candidateUrls.push(target);
              const exact = extractFetched(await getDoc(target, deadline),target,{reference,verifySize:!option});
              if (exact) { addRecord(exact,'Mağaza araması',target); count++; run.detailsRead++; render(); }
            }
          }
        } catch (error) {
          audit.errors.push({url:candidate,error:String(error)});
          blocked ||= accessLimited(error);
          incomplete = true;
        }
      }));
    }

    while (pages.length && !blocked && Date.now() < deadline) {
      const {url,term,depth} = pages.shift();
      if (visited.has(url)) continue;
      if (visited.size) await delay();
      visited.add(url);
      if (depth === 1) run.queries.push(term);
      try {
        const doc = await getDoc(url, deadline);
        const candidates = Sites.links(doc,site,reference,{searchResults:true}).filter(candidate => !checked.has(candidate));
        const prioritized = new Set([...candidates.slice(0,4),...pending,...candidates.slice(4)]);
        pending.clear();
        for (const candidate of prioritized) pending.add(candidate);
        const next = Sites.nextPage(doc,url,site);
        if (next && !visited.has(next)) pages.push({url:next,term,depth:depth+1});
        if (pending.size && Date.now() < deadline) {
          await delay();
          await verifyBatch();
        }
        if (!blocked) blocked = await verifySellerPrices(site,deadline,true);
      } catch (error) {
        audit.errors.push({url,error:String(error)});
        incomplete = true;
        blocked = accessLimited(error);
      }
    }
    while (pending.size && !blocked && Date.now() < deadline) {
      await delay();
      await verifyBatch();
      if (!blocked) blocked = await verifySellerPrices(site,deadline,true);
    }
    if (!blocked) blocked = await verifySellerPrices(site,deadline);
    const timedOut = Date.now() >= deadline && (pending.size > 0 || pages.length > 0 || run.sellersPending);
    run.outcome = timedOut ? 'Süre doldu' : blocked ? 'Veri erişimi sınırlı' : incomplete ? 'Bazı sayfalar okunamadı' : 'Tarama tamamlandı';
    const records = offers.filter(offer => offer.sourceSite === site.name && offer.discovery === 'Mağaza araması');
    run.compared = records.length;
    run.accepted = records.filter(offer => !Compare.classify(reference,offer).reason).length;
    if (!comparisonFinished) marketStatus.set(site.name,blocked ? 'Veri erişimi sınırlı' : timedOut ? 'Süre doldu' : incomplete ? 'Bazı sayfalar okunamadı' : run.accepted ? 'Teklif bulundu' :
      count ? 'Doğrulanmış teklif yok' : checked.size ? 'Ürün verisi okunamadı' : 'Aday bağlantısı bulunamadı');
    render();
  } catch (error) {
    audit.errors.push({site:site.name,error:String(error)});
    if (!comparisonFinished) marketStatus.set(site.name,accessLimited(error) ? 'Veri erişimi sınırlı' : 'Ağ veya veri hatası');
    render();
  } finally { run.durationMs = Date.now() - run.startedAt; showMarkets(); }
}
async function verifySellerPrices(site, deadline, singleBatch = false) {
  if (marketStatus.get(site.name) === 'Veri erişimi sınırlı') return true;
  const queue = [...sellerPages.values()].filter(quote => quote.sourceSite === site.name && !checkedSellerPages.has(quote.productUrl))
    .sort((a,b) => (a.price ?? Infinity) - (b.price ?? Infinity));
  const run = searchRuns.get(site.name);
  let blocked = false;
  for (let index = 0; index < queue.length && !blocked && Date.now() < deadline; index += 3) {
    await Promise.all(queue.slice(index,index+3).map(async quote => {
      checkedSellerPages.add(quote.productUrl);
      try {
        const doc = await getDoc(quote.productUrl,deadline);
        const record = extractFetched(doc,quote.productUrl,{reference,expectedSeller:quote.sellerName,verifySize:quote.verifySize});
        if (!record || record.offerSellerVerified === false || !Compare.match(reference,record) ||
            Compare.clean(record.sellerName) !== Compare.clean(quote.sellerName) ||
            record.currency !== 'TRY' || !Compare.price(record.price)) {
          audit.errors.push({url:quote.productUrl,error:'Satıcı sayfasında güncel fiyat veya varyant doğrulanamadı'});
          return;
        }
        addRecord({...record,sellerQuotes:[],sellerLinks:[]},'Satıcı sayfası',quote.productUrl);
      } catch (error) {
        blocked ||= accessLimited(error);
        audit.errors.push({url:quote.productUrl,error:String(error)});
      }
    }));
    render();
    if (singleBatch) break;
  }
  if (run) run.sellersPending = queue.filter(quote => !checkedSellerPages.has(quote.productUrl)).length;
  if (blocked && !comparisonFinished) marketStatus.set(site.name,'Veri erişimi sınırlı');
  return blocked;
}
async function readOpenListings() {
  if (!api.tabs?.query || !api.tabs?.sendMessage) return;
  try {
    const tabs = await api.tabs.query({url:Sites.all.map(site => 'https://*.' + site.domain.slice(4) + '/*')});
    for (const tab of tabs) {
      if (comparisonFinished) return;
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
async function readAuthorizedCatalog(deadline) {
  const keys = ['title','brand','model','mpn','gtin','category','variantAttributes','dynamicAttributes'];
  const identity = Object.fromEntries(keys.map(key => [key,reference[key]]));
  try {
    const response = await fetch('https://127.0.0.1:8787/catalog/search',{
      method:'POST',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(Math.max(1,Math.min(8000,deadline-Date.now()))),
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
    render();

    if (!Compare.supportsComparison(reference)) {
      status('Karşılaştırma için ürün türü belirlenemedi.');
      return;
    }
    if (!Compare.hasRequiredVariant(reference)) {
      const labels = {size:'numara',color:'renk',storage:'depolama kapasitesi',amount:'miktar',pack:'paket adedi',type:'ürün türü'};
      const missing = Compare.missingVariantFields(reference).map(key => labels[key] ?? key);
      status('Doğrulanamayan ürün bilgisi: ' + missing.join(', ') + '. Ürün sayfasında ilgili seçeneği belirleyip tekrar karşılaştırın.');
      return;
    }
    const query = reference.title.replace(/\([^)]*(?:garantili|garanti)[^)]*\)/gi,'').trim();
    status('Pazaryerlerindeki adaylar inceleniyor…');
    const deadline = Date.now() + 55000;
    const signal = AbortSignal.timeout(55000);
    const timeout = new Promise(resolve => signal.addEventListener('abort',resolve,{once:true}));
    const scan = async () => {
      await Promise.allSettled([...Sites.all.map(site => search(site,query.slice(0,140),deadline)),
        readOpenListings().then(render), readAuthorizedCatalog(deadline)]);
      if (Date.now() >= deadline) return;
      await Promise.allSettled(Sites.all.map(async site => {
        await verifySellerPrices(site,deadline);
        if (Date.now() < deadline && marketStatus.get(site.name) !== 'Veri erişimi sınırlı') await completeReview(site,deadline);
      }));
    };
    await Promise.race([scan(),timeout]);
    comparisonFinished = true;
    if (signal.aborted || Date.now() >= deadline) {
      for (const [name,state] of marketStatus) {
        if (state === 'Aranıyor' || searchRuns.get(name)?.sellersPending) marketStatus.set(name,'Süre doldu');
      }
      showMarkets(true);
    }
    const total = render(true);
    if (total > 1 && $('#recommendation')) $('#recommendation').hidden = false;
    const unavailable = Sites.all.filter(site => ['Süre doldu','Veri erişimi sınırlı','Bazı sayfalar okunamadı','Ağ veya veri hatası'].includes(marketStatus.get(site.name)));
    const searchNote = unavailable.length ? ' ' + unavailable.map(({name}) => {
      const count = searchRuns.get(name)?.detailsRead ?? 0;
      const state = marketStatus.get(name);
      return name + ' · ' + count + ' aday okundu · ' + (state === 'Veri erişimi sınırlı' ? 'erişim reddedildi' : state.toLocaleLowerCase('tr'));
    }).join(' | ') + '.' : '';
    status((reference.sourceSite === 'Trendyol' && !Compare.price(reference.price)
      ? 'Açık Trendyol ilanının satın alma fiyatı doğrulanamadı.'
      : total === 5 ? (searchNote ? 'En ucuz beş doğrulanmış teklif gösteriliyor.' : '') : total === 1 && recommendationShortlist[0]?.isReference ? 'Yalnızca açık sayfanın fiyatı doğrulandı. Alternatif teklif bulunamadı.'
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
