'use strict';
globalThis.Sites = (() => {
  const all = Object.freeze(globalThis.MarketAdapters);
  const siteOf = url => url.protocol === 'https:' && !url.port && !url.username && !url.password
    ? all.find(site => site.domain === url.hostname || site.domain.slice(4) === url.hostname) : null;
  function sameProductPage(a,b) {
    const site = siteOf(a);
    if (!site || site !== siteOf(b) || !site.product.test(a.pathname) || !site.product.test(b.pathname)) return false;
    if (site.name === 'Trendyol') return a.pathname.match(/-p-(\d+)\/?$/)?.[1] === b.pathname.match(/-p-(\d+)\/?$/)?.[1];
    return a.pathname.replace(/\/$/,'') === b.pathname.replace(/\/$/,'');
  }
  const text = (doc, selectors) => {
    for (const selector of selectors) {
      const node = doc.querySelector(selector);
      const value = (node?.getAttribute('content') ?? node?.textContent)?.trim();
      if (value) return value;
    }
    return null;
  };
  function products(doc) {
    const output = [];
    function visit(value, inherited = {}) {
      if (!value || typeof value !== 'object') return;
      const types = [value['@type']].flat();
      if (types.includes('Product')) output.push({...inherited,...value});
      if (types.includes('ProductGroup') && value.hasVariant) {
        const group = {name:value.name,brand:value.brand,image:value.image,mpn:value.mpn,aggregateRating:value.aggregateRating};
        for (const child of [value.hasVariant].flat()) visit(child,group);
      }
      for (const [key, child] of Object.entries(value)) {
        if (!['hasVariant','isVariantOf','itemReviewed'].includes(key)) visit(child);
      }
    }
    for (const script of doc.querySelectorAll('script[type="application/ld+json"],script[type="application/json"]')) {
      try { visit(JSON.parse(script.textContent)); } catch { /* malformed metadata */ }
    }
    return output;
  }
  function rating(raw, scale) {
    const value = Number(String(raw ?? '').replace(',', '.'));
    scale = Number(scale);
    return value > 0 && scale > 0 && value <= scale ? {value, scale} : null;
  }
  function sellerScoreFromText(raw, site) {
    const value = String(raw ?? '').trim();
    const percent = value.match(/^(?:%\s*)?(\d+(?:[.,]\d+)?)\s*(%)?$/);
    if (percent && (value.startsWith('%') || percent[2])) return rating(percent[1],100);
    const explicit = value.match(/^(\d+(?:[.,]\d+)?)\s*\/\s*(\d+)$/);
    if (explicit) return rating(explicit[1],explicit[2]);
    return /^\d+(?:[.,]\d+)?$/.test(value) && (site.name !== 'n11' || Number(value.replace(',', '.')) <= 10) ? rating(value,10) : null;
  }
  function purchaseArea(doc, cart) {
    const heading = doc.querySelector('h1');
    if (!heading || !cart || !(heading.compareDocumentPosition(cart) & 4)) return null;
    let root = heading.parentElement;
    while (root && !root.contains(cart)) root = root.parentElement;
    return root && !['BODY','HTML'].includes(root.tagName) ? {root,heading} : null;
  }
  function labeledOption(doc, cart, option, normalize, allowSibling = true) {
    const area = purchaseArea(doc,cart);
    const heading = area?.heading ?? doc.querySelector('h1');
    if (!heading || !cart) return null;
    const root = area?.root ?? doc;
    const sizes = new Set();
    for (const node of root.querySelectorAll('div,span,label,p,dt,strong,b,h2,h3,h4')) {
      if (!(heading.compareDocumentPosition(node) & 4) || !(node.compareDocumentPosition(cart) & 4) ||
          node.closest('[hidden],[aria-hidden="true"]')) continue;
      const label = node.textContent.trim().replace(/\s+/g,' ');
      if (label.length > 35) continue;
      const match = label.match(new RegExp('^(?:' + option + ')(?:\\s*:\\s*(.*)|\\s+(.+)|$)','i'));
      if (!match) continue;
      const size = normalize(match[1] || match[2] || (allowSibling ? node.nextElementSibling?.textContent : null));
      if (size) sizes.add(size);
    }
    return sizes.size === 1 ? [...sizes][0] : null;
  }
  function sizeParameter(url) {
    return url.searchParams.get('beden') ?? url.searchParams.get('size') ?? url.searchParams.get('numara') ??
      (siteOf(url)?.name === 'Trendyol' ? url.searchParams.get('v') : null);
  }
  function trendyolDropdownSize(doc,cart,normalize) {
    const area = cart ? purchaseArea(doc,cart) : null;
    const heading = area?.heading ?? doc.querySelector('h1');
    if (!heading) return null;
    const sizes = new Set();
    for (const control of (area?.root ?? doc).querySelectorAll('select,[role="combobox"],[aria-haspopup="listbox"],input[list]')) {
      if (!(heading.compareDocumentPosition(control) & 4) || (cart && !(control.compareDocumentPosition(cart) & 4)) ||
          control.closest('[hidden],[aria-hidden="true"],[disabled],[aria-disabled="true"]')) continue;
      const ariaLabel = control.getAttribute('aria-label');
      if (!cart && !/\b(beden|numara|size)\b/.test(Compare.clean(control.parentElement?.parentElement?.textContent ?? ariaLabel))) continue;
      const size = [control.selectedOptions?.[0]?.textContent, control.getAttribute('aria-valuetext'), control.value,
        control.getAttribute('value'), ariaLabel, control.getAttribute('aria-expanded') !== 'true' ? control.textContent : null]
        .map(normalize).find(Boolean);
      if (size) sizes.add(size);
    }
    return sizes.size === 1 ? [...sizes][0] : null;
  }
  function n11SelectedSize(doc,cart,normalize) {
    const area = purchaseArea(doc,cart);
    const heading = area?.heading ?? doc.querySelector('h1');
    if (!heading || !cart) return null;
    const sizes = new Set();
    for (const node of (area?.root ?? doc).querySelectorAll('button,[role="button"],label,div,span,strong,h2,h3,h4,.combined-area .sku-attributes-text')) {
      if (!(heading.compareDocumentPosition(node) & 4) || !(node.compareDocumentPosition(cart) & 4) ||
          node.closest('[hidden],[aria-hidden="true"],dialog,[role="dialog"]')) continue;
      const label = node.textContent.trim().replace(/\s+/g,' ');
      if (label.length > 60) continue;
      const current = node.matches?.('.combined-area .sku-attributes-text') ? label
        : /^(?:Ürün Seçenekleri\s*:?\s*)?(.+?)\s*Değiştir$/i.exec(label)?.[1];
      const size = current && normalize(current.replace(/\s*\(\s*\+\s*\d+\s+Seçenek\s*\)\s*$/i,''));
      if (size) sizes.add(size);
    }
    return sizes.size === 1 ? [...sizes][0] : null;
  }
  function n11MainSeller(doc,url) {
    const control = doc.querySelector('#ask-to-seller');
    for (let group = control?.parentElement, level = 0;
      group && !['BODY','HTML'].includes(group.tagName) && level < 5; group = group.parentElement,level++) {
      const stores = new Map();
      for (const link of group.querySelectorAll('a[href*="/magaza/"]')) {
        let address;
        try { address = new URL(link.getAttribute('href'),url); } catch { continue; }
        const slug = address.origin === url.origin && /^\/magaza\/([\w-]+)\/?$/i.exec(address.pathname)?.[1];
        const name = link.textContent.trim();
        const key = value => Compare.clean(value).replace(/ /g,'');
        if (slug && name && key(slug) === key(name)) {
          const site = siteOf(url);
          const badge = link.nextElementSibling?.textContent.trim();
          const knownScore = text(group,site.sellerScore);
          const score = sellerScoreFromText(knownScore ?? (/^(?:10|[0-9][.,]\d{1,2})$/.test(badge ?? '') ? badge : null),site);
          const previous = stores.get(slug);
          stores.set(slug,{slug,name,score:previous?.score ?? score});
        }
      }
      if (stores.size > 1) return null;
      if (stores.size === 1) {
        return stores.values().next().value;
      }
    }
    return null;
  }
  const shoeName = /\b(ayakkabi(?:si)?|shoe(?:s)?|sneaker(?:s)?|sandalet|bot|krampon|terlik|cizme|babet|loafer|makosen|espadril|stiletto|postal)\b/;
  const clothingName = /\b(tisort|gomlek|pantolon|ceket|elbise|abiye|nisanlik|sweatshirt)\b/;
  function variants(title, product, doc, url, cart) {
    const normalized = Compare.clean(title);
    const props = new Map(Object.entries(technicalAttributes(doc,product,{}).values));
    const selectedColor = labeledOption(doc,cart,'renk',value => {
      const label = Compare.colorName(value);
      return /^[a-z]+(?: [a-z]+){0,2}$/.test(label) ? label : null;
    }) ?? url.searchParams.get('renk') ?? text(doc, ['[itemprop="color"]','[data-testid="selected-color"]']);
    const colorValue = [selectedColor,product.color,props.get('renk')].map(Compare.clean)
      .find(value => value && !/^gorseldeki renk(?:ler)?$/.test(value)) ?? '';
    const titleColors = [...new Set((normalized.match(/\b(cam yesili|awesome graygreen|awesome gray green|cok renkli|multicolor|cosmic orange|kozmik turuncu|deep blue|abis|turuncu|glacier blue|buzul|glacier|gece yarisi|yildiz isigi|grafit|lavanta|turkuaz|krem|bakir|bronz|antrasit|haki|indigo|black|white|blue|silver|burgundy|burgonya|siyah|beyaz|mavi|gri|kirmizi|yesil|mor|gul kurusu|pudra|pembe|bej|bordo|ekru|fildisi|fusya|lila|vizon|sari|kahverengi|lacivert|gumus|altin|titanyum)\b/g) ?? []).map(Compare.colorName))];
    const titanium = value => value.match(/\btitanyum (siyah|beyaz|gri|mavi|gumus)\b/)?.[1] ??
      value.match(/\b(siyah|beyaz|gri|mavi|gumus) titanyum\b/)?.[1];
    const titaniumColor = titanium(colorValue || normalized);
    const color = titaniumColor ? 'titanyum ' + titaniumColor : Compare.colorName(colorValue) ||
      (titleColors.length === 1 ? titleColors[0] : null);
    const selectedSize = doc.querySelector('select[name="beden"] option:checked,select[name="size"] option:checked,[aria-label="Beden"] [aria-selected="true"],[aria-label="Beden"] [aria-checked="true"],[aria-label="Numara"] [aria-selected="true"],[data-testid="size-selector"] [aria-pressed="true"],[data-testid="size-selector"] [aria-selected="true"],[data-testid="size-selector"] [class*="selected" i],.sp-itm.selected');
    const validSize = value => {
      const fraction = String(value ?? '').trim().match(/^(\d{2})\s+([12])\s*\/\s*3$/);
      if (fraction) return fraction[1] + ' ' + fraction[2] + '/3';
      const label = Compare.clean(value).replace(/^beden\s+|\s+beden$/g,'');
      return /^(?:\d{1,3}(?: \d{1,2})?|x{0,4}[sml]|[2-6]xl|standart|tek beden)$/.test(label) ? label : null;
    };
    const titleSize = normalized.match(/\b(\d{2}|x{0,4}[sml]|[2-6]xl) beden\b|\bbeden (\d{2}|x{0,4}[sml]|[2-6]xl)\b/);
    const trendyol = siteOf(url)?.name === 'Trendyol';
    const n11 = siteOf(url)?.name === 'n11';
    const pageTitle = n11 && clothingName.test(normalized) ? Compare.clean(text(doc,['title'])) : '';
    const n11TitleSize = pageTitle && pageTitle === Compare.clean(product.name) && pageTitle.startsWith(normalized + ' ')
      ? pageTitle.slice(normalized.length + 1).match(/^(x{0,4}[sml]|[2-6]xl) fiyatlari ve ozellikleri$/)?.[1] : null;
    const selectedMarketSize = trendyol ? doc.querySelector(
      '.variant-item.selected:not([aria-disabled="true"]),.size-option.selected:not([aria-disabled="true"]),[data-testid="size-option"][aria-checked="true"]') : null;
    const sizeValue = validSize(selectedSize?.getAttribute('data-size') ?? selectedSize?.textContent) ??
      validSize(selectedMarketSize?.getAttribute('data-size') ?? selectedMarketSize?.textContent) ??
      (trendyol ? trendyolDropdownSize(doc,cart,validSize) : null) ??
      labeledOption(doc,cart,'beden|numara|ayakkabı numarası|ayakkabı numara',validSize,!trendyol) ??
      (n11 && cart ? n11SelectedSize(doc,cart,validSize) : null) ?? validSize(n11TitleSize) ??
      validSize(sizeParameter(url)) ?? validSize(product.size ?? props.get('numara') ?? props.get('ayakkabi numarasi') ?? props.get('beden')) ?? validSize(titleSize?.[1] ?? titleSize?.[2]);
    const storageText = String(props.get('dahili hafiza') ?? props.get('dahili depolama') ?? props.get('depolama kapasitesi') ?? props.get('dahili bellek') ?? title).replace(/\d+\s*GB\s*RAM/gi, '');
    const storageCandidates = [...Compare.clean(storageText).matchAll(/\b(\d+)\s*(gb|tb)\b/g)];
    const capacities = [...new Map(storageCandidates.filter(item => item[2] === 'tb' || Number(item[1]) >= 32)
      .map(item => [item[1] + item[2],item])).values()];
    const storage = capacities.length === 1 ? capacities[0] : null;
    const smallCapacities = storageCandidates.filter(item => item[2] === 'gb' && Number(item[1]) < 32);
    const ramProperty = props.get('ram') ?? props.get('ram kapasitesi') ?? props.get('ram bellek');
    const ram = Compare.clean(ramProperty).match(/^(\d+)\s*(?:gb(?:\s*ram)?)?$/);
    const care = normalized.match(/\b(sampuan(?:i)?|shampoo|sac kremi|dus jeli|dis macunu|deodorant)\b/) ??
      Compare.clean(props.get('urun tipi') ?? props.get('urun turu')).match(/^(sampuan(?:i)?|shampoo)$/);
    if (care) {
      const raw = title.toLocaleLowerCase('tr').replace(/×/g,'x');
      const units = {ml:'ml',lt:'ml',l:'ml',g:'g',gr:'g',kg:'g'};
      const amounts = value => [...String(value ?? '').toLocaleLowerCase('tr').replace(/×/g,'x')
        .matchAll(/(?<!\d)(\d+(?:[.,]\d+)?)\s*(ml|lt|l|gr|g|kg)(?=\b|x\s*\d)/g)]
        .map(([,size,unit]) => Number(size.replace(',','.')) * (['lt','l','kg'].includes(unit) ? 1000 : 1) + units[unit]);
      const measured = [...new Set([...amounts(raw),...amounts(props.get('hacim') ?? props.get('miktar') ?? props.get('net miktar'))])];
      const explicitPack = [...raw.matchAll(/(?:\b(\d+)\s*x\s*(?=\d)|(?:ml|lt|l|gr|g|kg)\s*x\s*(\d+)\b|\b(\d+)\s*['’]?\s*(?:li|lı|lu|lü|adet|paket)\b)/g)]
        .map(match => match[1] ?? match[2] ?? match[3]);
      const statedPack = String(props.get('paket adedi') ?? props.get('adet') ?? '').match(/^\s*(\d+)(?:\s*adet)?\s*$/i)?.[1];
      const counts = [...new Set([...explicitPack,...(statedPack ? [statedPack] : [])].map(Number))];
      const mixed = /\b(?:hediyeli|seti|set|karma|coklu|avantaj paketi)\b/.test(normalized) || /\+/.test(raw) ||
        new Set((normalized.match(/\b(sampuan(?:i)?|shampoo|sac kremi|dus jeli|dis macunu|deodorant)\b/g) ?? []).map(type => type === 'sampuani' || type === 'shampoo' ? 'sampuan' : type)).size > 1;
      const amount = !mixed && measured.length === 1 ? measured[0] : null;
      const pack = !amount ? null : counts.length === 1 && counts[0] > 0 ? String(counts[0]) : counts.length === 0 ? '1' : null;
      const refill = props.get('refill') ?? props.get('yedek dolum');
      const packaging = /\b(refill|yedek dolum|dolum poseti)\b/.test(normalized) || /^(evet|yes|true)$/i.test(refill ?? '');
      return ['care',{type:care[1] === 'sampuani' || care[1] === 'shampoo' ? 'sampuan' : care[1],amount,pack,...(packaging ? {packaging:'refill'} : {}),
        ...(colorValue ? {color:Compare.colorName(colorValue)} : {})}];
    }
    if (shoeName.test(normalized)) {
      const numMatch = normalized.match(/\b(\d{2}(?: \d)?)\s*numara\b/);
      const compoundColor = titleColors.length === 2 && (!color || titleColors.includes(color)) &&
        (normalized.includes(titleColors.join(' ')) || normalized.includes([...titleColors].reverse().join(' ')))
        ? titleColors.join(' ') : color;
      return ['shoe', {size:sizeValue || numMatch?.[1] || null, color:compoundColor}];
    }
    if (clothingName.test(normalized)) {
      const grayMelange = (!color || color === 'gri') && /\bgri melanj\b/.test(normalized);
      return ['clothing', {size:sizeValue || null, color:grayMelange ? 'gri melanj' : color}];
    }
    if (/\b(telefon|iphone|galaxy|redmi|pixel|poco|xiaomi|huawei|honor|oppo|vivo|realme|oneplus|nothing|tecno|infinix|casper|reeder|general mobile|nokia|omix|samsung)\b/.test(normalized) && !/\b(kilif|kapak|ekran koruyucu|uyumlu|sarj cihazi|aksesuar|tablet|laptop|bilgisayar|monitor|monitoru|televizyon|ssd|flash bellek|hafiza karti)\b/.test(normalized) && storage) {
      const navy = /\blacivert ?tas\b/;
      const phoneColor = Compare.iphoneFamily(title) && (navy.test(color) || (!color && navy.test(normalized))) ? 'lacivert' : color;
      return ['phone', {storage:String(Number(storage[1]) * (storage[2] === 'tb' ? 1024 : 1)) + 'gb', color:phoneColor,
        ram:ramProperty ? ram?.[1] ?? null : normalized.match(/\b(\d+)\s*gb\s*ram\b/)?.[1] ?? (smallCapacities.length === 1 ? smallCapacities[0][1] : null)}];
    }
    const packagingTitle = title.toLocaleLowerCase('tr').replace(/×/g,'x');
    const pack = normalized.match(/\b(\d+)\s*(?:li|lu|adet|paket)\b/)?.[1] ??
      packagingTitle.match(/\b(\d+)\s*x\s*\d+(?:[.,]\d+)?\s*(?:ml|lt|l|kg|gr|g)\b/)?.[1] ??
      packagingTitle.match(/\d\s*(?:ml|lt|l|kg|gr|g)\s*x\s*(\d+)\b/)?.[1];
    const curtainLed = Compare.curtainLedFeatures(title,props);
    const lightColor = curtainLed && normalized.match(/\b(gun isigi|sicak beyaz|soguk beyaz)\b/)?.[1];
    const measurements = Compare.titleMeasurements(title);
    if (curtainLed?.ledDimensions) measurements.delete('mm');
    const specifications = [...measurements.values()].flatMap(values => [...values]).sort().join(' ');
    const displayResolution = value => String(value ?? '').match(/\b(\d{3,5})\s*[x×]\s*(\d{3,5})\b/i)?.slice(1).join('x');
    const resolution = /\b(monitor|monitoru|televizyon)\b/.test(normalized)
      ? displayResolution(props.get('ekran cozunurlugu') ?? props.get('cozunurluk')) ?? displayResolution(title) : null;
    return ['general',{
      color:lightColor || color,size:sizeValue || null,dimensions:curtainLed?.ledDimensions ? null : props.get('boyut') ?? props.get('olcu') ?? null,
      capacity:props.get('kapasite') ?? null,pack:pack ?? props.get('paket adedi') ?? null,
      resolution:resolution ?? null,specifications:specifications || null,...curtainLed
    }];
  }
  function reviewSummary(doc) {
    const number = '(\\d+(?:[.,]\\d+)?)';
    const total = '(\\d[\\d. ]*)';
    const pattern = new RegExp('^(?:ürün puanı\\s*)?' + number + '\\s*[,·]?\\s+' + total + '\\s*değerlendirme\\b','i');
    const countPattern = /(?:^|\s)(\d[\d. ]*)\s*değerlendirme(?:\s|$)|^ürün değerlendirmeleri\s*\((\d[\d. ]*)\)/i;
    let knownCount;
    for (const node of doc.querySelectorAll('[aria-label*="değerlendirme" i],button,a,span,[role="tab"]')) {
      const label = node.getAttribute?.('aria-label') ?? node.textContent?.trim() ?? '';
      if (label.length > 95) continue;
      const combined = label.match(pattern);
      if (combined && rating(combined[1],5)) return {score:combined[1],count:combined[2]};
      const found = label.match(countPattern);
      if (!found) continue;
      const count = found[1] ?? found[2];
      knownCount ??= count;
      let nearby = node;
      for (let i = 0; nearby && i < 3; i++,nearby = nearby.parentElement) {
        const previous = nearby.previousElementSibling?.textContent.trim();
        if (previous && /^\d(?:[.,]\d{1,2})?$/.test(previous) && rating(previous,5)) return {score:previous,count};
        const text = nearby.textContent.trim().replace(/\s+/g,' ');
        const adjacent = text.length < 100 ? text.match(pattern) : null;
        if (adjacent && rating(adjacent[1],5)) return {score:adjacent[1],count:adjacent[2]};
      }
    }
    return {count:knownCount};
  }
  function reviewPage(record) {
    const url = new URL(record.productUrl);
    const site = siteOf(url);
    if (!site || !site.product.test(url.pathname)) return null;
    url.pathname = url.pathname.replace(/\/$/,'') + (site.name === 'Trendyol' ? '/yorumlar' : '-yorumlari');
    url.search = '';
    return url.href;
  }
  function count(raw) {
    const value = String(raw ?? '').trim();
    if (!/^\d+$|^\d{1,3}([. ]\d{3})+$/.test(value)) return null;
    const parsed = Number(value.replace(/[. ]/g,''));
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  function reviewStats(doc) {
    const summary = reviewSummary(doc);
    return {productRating:rating(summary.score,5),reviewCount:count(summary.count)};
  }
  function sellerQuotes(doc, product, url, site) {
    const quotes = [];
    const base = new URL(url.origin + url.pathname);
    const variantColor = url.searchParams.get('renk');
    for (const key of ['renk','beden','size','numara','v','variant','variantId']) if (url.searchParams.has(key)) base.searchParams.set(key,url.searchParams.get(key));
    function add(name, price, score, source, link, sellerId = null, sourceOfferId = null, rawPrice = price) {
      if (typeof name !== 'string' || !name.trim() || !Compare.price(price)) return;
      quotes.push({sellerName:name.trim(),price:Compare.price(price),rawPrice:String(rawPrice),currency:'TRY',sellerRating:score,
        productUrl:link ?? base.href,sellerId,sourceOfferId,directSellerLink:Boolean(link),
        fieldSource:{price:source,sellerName:source,...(score ? {sellerRating:source} : {})}});
    }
    const flatten = (items,currency) => [items].flat().filter(Boolean).flatMap(item =>
      /AggregateOffer/i.test(String(item['@type'])) ? flatten(item.offers,item.priceCurrency ?? currency) :
        [{...item,priceCurrency:item.priceCurrency ?? currency}]);
    const supplied = flatten(product.offers);
    for (const item of supplied) {
      if (!item || /AggregateOffer|OutOfStock|SoldOut|Discontinued|PreOrder/i.test(String(item['@type']) + String(item.availability))) continue;
      const spec = item.priceSpecification;
      const raw = item.price ?? (spec && !spec.unitCode && !spec.priceType ? spec.price : null);
      const currency = item.priceCurrency ?? spec?.priceCurrency;
      if (!/^(TRY|TL)$/i.test(String(currency))) continue;
      let link;
      if (item.url) {
        try {
          const candidate = new URL(item.url,url);
          if (siteOf(candidate) !== site || candidate.pathname.replace(/\/$/,'') !== base.pathname.replace(/\/$/,'')) continue;
          const color = candidate.searchParams.get('renk');
          if (color && (!variantColor || Compare.clean(color) !== Compare.clean(variantColor))) continue;
          if (['beden','size','numara','v','variant','variantId'].some(key => candidate.searchParams.has(key) &&
            candidate.searchParams.get(key) !== url.searchParams.get(key))) continue;
          for (const key of ['merchantId','magaza']) if (candidate.searchParams.has(key)) {
            link ??= new URL(base);
            link.searchParams.set(key,candidate.searchParams.get(key));
          }
        } catch { continue; }
      }
      const seller = item.seller;
      const structuredPrice = /^\d+(?:\.\d{1,2})?$/.test(String(raw)) ? Number(raw) : raw;
      add(typeof seller === 'string' ? seller : seller?.name, structuredPrice,
        rating(seller?.aggregateRating?.ratingValue,seller?.aggregateRating?.bestRating), 'JSON-LD · satıcı teklifi',link?.href,
        seller?.identifier?.value ?? (typeof seller?.identifier === 'string' ? seller.identifier : null),
        item.identifier?.value ?? (typeof item.identifier === 'string' ? item.identifier : null),raw);
    }
    const headings = [...doc.querySelectorAll('h2,h3,h4,[role="heading"],div,span,p,strong')].filter(node => {
      if (node.children.length && !node.matches('h2,h3,h4,[role="heading"]')) return false;
      const label = Compare.clean(node.textContent);
      return /^(urunun )?diger (saticilari|magazalar|saticilar)( \d+)?$/.test(label) ||
        (site.name === 'Trendyol' && label === Compare.clean(product.name) + ' fiyatlari');
    });
    for (const heading of headings) {
      let section = heading.parentElement;
      for (let level = 0; section && level < 3 && section.tagName !== 'BODY'; level++, section = section.parentElement) {
        const anchors = [...section.querySelectorAll('a[href]')];
        const leaf = [...section.querySelectorAll('div,span,p,strong,b,ins')].filter(node =>
          !node.children.length && /^\d[\d., ]*\s*(?:TL|₺)$/i.test(node.textContent.trim()));
        for (const node of [...anchors,...leaf]) {
          let card = node;
          for (let depth = 0; card && card !== section && depth < 5; depth++,card = card.parentElement) {
            const content = card.textContent.trim();
            const priceNodes = [...new Set([card,...card.querySelectorAll('div,span,p,strong,b,ins')])].filter(node => !node.children.length &&
              !node.closest('del,s,strike,[hidden],[aria-hidden="true"],[class*="old-price" i],[class*="oldPrice" i],[class*="original-price" i]') &&
              !node.ownerDocument?.defaultView?.getComputedStyle?.(node)?.textDecorationLine?.includes('line-through') &&
              /^\d[\d.,\s]*\s*(?:TL|₺)$/i.test(node.textContent.trim()) && Compare.price(node.textContent));
            const amounts = [...new Set(priceNodes.map(node => node.textContent.trim()))];
            const names = card.querySelectorAll('a[href*="/magaza/"],a[href*="/satici/"],a[href*="/store/"],a[href*="/magaza-"],a[href*="-m-"],[data-testid="merchant-name"],[data-test-id="merchant-name"],.sellerName,.seller-name,.merchant-name,.seller-name-text,[class*="merchantName" i],[class*="sellerName" i]');
            if (amounts.length !== 1 || /\b(sepette|taksit|kupon|kuponla|stokta yok|kazanc|pesin|aylik|kargo bedava|ek indirim|plus ile|premium)\b/i.test(Compare.clean(content))) continue;
            let merchantLink;
            let conflictingProductLink = false;
            for (const anchor of [card,...card.querySelectorAll('a[href]')]) {
              const href = anchor.getAttribute?.('href');
              if (!href) continue;
              try {
                const target = new URL(href,url);
                if (siteOf(target) === site && site.product.test(target.pathname) &&
                    target.pathname.replace(/\/$/,'') !== url.pathname.replace(/\/$/,'')) {
                  conflictingProductLink = true;
                  break;
                }
                if (siteOf(target) !== site || target.pathname !== url.pathname ||
                    !['merchantId','magaza'].some(key => target.searchParams.has(key))) continue;
                const color = target.searchParams.get('renk');
                if (color && (!variantColor || Compare.clean(color) !== Compare.clean(variantColor))) continue;
                if (['beden','size','numara','v','variant','variantId'].some(key => target.searchParams.has(key) &&
                  target.searchParams.get(key) !== url.searchParams.get(key))) continue;
                const safe = new URL(base);
                for (const key of ['merchantId','magaza']) if (target.searchParams.has(key)) safe.searchParams.set(key,target.searchParams.get(key));
                merchantLink = safe.href;
                break;
              } catch { /* malformed link */ }
            }
            const labels = [...names].map(entry => entry.textContent.trim()).filter(Boolean);
            const name = labels[0];
            if (conflictingProductLink || new Set(labels.map(Compare.clean)).size > 1) continue;
            if (!name || name.length > 80 || Compare.clean(name) === Compare.clean(product.name)) continue;
            const score = sellerScoreFromText(text(card,site.sellerScore.concat(['.merchant-rating','.seller-score','[class*="merchantRating" i]','[class*="sellerRating" i]'])),site);
            add(name,amounts[0],score,'DOM · diğer satıcılar',merchantLink);
            break;
          }
        }
        if (quotes.some(quote => quote.fieldSource.price === 'DOM · diğer satıcılar')) break;
      }
    }
    return quotes;
  }
  function trendyolSellerLinks(doc,url,category,attributes) {
    const sellers = new Map();
    for (const anchor of doc.querySelectorAll('a[href*="merchantId="]')) {
      try {
        const target = new URL(anchor.getAttribute('href'),url);
        const id = target.searchParams.get('merchantId');
        if (siteOf(target) !== siteOf(url) || target.pathname !== url.pathname || !/^\d+$/.test(id ?? '') ||
            id === url.searchParams.get('merchantId')) continue;
        const store = [...anchor.querySelectorAll('a[href]')].find(link => {
          const address = new URL(link.getAttribute('href'),url);
          return siteOf(address) === siteOf(url) && ((address.pathname === '/sr' && address.searchParams.get('mid') === id) ||
            (address.pathname.startsWith('/magaza/') && address.pathname.endsWith('-m-' + id)));
        });
        const sellerName = store?.textContent.trim();
        if (!sellerName) continue;
        const size = sizeParameter(target);
        if (category === 'shoe' && size && Compare.clean(size) !== Compare.clean(attributes.size)) continue;
        const productUrl = new URL(target.origin + target.pathname);
        for (const key of ['boutiqueId','merchantId','sav','v','renk','beden','size','numara','variant','variantId']) {
          if (target.searchParams.has(key)) productUrl.searchParams.set(key,target.searchParams.get(key));
        }
        if (category === 'shoe' && attributes.size && !size) productUrl.searchParams.set('v',attributes.size.replace(' ','.'));
        if (!sellers.has(id)) sellers.set(id,{productUrl:productUrl.href,sellerName,verifySize:category === 'shoe' && !size});
      } catch { /* malformed merchant link */ }
    }
    return [...sellers.values()];
  }
  function trendyolMerchant(doc,url) {
    const merchantId = url.searchParams.get('merchantId');
    const storeLink = [...doc.querySelectorAll('a[href]')].find(anchor => {
      const href = anchor.getAttribute('href') ?? '';
      if (!href || !merchantId) return false;
      try {
        const store = new URL(href,url);
        return store.origin === url.origin && store.pathname.startsWith('/magaza/') &&
          (store.pathname.endsWith('-m-' + merchantId) || store.searchParams.get('merchantId') === merchantId);
      } catch { return false; }
    });
    if (!storeLink) return null;
    let scope = storeLink;
    for (let depth = 0; scope && depth < 4; depth++,scope = scope.parentElement) {
      const name = text(scope,['.seller-name-text','.merchant-name','[data-testid="merchant-name"]','[data-testid="seller-name"]']);
      const rawScore = text(scope,siteOf(url).sellerScore);
      if (rawScore) return {name:name ?? storeLink.textContent.trim(),score:rating(rawScore,10)};
      if (name && depth === 3) return {name,score:null};
    }
    const label = storeLink.textContent.trim();
    return label && !/^(magazaya git|magazayi gor|magazayi ziyaret et)$/.test(Compare.clean(label))
      ? {name:label,score:null} : null;
  }
  const otherSellerHeading = /^(?:urunun )?diger (?:saticilar|saticilari|magazalar)(?: \d+)?$/;
  function inOtherSellerBlock(node,site) {
    if (site.name !== 'Hepsiburada') return false;
    if (node.closest?.('[data-test-id*="other-seller" i],[data-testid*="other-seller" i],[class*="other-seller" i],[class*="otherSeller" i]')) return true;
    for (let parent = node.parentElement, depth = 0; parent && depth < 7; parent = parent.parentElement,depth++) {
      if (parent.querySelector?.('h1,' + site.cart.join(','))) return false;
      const header = [...(parent.querySelectorAll?.('h2,h3,h4,div,span,p,strong,[role="heading"]') ?? [])]
        .find(element => otherSellerHeading.test(Compare.clean(element.textContent)));
      if (header && (header.compareDocumentPosition(node) & 4)) return true;
    }
    return false;
  }
  const savingsLabel = /^kazancimi gor\b/;
  function inSavingsLabel(node) {
    for (let parent = node, depth = 0; parent && depth < 6; parent = parent.parentElement,depth++) {
      const label = Compare.clean(parent.textContent);
      if (label.length <= 65 && savingsLabel.test(label)) return true;
    }
    return false;
  }
  function isInvalidPriceNode(node) {
    if (!node || inSavingsLabel(node)) return true;
    if (node.closest?.('del,s,strike,[hidden],[aria-hidden="true"],[class*="old-price" i],[class*="oldPrice" i],[class*="original-price" i],[style*="line-through" i]')) return true;
    const style = node.ownerDocument?.defaultView?.getComputedStyle?.(node);
    if (style?.visibility === 'hidden' || style?.textDecorationLine?.includes('line-through')) return true;
    const priceBox = node.closest?.('button.price,[data-testid="normal-price"],.campaign-price--variant-common-price,.price-wrapper,.finalPriceWrapper,[class*="installment" i],[class*="coupon" i],[class*="campaign" i]');
    return /\b(taksit|kupon|sepette|kazanc|pesin|aylik|plus ile|premium ile|indirim kodu)\b/.test(Compare.clean(priceBox?.textContent ?? node.textContent));
  }
  function inPurchaseColumn(node,cart,site) {
    if (site.name !== 'Hepsiburada' || !node.ownerDocument?.defaultView || !cart?.getBoundingClientRect) return true;
    const buy = cart.getBoundingClientRect();
    const candidate = node.getBoundingClientRect();
    return !buy.width || (candidate.width > 0 && candidate.left < buy.right && candidate.right > buy.left);
  }
  function hepsiburadaDiscountedPrice(doc,cart,site) {
    const area = cart ? purchaseArea(doc,cart) : null;
    if (!area) return null;
    const values = new Map();
    const conditional = text => /\b(kupon|kuponla|sepette|sepete|premium|plus|uyelere|kisiye|ozel)\b/.test(Compare.clean(text));
    const priceRow = /(\d[\d.,]*\s*TL)\s*(\d[\d.,]*\s*TL)\s*kazanc[ıi]m[ıi]\s*g[öo]r\s*(\d[\d.,]*\s*TL)/gi;
    for (const row of area.root.querySelectorAll('div,section')) {
      const label = (row.innerText || row.textContent).trim();
      if (label.length > 240 || conditional(label) || !inPurchaseColumn(row,cart,site) || inOtherSellerBlock(row,site)) continue;
      for (const [,current,previous,discount] of label.matchAll(priceRow)) {
        const sale = Compare.price(current), old = Compare.price(previous), off = Compare.price(discount);
        if (sale && old && off && sale !== off && Math.round((old-sale)*100) === Math.round(off*100)) values.set(sale,current);
      }
    }
    if (values.size) return values.size === 1 ? values.values().next().value : null;
    for (const savings of area.root.querySelectorAll('button,span,div')) {
      const label = Compare.clean(savings.textContent);
      const discountText = savings.textContent.match(/(\d[\d.,]*\s*(?:TL|₺))/i)?.[1];
      const discount = Compare.price(discountText);
      if (!savingsLabel.test(label) || label.length > 40 || !discount || !inPurchaseColumn(savings,cart,site)) continue;
      for (let row = savings.parentElement, depth = 0; row && depth < 5; row = row.parentElement,depth++) {
        if (conditional(row.textContent)) continue;
        const shown = new Map();
        const salePrices = new Set();
        for (const node of row.querySelectorAll('div,span,b,strong,ins')) {
          const amount = node.textContent.trim();
          const price = Compare.price(amount);
          const crossed = node.closest('del,s,strike,[class*="old-price" i],[class*="oldPrice" i],[style*="line-through" i]') ||
            node.ownerDocument?.defaultView?.getComputedStyle?.(node)?.textDecorationLine?.includes('line-through');
          if (!/^\d[\d.,\s]*(?:TL|₺)?$/i.test(amount) || !price || inSavingsLabel(node) ||
              !inPurchaseColumn(node,cart,site) || inOtherSellerBlock(node,site) ||
              node.closest('[hidden],[aria-hidden="true"]')) continue;
          const cents = Math.round(price * 100);
          shown.set(cents,amount);
          if (!crossed && /(?:TL|₺)$/i.test(amount)) salePrices.add(cents);
        }
        const centsOff = Math.round(discount * 100);
        const matching = [...salePrices].filter(cents => cents !== centsOff && shown.has(cents + centsOff));
        if (matching.length) {
          for (const cents of matching) values.set(cents/100,shown.get(cents));
          break;
        }
      }
    }
    return values.size === 1 ? values.values().next().value : null;
  }
  function activePurchase(doc, cart, site) {
    if (cart.closest?.('[disabled],[aria-disabled="true"]')) return null;
    const area = purchaseArea(doc,cart);
    const heading = area?.heading ?? doc.querySelector('h1');
    if (!heading || (!area && site.name !== 'Trendyol')) return null;
    const root = area?.root ?? doc;
    const inRange = node => (heading.compareDocumentPosition(node) & 4) && (node.compareDocumentPosition(cart) & 4) &&
      (!node.ownerDocument?.defaultView || node.getClientRects().length) && !node.closest('del,s,strike,[hidden],[aria-hidden="true"]');
    const otherSellers = [...root.querySelectorAll('h2,h3,h4,div,span,p,strong')].find(node => !node.children.length &&
      /^(?:urunun )?diger (?:saticilar|saticilari|magazalar)$/.test(Compare.clean(node.textContent)) && inRange(node));
    const mainArea = node => inRange(node) && (site.name === "Hepsiburada" || !otherSellers || (node.compareDocumentPosition(otherSellers) & 4));
    const usable = node => mainArea(node) && inPurchaseColumn(node,cart,site) && !inOtherSellerBlock(node,site) && !isInvalidPriceNode(node);
    const groups = site.prices.map(selector => ({selector,nodes:[...root.querySelectorAll(selector)]}));
    const first = groups.map(group => ({...group,nodes:group.nodes.filter(node => usable(node) && Compare.price(node.textContent))}))
      .find(group => group.nodes.length);
    const ambiguous = first && new Set(first.nodes.map(node => Compare.price(node.textContent))).size > 1;
    const explicit = !ambiguous && first?.nodes[0];
    const cartCampaign = site.name === 'Trendyol'
      ? trendyolCartCampaign(root,mainArea) : null;
    const plain = [...root.querySelectorAll('span,div,strong,b,p,ins')].filter(node =>
      /^\d[\d.,\s]*(?:TL|₺)$/i.test(node.textContent.trim()) && Compare.price(node.textContent) && usable(node));
    const uniquePlainPrice = new Set(plain.map(node => Compare.price(node.textContent))).size === 1;
    const rawPrice = cartCampaign ?? (!ambiguous && (explicit || (area && uniquePlainPrice ? plain[0] : null))?.textContent.trim());
    const anchor = [...root.querySelectorAll('a[href],'+site.seller.join(','))].find(node => {
      if (!mainArea(node) || !inPurchaseColumn(node,cart,site) || inOtherSellerBlock(node,site)) return false;
      const context = Compare.clean(node.parentElement?.textContent);
      return node.matches(site.seller.join(',')) || /^satici\b/.test(context);
    });
    const sellerName = anchor?.textContent.trim() ?? null;
    const sellerScope = anchor?.parentElement;
    const scoreText = (sellerScope?.querySelector ? text(sellerScope,site.sellerScore) : null) ??
      anchor?.nextElementSibling?.textContent.trim();
    const sellerRating = /^(?:10|[0-9][.,][0-9]{1,2})$/.test(scoreText ?? '') ? rating(scoreText,10) : null;
    return {price:Compare.price(rawPrice),rawPrice:rawPrice || null,sellerName,sellerRating,
      selector:cartCampaign ? 'Trendyol genel sepet indirimi' : explicit ? first.selector : null,
      ambiguous:!cartCampaign && Boolean(ambiguous)};
  }
  function trendyolCartCampaign(root, inPurchaseArea) {
    const matches = new Map();
    for (const row of root.querySelectorAll('.price-wrapper-container .campaign-price--variant-common-price')) {
      const label = (row.innerText || row.textContent || '').trim();
      if (label.length > 160 || !inPurchaseArea(row) ||
          /\b(kupon|plus|premium|ozel|uye|uyelere|taksit|koduyla|ikinci)\b/.test(Compare.clean(label))) continue;
      const campaign = label.match(/^\s*[^\p{L}\p{N}]*Sepette\s*%\s*(\d{1,2}(?:[.,]\d{1,2})?)\s*İndirim\s*Sepette\s*(\d[\d.,]*\s*TL)\s*(\d[\d.,]*\s*TL)\s*$/iu);
      if (!campaign) continue;
      const [,percent,current,previous] = campaign;
      const sale = Compare.price(current), base = Compare.price(previous);
      const rate = Number(percent.replace(',','.'));
      if (sale && base && rate && sale < base && Math.round(base * (100 - rate)) === Math.round(sale * 100)) {
        matches.set(sale,current);
      }
    }
    return matches.size === 1 ? matches.values().next().value : null;
  }
  function hepsiburadaPublicCartPrice(state) {
    const product = state?.productState?.product;
    const base = product?.prices?.[0]?.value;
    if (!product?.sku || !product.listingId || !product.merchant?.name || !Compare.price(base)) return null;

    const prices = new Set();
    for (const fragment of Object.values(state.voltranState?.fragmentsMap ?? {})) {
      const html = fragment?.html;
      if (typeof html !== 'string' || !html.includes('window.HERMES.YORUMLAR =') ||
          !html.includes('"non-segmented-price"')) continue;
      const json = html.match(/'STATE':\s*(\{[\s\S]*?\})\s*\}\s*\}\)\s*<\/script\s*>/i)?.[1];
      if (!json) continue;
      let selected;
      try { selected = JSON.parse(json).data?.selectedVariant; } catch { continue; }
      if (selected?.sku !== product.sku || !Array.isArray(selected.variantListing)) continue;
      for (const listing of selected.variantListing) {
        if (listing?.listingId !== product.listingId || listing.procurable !== true || listing.isBundle ||
            (listing.minimumPurchasableQuantity ?? 0) > 1 || listing.finalPriceOnSale !== base ||
            Compare.clean(listing.merchantName) !== Compare.clean(product.merchant.name) ||
            !Array.isArray(listing.minimumPrices)) continue;
        if (Array.isArray(listing.campaigns) && !listing.campaigns.length &&
            Array.isArray(listing.campaignIds) && !listing.campaignIds.length &&
            !listing.campaignText && listing.discountRateOnDisplay === 0) continue;
        for (const entry of listing.minimumPrices) {
          if (entry?.name === 'non-segmented-price') prices.add(entry.value);
        }
      }
    }
    const [price] = prices;
    return prices.size === 1 && typeof price === 'number' && Compare.price(price) && price < base ? price : null;
  }
  function hepsiburadaPageState(doc) {
    try { return JSON.parse(doc.querySelector('script[id="reduxStore"]')?.textContent ?? 'null'); }
    catch { return null; }
  }
  function hepsiburadaSizeLink(doc, input, size) {
    const url = new URL(input);
    if (siteOf(url)?.name !== 'Hepsiburada') return null;
    const product = hepsiburadaPageState(doc)?.productState?.product;
    if (!Array.isArray(product?.priceBaseVariantList)) return null;
    const group = product.priceBaseVariantList.find(item => /^(ayakkabi numarasi|numara|beden)$/.test(Compare.clean(item?.name)));
    if (!Array.isArray(group?.properties)) return null;
    const options = new Set(group.properties.filter(item => Compare.clean(item?.name) === Compare.clean(size) &&
      /^[a-z0-9]+$/i.test(item?.sku ?? '') && item.sku !== product.sku).map(item => item.sku));
    if (options.size !== 1) return null;
    url.pathname = url.pathname.replace(/-p(?:m)?-[a-z0-9]+\/?$/i,'-p-' + options.values().next().value);
    url.search = '';
    return url.href !== input ? url.href : null;
  }
  function hepsiburadaState(state,url,products,sku) {
    if (!state) return null;
    try {
      const product = state.productState?.product;
      if (!sku || sku.toLowerCase() !== String(product?.sku).toLowerCase() || product.isInStock !== true ||
          product.isProductLive === false || product.isBundle || product.isPreOrder) return null;
      const seller = product.merchant;
      const requested = url.searchParams.get('magaza');
      if (requested && ![seller?.id,seller?.urlPostfix,seller?.name].some(v => v && (v === requested || Compare.clean(v) === Compare.clean(requested)))) return null;
      const sameSku = products.filter(item => String(item.sku).toLowerCase() === sku.toLowerCase());
      const knownOffer = sameSku.flatMap(item => [item.offers].flat()).find(offer => offer?.priceCurrency === 'TRY');
      const current = product.prices?.[0];
      if (!seller?.name || !knownOffer || current?.currency !== 0 || !Compare.price(current.value) ||
          Compare.price(current.formattedPrice) !== current.value || Number(knownOffer.price) !== current.value) return null;
      const quotes = [];
      for (const item of Array.isArray(product.listings) ? product.listings : []) {
        const price = item.prices?.[0];
        const sellerId = item.merchantInfo?.urlPostfix ?? item.merchantId ?? item.merchantInfo?.id;
        if (item.isSalable !== true || item.isBundle || !sellerId || !item.merchantName || price?.currency !== 0 ||
            !Compare.price(price.value) || Compare.price(price.formattedPrice) !== price.value) continue;
        const link = new URL(url.origin + url.pathname);
        link.searchParams.set('magaza', item.merchantName.trim());
        const score = rating(item.merchantInfo?.ratingSummary?.lifetimeRating,10);
        const source = 'Hepsiburada · kayıtlı satıcı teklifi';
        quotes.push({sellerId,sourceOfferId:item.listingId ?? null,sellerName:item.merchantName,
          price:price.value,rawPrice:price.formattedPrice,currency:'TRY',sellerRating:score,productUrl:link.href,directSellerLink:true,
          fieldSource:{price:source,sellerName:source,...(score ? {sellerRating:source} : {})}});
      }
      const sizeGroup = Array.isArray(product.priceBaseVariantList) && product.priceBaseVariantList.find(group =>
        /^(ayakkabi numarasi|numara|beden)$/.test(Compare.clean(group?.name)));
      const selectedSize = Array.isArray(sizeGroup?.properties) && sizeGroup.properties.find(option =>
        option?.isSelected === true && option.sku === product.sku && option.name === sizeGroup.selectedValue);
      const cartPrice = state.publicCartPrice ?? hepsiburadaPublicCartPrice(state);
      return {price:current.value,rawPrice:current.formattedPrice,sellerName:seller.name,
        selectedSize:selectedSize?.name ?? null,
        publicCartPrice:typeof cartPrice === 'number' && Compare.price(cartPrice) && cartPrice < current.value ? cartPrice : null,
        sellerRating:rating(seller.ratingSummary?.lifetimeRating ?? seller.lifetimeRating,10),quotes};
    } catch { return null; }
  }
  function technicalAttributes(doc, product, variant) {
    const values = {};
    const sources = {};
    function add(label,value,source) {
      const key = Compare.clean(label);
      const raw = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
      if (!key || !raw || raw.length > 140 || raw === '-' || Object.hasOwn(values,key)) return;
      values[key] = raw;
      sources[key] = source;
    }
    for (const [key,value] of Object.entries(variant)) add(key,value,'Varyant');
    for (const item of Array.isArray(product.additionalProperty) ? product.additionalProperty : []) {
      add(item?.name,item?.value ?? item?.valueReference?.name,'JSON · özellik');
    }
    for (const row of doc.querySelectorAll?.('[data-testid="product-attributes"] tr, [data-test-id="product-attributes"] tr, [itemprop="additionalProperty"], #productDetailsTable tr, .product-properties tr') ?? []) {
      const cells = row.querySelectorAll?.('th,td');
      if (cells?.length === 2) add(cells[0].textContent,cells[1].textContent,'DOM · teknik özellik');
      else if (row.querySelector) add(text(row,['[itemprop="name"]']),text(row,['[itemprop="value"]']),'DOM · teknik özellik');
    }
    return {values,sources};
  }
  function descriptionShoeCode(doc,title,brand) {
    const family = Compare.clean(title).split(' ').filter(word => word.length >= 3 &&
      !Compare.clean(brand).split(' ').includes(word) && !/^(ayakkabisi?|kosu|spor|erkek|kadin|unisex|beyaz|siyah|shoes?)$/.test(word));
    if (!brand || !family.length) return null;
    const codes = new Set();
    for (const heading of doc.querySelectorAll('h2,h3,h4,[role="heading"]')) {
      if (Compare.clean(heading.textContent) !== 'urun aciklamasi') continue;
      const body = heading.nextElementSibling ?? heading.parentElement?.nextElementSibling;
      const value = body?.textContent?.trim() ?? '';
      const normalized = Compare.clean(value);
      if (!value || value.length > 3000 || !normalized.split(' ').includes(Compare.clean(brand)) ||
          !family.some(word => normalized.split(' ').includes(word))) continue;
      for (const token of normalized.match(/\b[a-z]{2}\d{4}\b/g) ?? []) codes.add(token);
    }
    return codes.size === 1 ? [...codes][0] : null;
  }
  function descriptionClothingCode(doc, product) {
    const codes = new Set();
    const descriptions = [product.description,...[...doc.querySelectorAll(
      '.productDescriptionContent,[itemprop="description"],[data-testid="product-description"],[data-test-id="product-description"]')]
      .map(node => node.textContent)];
    for (const description of descriptions) {
      if (typeof description !== 'string' || description.length > 3500) continue;
      for (const [,code] of description.matchAll(/(?<![\p{L}\p{N}])(?:ürün|üretici model)\s+kodu\s*:\s*([a-z0-9-]{5,32})(?![a-z0-9-])/giu)) {
        if (/[a-z]/i.test(code) && /\d/.test(code)) codes.add(code.toUpperCase());
      }
    }
    return codes.size === 1 ? [...codes][0] : null;
  }
  function extract(doc, input, {cart, reference, verifySize = false, verifyColor = false, expectedSeller} = {}) {
    const url = new URL(input), site = siteOf(url);
    if (!site || !site.product.test(url.pathname)) return null;
    const list = products(doc);
    const heading = text(doc, ['h1']);
    const hbState = site.name === 'Hepsiburada' ? hepsiburadaPageState(doc) : null;
    const hbProduct = hbState?.productState?.product;
    const hbCatalogId = url.pathname.match(/-pm-([a-z0-9]+)\/?$/i)?.[1];
    const hbCatalogSku = hbCatalogId && hbCatalogId.toLowerCase() === String(hbProduct?.productId).toLowerCase() &&
      /^[a-z0-9]+$/i.test(hbProduct?.sku ?? '') ? hbProduct.sku : null;
    const hbSku = hbCatalogSku ?? url.pathname.match(/-p-([a-z0-9]+)\/?$/i)?.[1];
    function belongsToPage(value) {
      try {
        const address = new URL(value,url);
        const sameCatalogVariant = hbCatalogSku && siteOf(address) === site &&
          address.pathname.match(/-p-([a-z0-9]+)\/?$/i)?.[1]?.toLowerCase() === hbCatalogSku.toLowerCase();
        return (sameProductPage(address,url) || sameCatalogVariant) &&
          !['merchantId','magaza','renk','beden','size','numara','v','variant','variantId'].some(key =>
            address.searchParams.has(key) && address.searchParams.get(key) !== url.searchParams.get(key));
      } catch { return false; }
    }
    const matching = list.filter(p => {
      return p.url && belongsToPage(p.url);
    });
    const skuMatches = site.name === 'Hepsiburada' && hbSku ? list.filter(p =>
      String(p.sku ?? '').toLowerCase() === hbSku.toLowerCase() && (!p.url || belongsToPage(p.url))) : [];
    const headingMatches = heading ? list.filter(item => !item.url && (Compare.clean(item.name) === Compare.clean(heading) || Compare.clean(item.name).startsWith(Compare.clean(heading) + ' '))) : [];
    const defaultProduct = skuMatches.length === 1 ? skuMatches[0] : matching.length === 1 ? matching[0] : headingMatches.length === 1 ? headingMatches[0]
      : list.length === 1 && !list[0].url && (!heading || Compare.similarity(list[0].name,heading) >= 0.8 || Compare.clean(list[0].name).startsWith(Compare.clean(heading) + ' ')) ? list[0] : {};
    const emptyDoc = {querySelector:() => null};
    const active = cart && heading ? variants(heading,defaultProduct,doc,url,cart) : null;
    const wanted = reference?.category === 'clothing' ? reference.variantAttributes : active?.[0] === 'clothing' ? active[1] : null;
    const targetProducts = wanted?.size && wanted.color ? list.filter(item => {
      if (!item.offers || !item.name || !(item.size || item.additionalProperty)) return false;
      const [category, candidate] = variants(item.name,item,emptyDoc,url);
      return category === 'clothing' && candidate.size === wanted.size && Compare.colorName(candidate.color) === Compare.colorName(wanted.color);
    }) : [];
    const selected = !cart && targetProducts.length === 1 ? targetProducts[0] : null;
    const p = selected ?? defaultProduct;
    const purchaseDoc = selected && !cart ? emptyDoc : doc;
    const candidateCart = !selected && !cart && reference?.category === 'clothing' ?
      [...doc.querySelectorAll(site.cart.join(',') + ',button,[role="button"]')].find(node =>
        !node.closest('fieldset[disabled],[disabled],[aria-disabled="true"]') &&
        /^(sepete ekle|sepete at)(?: son \d+ urun)?$/.test(Compare.clean(node.textContent))) : null;
    const purchaseCart = cart ?? candidateCart;
    let offer = p.offers;
    if (Array.isArray(offer)) offer = offer.length === 1 ? offer[0] : null;
    if (offer && /AggregateOffer|OutOfStock|SoldOut|Discontinued/i.test(String(offer['@type']) + String(offer.availability))) offer = null;
    if (offer?.url && !belongsToPage(offer.url)) offer = null;
    if (offer && offer.price == null && !Array.isArray(offer.priceSpecification)) {
      const spec = offer.priceSpecification;
      if (spec?.price != null && !spec.unitCode && !spec.priceType) offer = {...offer,price:spec.price,priceCurrency:offer.priceCurrency ?? spec.priceCurrency};
    }
    const title = (selected ? p.name : heading ?? p.name) ?? text(doc, ['meta[property="og:title"]']);
    if (typeof title !== 'string' || !title.trim()) return null;
    const fieldSource = {};
    let targetUrl = url;
    if (selected?.url) {
      try {
        const address = new URL(selected.url,url);
        if (siteOf(address) === site && site.product.test(address.pathname)) targetUrl = address;
      } catch { /* malformed variant URL */ }
    }
    const sourceUrl = new URL(targetUrl.origin + targetUrl.pathname);
    for (const key of ['boutiqueId','merchantId','magaza','renk','beden','size','numara','v','variant','variantId']) if (targetUrl.searchParams.has(key)) sourceUrl.searchParams.set(key, targetUrl.searchParams.get(key));
    if (site.name === 'Trendyol' && targetUrl.searchParams.get('sav') === 'true') {
      sourceUrl.searchParams.set('sav','true');
    }
    const record = {sourceSite:site.name, productUrl:sourceUrl.href,
      collectedAt:new Date().toISOString(), fieldSource};
    if (hbCatalogSku && targetUrl === url) record.verifiedCatalogSku = hbCatalogSku;
    function set(key, structured, visible = null, visibleSource = 'DOM') {
      record[key] = structured ?? visible;
      if (record[key] != null) fieldSource[key] = structured != null ? 'JSON-LD' : visibleSource;
    }
    set('title', heading === title ? null : p.name, title);
    const brandSlug = site.name === 'Trendyol' ? Compare.clean(url.pathname.split('/')[1]) : '';
    const brandFromPath = brandSlug && Compare.clean(title).startsWith(brandSlug + ' ') ? brandSlug : null;
    set('brand', typeof p.brand === 'string' ? p.brand : p.brand?.name,
      text(doc, ['[itemprop="brand"]','h1 a[href]','meta[property="product:brand"]']) ?? brandFromPath);
    if (reference?.brand && (!record.brand || Compare.clean(record.brand) !== Compare.clean(reference.brand)) &&
        new RegExp('(?:^|\\s)' + Compare.clean(reference.brand) + '(?:\\s|$)').test(Compare.clean(title))) {
      record.brand = reference.brand;
      fieldSource.brand = 'Ürün başlığı';
    }
    const specs = technicalAttributes(purchaseDoc,p,{}).values;
    const clothingTitle = clothingName.test(Compare.clean(title));
    const mpn = p.mpn ?? text(doc, ['[itemprop="mpn"]']) ?? specs['uretici model kodu'] ?? specs['uretici parca numarasi'];
    const clothingCode = clothingTitle && !mpn ? descriptionClothingCode(purchaseDoc,p) : null;
    const titleCode = title.match(/\b([A-Z]{1,4}\d{3,6}(?:-\d{2,4})?)\b/)?.[1] ?? null;
    const shoeTitle = shoeName.test(Compare.clean(title));
    const secondaryShoeCode = shoeTitle ? [p.name,text(doc,['meta[property="og:title"]']),url.pathname.replace(/-(?:p-|pm-)?[a-z\d]+\/?$/i,'').replace(/-/g,' ')]
      .map(value => Compare.shoeCode({category:'shoe',title:value})).find(Boolean) ??
      (/\badidas\b/.test(Compare.clean(record.brand ?? title)) ? String(p.description ?? '').match(/^\s*([A-Z]{2}\d{4})\s*\//i)?.[1] : null) ??
      descriptionShoeCode(doc,title,record.brand) : null;
    set('model', p.mpn ?? p.model?.name ?? (typeof p.model === 'string' ? p.model : null),
      mpn ?? clothingCode ?? titleCode ?? secondaryShoeCode ?? specs['model kodu'], mpn ? 'DOM' : 'Ürün sayfası');
    set('mpn', p.mpn, mpn ?? clothingCode, clothingCode ? 'Ürün açıklaması' : 'DOM');
    set('gtin', Compare.gtin(p.gtin ?? p.gtin13 ?? p.gtin14 ?? p.gtin12 ?? p.gtin8), Compare.gtin(text(doc, ['[itemprop^="gtin"]'])));
    set('sku', p.sku, text(doc, ['[itemprop="sku"]']));
    const selectedImage = site.name === 'Hepsiburada' ? purchaseDoc.querySelector('img[alt^="Seçili Renk "]') : null;
    let selectedPrice = null;
    let container = selectedImage?.parentElement;
    for (let level = 0; container && level < 4; level++, container = container.parentElement) {
      if (container.querySelectorAll('img').length !== 1) break;
      const amount = container.textContent.trim();
      if (/^\d[\d.,\s]*(?:TL|₺)$/i.test(amount) && Compare.price(amount)) { selectedPrice = amount; break; }
    }
    const priceCandidates = [...site.prices,'[itemprop="offers"] [itemprop="price"]'];
    const readPriceSelector = selector => {
      const allNodes = purchaseDoc.querySelectorAll ? [...purchaseDoc.querySelectorAll(selector)] : [];
      const fallback = !allNodes.length ? purchaseDoc.querySelector?.(selector) : null;
      const candidates = (allNodes.length ? allNodes : fallback ? [fallback] : [])
        .map(node => ({node,value:(node.getAttribute?.('content') ?? node.textContent)?.trim()}))
        .filter(entry => Compare.price(entry.value) && inPurchaseColumn(entry.node,purchaseCart,site) &&
          !inOtherSellerBlock(entry.node,site) && !isInvalidPriceNode(entry.node));
      const distinct = new Set(candidates.map(entry => Compare.price(entry.value)));
      return distinct.size === 1 ? {selector,value:candidates[0].value} : null;
    };
    const activePrice = priceCandidates.map(readPriceSelector).find(Boolean);
    const embeddedPurchase = site.name === 'Hepsiburada' && !selected ? hepsiburadaState(hbState,url,list,hbSku) : null;
    const merchant = site.name === 'Trendyol' && !selected ? trendyolMerchant(doc,url) : null;
    const requestedSeller = expectedSeller ?? (site.name === 'Hepsiburada' ? url.searchParams.get('magaza') : null);
    const matchingStoreLink = requestedSeller && site.name === 'Hepsiburada' &&
      [...purchaseDoc.querySelectorAll('a[href*="/magaza/"]')].find(anchor => {
        const sellerPath = anchor.getAttribute('href')?.match(/\/magaza\/([^/?#]+)\/?(?:[?#]|$)/i)?.[1];
        return sellerPath && Compare.clean(sellerPath) === Compare.clean(requestedSeller) &&
          Compare.clean(anchor.textContent) === Compare.clean(requestedSeller);
      });
    const listedSeller = text(purchaseDoc,site.seller) ?? matchingStoreLink?.textContent?.trim();
    const priceCart = purchaseCart ?? (requestedSeller ? purchaseDoc.querySelector(site.cart.join(',')) : null) ??
      (merchant && !selected ? [...purchaseDoc.querySelectorAll('button,[role="button"]')].find(node =>
        !node.closest('[disabled],[aria-disabled="true"],[hidden]') &&
        /^(sepete ekle|sepete at)(?: son \d+ urun)?(?: sepete eklendi)?$/.test(Compare.clean(node.textContent))) : null);
    const visiblePurchase = priceCart ? activePurchase(doc,priceCart,site) : null;
    const observedSeller = visiblePurchase?.sellerName ?? embeddedPurchase?.sellerName ?? merchant?.name ?? listedSeller;
    const sellerAgrees = requestedSeller && observedSeller && Compare.clean(requestedSeller) === Compare.clean(observedSeller);
    const confirmedDiscount = site.name === 'Hepsiburada' && observedSeller && (!requestedSeller || sellerAgrees)
      ? hepsiburadaDiscountedPrice(doc,priceCart,site) : null;
    const selectedAmount = confirmedDiscount ?? (site.name === 'Hepsiburada' && sellerAgrees ? selectedPrice : null);
    const currentAmount = selectedAmount ?? activePrice?.value;
    const activeSale = (confirmedDiscount || sellerAgrees) && currentAmount &&
      (selectedAmount || (!visiblePurchase?.ambiguous && !visiblePurchase?.price))
      ? {rawPrice:currentAmount,sellerName:observedSeller,
        sellerRating:embeddedPurchase?.sellerRating ?? sellerScoreFromText(text(purchaseDoc,site.sellerScore),site)} : null;
    const publicCartPrice = embeddedPurchase?.publicCartPrice;
    const usePublicCartPrice = publicCartPrice && (!requestedSeller || sellerAgrees) &&
      Compare.clean(observedSeller) === Compare.clean(embeddedPurchase.sellerName) &&
      (!visiblePurchase?.price || [embeddedPurchase.price,publicCartPrice].includes(visiblePurchase.price));
    const campaignPurchase = usePublicCartPrice ? {...embeddedPurchase,
      rawPrice:publicCartPrice.toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2}) + ' TL'} : null;
    const openPurchase = campaignPurchase ?? (activeSale && selectedAmount ? activeSale : visiblePurchase?.price ? {...visiblePurchase,sellerName:visiblePurchase.sellerName ?? (sellerAgrees || merchant ? observedSeller : null)}
      : visiblePurchase?.ambiguous ? null : activeSale ?? embeddedPurchase);
    const liveTrendyol = Boolean(cart && site.name === 'Trendyol');
    if (liveTrendyol) record.liveTrendyol = true;
    const domPrice = openPurchase?.rawPrice ?? (purchaseCart ? null : activePrice?.value ?? selectedPrice);
    const metaPrice = text(purchaseDoc, ['meta[property="product:price:amount"]','meta[itemprop="price"]']);
    const currencyCode = value => {
      const code = String(value ?? '').trim().toUpperCase();
      return code === 'TL' || code === '₺' ? 'TRY' : /^[A-Z]{3}$/.test(code) ? code : null;
    };
    const offerCurrency = currencyCode(offer?.priceCurrency);
    const explicitCurrency = currencyCode(text(purchaseDoc, ['[itemprop="priceCurrency"]','meta[property="product:price:currency"]']));
    const domCurrency = /₺|(?:TL|TRY)\s*$/i.test(domPrice ?? '') ? 'TRY' : explicitCurrency ?? offerCurrency ??
      (site.name === 'Hepsiburada' && domPrice ? 'TRY' : null);
    const structuredPrice = offerCurrency && (/^\d+(?:\.\d{1,2})?$/.test(String(offer.price))
      ? Compare.price(Number(offer.price)) : Compare.price(offer.price));
    const domValue = domCurrency && Compare.price(domPrice);
    const sourceOffers = Array.isArray(p.offers) ? p.offers : [p.offers];
    const invalidAvailability = !openPurchase && sourceOffers.length === 1 && /OutOfStock|SoldOut|Discontinued/i.test(String(sourceOffers[0]?.availability));
    const useStructured = (!purchaseCart || (!visiblePurchase?.price && !visiblePurchase?.ambiguous)) && !openPurchase && structuredPrice && (!domValue || (domValue === structuredPrice && domCurrency === offerCurrency));
    const sameCurrency = domCurrency === offerCurrency;
    const useDom = domValue && (Boolean(openPurchase) || !structuredPrice || (domValue === structuredPrice && sameCurrency));
    const useMeta = !purchaseCart && !domValue && !structuredPrice && sourceOffers.length <= 1 && explicitCurrency && Compare.price(metaPrice);
    set('price', !invalidAvailability && useStructured ? structuredPrice : null, !invalidAvailability && (useDom ? domValue : useMeta || null) || null, campaignPurchase ? 'Hepsiburada · genel sepet fiyatı' : visiblePurchase?.price || activeSale ? (cart ? 'DOM · açık sayfa ana fiyatı' : 'DOM · satın alma alanı') : embeddedPurchase ? 'Hepsiburada · sayfa verisi + JSON-LD' : 'DOM');
    set('rawPrice', !invalidAvailability && useStructured ? String(offer.price) : null, !invalidAvailability ? (useDom ? domPrice : useMeta ? metaPrice : null) : null);
    record.priceSelector = campaignPurchase ? 'Hepsiburada · non-segmented-price' : activeSale && selectedAmount ? (confirmedDiscount ? 'Hepsiburada · indirimli ana fiyat' : 'img[alt^="Seçili Renk "]') :
      visiblePurchase?.selector ?? ((activeSale || (!openPurchase && useDom)) ? activePrice?.selector ?? null : null);
    set('currency', !invalidAvailability && useStructured ? offerCurrency : null, !invalidAvailability ? (useDom ? domCurrency : useMeta ? explicitCurrency : null) : null);
    record.priceIssue = record.currency === 'TRY' && record.price ? null : invalidAvailability ? 'Stokta görünmüyor'
      : structuredPrice && domValue && domValue !== structuredPrice ? 'Sayfadaki fiyat kaynakları uyuşmuyor'
      : 'Satıcıya ait güncel TL fiyatı okunamadı';
    const scores = p.aggregateRating ?? {};
    set('productRating', rating(scores.ratingValue, scores.bestRating ?? 5),
      rating(text(doc, ['[itemprop="ratingValue"]']), text(doc, ['[itemprop="bestRating"]'])));
    const visibleCount = text(doc, ['[itemprop="ratingCount"]','[itemprop="reviewCount"]','[data-test-id="review-count"]','.ratingCount']);
    const summary = reviewSummary(doc);
    set('reviewCount', count(scores.ratingCount ?? scores.reviewCount), count(visibleCount?.replace(/\s+değerlendirme$/i,'')) ?? count(summary?.count));
    if (!record.productRating && summary?.score) set('productRating', null, rating(summary.score,5));
    const structuredSeller = offer?.seller?.name ?? (typeof offer?.seller === 'string' ? offer.seller : null);
    const n11Store = cart && site.name === 'n11' ? n11MainSeller(doc,url) : null;
    const scopedSeller = n11Store?.name ?? openPurchase?.sellerName ?? merchant?.name;
    const visibleSeller = scopedSeller ?? (purchaseCart ? null : listedSeller);
    const priceAgrees = Boolean(record.price && structuredPrice === record.price && offerCurrency === record.currency);
    const sourcesDisagree = Boolean(structuredPrice && domValue && (domValue !== structuredPrice || !sameCurrency));
    if (sourcesDisagree) record.priceComparison = {structuredPrice,domPrice:domValue,
      selected:record.price,domSelector:record.priceSelector};
    if (structuredSeller && visibleSeller && Compare.clean(structuredSeller) !== Compare.clean(visibleSeller) && !openPurchase?.sellerName) {
      record.priceIssue = 'JSON-LD ve görünen satıcı uyuşmuyor';
      for (const key of ['price','rawPrice','currency']) { record[key] = null; delete fieldSource[key]; }
    }
    if (!scopedSeller && sourcesDisagree && !cart && !useStructured) {
      record.priceIssue = 'Fiyat farkı satıcıya bağlanamadı';
      for (const key of ['price','rawPrice','currency']) { record[key] = null; delete fieldSource[key]; }
    }
    if (n11Store) {
      sourceUrl.searchParams.set('magaza',n11Store.slug);
      record.productUrl = sourceUrl.href;
    }
    const n11Seller = !n11Store && site.name === 'n11' && url.searchParams.get('magaza');
    const sellerPath = n11Seller && '/magaza/' + encodeURIComponent(n11Seller);
    const namedN11Seller = n11Seller && (text(doc,site.seller) ?? [...doc.querySelectorAll('a[href*="/magaza/"]')]
      .find(node => [sellerPath,url.origin + sellerPath].includes(node.getAttribute('href')))?.textContent.trim());
    const verifiedN11Seller = namedN11Seller && Compare.clean(namedN11Seller).replace(/ /g,'') === Compare.clean(n11Seller).replace(/ /g,'') ? namedN11Seller : null;
    const boundSeller = scopedSeller ?? verifiedN11Seller ?? (!record.price || priceAgrees || !structuredPrice ? visibleSeller : null);
    set('sellerName', boundSeller || (record.price && !priceAgrees) ? null : structuredSeller,boundSeller);
    record.offerSellerVerified = !record.sellerName ? true : Boolean(record.price &&
      (openPurchase?.sellerName || (visiblePurchase?.price && merchant?.name &&
        Compare.clean(merchant.name) === Compare.clean(record.sellerName)) ||
        (useStructured && (!visibleSeller || verifiedN11Seller)) || (priceAgrees && (!visibleSeller || !structuredSeller || Compare.clean(visibleSeller) === Compare.clean(structuredSeller)))));
    if (cart && visiblePurchase?.ambiguous && !campaignPurchase) record.priceIssue = 'Satın alma alanında birden fazla geçerli fiyat var';
    const seller = offer?.seller?.aggregateRating;
    const shownScore = sellerScoreFromText(text(purchaseDoc,site.sellerScore),site);
    const sameSeller = record.sellerName && Compare.clean(record.sellerName) === Compare.clean(structuredSeller);
    const linkedScore = merchant && Compare.clean(merchant.name) === Compare.clean(record.sellerName) ? merchant.score : null;
    const n11Score = n11Store?.name === record.sellerName ? n11Store?.score : null;
    const embeddedScore = embeddedPurchase?.sellerName && Compare.clean(embeddedPurchase.sellerName) === Compare.clean(record.sellerName)
      ? embeddedPurchase.sellerRating : null;
    const visibleScore = n11Score ?? openPurchase?.sellerRating ?? linkedScore ?? embeddedScore ??
      (!openPurchase && !merchant && boundSeller && (!structuredSeller || sameSeller) ? shownScore : null);
    set('sellerRating', visibleScore ? null : sameSeller ? rating(seller?.ratingValue,seller?.bestRating) : null, visibleScore);
    const image = Array.isArray(p.image) ? p.image[0] : p.image;
    const structuredImage = typeof image === 'string' ? image : image?.contentUrl ?? image?.url;
    const imageSources = [structuredImage, text(doc, ['meta[property="og:image"]','meta[property="og:image:secure_url"]','meta[name="twitter:image"]','link[rel="image_src"]','[itemprop="image"][content]']),
      ...[...doc.querySelectorAll('img[alt],img[itemprop="image"]')].filter(img => {
        const alt = img.getAttribute?.('alt') ?? '';
        const base = Compare.clean(title).replace(/^apple /,'');
        return img.getAttribute?.('itemprop') === 'image' || Compare.clean(alt).includes(base) || Compare.clean(alt).startsWith('secili renk ');
      }).flatMap(img => [img.currentSrc,img.getAttribute('data-src'),img.getAttribute('src'),img.getAttribute('data-catalog-src'),(img.getAttribute('srcset') ?? img.getAttribute('data-catalog-srcset'))?.split(/\s/)[0]])];
    const resolvedImage = value => {
      if (!value || typeof value !== 'string' || /placeholder|no[-_]?image/i.test(value)) return null;
      try { const imageUrl = new URL(value,url); return imageUrl.protocol === 'https:' ? imageUrl.href : null; } catch { return null; }
    };
    set('imageUrl', resolvedImage(structuredImage), imageSources.map(resolvedImage).find(Boolean));
    const pathName = url.pathname.replace(/-/g,' ');
    const variantCart = priceCart ?? (reference?.category === 'shoe' ?
      purchaseDoc.querySelector(site.cart.join(',') + ',#addToBasket,[data-testid="add-to-cart"],button[id*="add-to-cart" i]') ??
      [...purchaseDoc.querySelectorAll('button,[role="button"]')].find(node =>
        !node.closest('[disabled],[aria-disabled="true"],[hidden]') &&
        /^(sepete ekle|sepete at)(?: son \d+ urun)?(?: sepete eklendi)?$/.test(Compare.clean(node.textContent))) : null);
    const variantUrl = new URL(targetUrl);
    if (verifyColor) variantUrl.searchParams.delete('renk');
    // An advertised size link alone is not evidence that its response selected that size.
    if (reference?.category === 'shoe' || verifySize) {
      for (const key of ['numara','beden','size']) variantUrl.searchParams.delete(key);
      if (verifySize) variantUrl.searchParams.delete('v');
    }
    const [category, attributes] = variants(title,p,purchaseDoc,variantUrl,variantCart);
    const embeddedSize = embeddedPurchase?.selectedSize;
    if (category === 'shoe' && !attributes.size && /^\d{2}(?:[.,]\d{1,2}| [12]\/3)?$/.test(embeddedSize ?? '')) {
      attributes.size = embeddedSize.replace(/[.,]/,' ');
    }
    if (category === 'shoe' && attributes.size && sizeParameter(targetUrl) &&
        Compare.clean(sizeParameter(targetUrl)) !== Compare.clean(attributes.size)) {
      for (const key of ['numara','beden','size','v']) sourceUrl.searchParams.delete(key);
      record.productUrl = sourceUrl.href;
    }
    if (category === 'phone' && !attributes.color && Compare.iphoneFamily(title) &&
        Compare.iphoneFamily(title) === Compare.iphoneFamily(pathName)) {
      const metadata = text(doc,['meta[property="og:title"]','title']);
      for (const alternate of [p.name,metadata,verifyColor ? null : pathName]) {
        if (Compare.iphoneFamily(alternate) !== Compare.iphoneFamily(title)) continue;
        const [, alternateAttributes] = variants(alternate,{},doc,variantUrl);
        if (attributes.storage === alternateAttributes.storage && alternateAttributes.color) {
          attributes.color = alternateAttributes.color;
          break;
        }
      }
    }
    set('category', null, category, 'Türetilmiş');
    set('variantAttributes', null, attributes, 'JSON-LD/DOM/başlık');
    const quotes = [...sellerQuotes(selected ? {querySelectorAll:() => []} : doc,{...p,name:title},targetUrl,site),...(embeddedPurchase?.quotes ?? [])];
    const details = technicalAttributes(doc,p,attributes);
    record.dynamicAttributes = details.values;
    record.barcode = record.gtin;
    record.ratingScale = record.productRating?.scale ?? null;
    fieldSource.dynamicAttributes = details.sources;
    if (record.barcode) fieldSource.barcode = fieldSource.gtin;
    if (record.ratingScale) fieldSource.ratingScale = fieldSource.productRating;
    if (site.name === 'Trendyol') record.sellerLinks = trendyolSellerLinks(doc,targetUrl,category,attributes);
    record.sellerQuotes = quotes.filter(quote => {
      if (!quote.fieldSource.price.startsWith('JSON-LD')) return true;
      const explicitAlternatives = (Array.isArray(p.offers) && p.offers.length > 1) ||
        [p.offers?.['@type']].flat().includes('AggregateOffer');
      return explicitAlternatives || (quote.directSellerLink && quote.productUrl !== record.productUrl);
    });
    return record;
  }
  function nextPage(doc, current, site) {
    const url = new URL(current);
    const pageParameter = site.pageParameter;
    const value = Number(url.searchParams.get(pageParameter) ?? 1);
    for (const anchor of doc.querySelectorAll('a[rel~="next"],a[href]')) {
      try {
        const next = new URL(anchor.getAttribute('href'),url);
        if (next.origin === url.origin && next.pathname === url.pathname &&
            next.searchParams.get('q') === url.searchParams.get('q') &&
            Number(next.searchParams.get(pageParameter)) === value + 1) return next.href;
      } catch { /* invalid pagination link */ }
    }
    return null;
  }
  function links(doc, site, reference, {searchResults = false} = {}) {
    const unique = new Set();
    function addLink(href) {
      if (typeof href !== 'string') return;
      try {
        const u = new URL(href, 'https://' + site.domain);
        if (siteOf(u) !== site || !site.product.test(u.pathname)) return;
        const safe = new URL('https://' + site.domain + u.pathname);
        for (const key of ['merchantId','magaza','renk','beden','size','numara','v','variant','variantId']) if (u.searchParams.has(key)) safe.searchParams.set(key, u.searchParams.get(key));
        if (site.name === 'Trendyol' && u.searchParams.has('boutiqueId')) safe.searchParams.set('boutiqueId',u.searchParams.get('boutiqueId'));
        if (site.name === 'Trendyol' && u.searchParams.get('sav') === 'true') safe.searchParams.set('sav','true');
        unique.add(safe.href);
      } catch { /* invalid link */ }
    }
    const recommendation = /\b(onerilen|benzer urunler|son baktiklarim|recommendations?|recently viewed|related products)\b/;
    const secondaryRegion = '[data-testid*="recommend" i],[data-test-id*="recommend" i],'+
      '[class*="recommendation" i],[class*="recently-viewed" i],[class*="related-products" i],'+
      '[aria-label*="Benzer Ürünler" i],[aria-label*="Önerilen" i],footer';
    const addAnchors = scope => {
      for (const anchor of scope.querySelectorAll('a[href]')) {
        if (!searchResults || !anchor.closest?.(secondaryRegion)) addLink(anchor.getAttribute('href'));
      }
    };
    if (searchResults && site.searchGrid) {
      for (const grid of doc.querySelectorAll(site.searchGrid)) addAnchors(grid);
    }
    const hasGridResults = unique.size > 0;
    if (!searchResults) addAnchors(doc);
    for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
      if (searchResults && (hasGridResults || script.closest?.(secondaryRegion))) continue;
      let data;
      try { data = JSON.parse(script.textContent); } catch { continue; }
      for (const node of [data].flat().flatMap(item => [item,...(Array.isArray(item?.['@graph']) ? item['@graph'] : [])])) {
        if (![node?.['@type']].flat().includes('ItemList') || !Array.isArray(node.itemListElement) ||
            (searchResults && recommendation.test(Compare.clean(node.name)))) continue;
        for (const entry of node.itemListElement) {
          addLink(entry?.url ?? (typeof entry?.item === 'string' ? entry.item : entry?.item?.url));
        }
      }
    }
    if (searchResults && !unique.size) addAnchors(doc);
    if (!reference) return [...unique];
    const model = Compare.shoeCode(reference);
    const {storage,color,amount,pack} = reference.variantAttributes ?? {};
    const expected = Compare.iphoneFamily(reference.title);
    const clothing = reference.category === 'clothing';
    const garment = clothing && Compare.clean(reference.title).match(clothingName);
    const clothingCode = clothing && Compare.clean(reference.mpn ?? reference.model).replace(/ /g,'');
    const score = input => {
      const address = new URL(input);
      const slug = address.pathname.replace(/-(?:p|pm)-[a-z\d]+$/i,'').replace(/-\d+$/,'').replace(/-/g,' ');
      const name = Compare.clean(slug + ' ' + (address.searchParams.get('renk') ?? ''));
      if (model && name.split(' ').includes(model)) return 10 + Compare.similarity(reference.title,name) +
        (reference.variantAttributes?.size && Compare.clean(sizeParameter(address)) === Compare.clean(reference.variantAttributes.size) ? 2 : 0);
      if (clothing) {
        const exactCode = clothingCode && name.split(' ').includes(clothingCode);
        const size = Compare.clean(sizeParameter(address));
        return Compare.similarity(reference.title,name) + (exactCode ? 5 : 0) +
          (garment && name.split(' ').includes(garment[0]) ? 2 : 0) +
          (color && name.includes(color) ? 2 : 0) + (size && size === Compare.clean(reference.variantAttributes?.size) ? 1 : 0);
      }
      if (reference.category === 'care') {
        const compact = name.replace(/\s/g,'');
        const count = name.match(/\b(\d+)\s*x\s*(?=\d)|\b(?:ml|lt|gr|kg)\s*x\s*(\d+)\b|\b(\d+)\s*(?:li|lu|adet|paket)\b/);
        const units = count ? count[1] ?? count[2] ?? count[3] : '1';
        const identical = Compare.careIdentity(slug) === Compare.careIdentity(reference.title);
        return Compare.similarity(reference.title,name) + (amount && compact.includes(amount) ? 3 : 0) +
          (pack === units ? 3 : -3) + (identical ? 5 : 0);
      }
      const family = Compare.iphoneFamily(name);
      const compact = name.replace(/\s/g,'');
      return Compare.similarity(reference.title,name) + (expected && family === expected ? 3 : 0) +
        (storage && compact.includes(storage) ? 2 : 0) + (color && (name.includes(color) || (color === 'buzul' && name.includes('glacier'))) ? 2 : 0);
    };
    const relevant = [...unique].filter(input => {
      if (!searchResults) return true;
      const address = new URL(input);
      const slug = address.pathname.replace(/-(?:p|pm)-[a-z\d]+\/?$/i,'').replace(/-\d+\/?$/,'').replace(/-/g,' ');
      const name = Compare.clean(slug);
      const candidateColor = address.searchParams.get('renk');
      if (garment && clothingName.test(name) && !name.split(' ').includes(garment[0]) &&
          !(clothingCode && name.split(' ').includes(clothingCode))) return false;
      if (reference.category === 'shoe') {
        if (/\b(telefon|galaxy|iphone|tablet|canta(?:si)?|corap|corabi|pantolon|esofman|bileklik|sac bandi|matara|suluk|kaleci eldiveni)\b/.test(name) && !shoeName.test(name)) return false;
        const candidateModel = Compare.shoeCode({category:'shoe',title:slug});
        if (model && candidateModel && candidateModel !== model) return false;
      }
      if (reference.category === 'phone') {
        if (/\b(kilif|ekran koruyucu|tablet|powerbank|sarj cihazi)\b/.test(name)) return false;
        const family = Compare.iphoneFamily(name);
        if (expected && family && family !== expected) return false;
        const sizes = [...name.replace(/\b\d+\s*gb\s*ram\b/g,' ').matchAll(/\b(\d+)\s*(gb|tb)\b/g)].map(([,amount,unit]) => Number(amount)*(unit === 'tb' ? 1024 : 1)).filter(value => value >= 32);
        if (storage && sizes.length === 1 && /^\d+gb$/i.test(storage) && sizes[0] !== Number.parseInt(storage,10)) return false;
        if (color && candidateColor && Compare.colorName(color) !== Compare.colorName(candidateColor)) return false;
      }
      if (reference.category === 'care') {
        const count = name.match(/\b(\d+)\s*x\s*(?=\d)|\b(?:ml|gr|kg)\s*x\s*(\d+)\b|\b(\d+)\s*(?:adet|paket)\b/);
        const statedPack = count?.[1] ?? count?.[2] ?? count?.[3];
        if (pack && statedPack && Number(pack) !== Number(statedPack)) return false;
        const volumes = [...name.matchAll(/\b(\d+)\s*ml\b/g)];
        if (amount && /^\d+ml$/.test(amount) && volumes.length === 1 && !/\b\d+ \d+\s*ml\b/.test(name) &&
            Number(volumes[0][1]) !== Number.parseInt(amount,10)) return false;
      }
      return true;
    });
    return relevant.map(url => ({url,score:score(url)})).sort((a,b) => b.score - a.score).map(item => item.url);
  }
  return {all, siteOf, extract, links, nextPage, reviewPage, reviewStats, sizeParameter, sameProductPage, hepsiburadaPublicCartPrice, hepsiburadaSizeLink};
})();
