import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {searchAuthorized,searchCatalog} from '../server/catalog.mjs';

test('Bir yetkili HTTPS kaynak 403 döndürdüğünde diğer kaynağın eşleşmesi korunur', async () => {
  const reference = {title:'Apple iPhone 15 128 GB Siyah',brand:'Apple',category:'phone',
    variantAttributes:{color:'siyah',storage:'128gb'}};
  const offer = {...reference,sourceSite:'n11',sellerName:'Test satıcısı',price:100,currency:'TRY',
    available:true,collectedAt:new Date().toISOString(),productUrl:'https://www.n11.com/urun/test-123'};
  const env = {COMPARE_TRENDYOL_FEED_URL:'https://example.invalid/tr',COMPARE_N11_FEED_URL:'https://example.invalid/n11',
    COMPARE_N11_FEED_TOKEN:'test-token'};
  const request = async (url,options) => {
    assert.equal(options.redirect,'error');
    if (url.pathname === '/tr') return new Response(null,{status:403});
    assert.equal(options.headers.Authorization,'Bearer test-token');
    return Response.json({offers:[offer,{...offer,sourceSite:'Trendyol',productUrl:'https://www.trendyol.com/test-p-123'}]});
  };
  const result = await searchAuthorized(reference,env,request);
  assert.deepEqual(result.sources.map(item => [item.site,item.http,item.accepted]),[['Trendyol',403,0],['n11',200,1]]);
  assert.deepEqual(result.offers.map(item => item.sourceSite),['n11']);
  assert.doesNotMatch(JSON.stringify(result),/test-token|example\.invalid/);
});

test('Yetkili katalog doğru varyantı alır, eski ve güvensiz kayıtları eler', async () => {
  const dir = await mkdtemp(join(tmpdir(),'compare-catalog-'));
  try {
    const path = join(dir,'offers.json');
    const now = Date.parse('2026-11-24T12:00:00Z');
    const reference = {title:'Apple iPhone 15 128 GB Siyah',brand:'Apple',category:'phone',
      variantAttributes:{color:'siyah',storage:'128gb'}};
    const offer = {...reference,sourceSite:'Trendyol',sellerName:'Test satıcısı',price:100,currency:'TRY',
      available:true,collectedAt:'2026-11-24T11:59:00Z',productUrl:'https://www.trendyol.com/apple/test-p-123?merchantId=5&utm_source=test'};
    await writeFile(path,JSON.stringify({offers:[offer,
      {...offer,variantAttributes:{color:'mavi',storage:'128gb'}},
      {...offer,available:false},{...offer,collectedAt:'2026-11-24T10:00:00Z'},
      {...offer,productUrl:'https://example.invalid/test-p-123'}]}));
    const result = await searchCatalog(path,reference,now);
    assert.equal(result.length,1);
    assert.equal(result[0].productUrl,'https://www.trendyol.com/apple/test-p-123?merchantId=5');
    assert.equal(result[0].fieldSource.price,'Yetkili katalog');
  } finally { await rm(dir,{recursive:true,force:true}); }
});
