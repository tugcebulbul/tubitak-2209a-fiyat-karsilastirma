'use strict';
const api = globalThis.browser ?? chrome;
for (const button of document.querySelectorAll('#open')) {
  button.onclick = async () => {
    button.disabled = true;
    try {
      const [tab] = await api.tabs.query({active:true,currentWindow:true});
      if (!await api.tabs.sendMessage(tab.id,{type:'showComparison'})) throw new Error();
      window.close();
    } catch {
      document.querySelector('#status').textContent = 'n11, Hepsiburada veya Trendyol’da bir ürün sayfası açıp yenileyin.';
    } finally { button.disabled = false; }
  };
}
const inspect = document.querySelector('#inspect');
inspect.onclick = async () => {
  const output = document.querySelector('#inspection');
  inspect.disabled = true;
  output.textContent = 'Sayfa verisi okunuyor…';
  try {
    const [tab] = await api.tabs.query({active:true,currentWindow:true});
    const report = await api.tabs.sendMessage(tab.id,{type:'inspectPageDom'},{frameId:0});
    output.textContent = JSON.stringify({tabStatus:tab.status,...report},null,2);
  } catch {
    output.textContent = 'İçerik betiği yanıt vermedi. Desteklenen mağazanın sekmesini yenileyip tekrar deneyin.';
  } finally { inspect.disabled = false; }
};
