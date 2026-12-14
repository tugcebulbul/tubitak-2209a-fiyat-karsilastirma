'use strict';
const api = globalThis.browser ?? globalThis.chrome;
const $ = selector => document.querySelector(selector);
const queryParams = new URLSearchParams(location.search);
const embedded = queryParams.has('panel');
if (embedded) {
  const dismiss = () => window.parent.postMessage({type:'closePriceComparison'}, '*');
  $('#close').hidden = false;
  $('#close').onclick = dismiss;
  $('#minimize').hidden = false;
  $('#minimize').onclick = () => window.parent.postMessage({type:'minimizePriceComparison'}, '*');
  document.addEventListener('keydown', event => { if (event.key === 'Escape') dismiss(); });
}
const TRY = new Intl.NumberFormat('tr-TR', {style:'currency', currency:'TRY'});
const offers = [];
const possibleOffers = new Map();
const cache = new Map();
const fetchedPages = new WeakMap();
const extractFetched = (doc,url,options) => Sites.extract(doc,fetchedPages.get(doc) ?? url,options);
const sellerPages = new Map();
const checkedSellerPages = new Set();
let renderedSellerAttempts = 0;
let comparisonFinished = false;
let comparisonRunning = false;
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
const productDetails = ['productRating','reviewCount','imageUrl'];
const sellerDetails = ['sellerName','sellerRating'];
function fillMissingDetails(target, source, fields, sourcePage = source.productUrl) {
  for (const field of fields) {
    if (target[field] != null || source[field] == null) continue;
    target[field] = source[field];
    target.fieldSource ??= {};
    target.fieldSource[field] = source.fieldSource?.[field] ?? sourcePage;
  }
}
function offerDetails(offer) {
  const display = {...offer,fieldSource:{...offer.fieldSource}};
  const url = new URL(offer.productUrl);
  for (const source of offers) {
    if (source === offer || source.sourceSite !== offer.sourceSite) continue;
    const sameOffer = Compare.sameOffer(offer,source);
    if (sameOffer || (Sites.sameProductPage(url,new URL(source.productUrl)) && Compare.match(offer,source))) {
      fillMissingDetails(display,source,productDetails);
    }
    if (source.offerSellerVerified !== false && sameOffer &&
        (!offer.sellerName || Compare.clean(offer.sellerName) === Compare.clean(source.sellerName))) {
      fillMissingDetails(display,source,sellerDetails);
    }
  }
  return display;
}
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
  const possibleReason = Compare.possibleMatch(reference,record);
  if (possibleReason) {
    const key = Compare.offerId(record);
    const size = Compare.clean(Sites.sizeParameter(new URL(record.productUrl)));
    if (!possibleOffers.has(key) || (record.category === 'clothing' && size && size === Compare.clean(reference.variantAttributes?.size))) {
      possibleOffers.set(key,{record,reason:possibleReason});
    }
  }
  record.discovery = discovery;
  record.sourcePage = sourcePage;
  const {sellerQuotes = [], sellerLinks = [], ...fields} = record;
  if (Compare.match(reference,record)) {
    for (const lead of sellerLinks) {
      if (validProductLink({sourceSite:record.sourceSite,productUrl:lead.productUrl}) && !sellerPages.has(lead.productUrl)) {
        sellerPages.set(lead.productUrl,{sourceSite:record.sourceSite,...lead,
          readRenderedPage:discovery === 'Referans sayfa' && record.sourceSite === 'Trendyol'});
      }
    }
  }
  if (discovery === 'Referans sayfa' || record.offerSellerVerified !== false) offers.push(record);
  for (const quote of sellerQuotes) {
    if (!quote.sellerName || !validProductLink({sourceSite:record.sourceSite,productUrl:quote.productUrl}) ||
        new URL(quote.productUrl).pathname.replace(/\/$/,'') !== new URL(record.productUrl).pathname.replace(/\/$/,'')) continue;
    const sellerUrl = new URL(quote.productUrl);
    if (quote.directSellerLink && (sellerUrl.searchParams.has('merchantId') || sellerUrl.searchParams.has('magaza'))) {
      if (Compare.match(reference,record)) sellerPages.set(quote.productUrl,{...sellerPages.get(quote.productUrl),sourceSite:record.sourceSite,...quote});
      continue;
    }
    const fieldSource = {...fields.fieldSource};
    for (const key of ['price','rawPrice','sellerName','sellerRating','currency']) delete fieldSource[key];
    offers.push({...fields,sellerId:null,sourceOfferId:null,rawPrice:null,priceSelector:null,priceComparison:null,sellerRating:null,
      ...quote,priceIssue:null,fieldSource:{...fieldSource,...quote.fieldSource}});
  }
  return offers.length - before;
}
function renderReference() {
  const list = $('#reference-offer');
  list.replaceChildren();
  renderCard(list, {...offerDetails(reference), isReference:true});
}
function render(final = false) {
  if (comparisonFinished && !final) return recommendationShortlist.length;
  if (final) renderReference();
  const selected = Compare.supportsComparison(reference) && Compare.hasRequiredVariant(reference)
    ? Compare.top(reference,offers).map(offerDetails) : [];
  recommendationShortlist = selected;
  const list = $('#offers');
  list.replaceChildren();
  if (selected.length === 1 && selected[0].isReference) {
    if (final) add(list,'p','Aynı varyant için başka doğrulanmış teklif bulunamadı.');
  } else {
    for (const offer of selected) renderCard(list,offer);
  }
  $('#offers-section').hidden = !list.children.length;
  if (comparisonRunning && !final) {
    const alternatives = selected.filter(offer => !offer.isReference).length;
    status(alternatives ? alternatives + ' alternatif teklif doğrulandı. Arama sürüyor…' : 'Pazaryerlerindeki adaylar inceleniyor…');
  }
  const possibleList = $('#possible-offers');
  possibleList.replaceChildren();
  const checked = possibleOffers.size ? offers.filter(offer => !Compare.classify(reference,offer).reason) : [];
  for (const {record,reason} of possibleOffers.values()) {
    if (checked.some(offer => Compare.sameOffer(offer,record) ||
      (Sites.sameProductPage(new URL(offer.productUrl),new URL(record.productUrl)) &&
        offer.sellerName && Compare.clean(offer.sellerName) === Compare.clean(record.sellerName)))) continue;
    renderCard(possibleList,record,reason);
  }
  $('#possible-section').hidden = !possibleList.children.length;
  if ($('#diagnostics')?.open) $('#diagnostics-data').textContent = JSON.stringify(diagnostics(),null,2);
  return selected.length;
}
function renderCard(list, offer, possibleReason = null) {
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
    if (possibleReason) add(left,'p',possibleReason + '.','possible-reason');
    else add(left, 'strong', offer.currency === 'TRY' && Compare.price(offer.price) ? TRY.format(offer.price) : 'Fiyat · Bilgi mevcut değil', 'price');
    add(left, 'p', 'Satıcı · ' + (offer.sellerName ?? 'Bilgi mevcut değil'), 'seller-line');
    add(left, 'p', 'Satıcı puanı · ' + rating(offer.sellerRating), 'metric-line');
    add(left, 'p', 'Ürün puanı · ' + rating(offer.productRating), 'metric-line');
    add(left, 'p', 'Değerlendirme sayısı · ' + (offer.reviewCount ?? 'Bilgi mevcut değil'), 'metric-line');

}
async function getDoc(url, deadline = Infinity) {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new Error('Tarama süresi doldu');
  const cached = cache.get(url);
  if (cached && Date.now() - cached.at < 120000) return cached.doc;
  const entry = {url,startedAt:Date.now()};
  audit.requests.push(entry);
  const requested = new URL(url);
  const market = Sites.siteOf(requested)?.name;
  const product = Sites.sameProductPage(requested,requested);
  const followProductVariant = product && (market === 'Trendyol' ||
    (market === 'n11' && requested.searchParams.has('beden')));
  let response;
  try { response = await fetch(url,{credentials:'omit',redirect:followProductVariant ? 'follow' : 'error',cache:'no-store',signal:AbortSignal.timeout(Math.min(4500,remaining))}); }
  catch (error) {
    entry.error = error.name === 'TimeoutError' ? 'Zaman aşımı' : 'Ağ hatası';
    throw error;
  } finally { entry.durationMs = Date.now() - entry.startedAt; }
  const finalUrl = response.url ? new URL(response.url) : requested;
  if (followProductVariant && (!Sites.sameProductPage(requested,finalUrl) ||
      ['merchantId','magaza','v','beden','size','numara','variant','variantId','renk'].some(key => requested.searchParams.has(key) &&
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
async function completeReview(record, deadline) {
  if (!record || Date.now() >= deadline) return;
  const current = offerDetails(record);
  if (current.productRating && current.reviewCount != null) return;
  const page = Sites.reviewPage(record);
  if (!page) return;
  try {
    const review = Sites.reviewStats(await getDoc(page,deadline));
    if (comparisonFinished || Date.now() >= deadline) return;
    fillMissingDetails(record,review,['productRating','reviewCount'],page);
    if (record.productRating) record.ratingScale = record.productRating.scale;
  } catch { /* review page can be unavailable */ }
}
async function completeCard(record, deadline) {
  if (!record || Date.now() >= deadline) return;
  const displayed = offerDetails(record);
  const refresh = displayed.sellerName && displayed.sellerRating ? null : (async () => {
    try {
      const doc = await getDoc(record.productUrl,deadline);
      const detail = extractFetched(doc,record.productUrl,{reference,expectedSeller:record.sellerName});
      if (!detail || comparisonFinished || !Compare.match(record,detail)) return;
      fillMissingDetails(record,detail,productDetails);
      const sameSeller = record.sellerName
        ? Compare.clean(record.sellerName) === Compare.clean(detail.sellerName)
        : detail.productUrl === record.productUrl && record.price === detail.price;
      if (sameSeller && detail.offerSellerVerified !== false) fillMissingDetails(record,detail,sellerDetails);
    } catch { /* the public product page can be unavailable */ }
  })();
  await Promise.all([refresh,completeReview(record,deadline)]);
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
    return [series || label,variant.type === 'sampuan' ? 'şampuan' : variant.type,amount,count].filter(Boolean).join(' ');
  }
  if (product.category === 'clothing' && !model) {
    const words = Compare.clothingName(product)
      .replace(/\b(?:anti pilling|tuylenme yapmayan|soguk gecirmez|standart fit)\b/g,' ')
      .split(/\s+/).filter(Boolean).slice(-7);
    return [product.brand,...words,variant.color,variant.size].filter(Boolean).join(' ').slice(0,160);
  }
  if (variant.ledCount && variant.ledDimensions) {
    const dimensions = variant.ledDimensions.split(' ')[0].split('x').map(value => Number(value) / 1000).join('x');
    return [product.brand,variant.ledCount + ' LED perde',dimensions + ' m',
      variant.ledMount && variant.ledMount + ' askı'].filter(Boolean).join(' ');
  }
  return [label,variant.size,variant.color,variant.capacity,variant.dimensions,variant.resolution,variant.specifications,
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
    const series = Compare.seriesName(reference);
    const phoneFamily = reference.category === 'phone' && Compare.iphoneFamily(reference.title);
    const seriesLabel = [reference.brand,series].filter(Boolean).join(' ');
    const seriesQuery = series && featureQuery(reference,seriesLabel,null);
    const coloredQuery = attributes.color && !Compare.clean(query).includes(Compare.clean(attributes.color))
      ? query + ' ' + attributes.color : null;
    const queries = new Map();
    const shoe = reference.category === 'shoe';
    const clothingQuery = reference.category === 'clothing' && featureQuery(reference,query,null);
    const careQuery = reference.category === 'care' && [Compare.careIdentity(query,false).split(' ').slice(0,4).join(' '),
      attributes.type === 'sampuan' ? 'şampuan' : attributes.type,attributes.amount?.replace(/(ml|g)$/i,' $1'),
      Number(attributes.pack) > 1 ? attributes.pack + ' adet' : null].filter(Boolean).join(' ');
    for (const term of [barcode,reference.mpn,shoeModel,model && [reference.brand,model].filter(Boolean).join(' '),
      shoe && seriesLabel, shoe && query, shoe && series && [seriesLabel,attributes.color].filter(Boolean).join(' '),
      careQuery,clothingQuery,categoryQuery,seriesQuery,coloredQuery,query]) {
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
            if (Compare.match(reference,record) || Compare.possibleMatch(reference,record)) render();
          } else {
            incomplete = true;
            audit.errors.push({url:candidate,error:'Ürün kaydı çıkarılamadı'});
          }
          const selectedColor = reference.variantAttributes?.color;
          const candidateShoeModel = Compare.shoeCode(record);
          const sameShoe = shoeModel && shoeModel === candidateShoeModel || Compare.sameNamedShoe(reference,record);
          const shoeSize = sameShoe ? attributes.size : null;
          const clothingSize = Compare.sameClothingStyle(reference,record) ? attributes.size : null;
          const targetSize = shoeSize ?? clothingSize;
          const checkPhoneColor = site.name === 'n11' && selectedColor && record?.category === 'phone' &&
            Compare.colorName(record.variantAttributes.color) !== Compare.colorName(selectedColor) &&
            Compare.iphoneFamily(record.title) === Compare.iphoneFamily(reference.title) &&
            (phoneFamily || !record.variantAttributes.color);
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
          if (checkPhoneColor || (targetSize && record.variantAttributes.size !== targetSize)) {
            const option = Sites.links(doc,site,reference).find(input => {
              const variant = new URL(input), original = new URL(candidate);
              if (!Sites.sameProductPage(variant,original)) return false;
              if (checkPhoneColor) return Compare.colorName(variant.searchParams.get('renk')) === Compare.colorName(selectedColor);
              const size = Sites.sizeParameter(variant);
              return size && Compare.clean(size) === Compare.clean(targetSize);
            });
            let target = option ?? (targetSize ? Sites.hepsiburadaSizeLink(doc,candidate,targetSize) : null);
            if (!target && checkPhoneColor && phoneFamily) {
              const url = new URL(candidate);
              if (Compare.colorName(url.searchParams.get('renk')) !== Compare.colorName(selectedColor)) {
                url.searchParams.set('renk',Compare.colorName(selectedColor).replace(/ /g,'-'));
                target = url.href;
              }
            }
            if (!target && targetSize && (site.name === 'Trendyol' || site.name === 'n11')) {
              const url = new URL(candidate);
              const currentSize = Sites.sizeParameter(url);
              if (!currentSize || Compare.clean(currentSize) !== Compare.clean(targetSize)) {
                for (const key of ['v','beden','size','numara','variant','variantId']) url.searchParams.delete(key);
                const sizeKey = site.name === 'Trendyol' ? 'v' : clothingSize ? 'beden' : 'numara';
                url.searchParams.set(sizeKey,site.name === 'Trendyol' && clothingSize ? targetSize.toUpperCase()
                  : targetSize.replace(' ',site.name === 'Trendyol' ? '.' : '-'));
                target = url.href;
              }
            }
            if (target && !checked.has(target)) {
              await delay();
              if (blocked || checked.has(target) || Date.now() >= deadline) return;
              checked.add(target);
              pending.delete(target);
              run.candidateUrls.push(target);
              const exact = extractFetched(await getDoc(target, deadline),target,{reference,verifySize:!option || Boolean(clothingSize),verifyColor:Boolean(checkPhoneColor)});
              if (exact) { addRecord(exact,'Mağaza araması',target); count++; run.detailsRead++; render(); }
              else {
                incomplete = true;
                audit.errors.push({url:target,error:'Varyant kaydı çıkarılamadı'});
              }
            }
          }
        } catch (error) {
          audit.errors.push({url:candidate,error:String(error)});
          blocked ||= /HTTP 429/.test(String(error));
          incomplete = true;
        }
      }));
    }

    blocked = await verifySellerPrices(site,deadline,true);
    while (pages.length && !blocked && Date.now() < deadline) {
      const {url,term,depth} = pages.shift();
      if (visited.has(url)) continue;
      if (visited.size) await delay();
      visited.add(url);
      if (depth === 1) run.queries.push(term);
      try {
        const doc = await getDoc(url, deadline);
        const candidates = Sites.links(doc,site,reference,{searchResults:true}).filter(candidate => !checked.has(candidate));
        const merged = [...new Set([...candidates.slice(0,4),...pending,...candidates.slice(4)])];
        const hasShoeCode = url => Number(shoeModel && Compare.clean(new URL(url).pathname).split(' ').includes(shoeModel) || false);
        const prioritized = shoeModel ? merged.sort((a,b) => hasShoeCode(b) - hasShoeCode(a)) : merged;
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
    incomplete ||= run.sellerReadError === true;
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
        let record = extractFetched(doc,quote.productUrl,{reference,expectedSeller:quote.sellerName,verifySize:quote.verifySize});
        const valid = offer => offer && offer.offerSellerVerified !== false && Compare.match(reference,offer) &&
          Compare.clean(offer.sellerName) === Compare.clean(quote.sellerName) && offer.currency === 'TRY' && Compare.price(offer.price);
        if (!valid(record) && quote.readRenderedPage && api.runtime?.sendMessage && Date.now() + 5000 < deadline &&
            renderedSellerAttempts < 3) {
          renderedSellerAttempts++;
          const rendered = await api.runtime.sendMessage({type:'readRenderedTrendyolSeller',url:quote.productUrl});
          if (valid(rendered) && rendered.sourceSite === site.name && validProductLink(rendered)) {
            const actual = new URL(rendered.productUrl), expected = new URL(quote.productUrl);
            if (Sites.sameProductPage(actual,expected) && actual.searchParams.get('merchantId') === expected.searchParams.get('merchantId')) {
              record = {...rendered,visibleTab:true};
            }
          }
        }
        if (!valid(record)) {
          audit.errors.push({url:quote.productUrl,error:'Satıcı sayfasında güncel fiyat veya varyant doğrulanamadı'});
          return;
        }
        fillMissingDetails(record,quote,['sellerRating'],quote.productUrl);
        addRecord({...record,sellerQuotes:[],sellerLinks:[]},'Satıcı sayfası',quote.productUrl);
      } catch (error) {
        blocked ||= /HTTP 429/.test(String(error));
        if (run && !blocked) run.sellerReadError = true;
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
    await Promise.allSettled(tabs.map(async tab => {
      if (comparisonFinished || !tab.url || tab.id == null) return;
      try {
        const url = new URL(tab.url);
        const site = Sites.siteOf(url);
        if (!site?.product.test(url.pathname)) return;
        const offer = await api.tabs.sendMessage(tab.id,{type:'readProduct'},{frameId:0});
        if (!offer || offer.sourceSite !== site.name || (!Compare.match(reference,offer) && !Compare.possibleMatch(reference,offer))) return;
        if (offer.productUrl === reference.productUrl && Compare.clean(offer.sellerName) === Compare.clean(reference.sellerName) &&
            ![...productDetails,...sellerDetails].some(field => reference[field] == null && offer[field] != null)) return;
        addRecord({...offer,visibleTab:true},'Açık sekme');
        render();
      } catch { /* tab may have navigated or may need a refresh */ }
    }));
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
      if (!site || site.name !== offer.sourceSite || !site.product.test(url.pathname) || (Compare.classify(reference,offer).reason && !Compare.possibleMatch(reference,offer))) continue;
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
    void api.storage.local.remove(storageKey).catch(() => {});
    if (!reference) { status('Ürün sayfasından veya eklenti menüsünden karşılaştırmayı başlatın.'); return; }
    $('#reference').textContent = reference.title;
    renderReference();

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
    comparisonRunning = true;
    status('Pazaryerlerindeki adaylar inceleniyor…');
    if (document.visibilityState === 'visible') {
      // Give the reference card a paint before starting work on the offer list.
      await new Promise(resolve => {
        const fallback = setTimeout(resolve,100);
        requestAnimationFrame(() => {
          clearTimeout(fallback);
          setTimeout(resolve,0);
        });
      });
    }
    addRecord(reference,'Referans sayfa');
    render();
    const scanLimitMs = 55000;
    const deadline = Date.now() + scanLimitMs;
    const signal = AbortSignal.timeout(scanLimitMs);
    const timeout = new Promise(resolve => signal.addEventListener('abort',resolve,{once:true}));
    const scan = async () => {
      await Promise.allSettled([...Sites.all.map(site => search(site,query.slice(0,140),deadline)),
        readOpenListings(), readAuthorizedCatalog(deadline), completeCard(reference,deadline)]);
      if (Date.now() >= deadline) return;
      await Promise.allSettled(Sites.all.map(async site => {
        await verifySellerPrices(site,deadline);
        if (marketStatus.get(site.name) === 'Veri erişimi sınırlı') return;
        const [cheapest] = Compare.top(reference,offers.filter(offer => offer.sourceSite === site.name),1);
        const record = cheapest && offers.find(offer => Compare.sameOffer(offer,cheapest) && offer.price === cheapest.price);
        if (record !== reference) await completeCard(record,deadline);
      }));
    };
    await Promise.race([scan(),timeout]);
    comparisonRunning = false;
    comparisonFinished = true;
    if (signal.aborted || Date.now() >= deadline) {
      for (const [name,state] of marketStatus) {
        if (state === 'Aranıyor' || searchRuns.get(name)?.sellersPending) marketStatus.set(name,'Süre doldu');
      }
      showMarkets(true);
    }
    const total = render(true);
    if (total > 1) void runRecommendation();
    const unavailable = Sites.all.filter(site => ['Süre doldu','Veri erişimi sınırlı','Bazı sayfalar okunamadı','Ağ veya veri hatası'].includes(marketStatus.get(site.name)));
    const searchNote = unavailable.length ? ' ' + unavailable.map(({name}) => {
      const count = searchRuns.get(name)?.detailsRead ?? 0;
      const state = marketStatus.get(name);
      return name + ' · ' + count + ' aday okundu · ' + (state === 'Veri erişimi sınırlı' ? 'erişim reddedildi' : state.toLocaleLowerCase('tr'));
    }).join(' | ') + '.' : '';
    const possibleNote = $('#possible-offers').children.length ? ' Olası eşleşmeleri aşağıda görebilirsiniz.' : '';
    status((reference.sourceSite === 'Trendyol' && !Compare.price(reference.price)
      ? 'Açık Trendyol ilanının satın alma fiyatı doğrulanamadı.'
      : total === 5 ? (searchNote ? 'En ucuz beş doğrulanmış teklif gösteriliyor.' : '') : total === 1 && recommendationShortlist[0]?.isReference ? 'Yalnızca açık sayfanın fiyatı doğrulandı. Alternatif teklif bulunamadı.'
      : total ? 'Aynı varyant için ' + total + ' fiyat doğrulandı.' :
      'Aynı ürün ve varyant için fiyatı doğrulanan teklif bulunamadı.') + possibleNote + searchNote);
}
const recommendButton = $('#recommend');
function showRecommendation(result) {
  for (const row of $('#offers').children) {
    const body = row.lastElementChild;
    const heading = body?.querySelector('.eyeline');
    row.classList?.remove?.('ai-picked');
    heading?.querySelector('.ai-badge')?.remove();
    body?.querySelector('.ai-reason')?.remove();
    if (result && row.dataset.offerId === result.id) {
      row.classList?.add?.('ai-picked');
      add(heading,'span','AI Önerisi','ai-badge');
      add(body,'p',result.detail + (result.missing.length ? '. Eksik bilgiler: ' + result.missing.join(', ') : ''),'ai-reason');
    }
  }
}
async function runRecommendation() {
  if (recommendationShortlist.length < 2 || recommendButton.disabled) return;
  const message = $('#recommendation-message');
  const payload = Compare.recommendationPayload(recommendationShortlist);
  recommendButton.disabled = true;
  recommendButton.hidden = true;
  showRecommendation(null);
  message.textContent = 'Yapay zekâ önerisi hazırlanıyor…';
  try {
    const response = await fetch(globalThis.CompareRecommendationEndpoint ?? 'https://127.0.0.1:8787/recommend',{
      method:'POST',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(110000),
      headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)
    });
    if (!response.ok) {
      audit.recommendation = 'Öneri servisi HTTP ' + response.status;
      message.textContent = 'Yapay zekâ önerisi şu anda alınamadı.';
      return;
    }
    const result = Compare.recommendation(await response.json(),payload);
    audit.recommendation = result ? "Doğrulandı" : "Reddedildi";
    if (!result) {
      message.textContent = 'Öneri kaynak tekliflerle doğrulanamadı.';
      return;
    }
    showRecommendation(result);
    message.textContent = '';
  } catch {
    audit.recommendation = 'Öneri servisine erişilemedi';
    message.textContent = 'Yapay zekâ önerisi şu anda alınamadı.';
  } finally {
    recommendButton.disabled = false;
    recommendButton.hidden = !message.textContent;
    if ($('#diagnostics')?.open) $('#diagnostics-data').textContent = JSON.stringify(diagnostics(),null,2);
  }
}
if (recommendButton) recommendButton.onclick = runRecommendation;
start().catch(() => status('Karşılaştırma başlatılamadı.'));
