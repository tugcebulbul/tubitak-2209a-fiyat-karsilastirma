'use strict';
globalThis.Compare = (() => {
  const matching = Object.freeze({editWeight:0.5,baselineThreshold:0.65,modelTitleThreshold:0.6,
    genericVariantThreshold:0.97,variantTitleThreshold:0.91,...globalThis.CompareMatchingConfig});
  const clean = value => String(value ?? '').toLocaleLowerCase('tr').normalize('NFD')
    .replace(/\p{M}/gu, '').replace(/ı/g, 'i').replace(/[^a-z0-9]+/g, ' ').trim();
  const price = value => {
    if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
    let raw = String(value ?? '').trim().replace(/(?:TRY|TL|₺)/gi, '').replace(/\s/g, '');
    if (/^\d{1,3}(\.\d{3})+(,\d{1,3})?$/.test(raw)) raw = raw.replace(/\./g, '');
    else if (/^\d{1,3}(,\d{3})+(\.\d{1,3})?$/.test(raw)) raw = raw.replace(/,/g, '');
    if (!/^\d+([.,]\d{1,3})?$/.test(raw)) return null;
    return price(Number(raw.replace(',', '.')));
  };
  function gtin(value) {
    const raw = String(value ?? '').trim();
    if (!/^(\d{8}|\d{12,14})$/.test(raw) || /^0+$/.test(raw)) return null;
    const sum = [...raw].reverse().reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 3 : 1), 0);
    return sum % 10 === 0 ? raw.padStart(14, '0') : null;
  }
  function textScores(left, right) {
    const a = clean(left), b = clean(right);
    if (!a || !b) return {levenshtein:0,jaccard:0,score:0};
    let row = Array.from({length: b.length + 1}, (_, i) => i);
    for (let i = 0; i < a.length; i++) {
      const next = [i + 1];
      for (let j = 0; j < b.length; j++) {
        next.push(Math.min(next[j] + 1, row[j + 1] + 1, row[j] + Number(a[i] !== b[j])));
      }
      row = next;
    }
    const x = new Set(a.split(' ')), y = new Set(b.split(' '));
    const jaccard = [...x].filter(word => y.has(word)).length / new Set([...x, ...y]).size;
    const edit = 1 - row[b.length] / Math.max(a.length, b.length);
    return {levenshtein:edit,jaccard,score:edit * matching.editWeight + jaccard * (1 - matching.editWeight)};
  }
  const similarity = (left,right) => textScores(left,right).score;
  const baseline = (a, b) => similarity(a.title, b.title) >= matching.baselineThreshold;
  const required = {
    phone: ['storage', 'color'], shoe: ['size', 'color'], care: ['amount', 'pack', 'type'], clothing: ['size', 'color'], general: []
  };
  const supportsComparison = item => Object.hasOwn(required,item?.category);
  const missingVariantFields = item => (required[item.category] ?? []).filter(key => !item.variantAttributes?.[key]);
  const hasRequiredVariant = item => missingVariantFields(item).length === 0;
  function iphoneFamily(title) {
    const name = clean(title);
    if (/\b(kilif|ekran koruyucu|maket|replika|aksesuar)\b/.test(name)) return null;
    return name.match(/\biphone (?:\d+ (?:pro max|pro|plus|mini|e)\b|\d+\b|se\b|air\b)/)?.[0] ?? null;
  }
  // Samsung Türkiye lists these model families under their 5G model names.
  const galaxyDefaultNetwork = new Map([['a37','5g'],['a57','5g']]);
  function galaxyIdentity(item) {
    if (clean(item.brand) !== 'samsung') return null;
    const title = clean(item.title);
    if (/\b(tab|kilif|kapak|ekran koruyucu|aksesuar|uyumlu|replika|maket)\b/.test(title)) return null;
    const models = [...new Set([...title.matchAll(/\bgalaxy\s+([asmf])\s?(\d{2})\b/g)].map(([,series,number]) => series + number))];
    if (models.length !== 1) return null;
    const [model] = models;
    const networks = [...new Set(title.match(/\b(?:4\s?g|5\s?g|lte)\b/g)?.map(value => value.startsWith('5') ? '5g' : '4g'))];
    const edition = (title.match(/\b(fe|fan edition|enterprise(?: edition)?|kurumsal|plus|ultra|lite|edge)\b/g) ?? [])
      .map(value => value === 'fan edition' ? 'fe' : /^(enterprise|kurumsal)/.test(value) ? 'enterprise' : value);
    if (/\bgalaxy\s+[asmf]\s?\d{2}\s*\+/i.test(item.title)) edition.push('plus');
    return {model,network:networks.length > 1 ? 'ambiguous' : networks[0] ?? galaxyDefaultNetwork.get(model),
      edition:[...new Set(edition)].sort().join(' ')};
  }
  const listingCondition = title => clean(title).match(/\b(yenilenmis|ikinci el|teshir|outlet)\b/)?.[0] ?? '';
  function colorName(value) {
    const name = clean(value).replace(/\s+rengi$/, '');
    const aliases = {'awesome graygreen':'cam yesili','awesome gray green':'cam yesili','cam yesil':'cam yesili',glacier:'buzul', 'glacier blue':'buzul', black:'siyah', white:'beyaz', blue:'mavi',
      red:'kirmizi', green:'yesil', grey:'gri', gray:'gri', silver:'gumus', burgundy:'burgonya',
      'cosmic orange':'kozmik turuncu', 'deep blue':'abis', midnight:'gece yarisi', starlight:'yildiz isigi',
      graphite:'grafit', lavender:'lavanta', cream:'krem', bronze:'bronz', anthracite:'antrasit', khaki:'haki'};
    return aliases[name] ?? name ?? '';
  }
  function careIdentity(title, alphabetical = true) {
    const words = clean(String(title).toLocaleLowerCase('tr').replace(/×/g,'x')
      .replace(/\b\d+\s*x\s*(?=\d)/g,' ').replace(/(ml|lt|l|gr|g|kg)\s*x\s*\d+\b/g,'$1')
      .replace(/\b\d+(?:[.,]\d+)?\s*(?:ml|lt|l|gr|g|kg)\b/g,' ')
      .replace(/\b\d+\s*['’]?\s*(?:li|lı|lu|lü|adet|paket)\b/g,' '))
      .replace(/\bc vitamini\b/g,'vitamin c').replace(/\bceramides?\b/g,'seramid')
      .replace(/\b(sac bakim sampuani?|sac bakim sampuan|sampuan|sampuani|shampoo|sac kremi|dus jeli|dis macunu|deodorant)\b/g,' ')
      .trim().split(/\s+/);
    return (alphabetical ? words.sort() : words).join(' ');
  }
  function attributeValue(value) {
    const text = String(value ?? '').trim().toLocaleLowerCase('tr');
    const measurement = text.match(/^(\d+(?:[.,]\d+)?)\s*(tb|gb|ml|lt|l|kg|gr|g|watt|w|cm|mm|inç|inc|hz|mah|v)$/);
    if (!measurement) return clean(text);
    const [, amount, unit] = measurement;
    const [base,factor] = {tb:['gb',1024],lt:['ml',1000],l:['ml',1000],kg:['g',1000],gr:['g',1],watt:['w',1],cm:['mm',10],'inç':['inc',1]}[unit] ?? [unit,1];
    return Number(amount.replace(',','.')) * factor + base;
  }
  const variantAliases = {renk:'color',beden:'size',numara:'size','ayakkabi numarasi':'size','dahili hafiza':'storage',
    'dahili depolama':'storage','depolama kapasitesi':'storage','ram kapasitesi':'ram','ram bellek':'ram',
    hacim:'amount',miktar:'amount','paket adedi':'pack',adet:'pack','sac tipi':'hairType','sac turu':'hairType'};
  function variantValue(key,value) {
    if (key === 'color') return colorName(value);
    const label = clean(value);
    if (key === 'size') {
      const fraction = String(value ?? '').trim().match(/^(\d+)\s+([12])\s*\/\s*3$/);
      if (fraction) return fraction[1] + ' ' + fraction[2] + '/3';
      return label.replace(/^(\d+) (\d{1,2})$/,(_,whole,decimal) => String(Number(whole+'.'+decimal)));
    }
    if (key === 'ram') return label.replace(/^(\d+)\s*(?:gb(?:\s*ram)?)?$/,'$1');
    if (key === 'pack') return label.replace(/^(\d+)\s*(?:adet|paket)?$/,'$1');
    if (key === 'type' && /^(sampuani?|shampoo)$/.test(label)) return 'sampuan';
    return attributeValue(value);
  }
  const measurementPattern = /(?<![\p{L}\d])(\d+(?:[.,]\d+)?)\s*(tb|gb|ml|lt|l|kg|gr|g|watt|w|cm|mm|inç|inc|hz|mah|v)(?![\p{L}\d])/giu;
  const unpackMeasurements = title => String(title ?? '').replace(/×/g,'x')
    .replace(/(\d|\b\d+(?:[.,]\d+)?\s*(?:ml|lt|l|kg|gr|g))\s*x\s*(?=\d)/gi,'$1 x ');
  function titleMeasurements(title) {
    const measurements = new Map();
    for (const [value] of unpackMeasurements(title).matchAll(measurementPattern)) {
      const normalized = attributeValue(value);
      const unit = normalized.match(/[a-z]+$/)?.[0];
      if (!unit) continue;
      if (!measurements.has(unit)) measurements.set(unit,new Set());
      measurements.get(unit).add(normalized);
    }
    return measurements;
  }
  function curtainLedFeatures(title, properties = new Map()) {
    const normalized = clean(title);
    if (!/\b(?:\d+\s*)?led(?:li)?\b/.test(normalized) ||
        !/\bperde\b/.test(normalized)) return null;
    const dimensions = value => String(value ?? '').toLocaleLowerCase('tr').match(
      /\b(\d+(?:[.,]\d+)?)\s*(mm|cm|metre|mt|m)?\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(mm|cm|metre|mt|m)\b/);
    const measured = dimensions(properties.get('boyut') ?? properties.get('olcu')) ?? dimensions(title);
    const millimeters = (amount, unit) => Number(amount.replace(',','.')) * ({mm:1,cm:10}[unit] ?? 1000);
    const mount = clean(properties.get('aski tipi') ?? title).match(/\b(duz|kalp|yildiz|ay) (?:aski|kanca)\b/)?.[1] ??
      clean(properties.get('aski tipi')).match(/^(duz|kalp|yildiz|ay)$/)?.[1];
    return {
      ledDimensions:measured ? [millimeters(measured[1],measured[2] ?? measured[4]),
        millimeters(measured[3],measured[4])].join('x') + ' mm' : null,
      ledCount:normalized.match(/\b(\d+)\s*led(?:li)?\b/)?.[1] ?? null,
      ledStrands:normalized.match(/\b(\d+)\s*(?:sarkit(?:li)?|sacak(?:li)?)\b/)?.[1] ?? null,
      ledModes:normalized.match(/\b(\d+)\s*(?:ayri\s+)?(?:fonksiyon(?:lu)?|mod(?:lu|a)?)\b/)?.[1] ?? null,
      ledMount:mount ?? null,
      ledRemote:/\b(?:kumandali|uzaktan kumanda)\b/.test(normalized) ? 'evet' : null
    };
  }
  const curtainLedKeys = ['ledDimensions','ledCount','ledStrands','ledModes','ledMount','ledRemote'];
  const sameCurtainLed = (left,right) => curtainLedKeys.every(key => left[key] && left[key] === right[key]);
  function generalMatch(a,b,av,bv,keys,brand) {
    const left = titleMeasurements(a.title), right = titleMeasurements(b.title);
    for (const [unit,values] of left) {
      if (unit === 'mm' && av.ledDimensions && bv.ledDimensions) continue;
      const other = right.get(unit);
      if (other && (values.size !== other.size || [...values].some(value => !other.has(value)))) return false;
    }
    if (!brand || brand !== clean(b.brand)) return false;
    const code = value => clean(value).replace(/ /g,'');
    const modelCode = item => code(item.mpn || item.model);
    const am = modelCode(a), bm = modelCode(b);
    if (am && bm && am !== bm) return false;
    const sameCode = am === bm && /[a-z]/.test(am) && /\d/.test(am) && am.length >= 4;
    if (keys.some(key => Boolean(av[key]) !== Boolean(bv[key]))) return false;
    if (av.color && bv.color && !genericColor(av.color) && !genericColor(bv.color) && sameCurtainLed(av,bv)) return true;
    const normalizeTitle = title => unpackMeasurements(title).replace(measurementPattern,value => attributeValue(value));
    const score = similarity(normalizeTitle(a.title),normalizeTitle(b.title));
    const sharedVariant = keys.some(key => av[key] && bv[key]);
    if (sameCode) return score >= matching.modelTitleThreshold && [...left.keys()].every(unit => right.has(unit)) &&
      [...right.keys()].every(unit => left.has(unit));
    const tokens = title => clean(normalizeTitle(title)).split(' ').sort().join(' ');
    return (sharedVariant && score >= matching.genericVariantThreshold) ||
      (tokens(a.title) === tokens(b.title) && clean(a.title).split(' ').length >= 5);
  }
  const genericColor = c => /^(cok renkli|renkli|karisik|multicolor)$/.test(colorName(c));
  const colorsConflict = (a, b) => a && b && !genericColor(a) && !genericColor(b) && colorName(a) !== colorName(b);
  function shoeCode(item) {
    if (item?.category !== 'shoe') return null;
    for (const value of [item.mpn,item.model,item.title]) {
      const code = clean(value).match(/\b([a-z]{2}\d{4})\b/)?.[1];
      if (code) return code;
    }
    return null;
  }
  function shoeColorsConflict(a,b) {
    if (!colorsConflict(a,b)) return false;
    const tones = {'cloud white':'beyaz',ftwwht:'beyaz','core black':'siyah',cblack:'siyah','grey three':'gri',grethr:'gri'};
    const palette = value => [...new Set(colorName(value)
      .replace(/\b(cloud white|ftwwht|core black|cblack|grey three|grethr)\b/g,color => tones[color]).split(' '))];
    const left = palette(a), right = palette(b);
    return left[0] !== right[0] || (left.length > 1 && right.length > 1 &&
      (left.length !== right.length || left.some(color => !right.includes(color))));
  }
  const unknownCareBrand = value => /^(?:diger|other|markasiz)?$/.test(clean(value));
  function dynamicConflict(a,b,sameShoeCode,ignoreSize = false) {
    const administrative = /^(fiyat|satici|magaza|kategori|stok|garanti|urun adi|kargo|kampanya|mensei)/;
    const normalize = item => {
      const fields = {};
      for (const [raw,value] of Object.entries(item.dynamicAttributes ?? {})) {
        if (!value || administrative.test(raw) || (sameShoeCode && /^(model|model no|model kodu|uretici model kodu)$/.test(raw)) ||
            (item.category === 'care' && raw === 'marka' && unknownCareBrand(value))) continue;
        const variant = item.variantAttributes;
        const key = variant?.ledDimensions && /^(boyut|olcu)$/.test(raw) ? 'ledDimensions' :
          variant?.ledMount && raw === 'aski tipi' ? 'ledMount' : variantAliases[raw] ?? raw;
        fields[key] ??= value;
      }
      return {...fields,...Object.fromEntries(Object.entries(item.variantAttributes ?? {}).filter(([,value]) => value))};
    };
    const left = normalize(a), right = normalize(b);
    return Object.keys(left).some(key => (!ignoreSize || key !== 'size') && left[key] && right[key] &&
      !(sameShoeCode && key === 'cinsiyet' && [left[key],right[key]].map(clean).includes('unisex')) &&
      variantConflict(key,left[key],right[key],sameShoeCode));
  }
  function variantConflict(key,a,b,sameShoeCode) {
    if (key !== 'color') return variantValue(key,a) !== variantValue(key,b);
    return (sameShoeCode ? shoeColorsConflict : colorsConflict)(a,b);
  }
  const careSignals = item => [...new Set((clean(item.title).match(/\b(kuru|mor|bebek|cocuk|ketokonazol|kafein|2 si 1 arada)\b/g) ?? []))].sort().join(' ');
  function titleConflict(a,b) {
    if (a.category === 'care' && careSignals(a) !== careSignals(b)) return true;
    const signals = (title,pattern) => [...new Set(clean(title).match(pattern) ?? [])].sort().join(' ');
    const curtainLed = a.variantAttributes?.ledMount && b.variantAttributes?.ledMount;
    const accessory = curtainLed ? /\b(kilif|kapak|uyumlu|yedek parca|sarj cihazi|kutu)\b/g :
      /\b(kilif|kapak|uyumlu|yedek parca|sarj cihazi|aski|kutu)\b/g;
    for (const pattern of [accessory,/\b(pro|max|plus|mini|ultra|lite)\b/g]) {
      if (signals(a.title,pattern) !== signals(b.title,pattern)) return true;
    }
    return false;
  }
  function match(a, b) {
    if (!a.category || a.category !== b.category || !required[a.category]) return false;
    const shoeA = shoeCode(a), shoeB = shoeCode(b);
    if (shoeA && shoeB && shoeA !== shoeB) return false;
    const sameShoeCode = Boolean(shoeA && shoeA === shoeB && clean(a.brand) && clean(a.brand) === clean(b.brand));
    if (listingCondition(a.title) !== listingCondition(b.title) || dynamicConflict(a,b,sameShoeCode)) return false;
    if (titleConflict(a,b)) return false;
    const av = a.variantAttributes ?? {}, bv = b.variantAttributes ?? {};
    const keys = [...new Set([...Object.keys(av), ...Object.keys(bv)])];
    if (keys.some(k => av[k] && bv[k] && variantConflict(k,av[k],bv[k],sameShoeCode))) return false;
    if (required[a.category].some(k => !av[k] || !bv[k])) return false;
    if (a.category === 'care' && Boolean(av.packaging) !== Boolean(bv.packaging)) return false;
    if (a.category === 'general' && ((Number(av.pack) > 1 && !bv.pack) || (Number(bv.pack) > 1 && !av.pack))) return false;
    const ag = gtin(a.barcode ?? a.gtin), bg = gtin(b.barcode ?? b.gtin);
    if (ag && bg && ag !== bg) return false;
    const am = clean(a.model), bm = clean(b.model), ab = productBrand(a), bb = productBrand(b);
    const ai = a.category === 'phone' && iphoneFamily(a.title), bi = b.category === 'phone' && iphoneFamily(b.title);
    if ((ai || bi) && ai !== bi) return false;
    if (a.mpn && b.mpn && clean(a.mpn).replace(/ /g,'') !== clean(b.mpn).replace(/ /g,'')) return false;
    if (a.category === 'clothing' && !(ag && ag === bg)) {
      const seller = clean(a.sellerName);
      const sameSeller = seller && seller === clean(b.sellerName);
      if (sameSeller && clothingName(a) && clothingName(a) === clothingName(b)) return true;
    }
    const declaredCareBrand = a.category === 'care' &&
      (unknownCareBrand(ab) ? bb : unknownCareBrand(bb) ? ab : '');
    const sharedCareBrand = declaredCareBrand && !unknownCareBrand(declaredCareBrand) &&
      [a,b].every(item => (' ' + clean(item.title) + ' ').includes(' ' + declaredCareBrand + ' '));
    if (ab && bb && ab !== bb && !sharedCareBrand) return false;
    const galaxyA = a.category === 'phone' ? galaxyIdentity(a) : null;
    const galaxyB = b.category === 'phone' ? galaxyIdentity(b) : null;
    if (galaxyA && galaxyB && (galaxyA.model !== galaxyB.model || galaxyA.edition !== galaxyB.edition ||
        galaxyA.network === 'ambiguous' || galaxyB.network === 'ambiguous' ||
        (galaxyA.network && galaxyB.network && galaxyA.network !== galaxyB.network))) return false;
    if (ag && ag === bg) return true;
    if (a.category === 'clothing' && ab && ab === bb && (!am || !bm || am === bm)) {
      const identity = item => clothingName(item).split(' ').filter(Boolean).sort().join(' ');
      const label = identity(a);
      if (label.split(' ').length >= 4 && label === identity(b)) return true;
    }
    if (a.category === 'general') return generalMatch(a,b,av,bv,keys,ab);
    if (ai && ai === bi && /^iphone \d+\b/.test(ai) && (!ab || ab === 'apple') && (!bb || bb === 'apple')) return true;
    if (sameShoeCode) return true;
    if (a.category === 'shoe' && Boolean(shoeA) !== Boolean(shoeB)) return false;
    if (a.category === 'shoe' && (genericColor(av.color) || genericColor(bv.color))) return false;
    if ((am && bm && am !== bm) || ((!ab || ab !== bb) && !sharedCareBrand)) return false;
    if (a.category === 'phone' && Boolean(av.ram) !== Boolean(bv.ram)) return false;
    if (am && am === bm) return true;
    if (galaxyA && galaxyB && av.ram && bv.ram && galaxyA.network && galaxyA.network !== 'ambiguous' &&
        galaxyA.network === galaxyB.network && !genericColor(av.color) && !genericColor(bv.color)) return true;
    if (a.category === 'care') {
      const left = careIdentity(a.title), right = careIdentity(b.title);
      return Boolean(left && right && left !== ab && right !== bb && (left === right || similarity(left, right) >= 0.65));
    }
    if (a.category === 'shoe') {
      const shoeLabel = title => clean(title).replace(/\b(erkek|kadin|unisex|cocuk|gunluk|spor|kosu|yuruyus|outdoor|ayakkabisi|ayakkabi|sneaker|numara)\b/g,' ').replace(/\s+/g,' ').trim();
      return similarity(shoeLabel(a.title), shoeLabel(b.title)) >= 0.72;
    }
    const digits = title => (clean(title).match(/\b\d+\b/g) ?? []).sort().join(' ');
    return digits(a.title) === digits(b.title) && similarity(a.title, b.title) >= matching.variantTitleThreshold;
  }
  function clothingName(item) {
    let title = clean(item.title);
    if (productBrand(item) === 'altinyildiz classics') {
      title = title.replace(/^ac co (?=altinyildiz classics\b)/,'');
    }
    for (const prefix of [productBrand(item),clean(item.sellerName)].filter(Boolean)) {
      if (title.startsWith(prefix + ' ')) title = title.slice(prefix.length + 1);
    }
    const color = colorName(item.variantAttributes?.color);
    if (color) title = (' ' + title + ' ').replace(' ' + color + ' ',' ').trim();
    return title;
  }
  function productBrand(item) {
    const brand = clean(item.brand);
    return item.category === 'clothing' && brand === 'ac co altinyildiz classics' ? 'altinyildiz classics' : brand;
  }
  function sameClothingStyle(a,b) {
    if (a?.category !== 'clothing' || b?.category !== 'clothing' || !productBrand(a) || productBrand(a) !== productBrand(b) ||
        listingCondition(a.title) !== listingCondition(b.title) || titleConflict(a,b)) return false;
    const color = colorName(a.variantAttributes?.color);
    const otherColor = colorName(b.variantAttributes?.color);
    const titleName = item => clean(item.title).replace(/^ac co (?=altinyildiz classics\b)/,'');
    const sameTitleColorFamily = color.split(' ')[0] === otherColor && titleName(a) === titleName(b);
    if (!color || (color !== otherColor && !sameTitleColorFamily)) return false;
    const model = item => clean(item.mpn ?? item.model).replace(/ /g,'');
    const leftModel = model(a), rightModel = model(b);
    if (leftModel && rightModel) return leftModel === rightModel;
    const colorWords = new Set(color.split(' '));
    const style = item => [...new Set(clothingName(item).replace(/\b(?:dik|soguk gecirmez|standart fit)\b/g,' ')
      .split(/\s+/).filter(word => word && !colorWords.has(word)))].sort().join(' ');
    const left = style(a);
    return left.split(' ').length >= 5 && left === style(b);
  }
  function seriesName(item) {
    const title = item.category === 'care' ? careIdentity(item.title) : clean(item.title);
    const noise = /^(ayakkabi(?:si)?|shoes?|sneakers?|erkek|kadin|unisex|cocuk|spor|kosu|yuruyus|akilli|cep|telefonu?|numara|beden|beyaz|siyah|lacivert|gri|mavi|yesil|lila|cok|renkli|gb|tb|ram|ml|adet|paket|turkiye|garantili)$/;
    const brand = new Set(clean(item.brand).split(' '));
    const code = shoeCode(item) ?? clean(item.mpn || item.model).replace(/ /g,'');
    return title.split(' ').filter(word => word && !brand.has(word) && !noise.test(word) &&
      !/^\d+(?:gb|tb|ml)?$/.test(word) && word !== code).join(' ');
  }
  function sameNamedShoe(a,b) {
    if (a?.category !== 'shoe' || b?.category !== 'shoe' || !clean(a.brand) || clean(a.brand) !== clean(b.brand) ||
        !clean(a.title) || clean(a.title) !== clean(b.title)) return false;
    const color = colorName(a.variantAttributes?.color);
    if (!color || genericColor(color) || color !== colorName(b.variantAttributes?.color)) return false;
    const codeA = shoeCode(a), codeB = shoeCode(b);
    const barcodeA = gtin(a.barcode ?? a.gtin), barcodeB = gtin(b.barcode ?? b.gtin);
    const sizeA = a.variantAttributes?.size, sizeB = b.variantAttributes?.size;
    const differentSizes = sizeA && sizeB && variantConflict('size',sizeA,sizeB,false);
    return !(codeA && codeB && codeA !== codeB) &&
      !(barcodeA && barcodeB && barcodeA !== barcodeB && !differentSizes) &&
      !dynamicConflict(a,b,Boolean(codeA && codeA === codeB),true);
  }
  function possibleMatch(a,b) {
    if (a === b || !supportsComparison(a) || a.category !== b.category || match(a,b)) return null;
    if (sameNamedShoe(a,b) && a.variantAttributes?.size &&
        (!b.variantAttributes?.size || variantConflict('size',a.variantAttributes.size,b.variantAttributes.size,false))) {
      return a.variantAttributes.size + ' numaranın fiyatı doğrulanamadı';
    }
    const requestedSize = a.variantAttributes?.size;
    if (requestedSize && !b.variantAttributes?.size && sameClothingStyle(a,b)) {
      const left = gtin(a.barcode ?? a.gtin), right = gtin(b.barcode ?? b.gtin);
      if (!left || !right || left === right) return requestedSize.toUpperCase() + ' bedenin fiyatı doğrulanamadı';
    }
    if (!productBrand(a) || productBrand(a) !== productBrand(b) || listingCondition(a.title) !== listingCondition(b.title) ||
        titleConflict(a,b) || dynamicConflict(a,b,false)) return null;
    const av = a.variantAttributes ?? {}, bv = b.variantAttributes ?? {};
    if (required[a.category].some(key => !av[key] || !bv[key])) return null;
    if (Object.keys(av).some(key => av[key] && bv[key] && variantConflict(key,av[key],bv[key],false))) return null;
    if (Boolean(av.packaging) !== Boolean(bv.packaging) ||
        ((Number(av.pack) > 1 || Number(bv.pack) > 1) && (!av.pack || !bv.pack))) return null;
    const gtinA = gtin(a.barcode ?? a.gtin), gtinB = gtin(b.barcode ?? b.gtin);
    const code = item => shoeCode(item) ?? (clean(item.mpn || item.model).replace(/ /g,'') || null);
    const modelA = code(a), modelB = code(b);
    if ((gtinA && gtinB && gtinA !== gtinB) || (modelA && modelB && modelA !== modelB)) return null;
    if (sameCurtainLed(av,bv)) return 'Işık rengi veya ürün kimliği tam doğrulanamadı';
    if (sameClothingStyle(a,b)) return 'Ürün kodu iki ilanda da doğrulanamadı';
    const appleA = iphoneFamily(a.title), appleB = iphoneFamily(b.title);
    if (appleA && appleB && appleA !== appleB) return null;
    const galaxyA = galaxyIdentity(a), galaxyB = galaxyIdentity(b);
    if (galaxyA && galaxyB && (galaxyA.model !== galaxyB.model || galaxyA.edition !== galaxyB.edition ||
        (galaxyA.network && galaxyB.network && galaxyA.network !== galaxyB.network))) return null;
    const left = seriesName(a), right = seriesName(b);
    const tokens = left.split(' ').filter(Boolean);
    const shared = tokens.filter(word => right.split(' ').includes(word));
    if (!left || !right || (left !== right && (shared.length < 2 || similarity(left,right) < 0.67))) return null;
    const sharedVariant = Object.keys(av).some(key => av[key] && bv[key] && key !== 'color');
    if (!sharedVariant && (tokens.length < 2 || left !== right)) return null;
    return !modelA || !modelB ? 'Üretici kodu doğrulanamadı' : 'Ürün kimliği tam doğrulanamadı';
  }
  function offerId(offer) {
    const url = new URL(offer.productUrl);
    const path = url.pathname.replace(/\/$/,'');
    const merchant = offer.sellerId ?? url.searchParams.get('merchantId') ?? url.searchParams.get('magaza');
    const seller = clean(merchant || offer.sellerName);
    const sku = offer.sourceSite === 'Hepsiburada' && seller
      ? path.match(/-p-([a-z0-9]+)$/i)?.[1] ?? (/-pm-[a-z0-9]+$/i.test(path) ? offer.verifiedCatalogSku : null)
      : null;
    const variant = Object.entries(offer.variantAttributes ?? {}).filter(([, value]) => value).sort(([a],[b]) => a.localeCompare(b));
    return JSON.stringify([offer.sourceSite, sku ? 'sku:' + sku.toLowerCase() : path, variant,
      seller, offer.sourceOfferId ?? null]);
  }
  function sameOffer(a,b) {
    if (!a.productUrl || !b.productUrl) return false;
    if (offerId(a) === offerId(b)) return true;
    if (!a.sellerName || !b.sellerName || clean(a.sellerName) !== clean(b.sellerName)) return false;
    const left = JSON.parse(offerId(a)), right = JSON.parse(offerId(b));
    const merchant = item => item.sellerId ?? new URL(item.productUrl).searchParams.get('merchantId') ?? new URL(item.productUrl).searchParams.get('magaza');
    if ((a.sourceOfferId && b.sourceOfferId && a.sourceOfferId !== b.sourceOfferId) ||
        (merchant(a) && merchant(b) && clean(merchant(a)) !== clean(merchant(b)))) return false;
    return left.slice(0,3).every((value,index) => JSON.stringify(value) === JSON.stringify(right[index]));
  }
  function classify(reference,offer) {
    const left = reference.variantAttributes ?? {}, right = offer.variantAttributes ?? {};
    const compare = (a,b) => a && b ? a === b : null;
    const metrics = {...textScores(reference.title,offer.title),
      barcodeMatch:compare(gtin(reference.barcode ?? reference.gtin),gtin(offer.barcode ?? offer.gtin)),
      modelMatch:compare(clean(reference.mpn || reference.model),clean(offer.mpn || offer.model)),
      brandMatch:compare(clean(reference.brand),clean(offer.brand)),
      categoryMatch:compare(reference.category,offer.category)};
    const code = shoeCode(reference);
    const sameShoeCode = Boolean(code && code === shoeCode(offer) && clean(reference.brand) && clean(reference.brand) === clean(offer.brand));
    const mismatch = Object.keys(left).some(key => left[key] && right[key] && variantConflict(key,left[key],right[key],sameShoeCode));
    const missing = (required[reference.category] ?? []).some(key => !left[key] || !right[key]);
    metrics.variantMatch = mismatch ? false : missing ? null : true;
    if (offer !== reference && !match(reference,offer)) {
      return {...metrics,reason:mismatch ? 'Varyant çelişkisi' : missing ? 'Varyant bilgisi eksik' : 'Ürün kimliği veya özellikleri eşleşmedi'};
    }
    return {...metrics,reason:offer.currency === 'TRY' && price(offer.price) ? null : 'TL fiyatı doğrulanamadı'};
  }
  function top(reference, offers, limit = 5) {
    const accepted = [];
    const priority = item => item === reference ? 3 : item.visibleTab ? 2 : item.fieldSource?.price?.startsWith('DOM') ? 1 : 0;
    const locked = [reference,...offers.filter(item => item.visibleTab)];
    const eligible = offers.filter(offer => !classify(reference,offer).reason);
    for (const offer of eligible.sort((a,b) => priority(b) - priority(a))) {
      if (accepted.some(item => sameOffer(item,offer))) continue;
      if (offer !== reference && eligible.some(item => item !== offer && sameOffer(item,offer) &&
          (priority(item) > priority(offer) || (priority(item) === priority(offer) && price(item.price) !== price(offer.price))))) continue;
      if (priority(offer) < 2 && locked.some(item => item !== offer && sameOffer(item,offer) && !price(item.price))) continue;
      accepted.push(offer);
    }
    return accepted.sort((a,b) => price(a.price) - price(b.price) || priority(b) - priority(a))
      .slice(0,limit).map((offer,i) => ({...offer,offerId:offerId(offer),isReference:offer === reference,id:'T' + (i+1)}));
  }

  function recommendationPayload(offers) {
    return offers.map(({id, price, currency, productRating, sellerRating, reviewCount}) =>
      ({id, price, currency, productRating:productRating ?? null, sellerRating:sellerRating ?? null, reviewCount:reviewCount ?? null}));
  }
  const reasons = ['price', 'productRating', 'sellerRating', 'reviewCount'];
  const reasonLabels = {price: 'Fiyat', productRating: 'Ürün puanı', sellerRating: 'Satıcı puanı', reviewCount: 'Değerlendirme sayısı'};
  function buildRecommendation(choice, offers) {
    const selected = offers.find(offer => offer.id === choice?.id);
    if (!selected || !Array.isArray(choice.criteria) || choice.criteria.length > reasons.length ||
        !choice.criteria.every(field => reasons.includes(field))) return null;
    const fields = new Set(['price','sellerRating',...choice.criteria]);
    const facts = [...fields].filter(field => selected[field] != null).map(field => {
      const source = selected[field];
      return typeof source === 'object' ? {field,value:source.value,scale:source.scale} : {field,value:source,scale:null};
    });
    return {id:selected.id,facts,missingData:reasons.some(field => selected[field] == null)};
  }
  function recommendation(result, offers) {
    const selected = offers.find(o => o.id === result?.id);
    if (!selected || !Array.isArray(result.facts) || !result.facts.length || result.facts.length > 4) return null;
    const unique = new Set();
    for (const fact of result.facts) {
      if (!fact || !reasons.includes(fact.field) || unique.has(fact.field)) return null;
      unique.add(fact.field);
      const source = selected[fact.field];
      if (source == null || (typeof source === 'object'
        ? source.value !== fact.value || source.scale !== fact.scale
        : source !== fact.value || fact.scale !== null)) return null;
    }
    const missing = reasons.filter(key => selected[key] == null);
    if (typeof result.missingData !== 'boolean' || result.missingData !== Boolean(missing.length)) return null;
    const detail = result.facts.map(({field, value, scale}) =>
      reasonLabels[field] + ' ' + (field === 'price' ? value.toLocaleString('tr-TR') + ' TL' : value + (scale ? '/' + scale : ''))).join(', ');
    return {id: selected.id, detail, missing: missing.map(key => reasonLabels[key])};
  }
  return {clean, price, gtin, similarity, baseline, iphoneFamily, colorName, careIdentity, clothingName, match, classify, offerId, sameOffer, top, recommendationPayload, recommendation, buildRecommendation, reasons, supportsComparison, hasRequiredVariant, missingVariantFields, shoeCode, possibleMatch, seriesName, sameNamedShoe, sameClothingStyle, titleMeasurements, curtainLedFeatures};
})();
