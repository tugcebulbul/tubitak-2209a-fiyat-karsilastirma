import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
const source = new URL('../extension/', import.meta.url);
const target = process.argv[2] ?? 'firefox';
if (!['firefox','chromium'].includes(target)) throw new Error('Tarayıcı hedefi geçersiz.');
const output = new URL('../build/' + target + '/', import.meta.url);
const host = process.env.COMPARE_RECOMMENDATION_ORIGIN?.trim();
const endpoint = host ? new URL(host) : null;
if (endpoint && (endpoint.protocol !== 'https:' || endpoint.origin !== endpoint.href.replace(/\/$/, ''))) {
  throw new Error('COMPARE_RECOMMENDATION_ORIGIN tek bir HTTPS kökeni olmalı.');
}
await mkdir(output, {recursive:true});
await cp(source, output, {recursive:true});
const manifest = JSON.parse(await readFile(new URL('manifest.json',source),'utf8'));
if (target === 'firefox') {
  manifest.background = {scripts:['background.js']};
  manifest.browser_specific_settings = {gecko:{id:'fiyat-karsilastirma-2209a@example.invalid',
    data_collection_permissions:{required:['none'],optional:['websiteContent']}}};
}
if (endpoint) {
  const permission = endpoint.protocol + '//' + endpoint.hostname + '/*';
  if (!manifest.host_permissions.includes(permission)) manifest.host_permissions.push(permission);
  const config = "'use strict';\nglobalThis.CompareRecommendationEndpoint = " + JSON.stringify(endpoint.origin + '/recommend') + ';\n';
  await writeFile(new URL('recommendation-config.js',output),config);
}
await writeFile(new URL('manifest.json',output),JSON.stringify(manifest,null,2) + '\n');
console.log('Tarayıcı paketi build/' + target + ' klasöründe hazır.');
