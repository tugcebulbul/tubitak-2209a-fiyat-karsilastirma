import { createServer as http } from 'node:http';
import { createServer as https } from 'node:https';
import { readFileSync } from 'node:fs';
import '../extension/core.js';
import {searchAuthorized} from './catalog.mjs';

const allowed = ['id', 'price', 'currency', 'productRating', 'sellerRating', 'reviewCount'];
const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0;
const rating = value => value === null || (Object.keys(value ?? {}).length === 2 &&
  positive(value.value) && positive(value.scale) && value.value <= value.scale);
const validOffers = offers => Array.isArray(offers) && offers.length >= 1 && offers.length <= 5 &&
  offers.every((offer, i) => offer && Object.keys(offer).length === allowed.length &&
    allowed.every(k => Object.hasOwn(offer, k)) && offer.id === 'T' + (i + 1) && offer.currency === 'TRY' &&
    positive(offer.price) && (!i || offer.price >= offers[i-1].price) &&
    rating(offer.productRating) && rating(offer.sellerRating) &&
    (offer.reviewCount === null || (Number.isSafeInteger(offer.reviewCount) && offer.reviewCount >= 0)));
const schema = {
  type:'object', additionalProperties:false, required:['id','facts','missingData'],
  properties:{
    id:{type:'string'},
    facts:{type:'array',items:{type:'object',additionalProperties:false,required:['field','value','scale'],properties:{
      field:{type:'string',enum:Compare.reasons},value:{type:'number'},scale:{type:['number','null']}
    }}},
    missingData:{type:'boolean'}
  }
};
const apiKey = process.env.LLM_API_KEY || process.env.OPENAI_API_KEY || '';
const isGeminiKey = /^AIza/i.test(apiKey);
const llmEndpoint = process.env.OPENAI_BASE_URL ||
  (isGeminiKey ? 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions' : 'https://api.openai.com/v1/chat/completions');
const llmModel = process.env.LLM_MODEL || process.env.OPENAI_MODEL || (isGeminiKey ? 'gemini-2.5-flash' : 'gpt-4.1-mini');
let busy = false, lastRequest = 0;
async function handler(req, res) {
  const origin = req.headers.origin ?? '';
  const extensionOrigin = /^(chrome|moz)-extension:\/\/[a-z0-9-]+$/i.test(origin) && (!trustedOrigin || origin === trustedOrigin);
  if (extensionOrigin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'content-type');
    res.setHeader('Vary', 'Origin');
  }
  function send(code, value) {
    res.writeHead(code, {'Content-Type':'application/json','Cache-Control':'no-store'});
    res.end(JSON.stringify(value));
  }
  if (req.method === 'GET' && req.url === '/health') { send(200, {configured:Boolean(apiKey)}); return; }
  if (!['/recommend','/catalog/search'].includes(req.url) || !extensionOrigin) { send(403, {error:'İstek kaynağı desteklenmiyor.'}); return; }
  if (req.method === 'OPTIONS') { res.writeHead(204).end(); return; }
  if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json') {
    send(415, {error:'JSON POST gerekli.'}); return;
  }
  if (req.url === '/catalog/search') {
    try {
      const body = [];
      let length = 0;
      for await (const chunk of req) {
        length += chunk.length;
        if (length > 8192) { send(413,{error:'İstek çok büyük.'}); return; }
        body.push(chunk);
      }
      let reference;
      try { reference = JSON.parse(Buffer.concat(body).toString('utf8')); }
      catch { send(400,{error:'Geçersiz JSON.'}); return; }
      if (typeof reference?.title !== 'string' || !reference.category) { send(400,{error:'Ürün kimliği eksik.'}); return; }
      const result = await searchAuthorized(reference);
      if (!result.sources.length) { send(404,{error:'Yetkili katalog yapılandırılmadı.'}); return; }
      send(200,result);
    } catch { if (!res.headersSent) send(502,{error:'Yetkili katalog okunamadı.'}); }
    return;
  }
  if (!apiKey) { send(503, {error:'API anahtarı ayarlanmalı.'}); return; }
  if (busy || Date.now() - lastRequest < 2000) { send(429, {error:'Biraz sonra yeniden deneyin.'}); return; }
  busy = true;
  try {
    let body = '';
    req.setEncoding('utf8');
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 8192) { send(413, {error:'İstek çok büyük.'}); return; }
    }
    let offers;
    try { offers = JSON.parse(body); } catch { send(400, {error:'Geçersiz JSON.'}); return; }
    if (!validOffers(offers)) { send(400, {error:'Teklif şeması geçersiz.'}); return; }
    lastRequest = Date.now();
    const response = await fetch(llmEndpoint, {
      method:'POST', signal:AbortSignal.timeout(20000),
      headers:{Authorization:'Bearer ' + apiKey,'Content-Type':'application/json'},
      body:JSON.stringify({
        model:llmModel,
        messages:[
          {role:'system',content:'Aynı ürünün doğrulanmış tekliflerinden birini seç. Fiyatı, ölçeğe oranlanmış ürün ve satıcı puanlarını ve değerlendirme sayısını birlikte değerlendir. Eksik puanı sıfır varsayma. Benzer göstergelerde düşük fiyatı seç. Gerekçe olarak seçimde kullandığın en çok dört alanın seçilen kayıttaki tam değerlerini ver. Puanlarda özgün ölçeği, diğer alanlarda null kullan. Seçilen teklifte herhangi bir gerekçe alanı null ise missingData true olmalı. Bilgi uydurma.'},
          {role:'user',content:JSON.stringify(offers)}
        ],
        response_format:{type:'json_schema',json_schema:{name:'offer_recommendation',strict:true,schema}}
      })
    });
    if (!response.ok) { send(502, {error:'Model servisi yanıt veremedi.'}); return; }
    const data = await response.json();
    const output = JSON.parse(data.choices?.[0]?.message?.content ?? 'null');
    if (!Compare.recommendation(output, offers)) { send(422, {error:'Gerekçe doğrulanamadı.'}); return; }
    send(200, output);
  } catch { if (!res.headersSent) send(502, {error:'Öneri tamamlanamadı.'}); }
  finally { busy = false; }
}
const {COMPARE_TLS_KEY:key, COMPARE_TLS_CERT:cert, COMPARE_EXTENSION_ORIGIN:trustedOrigin} = process.env;
if (apiKey && (!key || !cert)) {
  throw new Error('Canlı öneri servisi için TLS sertifikası ve anahtarı gerekli.');
}
if (key && !/^(chrome|moz)-extension:\/\/[a-z0-9-]+$/i.test(trustedOrigin ?? '')) {
  throw new Error('HTTPS servisi için COMPARE_EXTENSION_ORIGIN geçerli bir eklenti kökeni olmalı.');
}
if (Boolean(key) !== Boolean(cert)) throw new Error('TLS sertifikası ve anahtarı birlikte ayarlanmalı.');
const server = key ? https({key:readFileSync(key),cert:readFileSync(cert)},handler) : http(handler);
server.requestTimeout = 30000;
server.listen(8787,'127.0.0.1', () => console.log('Öneri servisi ' + (key ? 'https' : 'http') + '://127.0.0.1:8787'));
