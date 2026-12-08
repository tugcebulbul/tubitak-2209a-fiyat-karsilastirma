'use strict';

globalThis.CatalogHtml = (() => {
  const markup = /<!--[\s\S]*?(?:-->|$)|<![^>]*>|<([a-z][\w:-]*)(?:[^<>"']|"[^"]*"|'[^']*')*>|<\/([a-z][\w:-]*)\s*>|</gi;
  const attributes = /([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  const rawElements = new Set(['script','style','iframe','textarea','xmp','noembed','noframes','plaintext','noscript','title']);
  const ignored = new Set(['base','object','embed','link','audio','video','source','track','form','template']);
  const keep = /^(id|class|href|rel|name|property|content|role|itemprop|itemtype|itemscope|type|alt|hidden|aria-[\w-]+|data-[\w-]+)$/i;

  function sanitize(html) {
    const result = [];
    let position = 0;
    for (let tag; (tag = markup.exec(html));) {
      result.push(html.slice(position,tag.index));
      position = markup.lastIndex;
      const name = (tag[1] ?? tag[2])?.toLowerCase();
      if (!name) {
        if (tag[0] === '<') result.push('&lt;');
        continue;
      }
      if (tag[2]) {
        if (!ignored.has(name) && !rawElements.has(name)) result.push('</' + name + '>');
        continue;
      }

      const props = [...tag[0].slice(name.length+1,-1).matchAll(attributes)];
      const valueOf = match => match[2] ?? match[3] ?? match[4] ?? '';
      if (rawElements.has(name)) {
        const closing = new RegExp('</' + name + '(?=[\\s/>])[^>]*>','ig');
        closing.lastIndex = position;
        const end = closing.exec(html);
        const raw = html.slice(position,end?.index ?? html.length);
        if (name === 'title') result.push('<title>',raw.replace(/</g,'&lt;'),'</title>');
        const dataType = props.find(item => item[1].toLowerCase() === 'type');
        const type = dataType ? valueOf(dataType).trim().toLowerCase() : '';
        const redux = name === 'script' && props.some(item => item[1].toLowerCase() === 'id' && valueOf(item) === 'reduxStore');
        const state = name === 'script' && raw.match(/^\s*(?:window\.)?__(?:INITIAL_STATE|PRELOADED_STATE|PRODUCT_DETAIL_APP_INITIAL_STATE)__\s*=\s*([\s\S]+?)\s*;?\s*$/);
        if (name === 'script' && (type === 'application/ld+json' || type === 'application/json' || state || redux)) {
          try {
            const parsed = JSON.parse(state ? state[1] : raw);
            const data = redux ? {productState:{product:parsed.productState?.product},
              publicCartPrice:globalThis.Sites?.hepsiburadaPublicCartPrice(parsed) ?? null} : parsed;
            const outputType = state || redux ? 'application/json' : type;
            result.push('<script type="' + outputType + '"' + (redux ? ' id="reduxStore"' : '') + '>',JSON.stringify(data).replace(/</g,'\\u003c'),'</script>');
          } catch { /* malformed structured data */ }
        }
        position = markup.lastIndex = end ? closing.lastIndex : html.length;
        continue;
      }

      if (name === 'link' && props.some(item => item[1].toLowerCase() === 'rel' && valueOf(item).toLowerCase() === 'next')) {
        const href = props.find(item => item[1].toLowerCase() === 'href');
        if (href) result.push('<a rel="next" href="' + valueOf(href).replace(/"/g,'&quot;') + '"></a>');
      }
      if (ignored.has(name)) continue;
      let safe = '<' + name;
      for (const item of props) {
        const key = item[1].toLowerCase();
        const value = valueOf(item);
        const target = name === 'img' && (key === 'src' || key === 'srcset') ? 'data-catalog-' + key : key;
        if (keep.test(target)) safe += ' ' + target + '="' + value.replace(/"/g,'&quot;') + '"';
      }
      result.push(safe + '>');
    }
    markup.lastIndex = 0;
    result.push(html.slice(position));
    return result.join('');
  }
  return {sanitize};
})();