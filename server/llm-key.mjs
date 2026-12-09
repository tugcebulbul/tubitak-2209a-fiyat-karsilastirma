export function normalizeLlmKey(value = '') {
  let key = value.replace(/[\u200B-\u200D\u2060\uFEFF]/g,'').trim();
  const closingQuote = {'"':'"',"'":"'","“":"”","‘":"’"}[key[0]];
  if (closingQuote && key.endsWith(closingQuote)) key = key.slice(1,-1).trim();
  key = key.replace(/^Bearer\s+/i,'');
  return /^[A-Za-z0-9._~+/\-]+=*$/.test(key) ? key : null;
}
