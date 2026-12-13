import { createServer as http } from 'node:http';
import { createServer as https, request as httpsRequest } from 'node:https';
import { readFileSync } from 'node:fs';
import { setDefaultResultOrder } from 'node:dns';
import {searchAuthorized} from './catalog.mjs';
import {normalizeLlmKey} from './llm-key.mjs';
import {buildRecommendation, recommendationSchema} from './llm-recommendation.mjs';

setDefaultResultOrder('ipv4first');

function postJson(endpoint, bearer, payload, timeoutMs) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload);
    const url = new URL(endpoint);
    const req = httpsRequest(url, {
      method:'POST', family:4, signal:AbortSignal.timeout(timeoutMs),
      headers:{Authorization:'Bearer ' + bearer,'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}
    }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ok:res.statusCode >= 200 && res.statusCode < 300, status:res.statusCode, text:Buffer.concat(chunks).toString('utf8')}));
    });
    req.on('error', reject);
    req.end(body);
  });
}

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
const apiKeyVariable = process.env.LLM_API_KEY?.trim() ? 'LLM_API_KEY' : 'OPENAI_API_KEY';
const rawApiKey = process.env[apiKeyVariable];
const apiKey = normalizeLlmKey(rawApiKey);
const apiKeyError = rawApiKey?.trim()
  ? apiKeyVariable + ' geçersiz. Sağlayıcıdan kopyaladığınız API anahtarını boşluksuz tek satır olarak ayarlayıp servisi yeniden başlatın.'
  : 'API anahtarı ayarlanmalı. LLM_API_KEY veya OPENAI_API_KEY değişkenini ayarlayıp servisi başlatın.';
const isGeminiKey = /^(AIza|AQ\.)/i.test(apiKey);
const llmEndpoint = process.env.OPENAI_BASE_URL ||
  (isGeminiKey ? 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions' : 'https://api.openai.com/v1/chat/completions');
const llmModel = process.env.LLM_MODEL || process.env.OPENAI_MODEL || (isGeminiKey ? 'gemini-3.5-flash-lite' : 'gpt-4.1-mini');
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
  if (!apiKey) { send(503, {error:apiKeyError}); return; }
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
    const response = await postJson(llmEndpoint, apiKey, {
      model:llmModel,
      messages:[
        {role:'system',content:'Aynı ürünün doğrulanmış tekliflerinden fiyat ve satıcı puanı dengesi en uygun olanı seç. Satıcı puanlarını kendi ölçeklerine bölerek karşılaştır. Satıcı puanları yakınsa daha ucuz teklifi seç, fiyatlar yakınsa daha yüksek satıcı puanını tercih et. Ürün puanı ve değerlendirme sayısı ikincil ölçütlerdir. Eksik puanı sıfır varsayma. Tüm satıcı puanları eksikse en düşük fiyatı tercih et. Seçilen teklifin kimliğini id, seçimde kullandığın mevcut alan adlarını criteria olarak döndür.'},
        {role:'user',content:JSON.stringify(offers)}
      ],
      response_format:{type:'json_schema',json_schema:{name:'offer_recommendation',strict:true,schema:recommendationSchema}}
    }, 28000);
    if (!response.ok) {
      console.error('LLM HTTP hatası:', response.status);
      const error = [401,403].includes(response.status)
        ? 'Model sağlayıcısı API anahtarını veya erişim yetkisini kabul etmedi. Anahtarı ve model erişimini kontrol edin.'
        : response.status === 404
          ? `Model veya API adresi bulunamadı (HTTP 404). LLM_MODEL ayarı: ${llmModel}.`
          : `Model servisi yanıt veremedi (HTTP ${response.status}).`;
      send(502, {error});
      return;
    }
    const data = JSON.parse(response.text);
    const rawContent = String(data.choices?.[0]?.message?.content ?? 'null').trim().replace(/^```(?:json)?\s*|\s*```$/gi, '');
    const output = buildRecommendation(JSON.parse(rawContent),offers);
    if (!output) {
      send(422, {error:'Modelin seçtiği teklif veya gerekçe alanları doğrulanamadı.'});
      return;
    }
    send(200, output);
  } catch (error) {
    console.error('Öneri hatası:', error?.code ?? error?.name);
    if (!res.headersSent) send(502, {error:'Model yanıtı alınamadı veya okunamadı.'});
  }
  finally { busy = false; }
}
const {COMPARE_TLS_KEY:key, COMPARE_TLS_CERT:cert, COMPARE_EXTENSION_ORIGIN:trustedOrigin} = process.env;
const hosted = process.env.COMPARE_HOSTED === '1';
if (hosted && !apiKey) throw new Error(apiKeyError);
if (apiKey && !hosted && (!key || !cert)) {
  throw new Error('Canlı öneri servisi için TLS sertifikası ve anahtarı gerekli.');
}
if (key && !/^(chrome|moz)-extension:\/\/[a-z0-9-]+$/i.test(trustedOrigin ?? '')) {
  throw new Error('HTTPS servisi için COMPARE_EXTENSION_ORIGIN geçerli bir eklenti kökeni olmalı.');
}
if (Boolean(key) !== Boolean(cert)) throw new Error('TLS sertifikası ve anahtarı birlikte ayarlanmalı.');
const server = key ? https({key:readFileSync(key),cert:readFileSync(cert)},handler) : http(handler);
server.requestTimeout = 30000;
const port = Number(process.env.PORT ?? process.env.COMPARE_PORT ?? 8787);
const host = hosted ? '0.0.0.0' : '127.0.0.1';
server.listen(port,host, () => console.log('Öneri servisi ' + (key ? 'https' : 'http') +
  '://' + host + ':' + server.address().port));
