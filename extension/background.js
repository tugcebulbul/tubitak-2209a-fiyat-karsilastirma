'use strict';
if (typeof importScripts === 'function' && !globalThis.browser) importScripts('vendor/browser-polyfill.js');
const api = globalThis.browser ?? chrome;
async function readRenderedTrendyolSeller(input) {
  const url = new URL(input);
  if (url.origin !== 'https://www.trendyol.com' || !/-p-\d+\/?$/.test(url.pathname) ||
      !/^\d+$/.test(url.searchParams.get('merchantId') ?? '')) return null;
  const tab = await api.tabs.create({url:url.href,active:false});
  const stopAt = Date.now() + 4500;
  try {
    while (Date.now() < stopAt) {
      try {
        const record = await api.tabs.sendMessage(tab.id,{type:'readProduct',verifySize:true},{frameId:0});
        if (record?.offerSellerVerified && record.price && record.sellerName &&
            (!url.searchParams.has('v') || record.variantAttributes?.size)) return record;
      } catch { /* the product page is still loading */ }
      await new Promise(resolve => setTimeout(resolve,250));
    }
    return null;
  } finally {
    await api.tabs.remove(tab.id).catch(() => {});
  }
}
api.runtime.onMessage.addListener((message, sender, reply) => {
  if (message.type === 'readRenderedTrendyolSeller' && sender.id === api.runtime.id &&
      sender.url?.split('?')[0] === api.runtime.getURL('results.html')) {
    void readRenderedTrendyolSeller(message.url).then(reply,() => reply(null));
    return true;
  }
  if (!sender.tab || sender.frameId !== 0) return;
  if (message.type === 'discardComparison' && /^comparison-[a-f0-9-]{36}$/.test(message.key)) {
    void api.storage.local.remove(message.key).catch(() => {});
    return;
  }
  if (message.type !== 'prepareComparison' || !message.product?.title) return;
  const key = 'comparison-' + crypto.randomUUID();
  api.storage.local.set({[key]:message.product}).then(() => reply(key), () => reply(null));
  return true;
});
