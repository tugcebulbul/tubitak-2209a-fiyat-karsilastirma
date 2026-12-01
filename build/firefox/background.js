'use strict';
if (typeof importScripts === 'function' && !globalThis.browser) importScripts('vendor/browser-polyfill.js');
const api = globalThis.browser ?? chrome;
api.runtime.onMessage.addListener((message, sender, reply) => {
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