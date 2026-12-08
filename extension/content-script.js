'use strict';
(() => {
  const api = globalThis.browser ?? chrome;
  const site = Sites.siteOf(new URL(location.href));
  const read = (verifySize = false) => Sites.extract(document, location.href, {cart:buyButton(),verifySize});
  const label = 'Fiyatları Karşılaştır';
  let mounted, mountedCart, panel, pending = false, timer, previousFocus;
  let lastPage = location.href;
  async function discardComparison(key) {
    try {
      if (key && api.runtime.id) await api.runtime.sendMessage({type:'discardComparison',key});
    } catch { /* an extension reload can invalidate the old content script */ }
  }
  function close() {
    if (!panel) return;
    const {host,key} = panel;
    panel = null;
    host.remove();
    void discardComparison(key);
    mounted?.shadow?.querySelector?.('button')?.setAttribute('aria-expanded','false');
    previousFocus?.focus();
  }
  async function open() {
    if (pending) return false;
    if (!api.runtime.id) {
      close();
      return false;
    }
    const product = read();
    if (!product) return false;
    if (panel) close();
    const pageAtClick = location.href;
    pending = true;
    try {
      const key = await api.runtime.sendMessage({type:'prepareComparison', product});
      if (!key) return false;
      if (pageAtClick !== location.href) {
        void discardComparison(key);
        return false;
      }
      const frame = document.createElement('iframe');
      const host = document.createElement('div');
      const shadow = host.attachShadow({mode:'closed'});
      Object.assign(host.style,{all:'initial',position:'fixed',zIndex:'2147483647',top:'12px',
        right:'12px',bottom:'12px',width:'min(430px, calc(100vw - 24px))',display:'block',colorScheme:'light'});
      Object.assign(frame.style,{display:'block',width:'100%',height:'100%',border:'1px solid #d4dfee',
        borderRadius:'16px',boxShadow:'0 18px 50px rgba(15, 23, 42, 0.22)',background:'#f6f8fc'});
      frame.title = 'Fiyat karşılaştırma paneli';
      const input = api.runtime.getURL('results.html') + '?panel=1&id=' + key;
      frame.referrerPolicy = 'no-referrer';
      frame.src = input;
      const frameUrl = new URL(input);
      panel = {host,frame,key,origin:frameUrl.protocol + '//' + frameUrl.host};
      previousFocus = mounted?.shadow?.querySelector?.('button') ?? document.activeElement;
      shadow.append(frame);
      document.documentElement.append(host);
      mounted?.shadow?.querySelector?.('button')?.setAttribute('aria-expanded','true');
      frame.focus();
      return true;
    } catch { return false; }
    finally { pending = false; }
  }
  window.addEventListener('message', event => {
    if (panel && event.source === panel.frame.contentWindow && event.origin === panel.origin &&
      event.data?.type === 'closePriceComparison') close();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && panel) close();
  });
  async function inspectPage() {
    const url = new URL(location.href);
    const navigation = globalThis.performance?.getEntriesByType('navigation')[0];
    const status = navigation?.name === url.href && navigation.responseStatus > 0 ? navigation.responseStatus : null;
    const summary = {site:site.name,page:url.origin + url.pathname,readyState:document.readyState,httpStatus:status};
    if ([401,403,429].includes(status) || /captcha|access denied|just a moment|\bguvenlik(?: kontrolu)?$/.test(Compare.clean(document.title))) {
      return {...summary,state:'Erişim ekranı'};
    }
    if (site.product.test(url.pathname)) {
      const record = read();
      return {...summary,state:record ? 'Ürün okundu' : 'Ürün bilgisi okunamadı',record};
    }
    if (url.pathname !== site.path.split('?')[0] || !url.searchParams.get('q')) {
      return {...summary,state:'Ürün veya arama sayfası açın'};
    }
    const result = () => {
      const links = Sites.links(document,site);
      return {...summary,readyState:document.readyState,state:links.length ? 'Aday bağlantıları okundu' : 'Aday bağlantısı okunamadı',
        candidateCount:links.length,links:links.slice(0,10)};
    };
    const current = result();
    if (current.candidateCount) return current;
    return new Promise(resolve => {
      const observer = new MutationObserver(() => {
        const updated = result();
        if (updated.candidateCount) finish(updated);
      });
      const timeout = setTimeout(() => finish(result()),3000);
      function finish(value) {
        clearTimeout(timeout);
        observer.disconnect();
        resolve(location.href === url.href ? value : {...summary,state:'Sekme adresi değişti'});
      }
      observer.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['href']});
    });
  }
  api.runtime.onMessage.addListener((message, _sender, reply) => {
    if (message.type === 'readProduct') reply(read(message.verifySize === true));
    if (message.type === 'inspectPageDom') {
      void inspectPage().then(reply,() => reply({site:site.name,state:'DOM incelemesi başarısız'}));
      return true;
    }
    if (message.type === 'showComparison') {
      void open().then(reply);
      return true;
    }
  });
  function buyButton() {
    const heading = document.querySelector('h1');
    const matches = [...document.querySelectorAll(site.cart.join(',') + ',button,[role="button"]')]
      .filter(node => node.getClientRects().length && !node.closest('[hidden], [aria-hidden="true"], [disabled], [aria-disabled="true"]'));
    const afterHeading = heading ? matches.filter(node => heading.compareDocumentPosition(node) & 4) : matches;
    const pool = afterHeading.length ? afterHeading : matches;
    return pool.find(node => node.matches(site.cart.join(','))) ??
      pool.find(node => [node.textContent,node.getAttribute('aria-label'),node.getAttribute('title')]
        .some(value => /^(sepete ekle|sepete at)(\b|$)/.test(Compare.clean(value))));
  }
  function cleanupMount() {
    if (!mounted) return;
    mounted.restore?.();
    mounted.host.remove();
    mounted = null;
  }
  function saveStyles(el, props) {
    if (!el?.style) return () => {};
    const prev = props.map(p => [p, el.style.getPropertyValue(p), el.style.getPropertyPriority(p)]);
    return () => {
      for (const [p, val, pri] of prev) {
        if (val) el.style.setProperty(p, val, pri);
        else el.style.removeProperty(p);
      }
    };
  }
  function mount() {
    if (lastPage !== location.href) {
      lastPage = location.href;
      close();
    }
    const onProduct = site.product.test(location.pathname);
    const cart = onProduct ? buyButton() ?? document.querySelector('h1') : null;
    if (cart === mountedCart && mounted?.host.isConnected) return;
    cleanupMount();
    mountedCart = cart;
    if (!cart) return;
    const rawTarget = cart.matches?.('a,button,[role="button"]') ? cart : cart.closest?.('a,button,[role="button"]') ?? cart.querySelector?.('button,[role="button"],a') ?? cart;
    const position = rawTarget;
    const isHeading = position.tagName === 'H1';
    const useOriginalLayout = isHeading || site.name === 'Trendyol';
    const host = document.createElement('span');
    const shadow = host.attachShadow({mode:'closed'});
    const sheet = document.createElement('style');
    sheet.textContent = `.fk-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;${useOriginalLayout ? 'border-radius:999px;' : 'min-height:36px;height:100%;box-sizing:border-box;border-radius:8px;'}background:linear-gradient(135deg,#1d4ed8,#15803d);color:#fff;border:1px solid rgba(15,23,42,.12);font:600 12.5px/1.2 system-ui,-apple-system,sans-serif;padding:7px 12px;cursor:pointer;box-shadow:0 2px 8px rgba(29,78,216,.22);transition:transform .12s ease,box-shadow .12s ease,opacity .12s ease;white-space:nowrap}` +
      `.fk-btn:hover:not(:disabled){transform:translateY(-1px);box-shadow:0 4px 12px rgba(29,78,216,.3)}` +
      `.fk-btn:active:not(:disabled){transform:translateY(0)}` +
      `.fk-btn:focus-visible{outline:2px solid #2563eb;outline-offset:2px}` +
      `.fk-btn:disabled{opacity:.65;cursor:wait}`;
    const button = document.createElement('button');
    button.className = 'fk-btn';
    Object.assign(host.style, useOriginalLayout
      ? {all:'initial',display:'inline-flex',verticalAlign:'middle',maxWidth:'100%',margin:'6px 0 6px 8px'}
      : {all:'initial',display:'inline-flex',alignItems:'center',flex:'0 0 auto',position:'relative',zIndex:'2',verticalAlign:'middle',maxWidth:'100%',margin:'0'});
    button.type = 'button';
    if (typeof document.createElementNS === 'function') {
      const icon = document.createElementNS('http://www.w3.org/2000/svg','svg');
      icon.setAttribute('viewBox','0 0 16 16');
      icon.setAttribute('width','14');
      icon.setAttribute('height','14');
      icon.setAttribute('aria-hidden','true');
      const path = document.createElementNS('http://www.w3.org/2000/svg','path');
      path.setAttribute('fill','currentColor');
      path.setAttribute('d','M2.5 2A1.5 1.5 0 0 0 1 3.5v4.17c0 .4.16.78.44 1.06l5.83 5.83a1.5 1.5 0 0 0 2.12 0l4.17-4.17a1.5 1.5 0 0 0 0-2.12L7.73 2.44A1.5 1.5 0 0 0 6.67 2H2.5Zm2 3.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5Z');
      icon.append(path);
      button.append(icon);
    }
    const textNode = document.createElement('span');
    textNode.textContent = label;
    button.append(textNode);
    button.setAttribute('aria-expanded',String(Boolean(panel)));
    button.addEventListener('click', async () => {
      button.disabled = true;
      textNode.textContent = label;
      if (!await open()) {
        textNode.textContent = api.runtime.id ? 'Ürün bilgisi okunamadı' : 'Sayfayı yenileyin';
        if (api.runtime.id) setTimeout(() => { if (!button.disabled) textNode.textContent = label; }, 2500);
      }
      button.disabled = false;
    });
    shadow.append(sheet,button);
    let restore = null;
    if (useOriginalLayout) {
      position.insertAdjacentElement('afterend',host);
    } else {
      const parent = position.parentElement;
      const parentStyle = typeof getComputedStyle === 'function' && parent ? getComputedStyle(parent) : null;
      const isRowFlex = parentStyle && (parentStyle.display === 'flex' || parentStyle.display === 'inline-flex') && parentStyle.flexDirection.startsWith('row');
      const visibleSiblings = parent ? [...parent.children].filter(el => el !== position && el !== host && el.getClientRects?.().length) : [];
      const restorePos = saveStyles(position, ['flex', 'min-width', 'width', 'max-width']);
      position.style?.setProperty('flex', '1 1 0%', 'important');
      position.style?.setProperty('min-width', '0', 'important');
      position.style?.setProperty('width', 'auto', 'important');
      position.style?.setProperty('max-width', '100%', 'important');
      if (isRowFlex || visibleSiblings.length === 0) {
        const restoreParent = saveStyles(parent, ['display', 'flex-direction', 'flex-wrap', 'align-items', 'gap']);
        if (parent?.style) {
          if (!isRowFlex) {
            parent.style.setProperty('display', 'flex', 'important');
            parent.style.setProperty('flex-direction', 'row', 'important');
          }
          parent.style.setProperty('flex-wrap', 'nowrap', 'important');
          parent.style.setProperty('align-items', isRowFlex ? 'center' : 'stretch', 'important');
          parent.style.setProperty('gap', '8px', 'important');
        }
        position.insertAdjacentElement('afterend', host);
        restore = () => { restorePos(); restoreParent(); };
      } else {
        const row = document.createElement('span');
        row.setAttribute('data-fk-row', '1');
        Object.assign(row.style, {all:'initial',display:'flex',flexDirection:'row',flexWrap:'nowrap',alignItems:'stretch',gap:'8px',width:'100%',maxWidth:'100%',boxSizing:'border-box'});
        position.insertAdjacentElement('beforebegin', row);
        row.append(position, host);
        restore = () => {
          restorePos();
          if (row.parentNode) row.insertAdjacentElement('beforebegin', position);
          row.remove();
        };
      }
    }
    mounted = {host,shadow,restore};
  }
  new MutationObserver(() => {
    if (timer) return;
    timer = setTimeout(() => { timer = null; mount(); }, 250);
  }).observe(document.body, {childList:true,subtree:true});
  mount();
})();
