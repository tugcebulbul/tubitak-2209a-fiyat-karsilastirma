import {readFile} from 'node:fs/promises';
import '../extension/core.js';
import '../extension/adapters/trendyol.js';
import '../extension/adapters/hepsiburada.js';
import '../extension/adapters/n11.js';

function offerFromFeed(row, now, maxAge) {
  if (!row || typeof row.title !== 'string' || !row.title.trim() || typeof row.sellerName !== 'string' ||
      !row.sellerName.trim() || typeof row.price !== 'number' || !Compare.price(row.price) || row.currency !== 'TRY' ||
      row.available !== true || typeof row.collectedAt !== 'string') return null;
  const time = Date.parse(row.collectedAt);
  if (!Number.isFinite(time) || time > now || now - time > maxAge) return null;
  let url;
  try { url = new URL(row.productUrl); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !MarketAdapters.some(site => site.name === row.sourceSite && site.domain === url.hostname && site.product.test(url.pathname))) return null;
  for (const key of [...url.searchParams.keys()]) {
    if (!['merchantId','magaza','renk','beden','size','variant','variantId'].includes(key)) url.searchParams.delete(key);
  }
  url.hash = '';
  const rating = value => Number.isFinite(value?.value) && Number.isFinite(value?.scale) &&
    value.value > 0 && value.value <= value.scale ? {value:value.value,scale:value.scale} : null;
  const fields = ['title','sourceSite','sellerName','brand','model','mpn','gtin','sku','category','sellerId','sourceOfferId','imageUrl','collectedAt'];
  const offer = Object.fromEntries(fields.map(key => [key,typeof row[key] === 'string' ? row[key] : null]));
  const attributes = values => Object.fromEntries(Object.entries(values ?? {}).filter(([,value]) => typeof value === 'string'));
  Object.assign(offer,{productUrl:url.href,price:row.price,currency:'TRY',productRating:rating(row.productRating),
    sellerRating:rating(row.sellerRating),reviewCount:Number.isSafeInteger(row.reviewCount) && row.reviewCount >= 0 ? row.reviewCount : null,
    directSellerLink:row.directSellerLink === true,variantAttributes:attributes(row.variantAttributes),
    dynamicAttributes:attributes(row.dynamicAttributes)});
  offer.fieldSource = Object.fromEntries(Object.entries(offer).filter(([,value]) => value != null)
    .map(([key]) => [key,'Yetkili katalog']));
  return offer;
}

export async function searchCatalog(path, reference, now = Date.now()) {
  const feed = JSON.parse(await readFile(path,'utf8'));
  return catalogMatches(feed,reference,now);
}

function catalogMatches(feed,reference,now,market) {
  if (!Array.isArray(feed.offers)) throw new Error('Katalog teklif dizisi eksik.');
  return feed.offers.filter(row => !market || row?.sourceSite === market)
    .map(row => offerFromFeed(row,now,60 * 60 * 1000))
    .filter(offer => offer && Compare.match(reference,offer));
}

const sources = [['Trendyol','TRENDYOL'],['Hepsiburada','HEPSIBURADA'],['n11','N11']];
export async function searchAuthorized(reference, env = process.env, request = fetch) {
  const configured = sources.filter(([,key]) => env['COMPARE_'+key+'_FEED_URL']);
  const results = await Promise.all(configured.map(async ([site,key]) => {
    const status = {site,method:'Yetkili HTTPS katalog',accepted:0};
    try {
      const url = new URL(env['COMPARE_'+key+'_FEED_URL']);
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error();
      const token = env['COMPARE_'+key+'_FEED_TOKEN'];
      const response = await request(url,{redirect:'error',signal:AbortSignal.timeout(5000),
        headers:{Accept:'application/json',...(token ? {Authorization:'Bearer '+token} : {})}});
      status.http = response.status;
      if (!response.ok) { await response.body?.cancel(); return {status,offers:[]}; }
      if (!/^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? '')) {
        await response.body?.cancel(); throw new Error();
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > 10 * 1024 * 1024) throw new Error();
        chunks.push(chunk);
      }
      const feed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const offers = catalogMatches(feed,reference,Date.now(),site);
      status.records = feed.offers.length;
      status.accepted = offers.length;
      return {status,offers};
    } catch { return {status:{...status,error:'Katalog bağlantısı, biçimi veya boyutu geçersiz'},offers:[]}; }
  }));
  if (env.COMPARE_CATALOG_FILE) {
    const status = {method:'Yetkili yerel katalog',accepted:0};
    try {
      const offers = await searchCatalog(env.COMPARE_CATALOG_FILE,reference);
      results.push({status:{...status,accepted:offers.length},offers});
    } catch { results.push({status:{...status,error:'Yerel katalog okunamadı'},offers:[]}); }
  }
  return {sources:results.map(row => row.status),offers:results.flatMap(row => row.offers)};
}
