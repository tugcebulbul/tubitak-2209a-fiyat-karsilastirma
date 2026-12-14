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
    previousFocus = null;
  }
  function alignN11Restore() {
    if (site.name !== 'n11' || !panel?.minimized) return;
    const selectors = [
      '[aria-label*="asistan" i]', '[title*="asistan" i]', '[id*="assistant" i]', '[id*="asistan" i]',
      '[class*="assistant" i]', '[class*="asistan" i]', '[id*="chatbot" i]', '[class*="chatbot" i]',
      '[data-testid*="assistant" i]', '[data-testid*="asistan" i]',
      '[id*="chat" i]', '[class*="chat-" i]', '[aria-label*="sohbet" i]',
      'img[alt*="asistan" i]', 'img[src*="asistan" i]', 'img[src*="assistant" i]',
      'iframe[src*="asistan" i]', 'iframe[src*="chat" i]'
    ];
    const candidates = new Set();
    for (const element of document.querySelectorAll(selectors.join(','))) {
      candidates.add(element);
      const control = element.closest?.('button, a, [role="button"]');
      if (control) candidates.add(control);
      for (const child of element.querySelectorAll?.('button, a, [role="button"], img, iframe') ?? []) {
        candidates.add(child);
      }
    }
    const viewportRight = document.documentElement.clientWidth || window.innerWidth;
    const bubbles = [...candidates].flatMap(element => {
      const rect = element.getBoundingClientRect();
      if (rect.width < 36 || rect.height < 36 || rect.width > 90 || rect.height > 90 ||
          Math.abs(rect.width - rect.height) > 12 || rect.right > viewportRight ||
          rect.right < viewportRight - 100 || rect.bottom > window.innerHeight ||
          rect.bottom < window.innerHeight - 130) return [];
      const style = getComputedStyle(element);
      if (style.visibility !== 'visible' || style.opacity === '0') return [];
      for (let ancestor = element; ancestor && ancestor !== document.body; ancestor = ancestor.parentElement) {
        if (getComputedStyle(ancestor).position === 'fixed') return [rect];
      }
      return [];
    });
    const bubble = bubbles.sort((a,b) => b.bottom - a.bottom || b.width - a.width)[0];
    const {host,restoreButton} = panel;
    const bounds = host.getBoundingClientRect?.();
    Object.assign(restoreButton.style, bubble && bounds ? {
      width:bubble.width + 'px', height:bubble.height + 'px',
      right:(bounds.right - bubble.right) + 'px', bottom:(bounds.bottom - bubble.top + 8) + 'px'
    } : {width:'',height:'',right:'',bottom:''});
  }
  function updateRestoreTarget() {
    if (!panel?.minimized) return;
    alignN11Restore();
    const {host,frame,restoreButton} = panel;
    const bounds = host.getBoundingClientRect();
    const target = restoreButton.getBoundingClientRect();
    if (!bounds.width || !bounds.height || !target.width || !target.height) return;
    frame.style.setProperty('--fk-restore-x', (target.left - bounds.left) + 'px');
    frame.style.setProperty('--fk-restore-y', (target.top - bounds.top) + 'px');
    frame.style.setProperty('--fk-restore-scale-x', target.width / bounds.width);
    frame.style.setProperty('--fk-restore-scale-y', target.height / bounds.height);
  }
  function setPanelMinimized(minimized, moveFocus = true) {
    if (!panel || panel.minimized === minimized) return;
    const {host,frame,restoreButton} = panel;
    panel.minimized = minimized;
    updateRestoreTarget();
    host.toggleAttribute('data-fk-minimized',minimized);
    host.style.pointerEvents = minimized ? 'none' : 'auto';
    frame.inert = minimized;
    frame.tabIndex = minimized ? -1 : 0;
    restoreButton.tabIndex = minimized ? 0 : -1;
    mounted?.shadow?.querySelector?.('button')?.setAttribute('aria-expanded',String(!minimized));
    if (moveFocus) (minimized ? restoreButton : frame).focus();
  }
  async function open() {
    if (pending) return false;
    if (!api.runtime.id) {
      close();
      return false;
    }
    if (panel?.minimized && panel.page === location.href) {
      setPanelMinimized(false);
      return true;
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
      const panelStyles = `
        iframe { box-sizing: border-box; transform-origin: top left; border-radius: 16px;
          transition: opacity 240ms ease, transform 260ms ease, border-radius 260ms ease, visibility 0s; }
        :host([data-fk-minimized]) iframe { opacity: 0; border-radius: 50%;
          transform: translate(var(--fk-restore-x, 0px), var(--fk-restore-y, 0px))
            scale(var(--fk-restore-scale-x, 1), var(--fk-restore-scale-y, 1));
          visibility: hidden; pointer-events: none;
          transition: opacity 240ms ease 20ms, transform 260ms ease, border-radius 260ms ease, visibility 0s 260ms; }
        .restore { position: absolute; right: 20px; bottom: 0; box-sizing: border-box;
          display: grid; place-items: center; width: 56px; height: 56px;
          visibility: hidden; opacity: 0; pointer-events: none; cursor: pointer;
          border: 1px solid #1e40af; border-radius: 50%; padding: 2px;
          background: linear-gradient(135deg,#1d4ed8,#166534); color: #fff;
          box-shadow: 0 8px 24px rgba(29,78,216,.3);
          font: 700 11px/1.15 system-ui, sans-serif;
          transition: opacity 160ms ease, visibility 0s 160ms; }
        :host([data-fk-minimized]) .restore { visibility: visible; opacity: 1;
          pointer-events: auto; transition: opacity 120ms ease 130ms, visibility 0s; }
        .restore:hover { background: linear-gradient(135deg,#1e40af,#14532d); }
        .restore-n11 { bottom: calc(70px + env(safe-area-inset-bottom, 0px)); }
        .restore-hepsiburada { width: 70px; height: 70px; font-size: 14px; }
        .restore:focus-visible { outline: 2px solid #2563eb; outline-offset: 2px; }
        @media (prefers-reduced-motion: reduce) {
          iframe, .restore, :host([data-fk-minimized]) iframe,
          :host([data-fk-minimized]) .restore { transition: none; }
        }`;
      if (typeof CSSStyleSheet === 'function' && 'adoptedStyleSheets' in shadow && CSSStyleSheet.prototype.replaceSync) {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(panelStyles);
        shadow.adoptedStyleSheets = [sheet];
      } else {
        const style = document.createElement('style');
        style.textContent = panelStyles;
        shadow.append(style);
      }
      const restoreButton = document.createElement('button');
      restoreButton.type = 'button';
      restoreButton.className = 'restore restore-' + site.name.toLowerCase();
      restoreButton.textContent = 'Fiyat Listesi';
      restoreButton.title = 'Fiyat listesini aç';
      restoreButton.setAttribute('aria-label','Fiyat Listesi panelini aç');
      restoreButton.tabIndex = -1;
      restoreButton.addEventListener('click',() => setPanelMinimized(false));
      Object.assign(host.style,{all:'initial',position:'fixed',zIndex:'2147483647',top:'12px',
        right:'12px',bottom:'12px',width:'min(430px, calc(100vw - 24px))',display:'block',colorScheme:'light'});
      Object.assign(frame.style,{display:'block',width:'100%',height:'100%',border:'1px solid #d4dfee',
        boxShadow:'0 18px 50px rgba(15, 23, 42, 0.22)',background:'#f6f8fc'});
      frame.title = 'Fiyat karşılaştırma paneli';
      const input = api.runtime.getURL('results.html') + '?panel=1&id=' + key;
      frame.referrerPolicy = 'no-referrer';
      frame.src = input;
      const frameUrl = new URL(input);
      panel = {host,frame,restoreButton,key,page:pageAtClick,minimized:false,origin:frameUrl.protocol + '//' + frameUrl.host};
      previousFocus = mounted?.shadow?.querySelector?.('button') ?? document.activeElement;
      shadow.append(frame,restoreButton);
      document.documentElement.append(host);
      mounted?.shadow?.querySelector?.('button')?.setAttribute('aria-expanded','true');
      frame.focus();
      return true;
    } catch { return false; }
    finally { pending = false; }
  }
  window.addEventListener('message', event => {
    if (!panel || event.source !== panel.frame.contentWindow || event.origin !== panel.origin) return;
    if (event.data?.type === 'closePriceComparison') close();
    if (event.data?.type === 'minimizePriceComparison') setPanelMinimized(true);
  });
  document.addEventListener('click', event => {
    if (!panel || panel.minimized) return;
    const path = event.composedPath();
    if (path.includes(panel.host) || (mounted && path.includes(mounted.host))) return;
    setPanelMinimized(true,false);
  },true);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && panel && !panel.minimized) close();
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
    mounted.sizeObserver?.disconnect();
    mounted.host.remove();
    mounted.restoreLayout?.();
    mounted = null;
  }
  function setLayoutStyles(node, styles) {
    const previous = Object.keys(styles).map(key =>
      [key,node.style.getPropertyValue(key),node.style.getPropertyPriority(key)]);
    for (const [key,value] of Object.entries(styles)) node.style.setProperty(key,value,'important');
    return () => {
      for (const [key,value,priority] of previous) {
        if (value) node.style.setProperty(key,value,priority);
        else node.style.removeProperty(key);
      }
    };
  }
  function purchaseRow(position) {
    let row = position;
    for (let parent = row.parentElement; parent && !['BODY','HTML','MAIN'].includes(parent.tagName); parent = row.parentElement) {
      const layout = getComputedStyle(parent);
      const horizontal = /^(inline-)?flex$/.test(layout.display) && layout.flexDirection.startsWith('row');
      const multipleColumns = /^(inline-)?grid$/.test(layout.display) && layout.gridTemplateColumns.trim().includes(' ');
      if (!horizontal && !multipleColumns) break;
      row = parent;
    }
    return row;
  }
  function trendyolPurchaseSlots(row, position) {
    for (let cart = position; cart && cart !== row; cart = cart.parentElement) {
      const container = cart.parentElement;
      const controls = [...container.children].filter(node => node !== mounted?.host && node.getClientRects?.().length);
      const buyNow = controls.find(node => Compare.clean(node.textContent) === 'simdi al');
      if (!buyNow || buyNow === cart) continue;
      const reserved = controls.filter(node => node !== cart && node !== buyNow);
      const reservedWidth = reserved.reduce((width,node) => width + node.getBoundingClientRect().width,0);
      const spacing = reservedWidth + 8 * controls.length;
      const remaining = container.getBoundingClientRect().width - spacing;
      if (remaining >= 414 && reserved.every(node => node.getBoundingClientRect().width <= 80)) {
        return {container,cart,buyNow,basis:`calc((100% - ${spacing}px) / 3)`};
      }
    }
    return null;
  }
  function mount() {
    if (lastPage !== location.href) {
      lastPage = location.href;
      close();
    }
    updateRestoreTarget();
    const onProduct = site.product.test(location.pathname);
    const cart = onProduct ? buyButton() ?? document.querySelector('h1') : null;
    if (!cart) {
      cleanupMount();
      mountedCart = null;
      return;
    }
    const rawTarget = cart.matches?.('a,button,[role="button"]') ? cart : cart.closest?.('a,button,[role="button"]') ?? cart.querySelector?.('button,[role="button"],a') ?? cart;
    const position = rawTarget;
    const isHeading = position.tagName === 'H1';
    const row = isHeading ? position : purchaseRow(position);
    const trendyolSlots = site.name === 'Trendyol' && row !== position ? trendyolPurchaseSlots(row,position) : null;
    const parent = position.parentElement;
    const wasInline = mountedCart === cart && mounted?.inline;
    const availableWidth = (isHeading ? 0 : position.getBoundingClientRect().width) +
      (wasInline ? mounted.host.getBoundingClientRect().width + 8 : 0);
    const otherControls = parent ? [...parent.children].filter(node =>
      node !== position && node !== mounted?.host && node.getClientRects?.().length) : [];
    const parentStyle = parent && getComputedStyle(parent);
    const inline = Boolean(trendyolSlots) || (!isHeading && parent && availableWidth >= 360 && purchaseRow(parent) === parent &&
      (!otherControls.length || (/^(inline-)?flex$/.test(parentStyle.display) &&
        parentStyle.flexDirection.startsWith('row') && otherControls.every(node =>
          node.getBoundingClientRect().width <= 80 && getComputedStyle(node).flexGrow === '0'))));
    const anchor = trendyolSlots?.container ?? (inline ? parent : row);
    const fixed = anchor.getClientRects().length === 0;
    if (cart === mountedCart && mounted?.anchor === anchor && mounted.inline === inline &&
        mounted.buyNow === trendyolSlots?.buyNow && mounted.basis === trendyolSlots?.basis &&
        mounted.fixed === fixed && mounted.host.isConnected) return;
    cleanupMount();
    mountedCart = cart;
    const host = document.createElement('span');
    host.setAttribute('data-fk-trigger','');
    const shadow = host.attachShadow({mode:'closed'});
    const sheet = document.createElement('style');
    sheet.textContent = `.fk-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;box-sizing:border-box;max-width:100%;border-radius:8px;padding:8px 16px;${isHeading ? '' : 'min-width:min(176px,100%);min-height:36px;'}background:linear-gradient(135deg,#1d4ed8,#15803d);color:#fff;border:1px solid rgba(15,23,42,.12);font:600 12.5px/1.2 system-ui,-apple-system,sans-serif;cursor:pointer;box-shadow:0 2px 8px rgba(29,78,216,.22);transition:transform .12s ease,box-shadow .12s ease,opacity .12s ease}` +
      `.fk-btn svg{flex:none}` +
      `.fk-btn:hover:not(:disabled){transform:translateY(-1px);box-shadow:0 4px 12px rgba(29,78,216,.3)}` +
      `.fk-btn:active:not(:disabled){transform:translateY(0)}` +
      `.fk-btn:focus-visible{outline:2px solid #2563eb;outline-offset:2px}` +
      `.fk-btn:disabled{opacity:.65;cursor:wait}`;
    const button = document.createElement('button');
    button.className = 'fk-btn';
    Object.assign(host.style,{all:'initial',display:'block',boxSizing:'border-box',width:'100%',maxWidth:'100%',margin:'8px 0 0'});
    if (inline) {
      Object.assign(host.style,{display:'flex',flex:'1 1 0%',minWidth:'0',width:'auto',margin:'0'});
      button.style.width = '100%';
    }
    if (trendyolSlots) {
      host.style.flex = '0 0 ' + trendyolSlots.basis;
      button.style.minWidth = '0';
      button.style.padding = '4px 8px';
      button.style.textWrap = 'balance';
    }
    if (fixed) Object.assign(host.style,{position:'fixed',right:'12px',bottom:'80px',zIndex:'2147483646',
      width:'auto',maxWidth:'calc(100vw - 24px)',margin:'0'});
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
    button.setAttribute('aria-expanded',String(Boolean(panel && !panel.minimized)));
    button.addEventListener('click', async () => {
      if (panel && !panel.minimized) {
        setPanelMinimized(true);
        return;
      }
      button.disabled = true;
      textNode.textContent = label;
      if (!await open()) {
        textNode.textContent = api.runtime.id ? 'Ürün bilgisi okunamadı' : 'Sayfayı yenileyin';
        if (api.runtime.id) setTimeout(() => { if (!button.disabled) textNode.textContent = label; }, 2500);
      }
      button.disabled = false;
    });
    shadow.append(sheet,button);
    let restoreLayout;
    if (fixed) document.body.append(host);
    else if (inline) {
      const restoreParent = setLayoutStyles(anchor,{display:'flex','flex-direction':'row','column-gap':'8px'});
      const flex = {flex:trendyolSlots ? '0 0 ' + trendyolSlots.basis : '1 1 0%',
        width:'auto','min-width':'0',...(trendyolSlots ? {'box-sizing':'border-box'} : {})};
      const cartSlot = trendyolSlots?.cart ?? position;
      const restoreCart = setLayoutStyles(cartSlot,flex);
      const restoreBuyNow = trendyolSlots ? setLayoutStyles(trendyolSlots.buyNow,flex) : null;
      cartSlot.insertAdjacentElement('afterend',host);
      restoreLayout = () => { restoreBuyNow?.(); restoreCart(); restoreParent(); };
    }
    else anchor.insertAdjacentElement('afterend',host);
    let sizeObserver = null;
    if (!isHeading) {
      const syncButtonStyle = () => {
        const height = position.getBoundingClientRect().height;
        const value = height > 0 ? height + 'px' : '';
        if (button.style.minHeight !== value) button.style.minHeight = value;
        if (typeof getComputedStyle !== 'function') return;
        const cartLabel = [...position.querySelectorAll('span,b,strong,p,div')].findLast(node =>
          node.getClientRects().length && /^(sepete ekle|sepete at)$/.test(Compare.clean(node.textContent)));
        const typography = getComputedStyle(cartLabel ?? position);
        for (const property of ['fontFamily','fontSize','fontWeight','fontStyle','lineHeight','letterSpacing']) {
          const value = trendyolSlots && property === 'fontSize' ? `min(${typography.fontSize},16px)`
            : trendyolSlots && property === 'lineHeight' ? '1.15' : typography[property];
          if (textNode.style[property] !== value) textNode.style[property] = value;
        }
      };
      syncButtonStyle();
      if (typeof ResizeObserver === 'function') {
        sizeObserver = new ResizeObserver(syncButtonStyle);
        sizeObserver.observe(position,{box:'border-box'});
      }
    }
    mounted = {host,shadow,anchor,inline,buyNow:trendyolSlots?.buyNow,basis:trendyolSlots?.basis,fixed,sizeObserver,restoreLayout};
  }
  function scheduleMount() {
    if (timer) return;
    timer = setTimeout(() => { timer = null; mount(); }, 250);
  }
  new MutationObserver(scheduleMount).observe(document.body, {childList:true,subtree:true});
  window.addEventListener('resize',scheduleMount);
  mount();
})();
